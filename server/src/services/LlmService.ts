/**
 * @file LlmService.ts
 * @description Unified LLM service handling model-to-model failover, LangChain streaming,
 * and local mock runtime fallback using an ordered server-defined list of model IDs.
 */

import fs from 'fs';
import path from 'path';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, BaseMessage, HumanMessage, SystemMessage } from '@langchain/core/messages';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatOllama } from '@langchain/ollama';
import { ChatOpenAI } from '@langchain/openai';
import { BaseService } from './BaseService.js';
import { ConfigService } from '../core/ConfigService.js';
import { LLM_PRIORITY_CHAIN } from '../config/llmPriorityChain.js';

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
 * Callback hooks invoked during a streaming LLM execution.
 */
export type StreamStatusPhase = 'connecting' | 'waiting' | 'retrying' | 'streaming';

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
 * Canonical provider identifiers supported by LlmService.
 */
export type CanonicalProviderId = 'gemini' | 'openai' | 'anthropic' | 'ollama' | 'mock';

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
 * Internal specification describing branding and environment requirements for a provider.
 */
interface ProviderSpec {
  brandName: string;
  brandColor: string;
  envVars: string[];
  kind: 'api_key' | 'url' | 'local_mock';
  exampleEnvValue?: string;
}

const PROVIDER_SPECS: Record<CanonicalProviderId, ProviderSpec> = {
  gemini: {
    brandName: 'Google Gemini',
    brandColor: '#1a73e8',
    envVars: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    kind: 'api_key',
  },
  openai: {
    brandName: 'OpenAI',
    brandColor: '#10a37f',
    envVars: ['OPENAI_API_KEY'],
    kind: 'api_key',
  },
  anthropic: {
    brandName: 'Anthropic Claude',
    brandColor: '#d97757',
    envVars: ['ANTHROPIC_API_KEY'],
    kind: 'api_key',
  },
  ollama: {
    brandName: 'Ollama (Local)',
    brandColor: '#475569',
    envVars: ['OLLAMA_BASE_URL'],
    kind: 'url',
    exampleEnvValue: 'http://localhost:11434',
  },
  mock: {
    brandName: 'Local Mock Provider',
    brandColor: '#4f46e5',
    envVars: [],
    kind: 'local_mock',
  },
};

const PROVIDER_ALIASES: Record<string, CanonicalProviderId> = {
  gemini: 'gemini',
  google: 'gemini',
  'google-genai': 'gemini',
  openai: 'openai',
  anthropic: 'anthropic',
  claude: 'anthropic',
  ollama: 'ollama',
  mock: 'mock',
  local: 'mock',
};

const DEFAULT_MOCK_MODEL = 'mock-resume-agent-v1';

const PLACEHOLDER_EXACT_VALUES = new Set([
  'changeme',
  'change_me',
  'change-me',
  'replace_me',
  'replace-me',
  'placeholder',
  'todo',
  'none',
  'null',
  'undefined',
  'api_key',
  'apikey',
]);

/**
 * Internal discriminated union representing either a valid chain entry or a parse-time config issue.
 */
type ChainBuildItem =
  | { kind: 'valid'; entry: ModelChainEntry }
  | { kind: 'invalid'; status: ModelConfigStatus };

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
 * Orchestrates ordered model-to-model LLM execution, credential validation, streaming,
 * runtime error diagnosis, and local mock fallback.
 */
export class LlmService extends BaseService {
  private readonly config: ConfigService;
  private readonly entries: ModelChainEntry[];
  private readonly chainItems: ChainBuildItem[];
  private readonly modelFactory: ChatModelFactory;
  private readonly mockDelayMs: number;
  private readonly requestTimeoutMs: number;
  private readonly waitNoticeIntervalMs: number;
  private readonly maxRetries: number;

  /**
   * Initializes the LLM service with runtime configuration and an ordered model priority chain.
   */
  constructor(
    config: ConfigService = ConfigService.getInstance(),
    options: LlmServiceOptions = {}
  ) {
    super();
    this.config = config;
    this.mockDelayMs = options.mockDelayMs ?? 30;
    this.requestTimeoutMs = options.requestTimeoutMs ?? config.llmRequestTimeoutMs ?? 20000;
    this.waitNoticeIntervalMs =
      options.waitNoticeIntervalMs ?? config.llmWaitNoticeIntervalMs ?? 3000;
    this.maxRetries = options.maxRetries ?? config.llmMaxRetries ?? 0;
    this.modelFactory =
      options.modelFactory ??
      ((entry, cfg) => LlmService.defaultModelFactory(entry, cfg, this.maxRetries));
    const built = this.buildModelEntries(options.modelIds ?? LLM_PRIORITY_CHAIN);
    this.entries = built.entries;
    this.chainItems = built.chainItems;
  }

  /**
   * Returns the normalized, ordered model-to-model priority chain entries.
   */
  public getModelEntries(): ModelChainEntry[] {
    return [...this.entries];
  }

  /**
   * Evaluates and returns detailed configuration status for every model in the priority chain,
   * including invalid model ID definitions and missing/malformed provider credentials.
   */
  public getModelConfigStatuses(): ModelConfigStatus[] {
    return this.chainItems.map((item) =>
      item.kind === 'invalid' ? { ...item.status } : this.getEntryConfigStatus(item.entry)
    );
  }

  /**
   * Returns only the models in the priority chain that are not configured properly.
   */
  public getUnconfiguredModels(): ModelConfigStatus[] {
    return this.getModelConfigStatuses().filter((status) => !status.configured);
  }

  /**
   * Logs a human-readable summary of configured and misconfigured models to the server console.
   */
  public logConfigurationReport(): void {
    const statuses = this.getModelConfigStatuses();
    console.log('\n[LlmService] Model Priority Chain Configuration:');
    for (const status of statuses) {
      const label = status.brandName
        ? `[${status.brandName}] ${status.rawId}`
        : status.rawId || '<empty>';
      if (status.configured) {
        console.log(`  ✅ ${label}`);
      } else {
        const hint = status.suggestion ? ` Hint: ${status.suggestion}` : '';
        console.warn(`  ⚠️  ${label} — ${status.reason}${hint}`);
      }
    }
    console.log('');
  }

  /**
   * Streams a chat completion across the configured model priority chain until one succeeds.
   */
  public async executeStream(
    messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks = {},
    abortSignal?: AbortSignal
  ): Promise<StreamExecutionResult> {
    const failoverHistory: FailoverEvent[] = [];
    const skippedModels: ModelConfigStatus[] = [];

    for (let i = 0; i < this.entries.length; i++) {
      if (abortSignal?.aborted) {
        throw new Error('Request aborted by client.');
      }

      const entry = this.entries[i];
      const configStatus = this.getEntryConfigStatus(entry);

      if (!configStatus.configured) {
        skippedModels.push(configStatus);
        console.warn(
          `[LlmService] Skipping [${entry.brandName}] '${entry.providerId}:${entry.model}': ` +
            `${configStatus.reason} ${configStatus.suggestion ?? ''}`.trim()
        );
        continue;
      }

      const nextEntry = this.findNextConfiguredEntry(i + 1);
      const metadata: ProviderMetadata = {
        id: entry.providerId,
        brandName: entry.brandName,
        brandColor: entry.brandColor,
        model: entry.model,
      };

      try {
        const timeoutSeconds = Math.max(1, Math.round(this.requestTimeoutMs / 1000));
        if (entry.providerId === 'mock') {
          console.log(
            `[LlmService] Attempting generation with [${entry.brandName}] (model: ${entry.model})...`
          );
        } else {
          console.log(
            `[LlmService] Attempting generation with [${entry.brandName}] (model: ${entry.model}) ` +
              `— waiting up to ${timeoutSeconds}s for response...`
          );
        }

        callbacks.onStatus?.({
          providerId: entry.providerId,
          brandName: entry.brandName,
          model: entry.model,
          phase: 'connecting',
          message:
            entry.providerId === 'mock'
              ? `Generating response with ${entry.brandName} (${entry.model})...`
              : `Waiting for response from ${entry.brandName} (${entry.model})... (timeout in ${timeoutSeconds}s)`,
          elapsedMs: 0,
          ...(entry.providerId === 'mock' ? {} : { timeoutMs: this.requestTimeoutMs }),
          timestamp: new Date().toISOString(),
        });

        let metaEmitted = false;
        const emitChunk = (chunk: string) => {
          if (!metaEmitted) {
            callbacks.onMeta?.(metadata);
            metaEmitted = true;
          }
          callbacks.onChunk?.(chunk);
        };

        const resultText =
          entry.providerId === 'mock'
            ? await this.streamMockResponse(messages, emitChunk)
            : await this.streamLangChainModel(
                entry,
                messages,
                emitChunk,
                callbacks.onStatus,
                abortSignal
              );

        if (!metaEmitted) {
          callbacks.onMeta?.(metadata);
        }

        console.log(
          `[LlmService] Successfully generated response using [${entry.brandName}] (${entry.model}).`
        );

        return {
          content: resultText,
          provider: metadata,
          failoverHistory,
        };
      } catch (err: unknown) {
        if (abortSignal?.aborted) {
          console.warn(
            `[LlmService] Stream aborted while waiting on [${entry.brandName}] (${entry.model}).`
          );
          throw err instanceof Error ? err : new Error(String(err));
        }

        const errorMessage = err instanceof Error ? err.message : String(err);
        const stackTrace = err instanceof Error ? err.stack : undefined;
        const timestamp = new Date().toISOString();
        const failedLabel = `${entry.brandName} (${entry.model})`;
        const nextLabel = nextEntry ? `${nextEntry.brandName} (${nextEntry.model})` : undefined;
        const diagnosis = this.diagnoseRuntimeError(entry, errorMessage);

        this.printServerErrorLog({
          timestamp,
          failedModel: failedLabel,
          error: errorMessage,
          diagnosis,
          stack: stackTrace,
          nextModel: nextLabel || 'None (End of Chain)',
        });

        const failoverEvent: FailoverEvent = {
          failedProvider: failedLabel,
          error: errorMessage,
          ...(diagnosis ? { diagnosis } : {}),
          timestamp,
          nextProvider: nextLabel,
        };

        failoverHistory.push(failoverEvent);
        callbacks.onFailover?.(failoverEvent);
      }
    }

    const attemptedPart =
      failoverHistory.length > 0
        ? `Attempted: ${failoverHistory.map((f) => f.failedProvider).join(', ')}.`
        : 'No external or fallback models were configured to execute.';
    const skippedPart =
      skippedModels.length > 0
        ? ` Unconfigured/skipped: ${skippedModels
            .map((s) => `${s.providerId}:${s.model} (${s.reason})`)
            .join('; ')}.`
        : '';
    const fatalMessage = `All models in the priority chain failed. ${attemptedPart}${skippedPart}`;
    console.error(`\n[LlmService] 🚨 FATAL: ${fatalMessage}\n`);
    throw new Error(fatalMessage);
  }

  /**
   * Deletes the runtime temporary directory created by the local mock fallback.
   */
  public cleanupMockRuntime(): void {
    if (fs.existsSync(this.config.mockTempDir)) {
      fs.rmSync(this.config.mockTempDir, { recursive: true, force: true });
    }
  }

  /**
   * Parses `<provider>:<model>` entries and ensures local mock fallback sits at the end.
   */
  private buildModelEntries(rawIds: string[]): {
    entries: ModelChainEntry[];
    chainItems: ChainBuildItem[];
  } {
    const entries: ModelChainEntry[] = [];
    const chainItems: ChainBuildItem[] = [];

    for (const raw of rawIds) {
      const parsed = this.parseModelEntry(raw);
      chainItems.push(parsed);
      if (parsed.kind === 'valid') {
        entries.push(parsed.entry);
      }
    }

    if (!entries.some((e) => e.providerId === 'mock')) {
      const fallback = this.parseModelEntry(`mock:${DEFAULT_MOCK_MODEL}`);
      if (fallback.kind === 'valid') {
        entries.push(fallback.entry);
        chainItems.push(fallback);
      }
    }

    return { entries, chainItems };
  }

  /**
   * Parses and validates a single `<provider>:<model>` string from the priority chain.
   */
  private parseModelEntry(rawId: string): ChainBuildItem {
    const trimmed = rawId.trim();
    if (!trimmed) {
      const reason = 'Empty model ID entry in priority chain.';
      const suggestion = 'Provide a "<provider>:<model>" entry or remove the blank item.';
      console.warn(`[LlmService] ${reason} ${suggestion}`);
      return {
        kind: 'invalid',
        status: {
          rawId,
          configured: false,
          issueCode: 'INVALID_FORMAT',
          reason,
          suggestion,
        },
      };
    }

    const colonIdx = trimmed.indexOf(':');
    const rawPrefix = (colonIdx >= 0 ? trimmed.slice(0, colonIdx) : trimmed).toLowerCase().trim();
    const explicitModel = colonIdx >= 0 ? trimmed.slice(colonIdx + 1).trim() : '';

    if (!rawPrefix) {
      const reason = `Missing provider prefix in "${rawId}".`;
      const suggestion =
        'Use "<provider>:<model>" format (supported providers: gemini, openai, anthropic, ollama, mock).';
      console.warn(`[LlmService] ${reason} ${suggestion}`);
      return {
        kind: 'invalid',
        status: {
          rawId: trimmed,
          configured: false,
          issueCode: 'INVALID_FORMAT',
          reason,
          suggestion,
        },
      };
    }

    const canonicalId = PROVIDER_ALIASES[rawPrefix];
    if (!canonicalId) {
      const reason = `Unknown provider "${rawPrefix}" in model ID "${rawId}".`;
      const suggestion =
        'Supported providers: gemini (google, google-genai), openai, anthropic (claude), ollama, mock (local).';
      console.warn(`[LlmService] ${reason} ${suggestion}`);
      return {
        kind: 'invalid',
        status: {
          rawId: trimmed,
          configured: false,
          issueCode: 'UNKNOWN_PROVIDER',
          reason,
          suggestion,
        },
      };
    }

    const spec = PROVIDER_SPECS[canonicalId];
    const model = canonicalId === 'mock' ? explicitModel || DEFAULT_MOCK_MODEL : explicitModel;
    if (!model) {
      const reason = `Missing model name in "${rawId}". Expected "<provider>:<model>" format.`;
      const suggestion = `Specify a model name, e.g. "${canonicalId}:<model-name>".`;
      console.warn(`[LlmService] ${reason} ${suggestion}`);
      return {
        kind: 'invalid',
        status: {
          rawId: trimmed,
          providerId: canonicalId,
          brandName: spec.brandName,
          configured: false,
          issueCode: 'MISSING_MODEL_NAME',
          reason,
          suggestion,
        },
      };
    }

    if (/\s/.test(model)) {
      const reason = `Invalid model name "${model}" in "${rawId}": model identifiers must not contain whitespace.`;
      const suggestion = `Remove stray whitespace from "${rawId}" in the priority chain.`;
      console.warn(`[LlmService] ${reason} ${suggestion}`);
      return {
        kind: 'invalid',
        status: {
          rawId: trimmed,
          providerId: canonicalId,
          model,
          brandName: spec.brandName,
          configured: false,
          issueCode: 'INVALID_MODEL_NAME',
          reason,
          suggestion,
        },
      };
    }

    return {
      kind: 'valid',
      entry: {
        rawId: trimmed,
        providerId: canonicalId,
        model,
        brandName: spec.brandName,
        brandColor: spec.brandColor,
      },
    };
  }

  /**
   * Validates runtime credentials and endpoint configuration for a parsed model entry.
   */
  private getEntryConfigStatus(entry: ModelChainEntry): ModelConfigStatus {
    const spec = PROVIDER_SPECS[entry.providerId];
    const baseStatus = {
      rawId: entry.rawId,
      providerId: entry.providerId,
      model: entry.model,
      brandName: entry.brandName,
      envVars: spec.envVars,
    };

    if (spec.kind === 'local_mock') {
      return { ...baseStatus, configured: true };
    }

    const rawValue = this.getCredentialValue(entry.providerId);
    const trimmed = rawValue?.trim() ?? '';
    const primaryEnvVar = spec.envVars[0];
    const envVarLabel = spec.envVars.join(' or ');

    if (spec.kind === 'url') {
      if (!trimmed) {
        return {
          ...baseStatus,
          configured: false,
          issueCode: 'MISSING_BASE_URL',
          reason: `Missing ${envVarLabel} environment variable.`,
          suggestion: `Set ${primaryEnvVar} (e.g. ${spec.exampleEnvValue}) in your .env file to enable ${entry.brandName} (${entry.model}).`,
        };
      }

      if (LlmService.isPlaceholderValue(trimmed) || !LlmService.isValidHttpUrl(trimmed)) {
        return {
          ...baseStatus,
          configured: false,
          issueCode: 'INVALID_BASE_URL',
          reason: `${primaryEnvVar} ("${trimmed}") is not a valid http:// or https:// URL.`,
          suggestion: `Set ${primaryEnvVar} to a valid URL such as ${spec.exampleEnvValue}.`,
        };
      }

      return { ...baseStatus, configured: true };
    }

    if (!trimmed) {
      return {
        ...baseStatus,
        configured: false,
        issueCode: 'MISSING_API_KEY',
        reason: `Missing ${envVarLabel} environment variable.`,
        suggestion: `Set ${primaryEnvVar} in your .env file to enable ${entry.brandName} (${entry.model}).`,
      };
    }

    if (LlmService.isPlaceholderValue(trimmed)) {
      return {
        ...baseStatus,
        configured: false,
        issueCode: 'PLACEHOLDER_VALUE',
        reason: `${primaryEnvVar} is set to a placeholder value ("${trimmed}").`,
        suggestion: `Replace ${primaryEnvVar} in your .env file with a valid ${entry.brandName} API key.`,
      };
    }

    if (/\s/.test(trimmed)) {
      return {
        ...baseStatus,
        configured: false,
        issueCode: 'MALFORMED_API_KEY',
        reason: `${primaryEnvVar} contains whitespace, which is invalid for an API key.`,
        suggestion: `Remove spaces or line breaks from ${primaryEnvVar} in your .env file.`,
      };
    }

    return { ...baseStatus, configured: true };
  }

  /**
   * Retrieves the configured API key or base URL for a given canonical provider ID.
   */
  private getCredentialValue(providerId: CanonicalProviderId): string | undefined {
    switch (providerId) {
      case 'gemini':
        return this.config.geminiApiKey;
      case 'openai':
        return this.config.openaiApiKey;
      case 'anthropic':
        return this.config.anthropicApiKey;
      case 'ollama':
        return this.config.ollamaBaseUrl;
      case 'mock':
        return undefined;
    }
  }

  /**
   * Checks whether an environment value looks like an unreplaced template placeholder.
   */
  private static isPlaceholderValue(value: string): boolean {
    const normalized = value.trim().toLowerCase();
    if (PLACEHOLDER_EXACT_VALUES.has(normalized)) {
      return true;
    }
    if (normalized.startsWith('your_') || normalized.startsWith('your-')) {
      return true;
    }
    if (normalized.startsWith('<') && normalized.endsWith('>')) {
      return true;
    }
    return /^([a-z0-9*._-])\1{3,}$/i.test(normalized);
  }

  /**
   * Validates that a string is a syntactically valid `http://` or `https://` URL with a hostname.
   */
  private static isValidHttpUrl(value: string): boolean {
    try {
      const parsed = new URL(value);
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }

  /**
   * Infers a specific configuration or connectivity diagnosis from an upstream runtime error message.
   */
  private diagnoseRuntimeError(entry: ModelChainEntry, errorMessage: string): string | undefined {
    const lower = errorMessage.toLowerCase();
    const spec = PROVIDER_SPECS[entry.providerId];
    const envVarLabel = spec.envVars.join(' or ');

    if (
      lower.includes('401') ||
      lower.includes('403') ||
      lower.includes('unauthorized') ||
      lower.includes('api_key_invalid') ||
      lower.includes('invalid_api_key') ||
      lower.includes('incorrect api key') ||
      lower.includes('authentication_error') ||
      lower.includes('invalid x-api-key') ||
      lower.includes('api key not valid')
    ) {
      return `Authentication failed for ${entry.brandName}. Verify that ${envVarLabel} is valid, active, and has access to "${entry.model}".`;
    }

    if (
      lower.includes('404') ||
      lower.includes('model_not_found') ||
      lower.includes('not found') ||
      lower.includes('does not exist') ||
      lower.includes('unknown model')
    ) {
      if (entry.providerId === 'ollama') {
        return `Model "${entry.model}" was not found on Ollama (${this.config.ollamaBaseUrl}). Run "ollama pull ${entry.model}" or update the model ID in llmPriorityChain.ts.`;
      }
      return `Model "${entry.model}" was not found or is not accessible on ${entry.brandName}. Verify the model identifier in llmPriorityChain.ts.`;
    }

    if (
      lower.includes('econnrefused') ||
      lower.includes('enotfound') ||
      lower.includes('eai_again') ||
      lower.includes('fetch failed')
    ) {
      if (entry.providerId === 'ollama') {
        return `Cannot connect to Ollama at ${this.config.ollamaBaseUrl}. Ensure Ollama is running and ${envVarLabel} is reachable.`;
      }
      return `Network request to ${entry.brandName} failed. Check network connectivity and provider endpoint configuration.`;
    }

    if (
      lower.includes('429') ||
      lower.includes('quota') ||
      lower.includes('rate limit') ||
      lower.includes('insufficient_quota')
    ) {
      return `Rate limit or quota exceeded for ${entry.brandName} (${entry.model}). Check your provider billing/quota or retry later.`;
    }

    if (lower.includes('timed out') || lower.includes('timeout')) {
      const timeoutSeconds = Math.max(1, Math.round(this.requestTimeoutMs / 1000));
      return `${entry.brandName} (${entry.model}) did not respond within ${timeoutSeconds}s. The upstream API may be overloaded, stalled, or unsupported.`;
    }

    return undefined;
  }

  /**
   * Finds the next configured model entry after `startIndex` for failover reporting.
   */
  private findNextConfiguredEntry(startIndex: number): ModelChainEntry | null {
    for (let j = startIndex; j < this.entries.length; j++) {
      if (this.getEntryConfigStatus(this.entries[j]).configured) {
        return this.entries[j];
      }
    }
    return null;
  }

  /**
   * Invokes and streams tokens from a LangChain-backed chat model entry with wait notices and timeout protection.
   */
  private async streamLangChainModel(
    entry: ModelChainEntry,
    messages: ChatInputMessage[],
    onChunk: (chunk: string) => void,
    onStatus?: (status: StreamStatusEvent) => void,
    externalAbortSignal?: AbortSignal
  ): Promise<string> {
    const model = this.modelFactory(entry, this.config);
    const langChainMessages = this.toLangChainMessages(messages);
    const attemptController = new AbortController();

    const forwardAbort = () => {
      attemptController.abort(externalAbortSignal?.reason ?? new Error('Request aborted by client.'));
    };

    if (externalAbortSignal) {
      if (externalAbortSignal.aborted) {
        forwardAbort();
      } else {
        externalAbortSignal.addEventListener('abort', forwardAbort, { once: true });
      }
    }

    const attemptStart = Date.now();
    let lastActivityAt = attemptStart;
    let hasReceivedText = false;
    let hasOpenedStream = false;

    const waitTimer =
      this.waitNoticeIntervalMs > 0
        ? setInterval(() => {
            const now = Date.now();
            const idleMs = now - lastActivityAt;
            if (hasReceivedText && idleMs < this.waitNoticeIntervalMs) {
              return;
            }
            const elapsedMs = now - attemptStart;
            const elapsedSec = Math.max(1, Math.round(elapsedMs / 1000));
            const remainingSec = Math.max(0, Math.ceil((this.requestTimeoutMs - idleMs) / 1000));
            const waitTarget = !hasOpenedStream
              ? 'initial response from upstream API'
              : !hasReceivedText
                ? 'first text token from model'
                : 'next streamed token';

            console.log(
              `[LlmService] ⏳ Waiting for ${waitTarget} [${entry.brandName}] (${entry.model}) — ` +
                `${elapsedSec}s elapsed (timing out in ${remainingSec}s)...`
            );

            onStatus?.({
              providerId: entry.providerId,
              brandName: entry.brandName,
              model: entry.model,
              phase: 'waiting',
              message: `Waiting for ${waitTarget} from ${entry.brandName} (${entry.model}) — ${elapsedSec}s elapsed (timeout in ${remainingSec}s)...`,
              elapsedMs,
              timeoutMs: this.requestTimeoutMs,
              timestamp: new Date().toISOString(),
            });
          }, this.waitNoticeIntervalMs)
        : null;

    try {
      const stream = await this.raceWithTimeoutAndAbort(
        model.stream(langChainMessages, { signal: attemptController.signal }),
        this.requestTimeoutMs,
        attemptController.signal,
        () => {
          const err = new Error(this.formatTimeoutError(entry, 'initial API response'));
          attemptController.abort(err);
          return err;
        }
      );

      hasOpenedStream = true;
      lastActivityAt = Date.now();

      const iterator = stream[Symbol.asyncIterator]();
      let accumulatedText = '';

      try {
        while (true) {
          const nextResult = await this.raceWithTimeoutAndAbort(
            iterator.next(),
            this.requestTimeoutMs,
            attemptController.signal,
            () => {
              const stage = hasReceivedText ? 'next streamed chunk' : 'first text token';
              const err = new Error(this.formatTimeoutError(entry, stage));
              attemptController.abort(err);
              return err;
            }
          );

          if (nextResult.done) {
            break;
          }

          lastActivityAt = Date.now();
          const text = this.extractChunkText(nextResult.value);
          if (text) {
            hasReceivedText = true;
            accumulatedText += text;
            onChunk(text);
          }
        }
      } finally {
        await iterator.return?.().catch(() => {});
      }

      return accumulatedText;
    } finally {
      if (waitTimer) {
        clearInterval(waitTimer);
      }
      if (externalAbortSignal) {
        externalAbortSignal.removeEventListener('abort', forwardAbort);
      }
    }
  }

  private formatTimeoutError(entry: ModelChainEntry, stage: string): string {
    const timeoutSeconds = Math.max(1, Math.round(this.requestTimeoutMs / 1000));
    return `Request timed out after ${timeoutSeconds}s while waiting for ${stage} from ${entry.brandName} (${entry.model}).`;
  }

  private async raceWithTimeoutAndAbort<T>(
    promise: Promise<T>,
    timeoutMs: number,
    signal: AbortSignal | undefined,
    buildTimeoutError: () => Error
  ): Promise<T> {
    if (signal?.aborted) {
      throw signal.reason instanceof Error
        ? signal.reason
        : new Error(String(signal.reason || 'Request aborted.'));
    }

    if (timeoutMs <= 0 && !signal) {
      return promise;
    }

    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    let onAbort: (() => void) | null = null;

    const controlPromise = new Promise<never>((_resolve, reject) => {
      if (timeoutMs > 0) {
        timeoutHandle = setTimeout(() => {
          reject(buildTimeoutError());
        }, timeoutMs);
      }

      if (signal) {
        onAbort = () => {
          reject(
            signal.reason instanceof Error
              ? signal.reason
              : new Error(String(signal.reason || 'Request aborted.'))
          );
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }
    });

    try {
      return await Promise.race([promise, controlPromise]);
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
      if (signal && onAbort) {
        signal.removeEventListener('abort', onAbort);
      }
    }
  }

  /**
   * Extracts plain text from heterogeneous LangChain stream chunk payloads.
   */
  private extractChunkText(chunk: unknown): string {
    if (!chunk || typeof chunk !== 'object') {
      return '';
    }

    const record = chunk as { content?: unknown; text?: unknown };
    if (typeof record.content === 'string') {
      return record.content;
    }

    if (Array.isArray(record.content)) {
      return record.content
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object' && 'text' in part) {
            const textVal = (part as { text?: unknown }).text;
            return typeof textVal === 'string' ? textVal : '';
          }
          return '';
        })
        .join('');
    }

    return typeof record.text === 'string' ? record.text : '';
  }

  /**
   * Converts domain chat messages into LangChain `BaseMessage` instances.
   */
  private toLangChainMessages(messages: ChatInputMessage[]): BaseMessage[] {
    return messages.map((m) => {
      switch (m.role) {
        case 'user':
          return new HumanMessage(m.content);
        case 'assistant':
          return new AIMessage(m.content);
        case 'system':
          return new SystemMessage(m.content);
        default:
          return new HumanMessage(m.content);
      }
    });
  }

  /**
   * Default factory instantiating the appropriate LangChain chat model for a chain entry.
   */
  private static defaultModelFactory(
    entry: ModelChainEntry,
    config: ConfigService,
    maxRetries = 0
  ): BaseChatModel {
    switch (entry.providerId) {
      case 'gemini':
        return new ChatGoogleGenerativeAI({
          apiKey: config.geminiApiKey,
          model: entry.model,
          temperature: 0.7,
          maxRetries,
        });
      case 'openai':
        return new ChatOpenAI({
          apiKey: config.openaiApiKey,
          model: entry.model,
          temperature: 0.7,
          maxRetries,
        });
      case 'anthropic':
        return new ChatAnthropic({
          apiKey: config.anthropicApiKey,
          model: entry.model,
          temperature: 0.7,
          maxRetries,
        });
      case 'ollama':
        return new ChatOllama({
          baseUrl: config.ollamaBaseUrl,
          model: entry.model,
          temperature: 0.7,
          maxRetries,
        });
      case 'mock':
        throw new Error('Mock provider is handled locally and does not use a LangChain model.');
    }
  }

  /**
   * Simulates token streaming using the local mock fallback runtime and records session logs.
   */
  private async streamMockResponse(
    messages: ChatInputMessage[],
    onChunk: (chunk: string) => void
  ): Promise<string> {
    if (!fs.existsSync(this.config.mockTempDir)) {
      fs.mkdirSync(this.config.mockTempDir, { recursive: true });
    }

    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
    const query = lastUserMessage?.content || 'Hello';
    const responseText = this.composeMockResponse(query);

    this.recordMockSession(messages, responseText);

    const words = responseText.split(' ');
    for (let i = 0; i < words.length; i++) {
      const chunk = (i === 0 ? '' : ' ') + words[i];
      onChunk(chunk);
      if (this.mockDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.mockDelayMs));
      }
    }

    return responseText;
  }

  /**
   * Generates a deterministic mock assistant reply tailored to resume or general queries.
   */
  private composeMockResponse(query: string): string {
    const lower = query.toLowerCase();
    if (lower.includes('resume') || lower.includes('job') || lower.includes('skill')) {
      return (
        `[Local Mock Fallback] I received your inquiry about "${query.slice(0, 40)}...". ` +
        `As your job application assistant, I have analyzed your master resume against the target role. ` +
        `Identified strengths include solid software engineering fundamentals. ` +
        `Suggested improvements: Highlight quantifiable metrics (e.g. % performance increase) ` +
        `and ensure key technologies from the job posting are explicitly cited.`
      );
    }

    return (
      `[Local Mock Fallback] Hello! I am running via the local fallback runtime. ` +
      `Your message was: "${query}". All external AI provider failovers functioned properly, ` +
      `and this response is streaming from your local runtime sandbox.`
    );
  }

  /**
   * Appends a lightweight audit record of a mock-runtime exchange to `chat_session.jsonl`.
   */
  private recordMockSession(messages: ChatInputMessage[], response: string): void {
    try {
      const sessionFile = path.join(this.config.mockTempDir, 'chat_session.jsonl');
      const record =
        JSON.stringify({
          timestamp: new Date().toISOString(),
          messagesCount: messages.length,
          responseSnippet: response.slice(0, 100),
        }) + '\n';
      fs.appendFileSync(sessionFile, record, 'utf-8');
    } catch {
      // Non-blocking in case of filesystem permissions
    }
  }

  /**
   * Formats and prints detailed model failure and diagnosis information to the server console.
   */
  private printServerErrorLog(info: {
    timestamp: string;
    failedModel: string;
    error: string;
    diagnosis?: string;
    stack?: string;
    nextModel: string;
  }): void {
    const divider = '='.repeat(80);
    console.error(`\n${divider}`);
    console.error(`[LlmService] ⚠️  MODEL BOUNCED BACK AN ERROR`);
    console.error(`Timestamp:    ${info.timestamp}`);
    console.error(`Failed Model: ${info.failedModel}`);
    console.error(`Error:        ${info.error}`);
    if (info.diagnosis) {
      console.error(`Diagnosis:    ${info.diagnosis}`);
    }
    if (info.stack) {
      console.error(`Stack Trace:  ${info.stack.split('\n').slice(0, 3).join('\n              ')}`);
    }
    console.error(`Action Taken: Bouncing to next model -> ${info.nextModel}`);
    console.error(`${divider}\n`);
  }
}
