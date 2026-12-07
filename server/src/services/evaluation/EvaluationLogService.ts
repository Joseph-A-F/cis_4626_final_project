/**
 * @file EvaluationLogService.ts
 * @description Persists structured JSON evaluation logs for user/persona LLM turns and UI interactions.
 *
 * Purpose:
 * Implements the evaluation logging requirement from `spec/05_evaluation.md` so every user prompt,
 * persona auto-review prompt, context snapshot, model routing path, raw LLM output, and UI action
 * is written to disk in a dedicated log folder for empirical analysis and report generation.
 *
 * How it accomplishes this:
 * 1. Appends valid JSON lines to `<evalLogDir>/evaluation_interactions.jsonl`.
 * 2. Strips large base64 attachment payloads while retaining file names, MIME types, and extracted character counts.
 * 3. Provides `buildContextSnapshot()` and `readRecentLogs()` helpers for `ChatService` and `EvaluationController`.
 */

import fs from 'fs';
import path from 'path';
import { BaseService } from '../BaseService.js';
import { ConfigService } from '../../core/ConfigService.js';
import {
  EvaluationLlmTurnLog,
  EvaluationLogRecord,
  EvaluationUserInteractionInput,
  EvaluationUserInteractionLog,
  LoggedAttachmentSummary,
  LoggedContextSnapshot,
} from '../../types/evaluation.js';
import { ChatInputMessage, ResumeContextPayload } from '../../types/llm.js';

const EVALUATION_LOG_FILENAME = 'evaluation_interactions.jsonl';

/**
 * Service managing structured JSONL evaluation logging inside the server log directory.
 */
export class EvaluationLogService extends BaseService {
  private readonly logDir: string;
  private readonly logFilePath: string;
  private traceCounter = 0;

  /**
   * Initializes the logger with the configured log folder path.
   */
  constructor(config: ConfigService = ConfigService.getInstance(), customLogDir?: string) {
    super();
    if (customLogDir) {
      this.logDir = customLogDir;
    } else {
      this.logDir = config.evalLogDir;
    }
    this.logFilePath = path.join(this.logDir, EVALUATION_LOG_FILENAME);
  }

  /**
   * Returns the absolute file path where evaluation JSON records are appended.
   */
  public getLogFilePath(): string {
    return this.logFilePath;
  }

  /**
   * Generates a unique trace identifier for a logged LLM turn or UI interaction.
   */
  public createTraceId(prefix: string = 'eval'): string {
    this.traceCounter += 1;
    const nowMs = Date.now();
    const timestamp = nowMs.toString(36);
    return `${prefix}-${timestamp}-${this.traceCounter}`;
  }

  /**
   * Summarizes message attachments without persisting raw base64 binary payloads.
   */
  public summarizeAttachments(messages: ChatInputMessage[]): LoggedAttachmentSummary[] {
    const summaries: LoggedAttachmentSummary[] = [];

    for (const msg of messages) {
      if (!msg.attachments || msg.attachments.length === 0) {
        continue;
      }

      for (const att of msg.attachments) {
        let extractedTextChars = 0;
        if (att.extractedText) {
          extractedTextChars = att.extractedText.length;
        }
        summaries.push({
          kind: att.kind,
          fileName: att.fileName,
          mimeType: att.mimeType,
          extractedTextChars,
        });
      }
    }

    return summaries;
  }

  /**
   * Builds a compact context snapshot describing the workspace state sent into LangChain.
   */
  public buildContextSnapshot(resumeContext?: ResumeContextPayload): LoggedContextSnapshot {
    if (!resumeContext) {
      return {
        promptMode: 'general_chat',
        sectionCount: 0,
        bulletCount: 0,
        openGapCount: 0,
        jobPostingChars: 0,
      };
    }

    const tailored = resumeContext.tailoredResume as {
      sections?: unknown;
      gaps?: unknown;
    };

    let sectionCount = 0;
    let bulletCount = 0;

    if (Array.isArray(tailored.sections)) {
      sectionCount = tailored.sections.length;
      for (const rawSection of tailored.sections) {
        const section = rawSection as { items?: unknown };
        if (Array.isArray(section.items)) {
          for (const rawItem of section.items) {
            const item = rawItem as { bullets?: unknown };
            if (Array.isArray(item.bullets)) {
              bulletCount += item.bullets.length;
            }
          }
        }
      }
    }

    let openGapCount = 0;
    if (Array.isArray(tailored.gaps)) {
      openGapCount = tailored.gaps.filter((rawGap) => {
        const gap = rawGap as { status?: unknown };
        return gap.status === 'open';
      }).length;
    }

    let jobPostingChars = 0;
    if (resumeContext.jobPostingText) {
      jobPostingChars = resumeContext.jobPostingText.length;
    }

    return {
      promptMode: 'resume_review',
      company: resumeContext.company,
      roleTitle: resumeContext.roleTitle,
      sectionCount,
      bulletCount,
      openGapCount,
      jobPostingChars,
    };
  }

  /**
   * Appends a complete LLM turn trace record to the JSONL log file.
   */
  public logLlmTurn(record: EvaluationLlmTurnLog): void {
    this.appendRecord(record);
  }

  /**
   * Appends a client UI interaction record (e.g., persona switch, accept/reject diff) to the log file.
   */
  public logUserInteraction(input: EvaluationUserInteractionInput): EvaluationUserInteractionLog {
    const currentDate = new Date();
    const record: EvaluationUserInteractionLog = {
      recordType: 'user_interaction',
      sessionIdentifiers: {
        traceId: this.createTraceId('ui'),
        timestamp: currentDate.toISOString(),
        profileMode: input.profileMode,
        personaId: input.personaId,
        applicationId: input.applicationId,
      },
      interaction: {
        action: input.action,
        targetId: input.targetId,
        detail: input.detail,
        metadata: input.metadata,
      },
    };

    this.appendRecord(record);
    return record;
  }

  /**
   * Reads up to `limit` most recent evaluation log entries from disk.
   */
  public readRecentLogs(limit: number = 50): EvaluationLogRecord[] {
    if (!fs.existsSync(this.logFilePath)) {
      return [];
    }

    try {
      const rawContent = fs.readFileSync(this.logFilePath, 'utf-8');
      const lines = rawContent.split('\n');
      const parsed: EvaluationLogRecord[] = [];

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
          continue;
        }
        try {
          parsed.push(JSON.parse(trimmed) as EvaluationLogRecord);
        } catch {
          // Skip malformed lines without breaking log retrieval.
        }
      }

      if (parsed.length <= limit) {
        return parsed;
      }

      return parsed.slice(parsed.length - limit);
    } catch (err: unknown) {
      console.warn('[EvaluationLogService] Failed to read evaluation logs:', err);
      return [];
    }
  }

  /**
   * Ensures the log directory exists and appends a single serialized JSON line safely.
   */
  private appendRecord(record: EvaluationLogRecord): void {
    try {
      if (!fs.existsSync(this.logDir)) {
        fs.mkdirSync(this.logDir, { recursive: true });
      }
      const line = JSON.stringify(record);
      fs.appendFileSync(this.logFilePath, `${line}\n`, 'utf-8');
    } catch (err: unknown) {
      console.warn('[EvaluationLogService] Failed to append evaluation log record:', err);
    }
  }
}
