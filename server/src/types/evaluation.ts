/**
 * @file evaluation.ts
 * @description Shared TypeScript interfaces for server-owned evaluation persona presets and JSON interaction logs.
 *
 * Purpose:
 * Defines strongly typed contracts for `EvaluationPersonaPresets`, `EvaluationLogService`, and
 * `EvaluationController` so persona presets and structured evaluation traces stay aligned with
 * `spec/01a_user-persona.md` and `spec/05_evaluation.md`.
 *
 * How it accomplishes this:
 * Exports data structures mirroring client `ResumeDocument` shapes alongside structured log records
 * capturing session identifiers, prompt inputs, context snapshots, model routing, and raw LLM outputs.
 */

import {
  CanonicalProviderId,
  EvaluationSessionMetadata,
  FailoverEvent,
  GapReportEvent,
  ProviderMetadata,
  RawToolCallRecord,
  ResumeEditSuggestionEvent,
  TokenUsageSummary,
} from './llm.js';

export type { EvaluationSessionMetadata, RawToolCallRecord as LoggedToolInvocation };

/**
 * Contact header inside a server-defined evaluation `ResumeDocument` preset.
 */
export interface EvaluationResumeContact {
  /** Candidate full name. */
  fullName: string;
  /** Primary contact email address. */
  email: string;
  /** Optional phone number. */
  phone?: string;
  /** Optional city/state or remote location. */
  location?: string;
  /** Portfolio, GitHub, or LinkedIn URLs. */
  links: string[];
}

/**
 * Individual bullet point inside an evaluation `ResumeDocument` preset.
 */
export interface EvaluationResumeBullet {
  /** Unique bullet identifier referenced by AI tool calls. */
  id: string;
  /** Visible bullet or prose text. */
  text: string;
  /** True when this bullet is an unfilled gap placeholder. */
  isGapPlaceholder: boolean;
}

/**
 * Single entry inside an evaluation resume section.
 */
export interface EvaluationResumeItem {
  /** Unique item identifier. */
  id: string;
  /** Primary entry title (role, project, degree, or skill group). */
  title: string;
  /** Optional secondary line (company, stack, or school). */
  subtitle?: string;
  /** Optional date range text. */
  dateRange?: string;
  /** Ordered list of bullets inside this entry. */
  bullets: EvaluationResumeBullet[];
}

/**
 * Configurable resume section inside an evaluation `ResumeDocument` preset.
 */
export interface EvaluationResumeSection {
  /** Unique section identifier referenced by AI tool calls. */
  id: string;
  /** Semantic category hint (`summary`, `experience`, `projects`, `skills`, `education`, `certifications`, `custom`). */
  category: 'summary' | 'experience' | 'projects' | 'skills' | 'education' | 'certifications' | 'custom';
  /** Display heading for the section. */
  heading: string;
  /** Visual rendering layout mode. */
  layout: 'prose' | 'entries' | 'skill_groups';
  /** Whether the section is visible in the resume preview and PDF print view. */
  visible: boolean;
  /** Whether the section is user-defined beyond standard starter sections. */
  isCustom: boolean;
  /** Ordered entries inside the section. */
  items: EvaluationResumeItem[];
}

/**
 * Complete `ResumeDocument` preset owned by the server evaluation module.
 */
export interface EvaluationResumeDocument {
  /** Document identifier (`master-resume`). */
  id: string;
  /** Document title label. */
  title: string;
  /** Candidate contact header details. */
  contact: EvaluationResumeContact;
  /** Ordered array of resume sections. */
  sections: EvaluationResumeSection[];
  /** Initial open/resolved gap placeholders (starts empty for presets). */
  gaps: [];
  /** ISO-8601 timestamp of preset creation. */
  updatedAt: string;
}

/**
 * Complete evaluation persona preset pairing a Master Resume with a target job posting and review prompt.
 */
export interface EvaluationPersonaPreset {
  /** Stable persona identifier used in selector state and evaluation logs. */
  id: string;
  /** Human-readable persona display name shown in the account selector. */
  label: string;
  /** Short badge label (e.g., `"Persona 1"`). */
  shortTag: string;
  /** Concise summary of the persona's background and what scenario it tests. */
  summary: string;
  /** Target employer name for the persona's sample job application. */
  targetCompany: string;
  /** Target role title for the persona's sample job application. */
  targetRoleTitle: string;
  /** Target job posting text containing intentional skill or terminology gaps. */
  jobDescriptionText: string;
  /** Initial resume-review prompt automatically sent when switching to this persona. */
  initialReviewPrompt: string;
  /** Server-defined Master Resume preset for this persona. */
  masterResume: EvaluationResumeDocument;
}

/**
 * Attachment metadata captured in evaluation logs without large raw base64 payloads.
 */
export interface LoggedAttachmentSummary {
  /** Attachment type (`pdf` or `image`). */
  kind: 'pdf' | 'image';
  /** Uploaded file name. */
  fileName: string;
  /** Validated MIME type. */
  mimeType: string;
  /** Character count of extracted PDF text when available. */
  extractedTextChars: number;
}

/**
 * Snapshot of the live workspace context sent into LangChain for a logged turn.
 */
export interface LoggedContextSnapshot {
  /** Active prompt template mode (`resume_review` or `general_chat`). */
  promptMode: 'resume_review' | 'general_chat';
  /** Target employer name if present. */
  company?: string;
  /** Target role title if present. */
  roleTitle?: string;
  /** Number of configured tailored resume sections serialized into context. */
  sectionCount: number;
  /** Number of bullet points across all tailored resume sections. */
  bulletCount: number;
  /** Number of open `[GAP]` placeholders in the tailored resume. */
  openGapCount: number;
  /** Character length of saved job posting text in context. */
  jobPostingChars: number;
}

/**
 * Structured JSON log record written after each LLM chat turn.
 */
export interface EvaluationLlmTurnLog {
  /** Record type discriminator. */
  recordType: 'llm_turn';
  /** Session and request identifiers correlating turns, sessions, and personas. */
  sessionIdentifiers: {
    /** Unique trace ID for this turn. */
    traceId: string;
    /** ISO-8601 timestamp when the turn completed or failed. */
    timestamp: string;
    /** Server startup date folder key (`YYYY-MM-DD`). */
    serverStartDate: string;
    /** Session identifier grouping related turns. */
    sessionId: string;
    /** Active profile mode (`user` or `persona`). */
    profileMode: 'user' | 'persona';
    /** Persona identifier (`'user'` for personal profile, or persona ID). */
    personaId: string;
    /** Active job application ID when provided. */
    applicationId?: string;
    /** Turn index within the active conversation. */
    turnIndex: number;
  };
  /** Prompt inputs sent to the LLM pipeline. */
  inputs: {
    /** Exact rendered system prompt after placeholder substitution. */
    renderedSystemPrompt: string;
    /** Latest user prompt text. */
    userMessage: string;
    /** Number of conversation turns sent in `messages`. */
    historyMessageCount: number;
    /** Attachment metadata summaries without raw base64 bytes. */
    attachments: LoggedAttachmentSummary[];
  };
  /** Token spend recorded for this LLM turn. */
  tokenUsage?: TokenUsageSummary;
  /** Snapshot of the live resume and workspace context attached to this turn. */
  contextSnapshot: LoggedContextSnapshot;
  /** Model priority-chain routing and timing telemetry. */
  modelRouting: {
    /** Ordered `<provider>:<model>` entries attempted during this turn. */
    attemptedModels: string[];
    /** Final model metadata that produced the response, when successful. */
    finalProvider?: ProviderMetadata;
    /** Failover events encountered before reaching `finalProvider`. */
    failoverHistory: FailoverEvent[];
    /** Total request execution duration in milliseconds. */
    latencyMs: number;
    /** Milliseconds until the first text chunk arrived, when applicable. */
    firstTokenMs?: number;
  };
  /** Raw conversational and structured tool outputs from the LLM including status and error. */
  rawOutputs: {
    /** Complete streamed assistant text reply. */
    assistantText: string;
    /** Raw tool-call invocations parsed from the stream or mock runtime. */
    toolCalls: RawToolCallRecord[];
    /** Emitted gap report payload when present. */
    gapReport?: GapReportEvent;
    /** Emitted confirmable edit suggestions. */
    suggestions: ResumeEditSuggestionEvent[];
    /** Completion outcome (`completed`, `aborted`, or `error`). */
    status: 'completed' | 'aborted' | 'error';
    /** Error message if the turn failed or was aborted. */
    error?: string;
  };
}

/**
 * Payload accepted by `POST /api/evaluation/interaction` for logging client UI actions.
 */
export interface EvaluationUserInteractionInput {
  /** Active profile mode (`user` or `persona`). */
  profileMode: 'user' | 'persona';
  /** Client session identifier grouping related interactions. */
  sessionId?: string;
  /** Persona identifier when in persona mode. */
  personaId?: string;
  /** Active job application ID if applicable. */
  applicationId?: string;
  /** Interaction action name (e.g., `persona_switched`, `suggestion_accepted`, `marked_applied`). */
  action: string;
  /** Optional target entity identifier (e.g., suggestion ID or persona ID). */
  targetId?: string;
  /** Optional human-readable summary of the interaction. */
  detail?: string;
  /** Optional structured metadata associated with the interaction. */
  metadata?: Record<string, unknown>;
}

/**
 * Structured JSON log record written for client UI interactions.
 */
export interface EvaluationUserInteractionLog {
  /** Record type discriminator. */
  recordType: 'user_interaction';
  /** Session identifiers for the interaction. */
  sessionIdentifiers: {
    /** Unique trace ID for this UI event. */
    traceId: string;
    /** ISO-8601 timestamp when the event was recorded. */
    timestamp: string;
    /** Server startup date folder key (`YYYY-MM-DD`). */
    serverStartDate: string;
    /** Session identifier grouping related interactions. */
    sessionId: string;
    /** Active profile mode (`user` or `persona`). */
    profileMode: 'user' | 'persona';
    /** Persona identifier (`'user'` for personal profile, or persona ID). */
    personaId: string;
    /** Active job application ID if applicable. */
    applicationId?: string;
  };
  /** Recorded UI interaction details. */
  interaction: {
    /** Action name. */
    action: string;
    /** Optional target ID. */
    targetId?: string;
    /** Optional description. */
    detail?: string;
    /** Optional metadata object. */
    metadata?: Record<string, unknown>;
  };
}

/**
 * Union of all structured JSON log entries written by `EvaluationLogService`.
 */
export type EvaluationLogRecord = EvaluationLlmTurnLog | EvaluationUserInteractionLog;

/**
 * Plain `.json` file structure stored per `<serverStartDate>/<sessionId>/<personaId>/log.json`.
 */
export interface EvaluationSessionJsonFile {
  /** Date of server start (`YYYY-MM-DD`). */
  serverStartDate: string;
  /** Exact ISO-8601 timestamp when the server instance started. */
  serverStartedAt: string;
  /** Session identifier for this log file. */
  sessionId: string;
  /** Persona identifier (`'user'` or persona ID). */
  personaId: string;
  /** Chronological array of logged LLM turns and user interactions. */
  entries: EvaluationLogRecord[];
}

/**
 * Helper provider ID type re-export for convenience in evaluation modules.
 */
export type EvaluationProviderId = CanonicalProviderId;
