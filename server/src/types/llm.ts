/**
 * @file llm.ts
 * @description Shared TypeScript interfaces and type aliases for the backend LLM orchestration tier.
 *
 * Purpose:
 * Centralizes all data transfer objects, multimodal attachments, resume-tool event payloads,
 * configuration diagnostics, streaming callbacks, and provider-chain contracts used across
 * `LlmService` and its supporting helper modules.
 *
 * How it accomplishes this:
 * Defines immutable structural contracts for chat turns, job-posting attachments, resume context,
 * confirmable edit suggestions, gap reports, provider metadata, failover events, and stream callbacks.
 */

import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ConfigService } from '../core/ConfigService.js';

/**
 * Job posting file attachment sent alongside a chat message (PDF or screenshot image).
 */
export interface ChatAttachment {
  /** Attachment category determining whether text extraction or multimodal image encoding runs. */
  kind: 'pdf' | 'image';
  /** Original uploaded file name. */
  fileName: string;
  /** Validated MIME type (e.g., `application/pdf`, `image/png`). */
  mimeType: string;
  /** Base64-encoded file payload (without data URL prefix). */
  base64Data: string;
  /** Plain text extracted server-side from PDF documents when available. */
  extractedText?: string;
}

/**
 * Represents a single chat turn sent to an LLM provider, with optional job-posting attachments.
 */
export interface ChatInputMessage {
  /** Author role in the conversation. */
  role: 'user' | 'assistant' | 'system';
  /** Text message content. */
  content: string;
  /** Optional PDF or screenshot attachments for job posting transcription. */
  attachments?: ChatAttachment[];
}

/**
 * Lightweight resume and job context payload passed from the client workspace per stream request.
 */
export interface ResumeContextPayload {
  /** Current Master Resume JSON snapshot. */
  masterResume: Record<string, unknown>;
  /** Current tailored resume JSON snapshot including user-configured section IDs and bullets. */
  tailoredResume: Record<string, unknown>;
  /** Transcribed or pasted job description text if already captured. */
  jobPostingText?: string;
  /** Target employer name. */
  company?: string;
  /** Target role title. */
  roleTitle?: string;
}

/**
 * Supported edit operations that an AI suggestion event can propose for the left-hand resume pane.
 */
export type ResumeSuggestionOperation =
  | 'replace_bullet'
  | 'add_bullet'
  | 'fill_gap'
  | 'insert_gap'
  | 'update_summary'
  | 'add_section';

/**
 * Structured AI-proposed resume modification emitted over SSE for user confirmation.
 */
export interface ResumeEditSuggestionEvent {
  /** Unique suggestion identifier. */
  id: string;
  /** Edit operation type. */
  operation: ResumeSuggestionOperation;
  /** Target section ID in the tailored resume. */
  targetSectionId: string;
  /** Optional section heading (used when adding a section or fallback matching). */
  targetSectionHeading?: string;
  /** Optional target item ID within the section. */
  targetItemId?: string;
  /** Optional target bullet ID within the item. */
  targetBulletId?: string;
  /** Optional linked gap placeholder ID. */
  targetGapId?: string;
  /** Existing bullet/text being modified (empty string for additions). */
  originalText: string;
  /** Proposed text awaiting explicit user confirmation. */
  proposedText: string;
  /** Brief explanation of why this edit strengthens alignment with the job posting. */
  rationale: string;
  /** Pending confirmation state. */
  status: 'pending';
  /** ISO-8601 creation timestamp. */
  createdAt: string;
}

/**
 * Gap placeholder item emitted inside a `gap_report` SSE event.
 */
export interface GapPlaceholderEvent {
  /** Unique gap identifier. */
  id: string;
  /** Target resume section ID where the `[GAP]` slot belongs. */
  sectionId: string;
  /** Required skill or qualification missing from the Master Resume. */
  requiredSkill: string;
  /** Clarifying question for the user to answer in chat. */
  promptQuestion: string;
  /** Initial lifecycle state. */
  status: 'open';
}

/**
 * Structured gap-analysis summary emitted over SSE after transcribing a job posting.
 */
export interface GapReportEvent {
  /** Extracted employer name, when detected. */
  company?: string;
  /** Extracted role title, when detected. */
  roleTitle?: string;
  /** Concise list of missing skills or experience gaps. */
  missingSkills: string[];
  /** Gap placeholders to insert into the tailored resume. */
  gaps: GapPlaceholderEvent[];
  /** Plain-text job posting transcription produced from a PDF or screenshot. */
  transcribedJobText?: string;
}

/**
 * Brand and model identity metadata for the active LLM provider handling a response.
 */
export interface ProviderMetadata {
  id: string;
  brandName: string;
  brandColor: string;
  model: string;
}

/**
 * Event payload emitted when a configured model fails and execution falls back to the next entry.
 */
export interface FailoverEvent {
  failedProvider: string;
  error: string;
  diagnosis?: string;
  timestamp: string;
  nextProvider?: string;
}

/**
 * Machine-readable reason codes identifying why a priority-chain model is misconfigured.
 */
export type ModelConfigIssueCode =
  | 'INVALID_FORMAT'
  | 'UNKNOWN_PROVIDER'
  | 'MISSING_MODEL_NAME'
  | 'INVALID_MODEL_NAME'
  | 'MISSING_API_KEY'
  | 'PLACEHOLDER_VALUE'
  | 'MALFORMED_API_KEY'
  | 'MISSING_BASE_URL'
  | 'INVALID_BASE_URL';

/**
 * Canonical provider identifiers supported by `LlmService`.
 */
export type CanonicalProviderId = 'gemini' | 'openai' | 'anthropic' | 'ollama' | 'mock';

/**
 * Configuration diagnostic summary for a single entry in the LLM priority chain.
 */
export interface ModelConfigStatus {
  rawId: string;
  providerId?: CanonicalProviderId;
  model?: string;
  brandName?: string;
  configured: boolean;
  issueCode?: ModelConfigIssueCode;
  envVars?: string[];
  reason?: string;
  suggestion?: string;
}

/**
 * High-level execution lifecycle phases emitted during upstream streaming.
 */
export type StreamStatusPhase = 'connecting' | 'waiting' | 'retrying' | 'streaming';

/**
 * Real-time progress notice emitted while connecting to or waiting on an upstream model.
 */
export interface StreamStatusEvent {
  providerId: CanonicalProviderId;
  brandName: string;
  model: string;
  phase: StreamStatusPhase;
  message: string;
  elapsedMs: number;
  timeoutMs?: number;
  timestamp: string;
}

/**
 * Origin of reported token counts for an LLM completion.
 */
export type TokenUsageSource = 'provider_usage' | 'estimated';

/**
 * Token spend metrics tracked for a single LLM request or aggregated per model.
 */
export interface TokenUsageSummary {
  /** Canonical provider identifier (e.g., `gemini`, `anthropic`, `openai`, `ollama`, `mock`). */
  providerId: CanonicalProviderId;
  /** Human-readable provider brand name. */
  brandName: string;
  /** Specific model identifier that processed the request. */
  model: string;
  /** Number of prompt/input tokens consumed. */
  inputTokens: number;
  /** Number of completion/output tokens generated. */
  outputTokens: number;
  /** Combined input and output tokens spent. */
  totalTokens: number;
  /** Number of requests represented by this summary (`1` for a single-turn SSE event). */
  requestCount: number;
  /** Whether counts came from upstream provider metadata or character-based estimation. */
  source: TokenUsageSource;
  /** ISO-8601 timestamp of the latest recorded completion. */
  updatedAt: string;
}

/**
 * Raw tool invocation payload captured from LangChain or mock streaming.
 */
export interface RawToolCallRecord {
  /** Tool function name (`emit_gap_summary`, `insert_gap_placeholder`, `propose_resume_edit`). */
  name: string;
  /** Parsed JSON arguments object. */
  args: Record<string, unknown>;
}

/**
 * Metadata passed from the client identifying whether the active session is the user's profile or a persona.
 */
export interface EvaluationSessionMetadata {
  /** Active profile mode (`user` or `persona`). */
  profileMode: 'user' | 'persona';
  /** Client session identifier grouping interactions and turns within a session. */
  sessionId?: string;
  /** Persona identifier when `profileMode === 'persona'`. */
  personaId?: string;
  /** Active job application identifier on the client. */
  applicationId?: string;
  /** 1-based conversation turn counter within the active application. */
  turnIndex?: number;
}

/**
 * Callback hooks invoked during a streaming LLM execution.
 */
export interface StreamExecutionCallbacks {
  onStatus?: (status: StreamStatusEvent) => void;
  onMeta?: (meta: ProviderMetadata) => void;
  onChunk?: (chunk: string) => void;
  onFailover?: (event: FailoverEvent) => void;
  onSuggestion?: (suggestion: ResumeEditSuggestionEvent) => void;
  onGapReport?: (report: GapReportEvent) => void;
  onUsage?: (usage: TokenUsageSummary) => void;
  onToolCalls?: (invocations: RawToolCallRecord[]) => void;
}

/**
 * Optional execution context supplied to `LlmService.executeStream()`.
 */
export interface StreamExecutionOptions {
  /** Workspace resume snapshot enabling AI resume-editing tool calls. */
  resumeContext?: ResumeContextPayload;
  /** Client evaluation session metadata for structured JSON logging. */
  evaluationMeta?: EvaluationSessionMetadata;
}

/**
 * Final aggregated result returned after streaming completes for a chat request.
 */
export interface StreamExecutionResult {
  content: string;
  provider: ProviderMetadata;
  failoverHistory: FailoverEvent[];
  /** Token usage metrics recorded for this completion. */
  usage?: TokenUsageSummary;
  /** Ordered `<provider>:<model>` entries attempted during execution. */
  attemptedModels?: string[];
}

/**
 * Normalized entry representing a single `<provider>:<model>` step in the failover chain.
 */
export interface ModelChainEntry {
  rawId: string;
  providerId: CanonicalProviderId;
  model: string;
  brandName: string;
  brandColor: string;
}

/**
 * Factory function signature used to instantiate a LangChain chat model for a chain entry.
 */
export type ChatModelFactory = (entry: ModelChainEntry, config: ConfigService) => BaseChatModel;

/**
 * Optional dependency-injection and override settings for `LlmService`.
 */
export interface LlmServiceOptions {
  modelIds?: string[];
  modelFactory?: ChatModelFactory;
  mockDelayMs?: number;
  requestTimeoutMs?: number;
  waitNoticeIntervalMs?: number;
  maxRetries?: number;
}

/**
 * Static branding and environment specification describing a supported provider.
 */
export interface ProviderSpec {
  brandName: string;
  brandColor: string;
  envVars: string[];
  kind: 'api_key' | 'url' | 'local_mock';
  exampleEnvValue?: string;
}

/**
 * Discriminated union representing either a valid chain entry or a parse-time config issue.
 */
export type ChainBuildItem =
  | { kind: 'valid'; entry: ModelChainEntry }
  | { kind: 'invalid'; status: ModelConfigStatus };
