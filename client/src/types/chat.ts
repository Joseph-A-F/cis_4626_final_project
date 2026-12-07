/**
 * @file chat.ts
 * @description Type definitions for client-side chat messages, attachments, provider branding, and SSE events.
 *
 * Purpose:
 * Establishes shared TypeScript interfaces between `ChatService`, custom hooks, theme utilities,
 * and chat UI components so SSE events (including resume suggestions and gap reports) remain strongly typed.
 *
 * How it accomplishes this:
 * Exports data structures mirroring the backend's SSE event payloads (`ProviderMetadata`,
 * `FailoverNotice`, `StreamStatusNotice`, `ModelConfigStatus`, `GapReportSummary`, `ResumeEditSuggestion`)
 * and UI message items (`ChatMessage`, `ChatAttachment`).
 */

/**
 * Job posting file attachment sent with a chat message (PDF or screenshot image).
 */
export interface ChatAttachment {
  /** Attachment type determining backend extraction vs. multimodal vision handling. */
  kind: 'pdf' | 'image';
  /** Original file name chosen by the user. */
  fileName: string;
  /** Validated MIME type (`application/pdf`, `image/png`, `image/jpeg`, `image/webp`). */
  mimeType: string;
  /** Base64-encoded file contents without the `data:` URL prefix. */
  base64Data: string;
}

/**
 * Brand and model identity metadata for the active LLM provider handling a response.
 */
export interface ProviderMetadata {
  id: string;
  brandName: string;
  brandColor: string;
  model: string;
  iconUrl?: string;
}

/**
 * Notification payload emitted when an upstream model fails and execution falls back.
 */
export interface FailoverNotice {
  failedProvider: string;
  error: string;
  diagnosis?: string;
  timestamp: string;
  nextProvider?: string;
}

/**
 * Configuration status entry for a model in the backend LLM priority chain.
 */
export interface ModelConfigStatus {
  rawId: string;
  providerId?: string;
  model?: string;
  brandName?: string;
  configured: boolean;
  issueCode?: string;
  envVars?: string[];
  reason?: string;
  suggestion?: string;
}

/**
 * Live status notice emitted while connecting to or waiting on an upstream LLM provider.
 */
export interface StreamStatusNotice {
  providerId: string;
  brandName: string;
  model: string;
  phase: 'connecting' | 'waiting' | 'retrying' | 'streaming';
  message: string;
  elapsedMs: number;
  timeoutMs?: number;
  timestamp: string;
}

/**
 * Token spend metrics tracked for a single completion or aggregated per model.
 */
export interface TokenUsageSummary {
  /** Canonical provider identifier (e.g., `gemini`, `anthropic`, `openai`, `ollama`, `mock`). */
  providerId: string;
  /** Human-readable provider brand name. */
  brandName: string;
  /** Specific model identifier that processed the request. */
  model: string;
  /** Prompt/input tokens consumed. */
  inputTokens: number;
  /** Completion/output tokens generated. */
  outputTokens: number;
  /** Combined input and output tokens spent. */
  totalTokens: number;
  /** Number of requests counted toward this record. */
  requestCount: number;
  /** Whether counts came from upstream provider metadata or character-based estimation. */
  source: 'provider_usage' | 'estimated';
  /** ISO-8601 timestamp of the latest recorded completion. */
  updatedAt: string;
}

/**
 * Snapshot of the live LangChain prompt and workspace context sent with chat turns.
 */
export interface LlmContextSnapshot {
  /** Active system prompt template mode. */
  promptMode: 'resume_review' | 'general_chat';
  /** Target company name in the active workspace, when provided. */
  company?: string;
  /** Target role title in the active workspace, when provided. */
  roleTitle?: string;
  /** Number of configured tailored resume sections serialized into context. */
  sectionCount: number;
  /** Number of open `[GAP]` placeholders in the tailored resume. */
  openGapCount: number;
  /** Character length of saved job posting text in context. */
  jobPostingChars: number;
  /** Total conversation turns currently in session history. */
  messageCount: number;
}

/**
 * Single message item rendered inside the chat message list.
 */
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  provider?: ProviderMetadata;
  isStreaming?: boolean;
  statusMessage?: string;
  /** Metadata chips for uploaded PDFs/screenshots attached to a user turn. */
  attachments?: Array<{ kind: 'pdf' | 'image'; fileName: string; mimeType: string }>;
  /** Count of AI resume edit suggestions emitted during this assistant turn. */
  suggestionCount?: number;
  /** Count of skill gaps flagged during this assistant turn. */
  gapCount?: number;
  /** Token usage recorded for this assistant turn when completed. */
  tokenUsage?: TokenUsageSummary;
}
