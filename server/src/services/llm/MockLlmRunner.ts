/**
 * @file MockLlmRunner.ts
 * @description Local mock LLM fallback runtime simulating token streaming, resume tool-calling, and session logs.
 *
 * Purpose:
 * Guarantees that both basic chat and the split-pane resume review workflow remain functional
 * for offline development, demos, and automated tests when external AI providers fail or are unconfigured.
 *
 * How it accomplishes this:
 * 1. Generates deterministic replies from the latest user prompt and optional `resumeContext`.
 * 2. Emits deterministic `gap_report` and `suggestion` events via `ResumeToolRegistry` when reviewing jobs.
 * 3. Streams the reply word-by-word with configurable delay and persists audit entries in `chat_session.jsonl`.
 */

import fs from 'fs';
import path from 'path';
import {
  ChatInputMessage,
  ResumeContextPayload,
  StreamExecutionCallbacks,
} from '../../types/llm.js';
import { ParsedToolInvocation, ResumeToolRegistry } from './ResumeToolRegistry.js';

interface SnapshotBullet {
  id?: string;
  text?: string;
  isGapPlaceholder?: boolean;
  gapId?: string;
}

interface SnapshotItem {
  id?: string;
  title?: string;
  bullets?: SnapshotBullet[];
}

interface SnapshotSection {
  id?: string;
  category?: string;
  heading?: string;
  items?: SnapshotItem[];
}

/**
 * Handles deterministic local mock streaming, tool-call simulation, and runtime directory cleanup.
 */
export class MockLlmRunner {
  private readonly mockTempDir: string;
  private readonly mockDelayMs: number;
  private readonly toolRegistry: ResumeToolRegistry;

  /**
   * Initializes the mock runner with the temporary directory path and inter-token delay.
   */
  constructor(
    mockTempDir: string,
    mockDelayMs: number,
    toolRegistry: ResumeToolRegistry = new ResumeToolRegistry()
  ) {
    this.mockTempDir = mockTempDir;
    this.mockDelayMs = mockDelayMs;
    this.toolRegistry = toolRegistry;
  }

  /**
   * Simulates token streaming and optional resume-tool emission using the local mock fallback runtime.
   */
  public async streamResponse(
    messages: ChatInputMessage[],
    onChunk: (chunk: string) => void,
    resumeContext?: ResumeContextPayload,
    callbacks?: StreamExecutionCallbacks
  ): Promise<string> {
    if (!fs.existsSync(this.mockTempDir)) {
      fs.mkdirSync(this.mockTempDir, { recursive: true });
    }

    const lastUserMessage = this.findLastUserMessage(messages);
    let query = 'Hello';
    if (lastUserMessage && lastUserMessage.content) {
      query = lastUserMessage.content;
    }

    const toolInvocations = this.buildMockToolInvocations(
      lastUserMessage,
      query,
      resumeContext
    );

    const responseText = this.composeMockResponse(query, toolInvocations, resumeContext);

    this.recordMockSession(messages, responseText);

    const words = responseText.split(' ');
    for (let i = 0; i < words.length; i++) {
      let chunk = words[i];
      if (i > 0) {
        chunk = ` ${words[i]}`;
      }
      onChunk(chunk);

      if (this.mockDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.mockDelayMs));
      }
    }

    if (callbacks && toolInvocations.length > 0) {
      this.toolRegistry.dispatchToolInvocations(toolInvocations, callbacks);
    }

    return responseText;
  }

  /**
   * Deletes the runtime temporary directory created by the local mock fallback.
   */
  public cleanup(): void {
    if (fs.existsSync(this.mockTempDir)) {
      fs.rmSync(this.mockTempDir, { recursive: true, force: true });
    }
  }

  /**
   * Finds the most recent user message object in the conversation.
   */
  private findLastUserMessage(messages: ChatInputMessage[]): ChatInputMessage | undefined {
    const reversedMessages = [...messages].reverse();
    return reversedMessages.find((message) => {
      return message.role === 'user';
    });
  }

  /**
   * Builds deterministic mock tool invocations when `resumeContext` is active.
   */
  private buildMockToolInvocations(
    lastUserMessage: ChatInputMessage | undefined,
    query: string,
    resumeContext?: ResumeContextPayload
  ): ParsedToolInvocation[] {
    if (!resumeContext) {
      return [];
    }

    const sections = this.extractSections(resumeContext);
    if (sections.length === 0) {
      return [];
    }

    const openGapTarget = this.findFirstOpenGap(sections);
    const hasAttachments = Boolean(
      lastUserMessage &&
        lastUserMessage.attachments &&
        lastUserMessage.attachments.length > 0
    );
    const lower = query.toLowerCase();
    const isInitialJobAnalysis =
      hasAttachments ||
      lower.includes('job posting') ||
      lower.includes('analyze') ||
      lower.includes('tailor') ||
      lower.includes('extracted job posting pdf');

    // If an open [GAP] already exists and the user is answering in chat, propose filling that gap.
    if (openGapTarget && !isInitialJobAnalysis && query.trim().length > 8) {
      return [
        {
          name: 'propose_resume_edit',
          args: {
            operation: 'fill_gap',
            targetSectionId: openGapTarget.sectionId,
            targetItemId: openGapTarget.itemId,
            targetBulletId: openGapTarget.bulletId,
            targetGapId: openGapTarget.gapId,
            originalText: openGapTarget.text,
            proposedText: this.composeGapFillBullet(query),
            rationale: 'Incorporates your confirmed experience to resolve the open resume gap.',
          },
        },
      ];
    }

    if (isInitialJobAnalysis) {
      const expSection = this.findSectionByCategory(sections, 'experience') || sections[0];
      const firstItem = expSection.items?.[0];
      const firstBullet = firstItem?.bullets?.[0];
      const skillsSection = this.findSectionByCategory(sections, 'skills') || expSection;

      const invocations: ParsedToolInvocation[] = [
        {
          name: 'emit_gap_summary',
          args: {
            company: resumeContext.company || 'Target Employer',
            roleTitle: resumeContext.roleTitle || 'Software Engineer',
            missingSkills: ['Docker / Containerization', 'CI/CD Pipelines'],
            transcribedJobText: this.extractJobSnippet(query, hasAttachments),
          },
        },
        {
          name: 'insert_gap_placeholder',
          args: {
            sectionId: skillsSection.id || 'sec-skills',
            itemId: skillsSection.items?.[0]?.id,
            requiredSkill: 'Docker / CI/CD',
            promptQuestion:
              'Have you configured Docker containers or automated CI/CD workflows in a course or project?',
          },
        },
      ];

      if (expSection.id && firstItem?.id && firstBullet?.id) {
        invocations.push({
          name: 'propose_resume_edit',
          args: {
            operation: 'replace_bullet',
            targetSectionId: expSection.id,
            targetItemId: firstItem.id,
            targetBulletId: firstBullet.id,
            originalText: firstBullet.text || '',
            proposedText:
              `${firstBullet.text || 'Engineered web services'} — aligned with production REST API and testing requirements.`,
            rationale: 'Emphasizes job-relevant API and testing terminology directly from your Master Resume.',
          },
        });
      }

      return invocations;
    }

    return [];
  }

  /**
   * Generates a deterministic mock assistant reply tailored to resume or general queries.
   */
  private composeMockResponse(
    query: string,
    invocations: ParsedToolInvocation[],
    resumeContext?: ResumeContextPayload
  ): string {
    if (resumeContext && invocations.length > 0) {
      const hasGapReport = invocations.some((inv) => inv.name === 'emit_gap_summary');
      if (hasGapReport) {
        return (
          '[Local Mock Fallback] I transcribed the job posting and compared it against your Master Resume.\n\n' +
          'Missing Skills Identified:\n' +
          '• Docker / Containerization\n' +
          '• CI/CD Pipelines\n\n' +
          'I inserted a [GAP] slot and proposed a tailored wording diff on your left-hand resume pane. ' +
          'Review and confirm the edit on the left, and reply here: Have you used Docker or CI/CD in any class or personal project?'
        );
      }

      return (
        '[Local Mock Fallback] Thanks for sharing that context! I have proposed a resume edit on the left pane ' +
        'to fill the open gap slot. Review the diff card on the left and click Accept (or Edit & Accept) to commit it.'
      );
    }

    const lower = query.toLowerCase();
    const isResumeTopic =
      lower.includes('resume') || lower.includes('job') || lower.includes('skill');

    if (isResumeTopic) {
      return (
        `[Local Mock Fallback] I received your inquiry about "${query.slice(0, 40)}...". ` +
        'As your job application assistant, I have analyzed your master resume against the target role. ' +
        'Identified strengths include solid software engineering fundamentals. ' +
        'Suggested improvements: Highlight quantifiable metrics (e.g. % performance increase) ' +
        'and ensure key technologies from the job posting are explicitly cited.'
      );
    }

    return (
      '[Local Mock Fallback] Hello! I am running via the local fallback runtime. ' +
      `Your message was: "${query}". All external AI provider failovers functioned properly, ` +
      'and this response is streaming from your local runtime sandbox.'
    );
  }

  /**
   * Extracts configured sections from the incoming `resumeContext.tailoredResume` snapshot.
   */
  private extractSections(resumeContext: ResumeContextPayload): SnapshotSection[] {
    const tailored = resumeContext.tailoredResume as { sections?: unknown };
    if (Array.isArray(tailored.sections)) {
      return tailored.sections as SnapshotSection[];
    }
    return [];
  }

  /**
   * Finds a section matching a given semantic category.
   */
  private findSectionByCategory(
    sections: SnapshotSection[],
    category: string
  ): SnapshotSection | undefined {
    return sections.find((section) => {
      return section.category === category;
    });
  }

  /**
   * Locates the first unfilled `[GAP]` bullet inside the tailored resume snapshot.
   */
  private findFirstOpenGap(sections: SnapshotSection[]): {
    sectionId: string;
    itemId: string;
    bulletId: string;
    gapId?: string;
    text: string;
  } | null {
    for (const section of sections) {
      if (!section.id || !Array.isArray(section.items)) {
        continue;
      }
      for (const item of section.items) {
        if (!item.id || !Array.isArray(item.bullets)) {
          continue;
        }
        for (const bullet of item.bullets) {
          if (bullet.id && bullet.isGapPlaceholder) {
            return {
              sectionId: section.id,
              itemId: item.id,
              bulletId: bullet.id,
              gapId: bullet.gapId,
              text: bullet.text || '',
            };
          }
        }
      }
    }
    return null;
  }

  /**
   * Shapes a user gap reply into a concise action-oriented bullet for mock mode.
   */
  private composeGapFillBullet(userReply: string): string {
    const trimmed = userReply.trim();
    const cleaned = trimmed.replace(/\s+/g, ' ');
    const clipped = cleaned.slice(0, 140);
    return `Applied practical experience: ${clipped}`;
  }

  /**
   * Extracts a concise job posting text snippet for mock `transcribedJobText`.
   */
  private extractJobSnippet(query: string, hasAttachments: boolean): string {
    const trimmed = query.trim();
    if (trimmed.length > 0) {
      return trimmed.slice(0, 800);
    }
    if (hasAttachments) {
      return 'Transcribed job posting attachment (Local Mock Fallback).';
    }
    return '';
  }

  /**
   * Appends a lightweight audit record of a mock-runtime exchange to `chat_session.jsonl`.
   */
  private recordMockSession(messages: ChatInputMessage[], response: string): void {
    try {
      const sessionFile = path.join(this.mockTempDir, 'chat_session.jsonl');
      const currentDate = new Date();
      const timestamp = currentDate.toISOString();
      const payload = JSON.stringify({
        timestamp,
        messagesCount: messages.length,
        responseSnippet: response.slice(0, 100),
      });
      const record = `${payload}\n`;
      fs.appendFileSync(sessionFile, record, 'utf-8');
    } catch {
      // Non-blocking in case of filesystem permissions
    }
  }
}
