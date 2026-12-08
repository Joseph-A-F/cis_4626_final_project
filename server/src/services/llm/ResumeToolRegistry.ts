/**
 * @file ResumeToolRegistry.ts
 * @description LangChain tool definitions and prompt/event translators for confirmable resume editing.
 *
 * Purpose:
 * Implements the Tool-Calling workflow from `spec/advanced-technique.md`, enabling any
 * tool-capable LLM in the failover chain to analyze job postings, insert `[GAP]` placeholders,
 * and propose confirmable resume diff suggestions without mutating the document silently.
 *
 * How it accomplishes this:
 * 1. Defines JSON-schema LangChain tools (`emit_gap_summary`, `insert_gap_placeholder`, `propose_resume_edit`).
 * 2. Builds a dynamic system prompt reflecting the user's live configured sections and bullet IDs.
 * 3. Translates completed tool-call invocations into typed `GapReportEvent` and `ResumeEditSuggestionEvent` objects.
 */

import { DynamicStructuredTool, tool } from '@langchain/core/tools';
import {
  GENERAL_CHAT_SYSTEM_PROMPT,
  PromptTemplateRenderer,
  RESUME_REVIEW_SYSTEM_PROMPT,
} from '../../prompts/index.js';
import {
  GapPlaceholderEvent,
  GapReportEvent,
  ResumeContextPayload,
  ResumeEditSuggestionEvent,
  ResumeSuggestionOperation,
  StreamExecutionCallbacks,
} from '../../types/llm.js';

/**
 * Raw tool invocation payload accumulated from LangChain streaming chunks.
 */
export interface ParsedToolInvocation {
  /** Optional provider tool call identifier used for `ToolMessage` correlation. */
  id?: string;
  /** Tool function name. */
  name: string;
  /** Parsed JSON arguments object. */
  args: Record<string, unknown>;
}

interface RawSectionShape {
  id?: unknown;
  heading?: unknown;
  category?: unknown;
  layout?: unknown;
  visible?: unknown;
  items?: unknown;
}

interface RawItemShape {
  id?: unknown;
  title?: unknown;
  subtitle?: unknown;
  dateRange?: unknown;
  bullets?: unknown;
}

interface RawBulletShape {
  id?: unknown;
  text?: unknown;
  isGapPlaceholder?: unknown;
  gapId?: unknown;
}

const VALID_OPERATIONS = new Set<ResumeSuggestionOperation>([
  'replace_bullet',
  'add_bullet',
  'fill_gap',
  'insert_gap',
  'update_summary',
  'add_section',
]);

/**
 * Manages LangChain resume-review tool schemas, dynamic prompt context, and SSE event dispatch.
 */
export class ResumeToolRegistry {
  private idCounter = 0;
  private readonly promptRenderer: PromptTemplateRenderer;

  /**
   * Initializes the tool registry with a prompt template renderer.
   */
  constructor(promptRenderer: PromptTemplateRenderer = new PromptTemplateRenderer()) {
    this.promptRenderer = promptRenderer;
  }

  /**
   * Builds the array of LangChain tools bound to upstream chat models during resume review.
   */
  public getTools(): DynamicStructuredTool[] {
    const emitGapSummaryTool = tool(
      async (input) => JSON.stringify(input),
      {
        name: 'emit_gap_summary',
        description:
          'Record the transcribed job posting company, role title, and concise list of required ' +
          'skills or experiences missing from the user Master Resume.',
        schema: {
          type: 'object',
          properties: {
            company: { type: 'string', description: 'Employer name extracted from job posting.' },
            roleTitle: { type: 'string', description: 'Target job title extracted from job posting.' },
            missingSkills: {
              type: 'array',
              items: { type: 'string' },
              description: 'List of missing required skills or qualifications.',
            },
            transcribedJobText: {
              type: 'string',
              description: 'Clean plain-text transcription of an uploaded job posting screenshot or PDF.',
            },
          },
          required: ['missingSkills'],
        },
      }
    );

    const insertGapTool = tool(
      async (input) => JSON.stringify(input),
      {
        name: 'insert_gap_placeholder',
        description:
          'Insert a visible [GAP] placeholder slot into a specific resume section where a ' +
          'job-required skill or experience is missing from the Master Resume.',
        schema: {
          type: 'object',
          properties: {
            sectionId: {
              type: 'string',
              description: 'Existing configured section ID from the tailored resume snapshot.',
            },
            itemId: {
              type: 'string',
              description: 'Optional item ID inside that section where the gap slot belongs.',
            },
            requiredSkill: {
              type: 'string',
              description: 'Short label of the missing skill or requirement (e.g., "Kubernetes").',
            },
            promptQuestion: {
              type: 'string',
              description: 'Follow-up question asking the user about relevant experience for this gap.',
            },
          },
          required: ['sectionId', 'requiredSkill', 'promptQuestion'],
        },
      }
    );

    const proposeEditTool = tool(
      async (input) => JSON.stringify(input),
      {
        name: 'propose_resume_edit',
        description:
          'Propose a confirmable edit suggestion on the left-hand resume pane. Never invent ' +
          'experience the user has not confirmed; use fill_gap after the user answers a gap question.',
        schema: {
          type: 'object',
          properties: {
            operation: {
              type: 'string',
              enum: [
                'replace_bullet',
                'add_bullet',
                'fill_gap',
                'update_summary',
                'add_section',
              ],
              description: 'The type of resume change to show as a confirmable diff card.',
            },
            targetSectionId: {
              type: 'string',
              description: 'Target section ID from the user tailored resume.',
            },
            targetSectionHeading: {
              type: 'string',
              description: 'Heading of the target section (required when operation is add_section).',
            },
            targetItemId: {
              type: 'string',
              description: 'Target item ID inside the section.',
            },
            targetBulletId: {
              type: 'string',
              description: 'Target bullet ID when replacing a bullet or filling a gap slot.',
            },
            targetGapId: {
              type: 'string',
              description: 'Linked gap ID if this edit resolves an open gap placeholder.',
            },
            originalText: {
              type: 'string',
              description: 'Current bullet text being replaced (empty string for new additions).',
            },
            proposedText: {
              type: 'string',
              description: 'Proposed tailored resume text awaiting user confirmation.',
            },
            rationale: {
              type: 'string',
              description: 'Short explanation of why this edit aligns with the job posting.',
            },
          },
          required: ['operation', 'targetSectionId', 'proposedText', 'rationale'],
        },
      }
    );

    return [emitGapSummaryTool, insertGapTool, proposeEditTool];
  }

  /**
   * Renders the user-authored system prompt template from `server/src/prompts/` with live workspace variables.
   * Returns `''` when the corresponding template is intentionally left blank.
   */
  public buildResumeSystemPrompt(resumeContext?: ResumeContextPayload): string {
    if (!resumeContext) {
      return this.promptRenderer.render(GENERAL_CHAT_SYSTEM_PROMPT);
    }

    const serializedSnapshot = this.formatResumeSnapshot(resumeContext);
    const sectionsText = this.formatResumeSections(resumeContext);

    let company = '';
    if (resumeContext.company) {
      company = resumeContext.company;
    }

    let roleTitle = '';
    if (resumeContext.roleTitle) {
      roleTitle = resumeContext.roleTitle;
    }

    let jobPostingText = '';
    if (resumeContext.jobPostingText) {
      jobPostingText = resumeContext.jobPostingText.slice(0, 4000);
    }

    return this.promptRenderer.render(RESUME_REVIEW_SYSTEM_PROMPT, {
      COMPANY: company,
      ROLE_TITLE: roleTitle,
      JOB_POSTING_TEXT: jobPostingText,
      RESUME_SECTIONS: sectionsText,
      WORKSPACE_CONTEXT: serializedSnapshot,
    });
  }

  /**
   * Translates completed LangChain tool calls into typed SSE callbacks (`onGapReport`, `onSuggestion`).
   */
  public dispatchToolInvocations(
    invocations: ParsedToolInvocation[],
    callbacks: StreamExecutionCallbacks
  ): void {
    const pendingGapEvents: GapPlaceholderEvent[] = [];
    let pendingSummary: GapReportEvent | null = null;

    for (const invocation of invocations) {
      if (invocation.name === 'emit_gap_summary') {
        pendingSummary = this.toGapReportEvent(invocation.args);
      } else if (invocation.name === 'insert_gap_placeholder') {
        const gapItem = this.toGapPlaceholderEvent(invocation.args);
        if (gapItem) {
          pendingGapEvents.push(gapItem);
        }
      } else if (invocation.name === 'propose_resume_edit') {
        const suggestion = this.toSuggestionEvent(invocation.args);
        if (suggestion && callbacks.onSuggestion) {
          callbacks.onSuggestion(suggestion);
        }
      }
    }

    if (pendingSummary || pendingGapEvents.length > 0) {
      const mergedReport: GapReportEvent = {
        company: pendingSummary?.company,
        roleTitle: pendingSummary?.roleTitle,
        missingSkills: pendingSummary?.missingSkills || [],
        gaps: pendingGapEvents,
        transcribedJobText: pendingSummary?.transcribedJobText,
      };
      if (callbacks.onGapReport) {
        callbacks.onGapReport(mergedReport);
      }
    }
  }

  /**
   * Formats only the configured resume sections, items, bullets, and gap markers.
   */
  private formatResumeSections(context: ResumeContextPayload): string {
    const lines: string[] = [];
    const tailored = context.tailoredResume as {
      sections?: unknown;
    };

    if (Array.isArray(tailored.sections)) {
      for (const rawSection of tailored.sections) {
        const section = rawSection as RawSectionShape;
        const secId = this.readString(section.id, 'unknown');
        const heading = this.readString(section.heading, 'Untitled');
        const category = this.readString(section.category, 'custom');
        const visible = Boolean(section.visible);
        lines.push(`- Section [id="${secId}", heading="${heading}", category="${category}", visible=${visible}]`);

        if (Array.isArray(section.items)) {
          for (const rawItem of section.items) {
            const item = rawItem as RawItemShape;
            const itemId = this.readString(item.id, 'unknown');
            const title = this.readString(item.title, '');
            lines.push(`  * Item [id="${itemId}", title="${title}"]`);
            if (Array.isArray(item.bullets)) {
              for (const rawBullet of item.bullets) {
                const bullet = rawBullet as RawBulletShape;
                const bulletId = this.readString(bullet.id, 'unknown');
                const bulletText = this.readString(bullet.text, '');
                let gapTag = '';
                if (bullet.isGapPlaceholder) {
                  const gapId = this.readString(bullet.gapId, '');
                  gapTag = ` (GAP gapId="${gapId}")`;
                }
                lines.push(`    - Bullet [id="${bulletId}"${gapTag}]: ${bulletText}`);
              }
            }
          }
        }
      }
    }

    return lines.join('\n');
  }

  /**
   * Formats the live tailored resume sections, items, bullets, and job posting text for the system prompt.
   */
  private formatResumeSnapshot(context: ResumeContextPayload): string {
    const lines: string[] = [];

    if (context.company || context.roleTitle) {
      lines.push(`Target Role: ${context.company || 'Unknown'} — ${context.roleTitle || 'Unknown'}`);
    }

    if (context.jobPostingText && context.jobPostingText.trim()) {
      const clippedJob = context.jobPostingText.slice(0, 4000);
      lines.push(`Saved Job Posting Text:\n${clippedJob}`);
    }

    lines.push('Configured Tailored Resume Sections (use these exact IDs in tool calls):');
    const formattedSections = this.formatResumeSections(context);
    if (formattedSections) {
      lines.push(formattedSections);
    }

    return lines.join('\n');
  }

  /**
   * Maps `emit_gap_summary` tool args into a `GapReportEvent`.
   */
  private toGapReportEvent(args: Record<string, unknown>): GapReportEvent {
    const missingSkills: string[] = [];
    if (Array.isArray(args.missingSkills)) {
      for (const skill of args.missingSkills) {
        if (typeof skill === 'string' && skill.trim()) {
          missingSkills.push(skill.trim());
        }
      }
    }

    return {
      company: this.readOptionalString(args.company),
      roleTitle: this.readOptionalString(args.roleTitle),
      missingSkills,
      gaps: [],
      transcribedJobText: this.readOptionalString(args.transcribedJobText),
    };
  }

  /**
   * Maps `insert_gap_placeholder` tool args into a `GapPlaceholderEvent`.
   */
  private toGapPlaceholderEvent(args: Record<string, unknown>): GapPlaceholderEvent | null {
    const sectionId = this.readOptionalString(args.sectionId);
    const requiredSkill = this.readOptionalString(args.requiredSkill);
    const promptQuestion = this.readOptionalString(args.promptQuestion);

    if (!sectionId || !requiredSkill || !promptQuestion) {
      return null;
    }

    return {
      id: this.createId('gap'),
      sectionId,
      requiredSkill,
      promptQuestion,
      status: 'open',
    };
  }

  /**
   * Maps `propose_resume_edit` tool args into a `ResumeEditSuggestionEvent`.
   */
  private toSuggestionEvent(args: Record<string, unknown>): ResumeEditSuggestionEvent | null {
    const rawOp = this.readOptionalString(args.operation);
    let operation: ResumeSuggestionOperation = 'add_bullet';
    if (rawOp && VALID_OPERATIONS.has(rawOp as ResumeSuggestionOperation)) {
      operation = rawOp as ResumeSuggestionOperation;
    }

    const targetSectionId = this.readString(args.targetSectionId, 'sec-experience');
    const proposedText = this.readOptionalString(args.proposedText);
    if (!proposedText) {
      return null;
    }

    const currentDate = new Date();
    const createdAt = currentDate.toISOString();

    return {
      id: this.createId('sug'),
      operation,
      targetSectionId,
      targetSectionHeading: this.readOptionalString(args.targetSectionHeading),
      targetItemId: this.readOptionalString(args.targetItemId),
      targetBulletId: this.readOptionalString(args.targetBulletId),
      targetGapId: this.readOptionalString(args.targetGapId),
      originalText: this.readString(args.originalText, ''),
      proposedText,
      rationale: this.readString(args.rationale, 'Suggested by AI resume assistant.'),
      status: 'pending',
      createdAt,
    };
  }

  /**
   * Generates a unique backend identifier for tool-generated gaps and suggestions.
   */
  private createId(prefix: string): string {
    this.idCounter += 1;
    const nowMs = Date.now();
    const ts = nowMs.toString(36);
    return `${prefix}-${ts}-${this.idCounter}`;
  }

  /**
   * Safely reads a string property with a fallback value.
   */
  private readString(value: unknown, fallback: string): string {
    if (typeof value === 'string') {
      return value;
    }
    return fallback;
  }

  /**
   * Safely reads an optional non-empty trimmed string property.
   */
  private readOptionalString(value: unknown): string | undefined {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    return undefined;
  }
}
