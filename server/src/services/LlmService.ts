/**
 * @file LlmService.ts
 * @description Facade orchestrating model-to-model LLM failover, streaming execution, and local mock fallback.
 *
 * Purpose:
 * Provides a unified service interface for the rest of the backend to execute streaming chat
 * completions across an ordered priority chain of models without coupling callers to individual
 * AI provider SDKs or failover mechanics.
 *
 * How it accomplishes this:
 * 1. Delegates chain parsing and credential checks to `ProviderChainRegistry`.
 * 2. Iterates through valid configured models in priority order, emitting `status`, `meta`,
 *    `chunk`, and `failover` callbacks as execution proceeds.
 * 3. Delegates upstream LangChain calls to `LangChainStreamRunner` and local fallback to `MockLlmRunner`.
 * 4. Logs configuration diagnostics and runtime error analyses via `LlmDiagnostics`.
 */

import { BaseService } from './BaseService.js';
import { ConfigService } from '../core/ConfigService.js';
import { LLM_PRIORITY_CHAIN } from '../config/llmPriorityChain.js';
import {
  CanonicalProviderId,
  ChainBuildItem,
  ChatAttachment,
  ChatInputMessage,
  ChatModelFactory,
  EvaluationSessionMetadata,
  FailoverEvent,
  GapPlaceholderEvent,
  GapReportEvent,
  LlmServiceOptions,
  ModelChainEntry,
  ModelConfigIssueCode,
  ModelConfigStatus,
  ProviderMetadata,
  RawToolCallRecord,
  ResumeContextPayload,
  ResumeEditSuggestionEvent,
  ResumeSuggestionOperation,
  StreamExecutionCallbacks,
  StreamExecutionOptions,
  StreamExecutionResult,
  StreamStatusEvent,
  StreamStatusPhase,
  TokenUsageSource,
  TokenUsageSummary,
} from '../types/llm.js';
import { ProviderChainRegistry } from './llm/ProviderChainRegistry.js';
import { LlmDiagnostics } from './llm/LlmDiagnostics.js';
import { LangChainStreamRunner, StreamModelToolOptions } from './llm/LangChainStreamRunner.js';
import { MockLlmRunner } from './llm/MockLlmRunner.js';
import { ResumeToolRegistry } from './llm/ResumeToolRegistry.js';
import { RawModelTokenUsage, TokenUsageTracker } from './llm/TokenUsageTracker.js';

export type {
  CanonicalProviderId,
  ChatAttachment,
  ChatInputMessage,
  ChatModelFactory,
  EvaluationSessionMetadata,
  FailoverEvent,
  GapPlaceholderEvent,
  GapReportEvent,
  LlmServiceOptions,
  ModelChainEntry,
  ModelConfigIssueCode,
  ModelConfigStatus,
  ProviderMetadata,
  RawToolCallRecord,
  ResumeContextPayload,
  ResumeEditSuggestionEvent,
  ResumeSuggestionOperation,
  StreamExecutionCallbacks,
  StreamExecutionOptions,
  StreamExecutionResult,
  StreamStatusEvent,
  StreamStatusPhase,
  TokenUsageSource,
  TokenUsageSummary,
};

/**
 * Orchestrates ordered model-to-model LLM execution, credential validation, streaming,
 * runtime error diagnosis, and local mock fallback.
 */
export class LlmService extends BaseService {
  private readonly entries: ModelChainEntry[];
  private readonly chainItems: ChainBuildItem[];
  private readonly requestTimeoutMs: number;
  private readonly registry: ProviderChainRegistry;
  private readonly diagnostics: LlmDiagnostics;
  private readonly streamRunner: LangChainStreamRunner;
  private readonly mockRunner: MockLlmRunner;
  private readonly toolRegistry: ResumeToolRegistry;
  private readonly tokenTracker: TokenUsageTracker;

  /**
   * Initializes the LLM service with runtime configuration and an ordered model priority chain.
   */
  constructor(
    config: ConfigService = ConfigService.getInstance(),
    options: LlmServiceOptions = {}
  ) {
    super();

    const mockDelayMs = this.resolveOption(options.mockDelayMs, 30);
    const defaultTimeout = this.resolveOption(config.llmRequestTimeoutMs, 20000);
    this.requestTimeoutMs = this.resolveOption(options.requestTimeoutMs, defaultTimeout);

    const defaultWaitNotice = this.resolveOption(config.llmWaitNoticeIntervalMs, 3000);
    const waitNoticeIntervalMs = this.resolveOption(
      options.waitNoticeIntervalMs,
      defaultWaitNotice
    );

    const defaultRetries = this.resolveOption(config.llmMaxRetries, 0);
    const maxRetries = this.resolveOption(options.maxRetries, defaultRetries);

    let modelFactory: ChatModelFactory;
    if (options.modelFactory) {
      modelFactory = options.modelFactory;
    } else {
      modelFactory = (entry, cfg) => {
        return LangChainStreamRunner.defaultModelFactory(entry, cfg, maxRetries);
      };
    }

    let rawModelIds = LLM_PRIORITY_CHAIN;
    if (options.modelIds) {
      rawModelIds = options.modelIds;
    }

    this.registry = new ProviderChainRegistry(config);
    const built = this.registry.buildModelEntries(rawModelIds);
    this.entries = built.entries;
    this.chainItems = built.chainItems;

    this.diagnostics = new LlmDiagnostics(config, this.requestTimeoutMs);
    this.streamRunner = new LangChainStreamRunner({
      config,
      modelFactory,
      requestTimeoutMs: this.requestTimeoutMs,
      waitNoticeIntervalMs,
    });
    this.toolRegistry = new ResumeToolRegistry();
    this.mockRunner = new MockLlmRunner(config.mockTempDir, mockDelayMs, this.toolRegistry);
    this.tokenTracker = new TokenUsageTracker();
  }

  /**
   * Returns cumulative token spend summaries recorded across all invoked models.
   */
  public getTokenUsageSummaries(): TokenUsageSummary[] {
    return this.tokenTracker.getUsageByModel();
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
    return this.registry.getModelConfigStatuses(this.chainItems);
  }

  /**
   * Returns only the models in the priority chain that are not configured properly.
   */
  public getUnconfiguredModels(): ModelConfigStatus[] {
    const statuses = this.getModelConfigStatuses();
    return statuses.filter((status) => {
      return !status.configured;
    });
  }

  /**
   * Logs a human-readable summary of configured and misconfigured models to the server console.
   */
  public logConfigurationReport(): void {
    const statuses = this.getModelConfigStatuses();
    this.diagnostics.logConfigurationReport(statuses);
  }

  /**
   * Streams a chat completion across the configured model priority chain until one succeeds.
   */
  public async executeStream(
    messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks = {},
    abortSignal?: AbortSignal,
    options?: StreamExecutionOptions
  ): Promise<StreamExecutionResult> {
    const failoverHistory: FailoverEvent[] = [];
    const skippedModels: ModelConfigStatus[] = [];
    const attemptedModels: string[] = [];

    for (let i = 0; i < this.entries.length; i++) {
      if (abortSignal && abortSignal.aborted) {
        throw new Error('Request aborted by client.');
      }

      const entry = this.entries[i];
      const configStatus = this.registry.getEntryConfigStatus(entry);

      if (!configStatus.configured) {
        skippedModels.push(configStatus);
        this.logSkippedModel(entry, configStatus);
        continue;
      }

      attemptedModels.push(`${entry.providerId}:${entry.model}`);
      const nextEntry = this.findNextConfiguredEntry(i + 1);
      const metadata: ProviderMetadata = {
        id: entry.providerId,
        brandName: entry.brandName,
        brandColor: entry.brandColor,
        model: entry.model,
      };

      try {
        const execution = await this.attemptEntryExecution(
          entry,
          metadata,
          messages,
          callbacks,
          abortSignal,
          options?.resumeContext
        );

        return {
          content: execution.content,
          provider: metadata,
          failoverHistory,
          usage: execution.usage,
          attemptedModels,
        };
      } catch (err: unknown) {
        if (abortSignal && abortSignal.aborted) {
          console.warn(
            `[LlmService] Stream aborted while waiting on [${entry.brandName}] (${entry.model}).`
          );
          throw this.normalizeError(err);
        }

        const failoverEvent = this.recordEntryFailure(entry, nextEntry, err);
        failoverHistory.push(failoverEvent);
        if (callbacks.onFailover) {
          callbacks.onFailover(failoverEvent);
        }
      }
    }

    throw this.buildChainExhaustedError(failoverHistory, skippedModels);
  }

  /**
   * Deletes the runtime temporary directory created by the local mock fallback.
   */
  public cleanupMockRuntime(): void {
    this.mockRunner.cleanup();
  }

  /**
   * Executes a single configured chain entry and emits connecting, metadata, tool, and chunk callbacks.
   */
  private async attemptEntryExecution(
    entry: ModelChainEntry,
    metadata: ProviderMetadata,
    messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks,
    abortSignal?: AbortSignal,
    resumeContext?: ResumeContextPayload
  ): Promise<{ content: string; usage: TokenUsageSummary }> {
    this.logAttemptStart(entry);
    this.emitConnectingStatus(entry, callbacks.onStatus);

    let metaEmitted = false;
    const emitChunk = (chunk: string) => {
      if (!metaEmitted) {
        if (callbacks.onMeta) {
          callbacks.onMeta(metadata);
        }
        metaEmitted = true;
      }
      if (callbacks.onChunk) {
        callbacks.onChunk(chunk);
      }
    };

    let rawUsage: RawModelTokenUsage | null = null;
    let resultText: string;
    if (entry.providerId === 'mock') {
      resultText = await this.mockRunner.streamResponse(
        messages,
        emitChunk,
        resumeContext,
        callbacks
      );
    } else {
      const toolOptions: StreamModelToolOptions = {
        onUsage: (usage) => {
          rawUsage = usage;
        },
      };
      if (resumeContext) {
        toolOptions.tools = this.toolRegistry.getTools();
        toolOptions.onToolCalls = (invocations) => {
          if (callbacks.onToolCalls) {
            callbacks.onToolCalls(invocations);
          }
          this.toolRegistry.dispatchToolInvocations(invocations, callbacks);
        };
      }

      resultText = await this.streamRunner.streamModel(
        entry,
        messages,
        emitChunk,
        callbacks.onStatus,
        abortSignal,
        toolOptions
      );
    }

    if (!metaEmitted && callbacks.onMeta) {
      callbacks.onMeta(metadata);
    }

    const usageSummary = this.recordEntryTokenUsage(entry, messages, resultText, rawUsage);
    if (callbacks.onUsage) {
      callbacks.onUsage(usageSummary);
    }

    console.log(
      `[LlmService] Successfully generated response using [${entry.brandName}] (${entry.model}) — ` +
        `${usageSummary.totalTokens} tokens (${usageSummary.source}).`
    );

    return {
      content: resultText,
      usage: usageSummary,
    };
  }

  /**
   * Records provider-reported or character-estimated token usage for a completed model execution.
   */
  private recordEntryTokenUsage(
    entry: ModelChainEntry,
    messages: ChatInputMessage[],
    resultText: string,
    rawUsage: RawModelTokenUsage | null
  ): TokenUsageSummary {
    if (rawUsage && (rawUsage.inputTokens > 0 || rawUsage.outputTokens > 0 || rawUsage.totalTokens > 0)) {
      let inputTokens = rawUsage.inputTokens;
      if (inputTokens <= 0) {
        inputTokens = this.tokenTracker.estimateMessagesTokens(messages);
      }
      let outputTokens = rawUsage.outputTokens;
      if (outputTokens <= 0) {
        outputTokens = this.tokenTracker.estimateTokens(resultText);
      }
      return this.tokenTracker.recordUsage(
        entry,
        inputTokens,
        outputTokens,
        'provider_usage',
        rawUsage.totalTokens
      );
    }

    const estimatedInput = this.tokenTracker.estimateMessagesTokens(messages);
    const estimatedOutput = this.tokenTracker.estimateTokens(resultText);
    return this.tokenTracker.recordUsage(entry, estimatedInput, estimatedOutput, 'estimated');
  }

  /**
   * Logs a warning when an entry in the chain lacks valid configuration and is skipped.
   */
  private logSkippedModel(entry: ModelChainEntry, configStatus: ModelConfigStatus): void {
    let suggestionText = '';
    if (configStatus.suggestion) {
      suggestionText = ` ${configStatus.suggestion}`;
    }
    const detail = `${configStatus.reason}${suggestionText}`;
    const trimmedDetail = detail.trim();
    console.warn(
      `[LlmService] Skipping [${entry.brandName}] '${entry.providerId}:${entry.model}': ${trimmedDetail}`
    );
  }

  /**
   * Logs the start of a generation attempt for either an external model or the local mock runtime.
   */
  private logAttemptStart(entry: ModelChainEntry): void {
    if (entry.providerId === 'mock') {
      console.log(
        `[LlmService] Attempting generation with [${entry.brandName}] (model: ${entry.model})...`
      );
      return;
    }

    const timeoutSeconds = Math.max(1, Math.round(this.requestTimeoutMs / 1000));
    console.log(
      `[LlmService] Attempting generation with [${entry.brandName}] (model: ${entry.model}) ` +
        `— waiting up to ${timeoutSeconds}s for response...`
    );
  }

  /**
   * Emits the initial `connecting` status event for the model currently being attempted.
   */
  private emitConnectingStatus(
    entry: ModelChainEntry,
    onStatus?: (status: StreamStatusEvent) => void
  ): void {
    if (!onStatus) {
      return;
    }

    const currentDate = new Date();
    const timestamp = currentDate.toISOString();
    const timeoutSeconds = Math.max(1, Math.round(this.requestTimeoutMs / 1000));

    if (entry.providerId === 'mock') {
      onStatus({
        providerId: entry.providerId,
        brandName: entry.brandName,
        model: entry.model,
        phase: 'connecting',
        message: `Generating response with ${entry.brandName} (${entry.model})...`,
        elapsedMs: 0,
        timestamp,
      });
      return;
    }

    onStatus({
      providerId: entry.providerId,
      brandName: entry.brandName,
      model: entry.model,
      phase: 'connecting',
      message:
        `Waiting for response from ${entry.brandName} (${entry.model})... ` +
        `(timeout in ${timeoutSeconds}s)`,
      elapsedMs: 0,
      timeoutMs: this.requestTimeoutMs,
      timestamp,
    });
  }

  /**
   * Diagnoses an upstream failure, logs it to the server terminal, and builds a `FailoverEvent`.
   */
  private recordEntryFailure(
    entry: ModelChainEntry,
    nextEntry: ModelChainEntry | null,
    err: unknown
  ): FailoverEvent {
    let errorMessage: string;
    let stackTrace: string | undefined;

    if (err instanceof Error) {
      errorMessage = err.message;
      stackTrace = err.stack;
    } else {
      errorMessage = String(err);
    }

    const currentDate = new Date();
    const timestamp = currentDate.toISOString();
    const failedLabel = `${entry.brandName} (${entry.model})`;

    let nextLabel: string | undefined;
    if (nextEntry) {
      nextLabel = `${nextEntry.brandName} (${nextEntry.model})`;
    }

    const diagnosis = this.diagnostics.diagnoseRuntimeError(entry, errorMessage);

    let nextModelLogLabel = 'None (End of Chain)';
    if (nextLabel) {
      nextModelLogLabel = nextLabel;
    }

    this.diagnostics.printServerErrorLog({
      timestamp,
      failedModel: failedLabel,
      error: errorMessage,
      diagnosis,
      stack: stackTrace,
      nextModel: nextModelLogLabel,
    });

    const failoverEvent: FailoverEvent = {
      failedProvider: failedLabel,
      error: errorMessage,
      timestamp,
      nextProvider: nextLabel,
    };

    if (diagnosis) {
      failoverEvent.diagnosis = diagnosis;
    }

    return failoverEvent;
  }

  /**
   * Constructs a fatal `Error` summarizing all attempted and skipped models when the chain is exhausted.
   */
  private buildChainExhaustedError(
    failoverHistory: FailoverEvent[],
    skippedModels: ModelConfigStatus[]
  ): Error {
    let attemptedPart = 'No external or fallback models were configured to execute.';
    if (failoverHistory.length > 0) {
      const attemptedNames = failoverHistory.map((item) => {
        return item.failedProvider;
      });
      const joinedAttempted = attemptedNames.join(', ');
      attemptedPart = `Attempted: ${joinedAttempted}.`;
    }

    let skippedPart = '';
    if (skippedModels.length > 0) {
      const skippedLabels = skippedModels.map((status) => {
        return `${status.providerId}:${status.model} (${status.reason})`;
      });
      const joinedSkipped = skippedLabels.join('; ');
      skippedPart = ` Unconfigured/skipped: ${joinedSkipped}.`;
    }

    const fatalMessage = `All models in the priority chain failed. ${attemptedPart}${skippedPart}`;
    console.error(`\n[LlmService] 🚨 FATAL: ${fatalMessage}\n`);
    return new Error(fatalMessage);
  }

  /**
   * Finds the next configured model entry after `startIndex` for failover reporting.
   */
  private findNextConfiguredEntry(startIndex: number): ModelChainEntry | null {
    for (let j = startIndex; j < this.entries.length; j++) {
      const candidate = this.entries[j];
      const status = this.registry.getEntryConfigStatus(candidate);
      if (status.configured) {
        return candidate;
      }
    }
    return null;
  }

  /**
   * Returns `value` when defined; otherwise returns `fallback`.
   */
  private resolveOption<T>(value: T | undefined, fallback: T): T {
    if (value !== undefined) {
      return value;
    }
    return fallback;
  }

  /**
   * Normalizes an unknown thrown value into an `Error` instance.
   */
  private normalizeError(err: unknown): Error {
    if (err instanceof Error) {
      return err;
    }
    return new Error(String(err));
  }
}
