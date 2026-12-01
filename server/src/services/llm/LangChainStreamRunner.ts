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

import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, BaseMessage, HumanMessage, SystemMessage } from '@langchain/core/messages';
import { ChatAnthropic } from '@langchain/anthropic';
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
    externalAbortSignal?: AbortSignal
  ): Promise<string> {
    const model = this.modelFactory(entry, this.config);
    const langChainMessages = this.toLangChainMessages(messages);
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
      const stream = await this.raceWithTimeoutAndAbort(
        model.stream(langChainMessages, { signal: attemptController.signal }),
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

      return await this.consumeStreamChunks(
        entry,
        stream,
        attemptController,
        progress,
        onChunk
      );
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
   * Consumes chunks from an opened async iterable stream until completion or timeout/abort.
   */
  private async consumeStreamChunks(
    entry: ModelChainEntry,
    stream: AsyncIterable<unknown>,
    attemptController: AbortController,
    progress: StreamProgressState,
    onChunk: (chunk: string) => void
  ): Promise<string> {
    const iterator = stream[Symbol.asyncIterator]();
    let accumulatedText = '';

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
        const text = this.extractChunkText(nextResult.value);
        if (text) {
          progress.hasReceivedText = true;
          accumulatedText += text;
          onChunk(text);
        }
      }
    } finally {
      // Best-effort iterator cleanup if an abort or timeout exited the loop early.
      if (iterator.return) {
        const closePromise = iterator.return();
        await closePromise.catch(() => {});
      }
    }

    return accumulatedText;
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
   * Converts domain chat messages into LangChain `BaseMessage` instances.
   */
  private toLangChainMessages(messages: ChatInputMessage[]): BaseMessage[] {
    return messages.map((message) => {
      switch (message.role) {
        case 'user':
          return new HumanMessage(message.content);
        case 'assistant':
          return new AIMessage(message.content);
        case 'system':
          return new SystemMessage(message.content);
        default:
          return new HumanMessage(message.content);
      }
    });
  }
}
