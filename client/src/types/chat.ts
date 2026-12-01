/**
 * @file chat.ts
 * @description Type definitions for client-side chat messages, provider branding, and failover notifications.
 *
 * Purpose:
 * Establishes shared TypeScript interfaces between `ChatService`, custom hooks, theme utilities,
 * and chat UI components so SSE events and message state remain strongly typed.
 *
 * How it accomplishes this:
 * Exports data structures mirroring the backend's SSE event payloads (`ProviderMetadata`,
 * `FailoverNotice`, `StreamStatusNotice`, `ModelConfigStatus`) and UI message items (`ChatMessage`).
 */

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
}
