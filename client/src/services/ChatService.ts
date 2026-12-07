/**
 * @file ChatService.ts
 * @description Frontend client service managing chat communication, real-time SSE streaming feeds,
 * resume suggestion events, and failover event dispatching.
 *
 * Purpose:
 * Isolates all `/api/chat` network and Server-Sent Events (SSE) stream-parsing details from
 * React UI components and hooks.
 *
 * How it accomplishes this:
 * 1. Uses `fetch` + `ReadableStream` to consume SSE events (`status`, `failover`, `meta`, `token`,
 *    `gap_report`, `suggestion`, `done`, `error`).
 * 2. Extracts SSE block parsing and event dispatch into small, readable helper methods.
 * 3. Delegates standard JSON REST calls (`getAvailableModels`, `deleteMockRuntime`) through `ApiClient`.
 */

import { ApiClient } from '../core/ApiClient';
import { ConfigService } from '../core/ConfigService';
import {
  ChatAttachment,
  FailoverNotice,
  ModelConfigStatus,
  ProviderMetadata,
  StreamStatusNotice,
  TokenUsageSummary,
} from '../types/chat';
import {
  GapReportSummary,
  ResumeContextPayload,
  ResumeEditSuggestion,
} from '../types/resume';
import { EvaluationSessionMetadata } from '../types/evaluation';

/**
 * Outbound chat turn shape accepted by `ChatService.streamMessage()`.
 */
export interface OutboundChatMessage {
  role: string;
  content: string;
  attachments?: ChatAttachment[];
}

/**
 * Callback handlers invoked during SSE chat streaming.
 */
export interface ChatServiceCallbacks {
  onStatus?: (status: StreamStatusNotice) => void;
  onMeta?: (meta: ProviderMetadata) => void;
  onToken?: (token: string) => void;
  onFailover?: (event: FailoverNotice) => void;
  onGapReport?: (report: GapReportSummary) => void;
  onSuggestion?: (suggestion: ResumeEditSuggestion) => void;
  onUsage?: (usage: TokenUsageSummary) => void;
  onDone?: () => void;
  onError?: (error: string) => void;
}

/**
 * Optional workspace context transmitted alongside a chat stream request.
 */
export interface ChatStreamOptions {
  /** Active Master + tailored resume snapshot for live AI diff generation. */
  resumeContext?: ResumeContextPayload;
  /** Optional evaluation profile/session metadata for server JSON logging. */
  evaluationMeta?: EvaluationSessionMetadata;
}

/**
 * Parsed raw Server-Sent Event frame extracted from a text stream block.
 */
interface ParsedSseBlock {
  eventType: string;
  eventData: string;
}

/**
 * Frontend service responsible for streaming chat exchanges, inspecting available backend models,
 * and managing the mock runtime directory.
 */
export class ChatService {
  private readonly baseUrl: string;
  private readonly apiClient: ApiClient;

  /**
   * Initializes the chat service with runtime configuration and an `ApiClient` instance.
   */
  constructor(
    configService: ConfigService = ConfigService.getInstance(),
    apiClient?: ApiClient
  ) {
    this.baseUrl = configService.apiBaseUrl;
    if (apiClient) {
      this.apiClient = apiClient;
    } else {
      this.apiClient = new ApiClient(configService);
    }
  }

  /**
   * Initiates a real-time Server-Sent Events (SSE) streaming chat request.
   *
   * @param messages - Complete conversation history array to send to the backend.
   * @param callbacks - Event callbacks for incremental tokens, suggestions, gaps, and failover warnings.
   * @param options - Optional workspace resume snapshot enabling live AI diff suggestions.
   */
  public async streamMessage(
    messages: OutboundChatMessage[],
    callbacks: ChatServiceCallbacks = {},
    options?: ChatStreamOptions
  ): Promise<void> {
    const url = `${this.baseUrl}/api/chat/stream`;
    const requestPayload: Record<string, unknown> = { messages };
    if (options && options.resumeContext) {
      requestPayload.resumeContext = options.resumeContext;
    }
    if (options && options.evaluationMeta) {
      requestPayload.evaluationMeta = options.evaluationMeta;
    }

    await this.postAndConsumeSse(url, requestPayload, callbacks);
  }

  /**
   * Triggers a server-initiated resume review SSE stream for a selected evaluation persona.
   */
  public async streamPersonaReview(
    personaId: string,
    payload: {
      sessionId?: string;
      applicationId?: string;
      tailoredResume?: unknown;
    },
    callbacks: ChatServiceCallbacks = {}
  ): Promise<void> {
    const encodedId = encodeURIComponent(personaId);
    const url = `${this.baseUrl}/api/evaluation/personas/${encodedId}/review`;
    await this.postAndConsumeSse(url, payload, callbacks);
  }

  /**
   * Posts a JSON payload to an SSE endpoint and dispatches parsed event blocks to `callbacks`.
   */
  private async postAndConsumeSse(
    url: string,
    requestPayload: Record<string, unknown>,
    callbacks: ChatServiceCallbacks
  ): Promise<void> {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(requestPayload),
    });

    if (!response.ok) {
      const errText = await response.text();
      const extracted = this.extractHttpErrorMessage(errText);
      if (extracted) {
        throw new Error(`HTTP ${response.status}: ${extracted}`);
      }
      throw new Error(`Failed to stream chat: HTTP ${response.status} - ${errText}`);
    }

    if (!response.body) {
      throw new Error('Streaming response body is undefined.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    // Incrementally decode UTF-8 stream chunks and dispatch complete `\n\n`-delimited SSE frames.
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');

        // Keep any trailing partial block in the buffer until the next chunk completes it.
        const trailingPartial = blocks.pop();
        if (trailingPartial) {
          buffer = trailingPartial;
        } else {
          buffer = '';
        }

        for (const block of blocks) {
          this.processRawSseBlock(block, callbacks);
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  /**
   * Fetches the curated LLM priority chain, configuration statuses, and server token usage.
   */
  public async getModelDiagnostics(): Promise<{
    models: ModelConfigStatus[];
    tokenUsage: TokenUsageSummary[];
  }> {
    const result = await this.apiClient.get<{
      models?: ModelConfigStatus[];
      tokenUsage?: TokenUsageSummary[];
    }>('/api/chat/models');

    let models: ModelConfigStatus[] = [];
    if (result.models) {
      models = result.models;
    }

    let tokenUsage: TokenUsageSummary[] = [];
    if (result.tokenUsage) {
      tokenUsage = result.tokenUsage;
    }

    return { models, tokenUsage };
  }

  /**
   * Fetches the curated LLM priority chain and configuration status for each model from the backend.
   */
  public async getAvailableModels(): Promise<ModelConfigStatus[]> {
    const diagnostics = await this.getModelDiagnostics();
    return diagnostics.models;
  }

  /**
   * Requests deletion of the backend mock runtime temporary directory.
   */
  public async deleteMockRuntime(): Promise<{ message: string }> {
    return this.apiClient.delete<{ message: string }>('/api/chat/mock-temp');
  }

  /**
   * Parses a single raw SSE frame and dispatches its JSON payload to the matching callback.
   */
  private processRawSseBlock(block: string, callbacks: ChatServiceCallbacks): void {
    const trimmedBlock = block.trim();
    if (!trimmedBlock) {
      return;
    }

    const parsedBlock = this.parseSseBlock(block);
    if (!parsedBlock.eventData) {
      return;
    }

    this.dispatchSseEvent(parsedBlock.eventType, parsedBlock.eventData, callbacks);
  }

  /**
   * Extracts the `event:` type and `data:` JSON string from a raw SSE frame block.
   */
  private parseSseBlock(block: string): ParsedSseBlock {
    let eventType = 'message';
    let eventData = '';

    const lines = block.split('\n');
    for (const line of lines) {
      if (line.startsWith('event: ')) {
        const rawEvent = line.slice(7);
        eventType = rawEvent.trim();
      } else if (line.startsWith('data: ')) {
        const rawData = line.slice(6);
        eventData = rawData.trim();
      }
    }

    return { eventType, eventData };
  }

  /**
   * Deserializes an SSE JSON payload and invokes the appropriate callback handler.
   */
  private dispatchSseEvent(
    eventType: string,
    eventData: string,
    callbacks: ChatServiceCallbacks
  ): void {
    try {
      const parsed = JSON.parse(eventData) as Record<string, unknown>;

      switch (eventType) {
        case 'status':
          if (callbacks.onStatus) {
            callbacks.onStatus(parsed as unknown as StreamStatusNotice);
          }
          break;
        case 'failover':
          if (callbacks.onFailover) {
            callbacks.onFailover(parsed as unknown as FailoverNotice);
          }
          break;
        case 'meta':
          if (callbacks.onMeta) {
            callbacks.onMeta(parsed as unknown as ProviderMetadata);
          }
          break;
        case 'token':
          if (typeof parsed.chunk === 'string' && callbacks.onToken) {
            callbacks.onToken(parsed.chunk);
          }
          break;
        case 'gap_report':
          if (callbacks.onGapReport) {
            callbacks.onGapReport(parsed as unknown as GapReportSummary);
          }
          break;
        case 'suggestion':
          if (callbacks.onSuggestion) {
            callbacks.onSuggestion(parsed as unknown as ResumeEditSuggestion);
          }
          break;
        case 'usage':
          if (callbacks.onUsage) {
            callbacks.onUsage(parsed as unknown as TokenUsageSummary);
          }
          break;
        case 'done':
          if (callbacks.onDone) {
            callbacks.onDone();
          }
          break;
        case 'error':
          this.handleSseErrorEvent(parsed, callbacks);
          break;
      }
    } catch {
      // Ignore malformed or non-JSON SSE frames without breaking the stream.
    }
  }

  /**
   * Extracts a readable error string from an SSE `error` event and notifies `onError`.
   */
  private handleSseErrorEvent(
    parsed: Record<string, unknown>,
    callbacks: ChatServiceCallbacks
  ): void {
    if (!callbacks.onError) {
      return;
    }

    let message = 'Server streaming error';
    if (typeof parsed.error === 'string' && parsed.error) {
      message = parsed.error;
    }
    callbacks.onError(message);
  }

  /**
   * Extracts a clean `error` message from a JSON HTTP error response body when present.
   */
  private extractHttpErrorMessage(rawBody: string): string | null {
    const trimmed = rawBody.trim();
    if (!trimmed) {
      return null;
    }

    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown };
      if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // Fall back to raw response text when non-JSON is returned.
    }

    return null;
  }
}
