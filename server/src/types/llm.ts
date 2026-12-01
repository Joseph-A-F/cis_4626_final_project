/**
 * @file llm.ts
 * @description Shared TypeScript interfaces and type aliases for the backend LLM orchestration tier.
 *
 * Purpose:
 * Centralizes all data transfer objects, configuration diagnostics, streaming callbacks, and
 * provider-chain contracts used across `LlmService` and its supporting helper modules.
 *
 * How it accomplishes this:
 * Defines immutable structural contracts for chat turns, provider metadata, failover events,
 * stream status notices, and model factory overrides without coupling to concrete implementations.
 */

import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ConfigService } from '../core/ConfigService.js';

/**
 * Represents a single chat turn sent to an LLM provider.
 */
export interface ChatInputMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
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
 * Callback hooks invoked during a streaming LLM execution.
 */
export interface StreamExecutionCallbacks {
  onStatus?: (status: StreamStatusEvent) => void;
  onMeta?: (meta: ProviderMetadata) => void;
  onChunk?: (chunk: string) => void;
  onFailover?: (event: FailoverEvent) => void;
}

/**
 * Final aggregated result returned after streaming completes for a chat request.
 */
export interface StreamExecutionResult {
  content: string;
  provider: ProviderMetadata;
  failoverHistory: FailoverEvent[];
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
