/**
 * @file EvaluationLogService.ts
 * @description Persists structured plain `.json` evaluation logs organized by server start date, sessionId, and personaId.
 *
 * Purpose:
 * Implements the evaluation logging specification in `spec/05_evaluation.md`:
 * - Plain `.json` files (not JSONL)
 * - Folder hierarchy separated by `<serverStartDate>/<sessionId>/<personaId>/log.json`
 * - Captures session identifiers, inputs, token usage, context snapshot, model routing, and
 *   raw LLM outputs (including status and error).
 *
 * How it accomplishes this:
 * 1. Captures `serverStartDate` (`YYYY-MM-DD`) and `serverStartedAt` when instantiated at server startup.
 * 2. Resolves sanitized folder paths `<logDir>/<serverStartDate>/<sessionId>/<personaId>/log.json`.
 * 3. Reads, appends, and pretty-prints `EvaluationSessionJsonFile` documents safely.
 */

import fs from 'fs';
import path from 'path';
import { BaseService } from '../BaseService.js';
import { ConfigService } from '../../core/ConfigService.js';
import {
  EvaluationLlmTurnLog,
  EvaluationLogRecord,
  EvaluationSessionJsonFile,
  EvaluationUserInteractionInput,
  EvaluationUserInteractionLog,
  LoggedAttachmentSummary,
  LoggedContextSnapshot,
} from '../../types/evaluation.js';
import { ChatInputMessage, ResumeContextPayload } from '../../types/llm.js';

const EVALUATION_JSON_FILENAME = 'log.json';
const DEFAULT_SESSION_ID = 'default-session';

/**
 * Sanitizes a path segment so session or persona IDs cannot escape the log directory.
 */
function sanitizeFolderSegment(raw: string | undefined, fallback: string): string {
  if (!raw || !raw.trim()) {
    return fallback;
  }
  const trimmed = raw.trim();
  const cleaned = trimmed.replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return fallback;
  }
  return cleaned;
}

/**
 * Service managing structured plain `.json` evaluation logs separated by date, sessionId, and personaId.
 */
export class EvaluationLogService extends BaseService {
  private readonly logDir: string;
  private readonly serverStartedAt: string;
  private readonly serverStartDate: string;
  private traceCounter = 0;

  /**
   * Initializes the logger with the configured root log folder and captures the server start date.
   */
  constructor(config: ConfigService = ConfigService.getInstance(), customLogDir?: string) {
    super();
    if (customLogDir) {
      this.logDir = customLogDir;
    } else {
      this.logDir = config.evalLogDir;
    }

    const startDate = new Date();
    this.serverStartedAt = startDate.toISOString();
    this.serverStartDate = this.serverStartedAt.slice(0, 10);
  }

  /**
   * Returns the server startup date key (`YYYY-MM-DD`) used as the top-level log subfolder.
   */
  public getServerStartDate(): string {
    return this.serverStartDate;
  }

  /**
   * Returns the root evaluation log directory path.
   */
  public getLogRootDir(): string {
    return this.logDir;
  }

  /**
   * Resolves the plain `.json` log file path for a specific `(sessionId, personaId)` pair.
   */
  public getSessionLogFilePath(sessionId?: string, personaId?: string): string {
    const safeSession = sanitizeFolderSegment(sessionId, DEFAULT_SESSION_ID);
    const safePersona = sanitizeFolderSegment(personaId, 'user');
    return path.join(
      this.logDir,
      this.serverStartDate,
      safeSession,
      safePersona,
      EVALUATION_JSON_FILENAME
    );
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
   * Appends a complete LLM turn trace record to the matching plain `.json` session log file.
   */
  public logLlmTurn(record: EvaluationLlmTurnLog): void {
    this.appendRecord(
      record,
      record.sessionIdentifiers.sessionId,
      record.sessionIdentifiers.personaId
    );
  }

  /**
   * Appends a client UI interaction record to the matching plain `.json` session log file.
   */
  public logUserInteraction(input: EvaluationUserInteractionInput): EvaluationUserInteractionLog {
    const currentDate = new Date();
    const sessionId = sanitizeFolderSegment(input.sessionId, DEFAULT_SESSION_ID);

    let resolvedPersona = 'user';
    if (input.profileMode === 'persona' && input.personaId) {
      resolvedPersona = sanitizeFolderSegment(input.personaId, 'persona');
    } else if (input.personaId) {
      resolvedPersona = sanitizeFolderSegment(input.personaId, 'user');
    }

    const record: EvaluationUserInteractionLog = {
      recordType: 'user_interaction',
      sessionIdentifiers: {
        traceId: this.createTraceId('ui'),
        timestamp: currentDate.toISOString(),
        serverStartDate: this.serverStartDate,
        sessionId,
        profileMode: input.profileMode,
        personaId: resolvedPersona,
        applicationId: input.applicationId,
      },
      interaction: {
        action: input.action,
        targetId: input.targetId,
        detail: input.detail,
        metadata: input.metadata,
      },
    };

    this.appendRecord(record, sessionId, resolvedPersona);
    return record;
  }

  /**
   * Reads up to `limit` most recent evaluation log entries across all `.json` files in `logDir`.
   */
  public readRecentLogs(limit: number = 50): EvaluationLogRecord[] {
    if (!fs.existsSync(this.logDir)) {
      return [];
    }

    const jsonFiles = this.collectJsonFiles(this.logDir);
    const allEntries: EvaluationLogRecord[] = [];

    for (const filePath of jsonFiles) {
      try {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<EvaluationSessionJsonFile>;
        if (parsed && Array.isArray(parsed.entries)) {
          for (const entry of parsed.entries) {
            allEntries.push(entry);
          }
        }
      } catch {
        // Skip malformed files without breaking log retrieval.
      }
    }

    allEntries.sort((a, b) => {
      return a.sessionIdentifiers.timestamp.localeCompare(b.sessionIdentifiers.timestamp);
    });

    if (allEntries.length <= limit) {
      return allEntries;
    }

    return allEntries.slice(allEntries.length - limit);
  }

  /**
   * Appends `record` into the plain `.json` file for `<serverStartDate>/<sessionId>/<personaId>/log.json`.
   */
  private appendRecord(
    record: EvaluationLogRecord,
    sessionId: string,
    personaId: string
  ): void {
    try {
      const safeSession = sanitizeFolderSegment(sessionId, DEFAULT_SESSION_ID);
      const safePersona = sanitizeFolderSegment(personaId, 'user');
      const targetFile = this.getSessionLogFilePath(safeSession, safePersona);
      const targetDir = path.dirname(targetFile);

      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      let doc: EvaluationSessionJsonFile = {
        serverStartDate: this.serverStartDate,
        serverStartedAt: this.serverStartedAt,
        sessionId: safeSession,
        personaId: safePersona,
        entries: [],
      };

      if (fs.existsSync(targetFile)) {
        try {
          const existingRaw = fs.readFileSync(targetFile, 'utf-8');
          const existingParsed = JSON.parse(existingRaw) as Partial<EvaluationSessionJsonFile>;
          if (existingParsed && Array.isArray(existingParsed.entries)) {
            doc = {
              serverStartDate: existingParsed.serverStartDate || this.serverStartDate,
              serverStartedAt: existingParsed.serverStartedAt || this.serverStartedAt,
              sessionId: existingParsed.sessionId || safeSession,
              personaId: existingParsed.personaId || safePersona,
              entries: existingParsed.entries,
            };
          }
        } catch {
          // If an existing file is corrupted, reinitialize clean JSON entries.
        }
      }

      doc.entries.push(record);
      const formatted = JSON.stringify(doc, null, 2);
      fs.writeFileSync(targetFile, `${formatted}\n`, 'utf-8');
    } catch (err: unknown) {
      console.warn('[EvaluationLogService] Failed to write evaluation JSON log:', err);
    }
  }

  /**
   * Recursively collects all `.json` files under `rootDir`.
   */
  private collectJsonFiles(rootDir: string): string[] {
    const collected: string[] = [];
    const entries = fs.readdirSync(rootDir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(rootDir, entry.name);
      if (entry.isDirectory()) {
        const nested = this.collectJsonFiles(fullPath);
        for (const item of nested) {
          collected.push(item);
        }
      } else if (entry.isFile() && entry.name.endsWith('.json')) {
        collected.push(fullPath);
      }
    }

    return collected;
  }
}
