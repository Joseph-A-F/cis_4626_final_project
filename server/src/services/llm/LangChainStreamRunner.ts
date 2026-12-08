/**
 * @file LangChainStreamRunner.ts
 * @description Executes and streams responses from LangChain chat models with timeout and abort guards.
 *
 * Purpose:
 * Encapsulates LangChain provider instantiation, message conversion, chunk text extraction,
 * periodic wait-notice reporting, and timeout/abort race protection for upstream model calls.
 *
 * How it accomplishes this:
 * 1. Converts domain `ChatInputMessage` items to LangChain `BaseMessage` instances.
 * 2. Instantiates the requested LangChain `BaseChatModel` via `modelFactory`.
 * 3. Wraps initial stream opening and every iterator `.next()` call with `raceWithTimeoutAndAbort`.
 * 4. Emits periodic `waiting` status notices while upstream responses are pending and cleans up timers/listeners.
 */

import { ChatAnthropic } from '@langchain/anthropic';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import {
  AIMessage,
  BaseMessage,
  ContentBlock,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages';
import { Runnable } from '@langchain/core/runnables';
import { DynamicStructuredTool } from '@langchain/core/tools';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatOllama } from '@langchain/ollama';
import { ChatOpenAI } from '@langchain/openai';
import { ConfigService } from '../../core/ConfigService.js';
import {
  ChatInputMessage,
  ChatModelFactory,
  ModelChainEntry,
  StreamStatusEvent,
} from '../../types/llm.js';
import { ParsedToolInvocation } from './ResumeToolRegistry.js';
import { RawModelTokenUsage } from './TokenUsageTracker.js';

/**
 * Configuration options for `LangChainStreamRunner`.
 */
export interface LangChainStreamRunnerOptions {
  config: ConfigService;
  modelFactory: ChatModelFactory;
  requestTimeoutMs: number;
  waitNoticeIntervalMs: number;
}

/**
 * Mutable progress state tracked while waiting on and consuming a LangChain stream.
 */
interface StreamProgressState {
  attemptStart: number;
  lastActivityAt: number;
  hasOpenedStream: boolean;
  hasReceivedText: boolean;
}

/**
 * Optional tool-binding hooks passed into `LangChainStreamRunner.streamModel()`.
 */
export interface StreamModelToolOptions {
  /** LangChain tools bound to the model when workspace resume context is present. */
  tools?: DynamicStructuredTool[];
  /** Callback invoked with completed tool calls accumulated during streaming. */
  onToolCalls?: (invocations: ParsedToolInvocation[]) => void;
  /** Callback invoked with provider-reported `usage_metadata` counts when emitted by the stream. */
  onUsage?: (usage: RawModelTokenUsage) => void;
}

/**
 * Mutable accumulator tracking partial streamed `tool_call_chunks` and complete `tool_calls`.
 */
interface AccumulatedToolEntry {
  id?: string;
  name: string;
  rawArgs: string;
  parsedArgs?: Record<string, unknown>;
}

/**
 * Aggregated result from a single streamed LLM pass before dispatching tool callbacks.
 */
interface SingleStreamPassResult {
  text: string;
  toolCalls: ParsedToolInvocation[];
  usage: RawModelTokenUsage;
}

/**
 * Streams completions from LangChain-backed models with timeout protection and wait notices.
 */
export class LangChainStreamRunner {
  private readonly config: ConfigService;
  private readonly modelFactory: ChatModelFactory;
  private readonly requestTimeoutMs: number;
  private readonly waitNoticeIntervalMs: number;

  /**
   * Initializes the stream runner with runtime configuration, model factory, and timeout budgets.
   */
  constructor(options: LangChainStreamRunnerOptions) {
    this.config = options.config;
    this.modelFactory = options.modelFactory;
    this.requestTimeoutMs = options.requestTimeoutMs;
    this.waitNoticeIntervalMs = options.waitNoticeIntervalMs;
  }

  /**
   * Default factory instantiating the appropriate LangChain chat model for a chain entry.
   */
  public static defaultModelFactory(
    entry: ModelChainEntry,
    config: ConfigService,
    maxRetries: number = 0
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
   * Invokes and streams tokens from a LangChain-backed chat model entry with timeout protection.
   */
  public async streamModel(
    entry: ModelChainEntry,
    messages: ChatInputMessage[],
    onChunk: (chunk: string) => void,
    onStatus?: (status: StreamStatusEvent) => void,
    externalAbortSignal?: AbortSignal,
    toolOptions?: StreamModelToolOptions
  ): Promise<string> {
    const model = this.modelFactory(entry, this.config);
    const langChainMessages = this.toLangChainMessages(messages);
    const runnable = this.resolveRunnable(model, toolOptions?.tools);
    const attemptController = new AbortController();

    // Forward external client disconnects onto the per-attempt controller so upstream calls cancel.
    const forwardAbort = () => {
      const reason = this.buildAbortError(externalAbortSignal?.reason, 'Request aborted by client.');
      attemptController.abort(reason);
    };

    if (externalAbortSignal) {
      if (externalAbortSignal.aborted) {
        forwardAbort();
      } else {
        externalAbortSignal.addEventListener('abort', forwardAbort, { once: true });
      }
    }

    const now = Date.now();
    const progress: StreamProgressState = {
      attemptStart: now,
      lastActivityAt: now,
      hasOpenedStream: false,
      hasReceivedText: false,
    };

    const waitTimer = this.startWaitNoticeTimer(entry, progress, onStatus);

    try {
      const firstPass = await this.openAndConsumePass(
        entry,
        runnable,
        langChainMessages,
        attemptController,
        progress,
        onChunk
      );

      let finalText = firstPass.text;
      let combinedTools = [...firstPass.toolCalls];
      const combinedUsage: RawModelTokenUsage = { ...firstPass.usage };

      const needsSummaryFollowUp =
        Boolean(toolOptions?.tools && toolOptions.tools.length > 0) &&
        !firstPass.text.trim() &&
        firstPass.toolCalls.length > 0 &&
        firstPass.toolCalls.every((tc) => tc.name === 'emit_gap_summary');

      // Some fast/lite models (e.g., gemini-3.5-flash-lite) stop after calling `emit_gap_summary`
      // expecting a ToolMessage acknowledgment before issuing gap placeholders and chat prose.
      if (needsSummaryFollowUp) {
        const followUpMessages = this.buildSummaryAckMessages(langChainMessages, firstPass.toolCalls);
        try {
          const secondPass = await this.openAndConsumePass(
            entry,
            runnable,
            followUpMessages,
            attemptController,
            progress,
            onChunk
          );
          if (secondPass.text) {
            finalText += secondPass.text;
          }
          if (secondPass.toolCalls.length > 0) {
            combinedTools = [...combinedTools, ...secondPass.toolCalls];
          }
          combinedUsage.inputTokens += secondPass.usage.inputTokens;
          combinedUsage.outputTokens += secondPass.usage.outputTokens;
          combinedUsage.totalTokens += secondPass.usage.totalTokens;
        } catch (followUpErr: unknown) {
          if (attemptController.signal.aborted) {
            throw followUpErr;
          }
          console.warn(
            `[LlmService] Follow-up turn after emit_gap_summary failed on [${entry.brandName}] (${entry.model}); ` +
              'keeping initial gap summary.',
            followUpErr
          );
        }
      }

      if (toolOptions?.onToolCalls && combinedTools.length > 0) {
        toolOptions.onToolCalls(combinedTools);
      }

      const hasUsage =
        combinedUsage.inputTokens > 0 ||
        combinedUsage.outputTokens > 0 ||
        combinedUsage.totalTokens > 0;
      if (toolOptions?.onUsage && hasUsage) {
        toolOptions.onUsage(combinedUsage);
      }

      return finalText;
    } finally {
      if (waitTimer) {
        clearInterval(waitTimer);
      }
      if (externalAbortSignal) {
        externalAbortSignal.removeEventListener('abort', forwardAbort);
      }
    }
  }

  /**
   * Opens a stream pass with timeout protection and consumes all emitted text, tool calls, and usage.
   */
  private async openAndConsumePass(
    entry: ModelChainEntry,
    runnable: Runnable,
    langChainMessages: BaseMessage[],
    attemptController: AbortController,
    progress: StreamProgressState,
    onChunk: (chunk: string) => void
  ): Promise<SingleStreamPassResult> {
    const stream = await this.raceWithTimeoutAndAbort(
      runnable.stream(langChainMessages, { signal: attemptController.signal }),
      this.requestTimeoutMs,
      attemptController.signal,
      () => {
        const timeoutErr = new Error(this.formatTimeoutError(entry, 'initial API response'));
        attemptController.abort(timeoutErr);
        return timeoutErr;
      }
    );

    progress.hasOpenedStream = true;
    progress.lastActivityAt = Date.now();

    return this.consumeStreamChunks(
      entry,
      stream,
      attemptController,
      progress,
      onChunk
    );
  }

  /**
   * Appends a tool-call AIMessage and ToolMessage acknowledgments after a summary-only turn.
   */
  private buildSummaryAckMessages(
    baseMessages: BaseMessage[],
    summaryCalls: ParsedToolInvocation[]
  ): BaseMessage[] {
    const normalizedCalls = summaryCalls.map((tc, idx) => {
      let callId = `call_summary_${idx}`;
      if (tc.id) {
        callId = tc.id;
      }
      return {
        id: callId,
        name: tc.name,
        args: tc.args,
        type: 'tool_call' as const,
      };
    });

    const aiMessage = new AIMessage({
      content: '',
      tool_calls: normalizedCalls,
    });

    const toolMessages = normalizedCalls.map((tc) => {
      return new ToolMessage({
        tool_call_id: tc.id,
        content:
          '{"recorded":true,"nextStep":"Now call insert_gap_placeholder for each missing requirement, call propose_resume_edit only for already-evidenced bullets, and write a concise chat summary with follow-up questions."}',
      });
    });

    return [...baseMessages, aiMessage, ...toolMessages];
  }

  /**
   * Binds resume-editing tools to the chat model when provided and supported.
   */
  private resolveRunnable(
    model: BaseChatModel,
    tools?: DynamicStructuredTool[]
  ): Runnable {
    if (tools && tools.length > 0 && typeof model.bindTools === 'function') {
      return model.bindTools(tools);
    }
    return model;
  }

  /**
   * Consumes chunks from an opened async iterable stream until completion or timeout/abort.
   */
  private async consumeStreamChunks(
    entry: ModelChainEntry,
    stream: AsyncIterable<unknown>,
    attemptController: AbortController,
    progress: StreamProgressState,
    onChunk: (chunk: string) => void
  ): Promise<SingleStreamPassResult> {
    const iterator = stream[Symbol.asyncIterator]();
    let accumulatedText = '';
    const toolMap = new Map<string, AccumulatedToolEntry>();
    const idToKey = new Map<string, string>();
    const usageTotals: RawModelTokenUsage = {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
    };

    try {
      while (true) {
        const nextResult = await this.raceWithTimeoutAndAbort(
          iterator.next(),
          this.requestTimeoutMs,
          attemptController.signal,
          () => {
            const stage = this.describeTimeoutStage(progress.hasReceivedText);
            const timeoutErr = new Error(this.formatTimeoutError(entry, stage));
            attemptController.abort(timeoutErr);
            return timeoutErr;
          }
        );

        if (nextResult.done) {
          break;
        }

        progress.lastActivityAt = Date.now();
        this.collectToolChunks(nextResult.value, toolMap, idToKey);
        this.collectChunkUsage(nextResult.value, usageTotals);
        const text = this.extractChunkText(nextResult.value);
        if (text) {
          progress.hasReceivedText = true;
          accumulatedText += text;
          onChunk(text);
        }
      }
    } finally {
      // Best-effort non-blocking iterator cleanup so stalled upstream streams cannot hang teardown.
      if (iterator.return) {
        const closePromise = iterator.return();
        void closePromise.catch(() => {});
      }
    }

    let parsedTools: ParsedToolInvocation[] = [];
    if (toolMap.size > 0) {
      parsedTools = this.finalizeToolInvocations(toolMap);
    }

    return {
      text: accumulatedText,
      toolCalls: parsedTools,
      usage: usageTotals,
    };
  }

  /**
   * Collects normalized `usage_metadata` token counts from streamed `AIMessageChunk` payloads.
   */
  private collectChunkUsage(chunk: unknown, totals: RawModelTokenUsage): void {
    if (!chunk || typeof chunk !== 'object') {
      return;
    }

    const record = chunk as {
      usage_metadata?: {
        input_tokens?: unknown;
        output_tokens?: unknown;
        total_tokens?: unknown;
      };
    };

    const meta = record.usage_metadata;
    if (!meta || typeof meta !== 'object') {
      return;
    }

    if (typeof meta.input_tokens === 'number' && meta.input_tokens > totals.inputTokens) {
      totals.inputTokens = meta.input_tokens;
    }
    if (typeof meta.output_tokens === 'number' && meta.output_tokens > totals.outputTokens) {
      totals.outputTokens = meta.output_tokens;
    }
    if (typeof meta.total_tokens === 'number' && meta.total_tokens > totals.totalTokens) {
      totals.totalTokens = meta.total_tokens;
    }
  }

  /**
   * Starts an interval timer that emits periodic progress notices while an upstream model is idle.
   */
  private startWaitNoticeTimer(
    entry: ModelChainEntry,
    progress: StreamProgressState,
    onStatus?: (status: StreamStatusEvent) => void
  ): ReturnType<typeof setInterval> | null {
    if (this.waitNoticeIntervalMs <= 0) {
      return null;
    }

    return setInterval(() => {
      const now = Date.now();
      const idleMs = now - progress.lastActivityAt;

      if (progress.hasReceivedText && idleMs < this.waitNoticeIntervalMs) {
        return;
      }

      const elapsedMs = now - progress.attemptStart;
      const elapsedSec = Math.max(1, Math.round(elapsedMs / 1000));
      const remainingSec = Math.max(0, Math.ceil((this.requestTimeoutMs - idleMs) / 1000));
      const waitTarget = this.describeWaitTarget(progress.hasOpenedStream, progress.hasReceivedText);

      console.log(
        `[LlmService] ⏳ Waiting for ${waitTarget} [${entry.brandName}] (${entry.model}) — ` +
          `${elapsedSec}s elapsed (timing out in ${remainingSec}s)...`
      );

      if (onStatus) {
        const currentDate = new Date();
        const timestamp = currentDate.toISOString();
        onStatus({
          providerId: entry.providerId,
          brandName: entry.brandName,
          model: entry.model,
          phase: 'waiting',
          message:
            `Waiting for ${waitTarget} from ${entry.brandName} (${entry.model}) — ` +
            `${elapsedSec}s elapsed (timeout in ${remainingSec}s)...`,
          elapsedMs,
          timeoutMs: this.requestTimeoutMs,
          timestamp,
        });
      }
    }, this.waitNoticeIntervalMs);
  }

  /**
   * Describes which stage of streaming the runner is currently waiting on for wait-notice messages.
   */
  private describeWaitTarget(hasOpenedStream: boolean, hasReceivedText: boolean): string {
    if (!hasOpenedStream) {
      return 'initial response from upstream API';
    }
    if (!hasReceivedText) {
      return 'first text token from model';
    }
    return 'next streamed token';
  }

  /**
   * Returns a human-readable stage label used when formatting mid-stream timeout errors.
   */
  private describeTimeoutStage(hasReceivedText: boolean): string {
    if (hasReceivedText) {
      return 'next streamed chunk';
    }
    return 'first text token';
  }

  /**
   * Formats a consistent timeout error message including the configured timeout duration in seconds.
   */
  private formatTimeoutError(entry: ModelChainEntry, stage: string): string {
    const timeoutSeconds = Math.max(1, Math.round(this.requestTimeoutMs / 1000));
    return (
      `Request timed out after ${timeoutSeconds}s while waiting for ${stage} ` +
      `from ${entry.brandName} (${entry.model}).`
    );
  }

  /**
   * Normalizes an `AbortSignal.reason` into an `Error` instance.
   */
  private buildAbortError(reason: unknown, defaultMessage: string): Error {
    if (reason instanceof Error) {
      return reason;
    }
    if (reason) {
      return new Error(String(reason));
    }
    return new Error(defaultMessage);
  }

  /**
   * Races an asynchronous upstream promise against a timeout timer and an `AbortSignal`.
   */
  private async raceWithTimeoutAndAbort<T>(
    promise: Promise<T>,
    timeoutMs: number,
    signal: AbortSignal | undefined,
    buildTimeoutError: () => Error
  ): Promise<T> {
    if (signal && signal.aborted) {
      throw this.buildAbortError(signal.reason, 'Request aborted.');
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
          reject(this.buildAbortError(signal.reason, 'Request aborted.'));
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
      const textParts = record.content.map((part) => {
        return this.extractPartText(part);
      });
      return textParts.join('');
    }

    if (typeof record.text === 'string') {
      return record.text;
    }

    return '';
  }

  /**
   * Extracts text from a single content-block entry inside an array-shaped LangChain chunk.
   */
  private extractPartText(part: unknown): string {
    if (typeof part === 'string') {
      return part;
    }
    if (part && typeof part === 'object' && 'text' in part) {
      const textVal = (part as { text?: unknown }).text;
      if (typeof textVal === 'string') {
        return textVal;
      }
    }
    return '';
  }

  /**
   * Accumulates partial `tool_call_chunks` and complete `tool_calls` from an `AIMessageChunk`.
   */
  private collectToolChunks(
    chunk: unknown,
    toolMap: Map<string, AccumulatedToolEntry>,
    idToKey: Map<string, string>
  ): void {
    if (!chunk || typeof chunk !== 'object') {
      return;
    }

    const record = chunk as {
      tool_call_chunks?: Array<{
        index?: number;
        id?: string;
        name?: string;
        args?: string;
      }>;
      tool_calls?: Array<{
        id?: string;
        name?: string;
        args?: Record<string, unknown>;
      }>;
    };

    if (Array.isArray(record.tool_call_chunks)) {
      for (let i = 0; i < record.tool_call_chunks.length; i++) {
        const tc = record.tool_call_chunks[i];
        let key = `idx-${i}`;
        if (tc.index !== undefined) {
          key = `idx-${tc.index}`;
        } else if (tc.id) {
          key = idToKey.get(tc.id) || tc.id;
        }
        if (tc.id) {
          idToKey.set(tc.id, key);
        }

        const existing = toolMap.get(key) || { name: '', rawArgs: '' };
        if (tc.id && !existing.id) {
          existing.id = tc.id;
        }
        if (tc.name) {
          existing.name = tc.name;
        }
        if (typeof tc.args === 'string') {
          existing.rawArgs += tc.args;
        }
        toolMap.set(key, existing);
      }
    }

    if (Array.isArray(record.tool_calls)) {
      for (let i = 0; i < record.tool_calls.length; i++) {
        const tool_call = record.tool_calls[i];
        if (!tool_call.name) {
          continue;
        }

        const hasNonEmptyArgs =
          Boolean(tool_call.args) &&
          typeof tool_call.args === 'object' &&
          Object.keys(tool_call.args).length > 0;

        let key = `complete-${i}-${tool_call.name}`;
        if (tool_call.id) {
          const mappedKey = idToKey.get(tool_call.id);
          if (mappedKey) {
            key = mappedKey;
          } else {
            key = tool_call.id;
          }
        }

        if (!toolMap.has(key)) {
          const indexFallbackKey = `idx-${i}`;
          const indexEntry = toolMap.get(indexFallbackKey);
          if (indexEntry && indexEntry.name === tool_call.name) {
            key = indexFallbackKey;
            if (tool_call.id) {
              idToKey.set(tool_call.id, key);
            }
          }
        }

        const existing = toolMap.get(key) || { name: tool_call.name, rawArgs: '' };
        if (tool_call.id && !existing.id) {
          existing.id = tool_call.id;
        }
        existing.name = tool_call.name;
        if (hasNonEmptyArgs && tool_call.args) {
          existing.parsedArgs = tool_call.args;
        }
        toolMap.set(key, existing);
      }
    }
  }

  /**
   * Converts accumulated raw tool call buffers into parsed `ParsedToolInvocation` objects.
   */
  private finalizeToolInvocations(
    toolMap: Map<string, AccumulatedToolEntry>
  ): ParsedToolInvocation[] {
    const results: ParsedToolInvocation[] = [];

    for (const entry of toolMap.values()) {
      if (!entry.name) {
        continue;
      }

      if (entry.parsedArgs && Object.keys(entry.parsedArgs).length > 0) {
        results.push({
          id: entry.id,
          name: entry.name,
          args: entry.parsedArgs,
        });
        continue;
      }

      if (entry.rawArgs.trim()) {
        try {
          const parsed = JSON.parse(entry.rawArgs) as Record<string, unknown>;
          if (parsed && typeof parsed === 'object') {
            results.push({
              id: entry.id,
              name: entry.name,
              args: parsed,
            });
          }
        } catch {
          // Ignore incomplete tool-call JSON fragments when a stream ends early.
        }
      }
    }

    return results;
  }

  /**
   * Converts domain chat messages (including screenshot image attachments) into LangChain `BaseMessage` instances.
   */
  private toLangChainMessages(messages: ChatInputMessage[]): BaseMessage[] {
    return messages.map((message) => {
      switch (message.role) {
        case 'user':
          return this.buildHumanMessage(message);
        case 'assistant':
          return new AIMessage(message.content);
        case 'system':
          return new SystemMessage(message.content);
        default:
          return new HumanMessage(message.content);
      }
    });
  }

  /**
   * Builds a plain or multimodal `HumanMessage` when image screenshot attachments are present.
   */
  private buildHumanMessage(message: ChatInputMessage): HumanMessage {
    const imageAttachments = (message.attachments || []).filter((att) => {
      return att.kind === 'image';
    });

    if (imageAttachments.length === 0) {
      return new HumanMessage(message.content);
    }

    const contentBlocks: ContentBlock[] = [
      {
        type: 'text',
        text: message.content,
      },
    ];

    for (const img of imageAttachments) {
      contentBlocks.push({
        type: 'image_url',
        image_url: {
          url: `data:${img.mimeType};base64,${img.base64Data}`,
        },
      });
    }

    return new HumanMessage({ content: contentBlocks });
  }
}
