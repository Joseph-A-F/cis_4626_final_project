/**
 * @file ResumeImportService.ts
 * @description Extracts and parses an uploaded current resume PDF into a structured `ResumeDocument`.
 *
 * Purpose:
 * Enables users to upload their existing resume PDF and populate the Resume Review or Master Resume
 * UI directly without manually re-typing every section and bullet.
 *
 * How it accomplishes this:
 * 1. Validates and extracts line-structured text from the uploaded PDF via `JobIngestionService`.
 * 2. Attempts structured JSON extraction across configured AI providers via `LlmService` when available.
 * 3. Falls back deterministically to `parseWithHeuristics()` when running offline/mock or if AI JSON fails.
 */

import { BaseService } from './BaseService.js';
import { ConfigService } from '../core/ConfigService.js';
import { JobIngestionService } from './JobIngestionService.js';
import { ChatInputMessage, LlmService } from './LlmService.js';
import {
  PromptTemplateRenderer,
  RESUME_PDF_IMPORT_SYSTEM_PROMPT,
  RESUME_PDF_IMPORT_USER_PROMPT,
} from '../prompts/index.js';
import { ChatAttachment } from '../types/llm.js';

export type ImportedSectionLayout = 'prose' | 'entries' | 'skill_groups';

export type ImportedSectionCategory =
  | 'summary'
  | 'experience'
  | 'projects'
  | 'skills'
  | 'education'
  | 'certifications'
  | 'custom';

export interface ImportedResumeBullet {
  id: string;
  text: string;
  isGapPlaceholder: boolean;
}

export interface ImportedResumeItem {
  id: string;
  title: string;
  subtitle?: string;
  dateRange?: string;
  bullets: ImportedResumeBullet[];
}

export interface ImportedResumeSection {
  id: string;
  category: ImportedSectionCategory;
  heading: string;
  layout: ImportedSectionLayout;
  visible: boolean;
  isCustom: boolean;
  items: ImportedResumeItem[];
}

export interface ImportedResumeDocument {
  id: string;
  title: string;
  contact: {
    fullName: string;
    email: string;
    phone?: string;
    location?: string;
    links: string[];
  };
  sections: ImportedResumeSection[];
  gaps: [];
  updatedAt: string;
}

export interface ResumeImportResult {
  resume: ImportedResumeDocument;
  extractedText: string;
  parserLabel: string;
}

/**
 * Service responsible for converting uploaded resume PDFs into configurable `ResumeDocument` payloads.
 */
export class ResumeImportService extends BaseService {
  private readonly ingestionService: JobIngestionService;
  private readonly llmService: LlmService;
  private readonly promptRenderer: PromptTemplateRenderer;
  private idCounter = 0;

  /**
   * Initializes the resume import service with ingestion, prompt renderer, and LLM failover dependencies.
   */
  constructor(
    config: ConfigService = ConfigService.getInstance(),
    llmService?: LlmService,
    ingestionService: JobIngestionService = new JobIngestionService(),
    promptRenderer: PromptTemplateRenderer = new PromptTemplateRenderer()
  ) {
    super();
    this.ingestionService = ingestionService;
    this.promptRenderer = promptRenderer;
    if (llmService) {
      this.llmService = llmService;
    } else {
      this.llmService = new LlmService(config);
    }
  }

  /**
   * Parses an uploaded PDF attachment into a normalized `ImportedResumeDocument`.
   */
  public async importFromPdf(attachment: ChatAttachment): Promise<ResumeImportResult> {
    if (attachment.kind !== 'pdf') {
      throw new Error('Only PDF files can be imported into the resume view.');
    }

    const processed = await this.ingestionService.processAttachment(attachment);
    let extractedText = '';
    if (processed.extractedText) {
      extractedText = processed.extractedText.trim();
    }

    if (extractedText.length < 10) {
      throw new Error(
        `Could not extract selectable text from "${attachment.fileName}". ` +
          'Please upload a text-based PDF (such as an export from Google Docs, Word, or LaTeX).'
      );
    }

    const hasExternalModel = this.hasConfiguredExternalModel();
    if (hasExternalModel) {
      try {
        const aiResult = await this.parseWithLlm(extractedText, attachment.fileName);
        if (aiResult) {
          return {
            resume: aiResult.resume,
            extractedText,
            parserLabel: aiResult.providerLabel,
          };
        }
      } catch {
        // Fall back to deterministic heuristic parser if all external AI models fail.
      }
    }

    const heuristicResume = this.parseWithHeuristics(extractedText, attachment.fileName);
    return {
      resume: heuristicResume,
      extractedText,
      parserLabel: 'Local PDF Resume Parser',
    };
  }

  /**
   * Deterministically parses plain extracted resume text into structured sections and contact fields.
   */
  public parseWithHeuristics(text: string, fileName: string): ImportedResumeDocument {
    const rawLines = text.split('\n');
    const lines = rawLines
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    const headerLines: string[] = [];
    const sectionBlocks: Array<{
      heading: string;
      category: ImportedSectionCategory;
      layout: ImportedSectionLayout;
      isCustom: boolean;
      bodyLines: string[];
    }> = [];

    let currentBlock: {
      heading: string;
      category: ImportedSectionCategory;
      layout: ImportedSectionLayout;
      isCustom: boolean;
      bodyLines: string[];
    } | null = null;

    for (const line of lines) {
      const allowUnknownAllCaps = headerLines.length > 0 || currentBlock !== null;
      const detectedHeading = this.detectSectionHeading(line, allowUnknownAllCaps);
      if (detectedHeading) {
        if (currentBlock) {
          sectionBlocks.push(currentBlock);
        }
        currentBlock = {
          ...detectedHeading,
          bodyLines: [],
        };
      } else if (currentBlock) {
        currentBlock.bodyLines.push(line);
      } else {
        headerLines.push(line);
      }
    }

    if (currentBlock) {
      sectionBlocks.push(currentBlock);
    }

    const contact = this.extractContactInfo(headerLines, text);

    let sections: ImportedResumeSection[] = [];
    for (const block of sectionBlocks) {
      if (block.bodyLines.length === 0) {
        continue;
      }
      sections.push({
        id: this.createId('sec'),
        category: block.category,
        heading: block.heading,
        layout: block.layout,
        visible: true,
        isCustom: block.isCustom,
        items: this.parseSectionItems(block.category, block.layout, block.heading, block.bodyLines),
      });
    }

    if (sections.length === 0) {
      const fallbackLines = lines.slice(Math.min(2, lines.length));
      sections = [
        {
          id: this.createId('sec'),
          category: 'experience',
          heading: 'Imported Resume Content',
          layout: 'entries',
          visible: true,
          isCustom: false,
          items: [
            {
              id: this.createId('item'),
              title: fileName.replace(/\.pdf$/i, ''),
              bullets: fallbackLines.map((line) => ({
                id: this.createId('bul'),
                text: this.stripBulletPrefix(line),
                isGapPlaceholder: false,
              })),
            },
          ],
        },
      ];
    }

    const currentDate = new Date();
    return {
      id: this.createId('resume'),
      title: `Imported (${fileName})`,
      contact,
      sections,
      gaps: [],
      updatedAt: currentDate.toISOString(),
    };
  }

  /**
   * Checks whether at least one external non-mock model is configured in the LLM priority chain.
   */
  private hasConfiguredExternalModel(): boolean {
    const statuses = this.llmService.getModelConfigStatuses();
    return statuses.some((status) => {
      return status.configured && status.providerId !== 'mock';
    });
  }

  /**
   * Invokes the configured `LlmService` priority chain using prompt templates from `server/src/prompts/`.
   * Returns `null` when both import prompt templates are blank so heuristic parsing runs directly.
   */
  private async parseWithLlm(
    extractedText: string,
    fileName: string
  ): Promise<{ resume: ImportedResumeDocument; providerLabel: string } | null> {
    const systemPrompt = this.promptRenderer.render(RESUME_PDF_IMPORT_SYSTEM_PROMPT);
    const userPrompt = this.promptRenderer.render(RESUME_PDF_IMPORT_USER_PROMPT, {
      FILE_NAME: fileName,
      EXTRACTED_TEXT: extractedText.slice(0, 12000),
    });

    if (!systemPrompt && !userPrompt) {
      return null;
    }

    const messages: ChatInputMessage[] = [];
    if (systemPrompt) {
      messages.push({
        role: 'system',
        content: systemPrompt,
      });
    }

    let userContent = extractedText.slice(0, 12000);
    if (userPrompt) {
      userContent = userPrompt;
    }

    messages.push({
      role: 'user',
      content: userContent,
    });

    const result = await this.llmService.executeStream(messages, {});
    if (result.provider.id === 'mock') {
      return null;
    }

    const parsedJson = this.extractJsonObject(result.content);
    if (!parsedJson) {
      return null;
    }

    const normalized = this.normalizeLlmResume(parsedJson, fileName);
    if (!normalized || normalized.sections.length === 0) {
      return null;
    }

    return {
      resume: normalized,
      providerLabel: `${result.provider.brandName} (${result.provider.model})`,
    };
  }

  /**
   * Strips optional markdown fences and parses the first JSON object from an LLM reply.
   */
  private extractJsonObject(raw: string): Record<string, unknown> | null {
    const trimmed = raw.trim();
    const stripJsonFence = trimmed.replace(/^```json\s*/i, '');
    const stripOpenFence = stripJsonFence.replace(/^```\s*/i, '');
    const withoutFences = stripOpenFence.replace(/\s*```$/i, '');

    const firstBrace = withoutFences.indexOf('{');
    const lastBrace = withoutFences.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace <= firstBrace) {
      return null;
    }

    try {
      const candidate = withoutFences.slice(firstBrace, lastBrace + 1);
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Normalizes an LLM-returned JSON object into a valid `ImportedResumeDocument`.
   */
  private normalizeLlmResume(
    raw: Record<string, unknown>,
    fileName: string
  ): ImportedResumeDocument | null {
    const rawContact = (raw.contact || {}) as Record<string, unknown>;
    const rawSections = raw.sections;
    if (!Array.isArray(rawSections)) {
      return null;
    }

    const links: string[] = [];
    if (Array.isArray(rawContact.links)) {
      for (const link of rawContact.links) {
        if (typeof link === 'string' && link.trim()) {
          links.push(link.trim());
        }
      }
    }

    const sections: ImportedResumeSection[] = [];
    for (const rawSection of rawSections) {
      if (!rawSection || typeof rawSection !== 'object') {
        continue;
      }
      const sec = rawSection as Record<string, unknown>;
      const heading = this.readString(sec.heading, 'Custom Section');
      const category = this.normalizeCategory(sec.category, heading);
      const layout = this.normalizeLayout(sec.layout, category);
      let rawItems: unknown[] = [];
      if (Array.isArray(sec.items)) {
        rawItems = sec.items;
      }

      const items: ImportedResumeItem[] = [];
      for (const rawItem of rawItems) {
        if (!rawItem || typeof rawItem !== 'object') {
          continue;
        }
        const itemObj = rawItem as Record<string, unknown>;
        let rawBullets: unknown[] = [];
        if (Array.isArray(itemObj.bullets)) {
          rawBullets = itemObj.bullets;
        }
        const bullets: ImportedResumeBullet[] = [];
        for (const rawBullet of rawBullets) {
          if (typeof rawBullet === 'string' && rawBullet.trim()) {
            bullets.push({
              id: this.createId('bul'),
              text: rawBullet.trim(),
              isGapPlaceholder: false,
            });
          }
        }
        items.push({
          id: this.createId('item'),
          title: this.readString(itemObj.title, heading),
          subtitle: this.readOptionalString(itemObj.subtitle),
          dateRange: this.readOptionalString(itemObj.dateRange),
          bullets,
        });
      }

      if (items.length > 0) {
        sections.push({
          id: this.createId('sec'),
          category,
          heading,
          layout,
          visible: true,
          isCustom: category === 'custom',
          items,
        });
      }
    }

    const currentDate = new Date();
    return {
      id: this.createId('resume'),
      title: `Imported (${fileName})`,
      contact: {
        fullName: this.readString(rawContact.fullName, 'Candidate Name'),
        email: this.readString(rawContact.email, 'candidate@example.com'),
        phone: this.readOptionalString(rawContact.phone),
        location: this.readOptionalString(rawContact.location),
        links,
      },
      sections,
      gaps: [],
      updatedAt: currentDate.toISOString(),
    };
  }

  /**
   * Detects whether a single line represents a standard or custom resume section heading.
   */
  private detectSectionHeading(
    line: string,
    allowUnknownAllCaps: boolean = true
  ): {
    heading: string;
    category: ImportedSectionCategory;
    layout: ImportedSectionLayout;
    isCustom: boolean;
  } | null {
    const withoutTrailingPunct = line.replace(/[:\-–—_]+$/g, '');
    const cleaned = withoutTrailingPunct.trim();
    if (cleaned.length < 3 || cleaned.length > 45) {
      return null;
    }

    // Bullet lines or lines containing email/URLs are never section headings.
    if (/^[•\-*▪]/.test(cleaned) || /@|https?:\/\/|\.com/i.test(cleaned)) {
      return null;
    }

    const lower = cleaned.toLowerCase();
    if (
      lower === 'summary' ||
      lower === 'professional summary' ||
      lower === 'objective' ||
      lower === 'profile'
    ) {
      return { heading: cleaned, category: 'summary', layout: 'prose', isCustom: false };
    }

    if (
      lower === 'experience' ||
      lower === 'work experience' ||
      lower === 'professional experience' ||
      lower === 'employment'
    ) {
      return { heading: cleaned, category: 'experience', layout: 'entries', isCustom: false };
    }

    if (lower === 'projects' || lower === 'personal projects' || lower === 'academic projects') {
      return { heading: cleaned, category: 'projects', layout: 'entries', isCustom: false };
    }

    if (
      lower === 'skills' ||
      lower === 'technical skills' ||
      lower === 'core competencies' ||
      lower === 'technologies'
    ) {
      return { heading: cleaned, category: 'skills', layout: 'skill_groups', isCustom: false };
    }

    if (lower === 'education' || lower === 'academic background') {
      return { heading: cleaned, category: 'education', layout: 'entries', isCustom: false };
    }

    if (lower === 'certifications' || lower === 'licenses' || lower === 'licenses & certifications') {
      return {
        heading: cleaned,
        category: 'certifications',
        layout: 'skill_groups',
        isCustom: true,
      };
    }

    const knownProseCustomHeadings = new Set([
      'interests',
      'hobbies',
      'interests/hobbies',
      'hobbies/interests',
      'interests & hobbies',
      'hobbies & interests',
    ]);
    if (knownProseCustomHeadings.has(lower)) {
      return { heading: cleaned, category: 'custom', layout: 'prose', isCustom: true };
    }

    const knownCustomHeadings = new Set([
      'awards',
      'honors',
      'awards/honors',
      'honors/awards',
      'awards & honors',
      'honors & awards',
      'publications',
      'volunteer',
      'volunteer work',
      'leadership',
      'activities',
    ]);
    if (knownCustomHeadings.has(lower)) {
      return { heading: cleaned, category: 'custom', layout: 'entries', isCustom: true };
    }

    if (allowUnknownAllCaps) {
      const isAllCaps = cleaned === cleaned.toUpperCase() && /[A-Z]{3,}/.test(cleaned);
      const wordCount = cleaned.split(/\s+/).length;
      if (isAllCaps && wordCount <= 4 && !/\d/.test(cleaned)) {
        return { heading: cleaned, category: 'custom', layout: 'entries', isCustom: true };
      }
    }

    return null;
  }

  /**
   * Extracts candidate name, email, phone, location, and profile links from header lines.
   */
  private extractContactInfo(
    headerLines: string[],
    fullText: string
  ): ImportedResumeDocument['contact'] {
    const emailMatch = fullText.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    let email = 'candidate@example.com';
    if (emailMatch) {
      email = emailMatch[0];
    }

    const phoneMatch = fullText.match(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/);
    let phone: string | undefined;
    if (phoneMatch) {
      phone = phoneMatch[0];
    }

    const linkRegex = /(?:https?:\/\/[^\s|·,]+|(?:github\.com|linkedin\.com)\/[^\s|·,]+)/gi;
    const linksSet = new Set<string>();
    const headerJoined = headerLines.join(' ');
    let linkMatch = linkRegex.exec(headerJoined);
    while (linkMatch !== null) {
      linksSet.add(linkMatch[0]);
      linkMatch = linkRegex.exec(headerJoined);
    }

    let fullName = 'Candidate Name';
    for (const line of headerLines) {
      const hasContactToken =
        /@|github\.com|linkedin\.com|http/i.test(line) || /\d{3}[\s.-]\d{4}/.test(line);
      if (!hasContactToken && line.length >= 2 && line.length <= 60) {
        fullName = line;
        break;
      }
    }

    let location: string | undefined;
    const locationMatch = headerJoined.match(/\b[A-Z][a-zA-Z\s]+,\s*[A-Z]{2}\b/);
    if (locationMatch) {
      location = locationMatch[0];
    }

    return {
      fullName,
      email,
      phone,
      location,
      links: Array.from(linksSet),
    };
  }

  /**
   * Groups raw body lines within a section into structured `ImportedResumeItem` entries and bullets.
   */
  private parseSectionItems(
    category: ImportedSectionCategory,
    layout: ImportedSectionLayout,
    heading: string,
    bodyLines: string[]
  ): ImportedResumeItem[] {
    if (layout === 'prose' || category === 'summary') {
      return [
        {
          id: this.createId('item'),
          title: heading,
          bullets: [
            {
              id: this.createId('bul'),
              text: bodyLines.join(' '),
              isGapPlaceholder: false,
            },
          ],
        },
      ];
    }

    if (layout === 'skill_groups' || category === 'skills') {
      const items: ImportedResumeItem[] = [];
      for (const line of bodyLines) {
        const hasBulletPrefix = /^[•\-*▪]/.test(line);
        const cleaned = this.stripBulletPrefix(line);
        const colonIdx = cleaned.indexOf(':');
        if (colonIdx > 1 && colonIdx < 32) {
          const rawTitle = cleaned.slice(0, colonIdx);
          const groupTitle = rawTitle.trim();
          const rawBody = cleaned.slice(colonIdx + 1);
          const groupBody = rawBody.trim();
          items.push({
            id: this.createId('item'),
            title: groupTitle,
            bullets: [
              {
                id: this.createId('bul'),
                text: groupBody || cleaned,
                isGapPlaceholder: false,
              },
            ],
          });
        } else if (!hasBulletPrefix && items.length > 0) {
          const previousItem = items[items.length - 1];
          const previousBullet = previousItem.bullets[previousItem.bullets.length - 1];
          if (previousBullet) {
            previousBullet.text = `${previousBullet.text} ${cleaned}`;
          }
        } else {
          items.push({
            id: this.createId('item'),
            title: heading,
            bullets: [
              {
                id: this.createId('bul'),
                text: cleaned,
                isGapPlaceholder: false,
              },
            ],
          });
        }
      }
      return items;
    }

    // Entries layout: group non-bullet lines with date ranges/separators into discrete items
    // and merge wrapped continuation lines back into their preceding bullet.
    const items: ImportedResumeItem[] = [];
    let currentItem: ImportedResumeItem | null = null;
    let lastWasBullet = false;

    for (const line of bodyLines) {
      const isBulletLine = /^[•\-*▪]/.test(line);
      if (isBulletLine) {
        if (!currentItem) {
          currentItem = {
            id: this.createId('item'),
            title: heading,
            bullets: [],
          };
        }
        currentItem.bullets.push({
          id: this.createId('bul'),
          text: this.stripBulletPrefix(line),
          isGapPlaceholder: false,
        });
        lastWasBullet = true;
        continue;
      }

      const dateRange = this.extractDateRange(line);
      const looksLikeEntryHeader =
        dateRange !== undefined || line.includes('|') || line.includes('—');
      if (looksLikeEntryHeader) {
        if (currentItem) {
          items.push(currentItem);
        }

        let titlePart = line;
        if (dateRange) {
          const withoutDate = line.replace(dateRange, '');
          const trimmedSep = withoutDate.replace(/[|—–\-,\s]+$/g, '');
          titlePart = trimmedSep.trim();
        }

        let title = titlePart || line;
        let subtitle: string | undefined;
        const pipeParts = title.split('|');
        if (pipeParts.length >= 2) {
          title = pipeParts[0].trim();
          const subtitleSlice = pipeParts.slice(1);
          const joinedSubtitle = subtitleSlice.join(' · ');
          subtitle = joinedSubtitle.trim();
        }

        currentItem = {
          id: this.createId('item'),
          title,
          subtitle,
          dateRange,
          bullets: [],
        };
        lastWasBullet = false;
      } else {
        if (!currentItem) {
          currentItem = {
            id: this.createId('item'),
            title: line,
            bullets: [],
          };
          lastWasBullet = false;
        } else if (lastWasBullet && currentItem.bullets.length > 0) {
          const lastBullet = currentItem.bullets[currentItem.bullets.length - 1];
          lastBullet.text = `${lastBullet.text} ${line}`;
        } else if (!currentItem.subtitle && currentItem.bullets.length === 0 && line.length < 70) {
          currentItem.subtitle = line;
          lastWasBullet = false;
        } else {
          currentItem.bullets.push({
            id: this.createId('bul'),
            text: line,
            isGapPlaceholder: false,
          });
          lastWasBullet = false;
        }
      }
    }

    if (currentItem) {
      items.push(currentItem);
    }

    return items;
  }

  /**
   * Extracts a date range, open-ended month-year (`January 2026 -`), or trailing year (`2022`)
   * from an entry header line.
   */
  private extractDateRange(line: string): string | undefined {
    const openEndedPattern =
      /(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(?:20\d{2}|19\d{2})\s*[-–—]\s*(?:Present|Current)?$/i;
    const openEndedMatch = line.match(openEndedPattern);
    if (openEndedMatch) {
      return openEndedMatch[0].trim();
    }

    const rangePattern =
      /(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|Spring|Summer|Fall|Winter|\b20\d{2}\b|\b19\d{2}\b)[^|\n]*[-–—,][^|\n]*(?:Present|Current|\b20\d{2}\b|\b19\d{2}\b)/i;
    const rangeMatch = line.match(rangePattern);
    if (rangeMatch) {
      return rangeMatch[0].trim();
    }

    const looksLikeProse = /^[a-z]/.test(line) || /[.?!]$/.test(line) || line.length > 90;
    if (!looksLikeProse) {
      const trailingDateMatch = line.match(
        /(?:(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+)?\b(?:20\d{2}|19\d{2})\b$/i
      );
      if (trailingDateMatch) {
        return trailingDateMatch[0].trim();
      }
    }

    return undefined;
  }

  /**
   * Removes leading bullet symbols from a line of text.
   */
  private stripBulletPrefix(line: string): string {
    const stripped = line.replace(/^[•\-*▪]\s*/, '');
    return stripped.trim();
  }

  /**
   * Normalizes a section category from AI output.
   */
  private normalizeCategory(raw: unknown, heading: string): ImportedSectionCategory {
    const allowed = new Set<ImportedSectionCategory>([
      'summary',
      'experience',
      'projects',
      'skills',
      'education',
      'certifications',
      'custom',
    ]);
    if (typeof raw === 'string' && allowed.has(raw as ImportedSectionCategory)) {
      return raw as ImportedSectionCategory;
    }
    const detected = this.detectSectionHeading(heading);
    if (detected) {
      return detected.category;
    }
    return 'custom';
  }

  /**
   * Normalizes a section layout mode from AI output.
   */
  private normalizeLayout(
    raw: unknown,
    category: ImportedSectionCategory
  ): ImportedSectionLayout {
    if (raw === 'prose' || raw === 'entries' || raw === 'skill_groups') {
      return raw;
    }
    if (category === 'summary') {
      return 'prose';
    }
    if (category === 'skills' || category === 'certifications') {
      return 'skill_groups';
    }
    return 'entries';
  }

  /**
   * Generates a unique identifier with a descriptive prefix.
   */
  private createId(prefix: string): string {
    this.idCounter += 1;
    const nowMs = Date.now();
    const ts = nowMs.toString(36);
    return `${prefix}-${ts}-${this.idCounter}`;
  }

  /**
   * Reads a string value or returns a fallback.
   */
  private readString(val: unknown, fallback: string): string {
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
    return fallback;
  }

  /**
   * Reads an optional non-empty string value.
   */
  private readOptionalString(val: unknown): string | undefined {
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
    return undefined;
  }
}
