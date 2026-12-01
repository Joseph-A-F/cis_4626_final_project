/**
 * @file ChatService.ts
 * @description Frontend client service managing chat communication, real-time SSE streaming feeds,
 * and failover event dispatching.
 *
 * Purpose:
 * Isolates all `/api/chat` network and Server-Sent Events (SSE) stream-parsing details from
 * React UI components and hooks.
 *
 * How it accomplishes this:
 * 1. Uses `fetch` + `ReadableStream` to consume SSE events (`status`, `failover`, `meta`, `token`, `done`, `error`).
 * 2. Extracts SSE block parsing and event dispatch into small, readable helper methods.
 * 3. Delegates standard JSON REST calls (`getAvailableModels`, `deleteMockRuntime`) through `ApiClient`.
 */

import { ApiClient } from '../core/ApiClient';
import { ConfigService } from '../core/ConfigService';
import {
  FailoverNotice,
  ModelConfigStatus,
  ProviderMetadata,
  StreamStatusNotice,
} from '../types/chat';

/**
 * Callback handlers invoked during SSE chat streaming.
 */
export interface ChatServiceCallbacks {
  onStatus?: (status: StreamStatusNotice) => void;
  onMeta?: (meta: ProviderMetadata) => void;
  onToken?: (token: string) => void;
  onFailover?: (event: FailoverNotice) => void;
  onDone?: () => void;
  onError?: (error: string) => void;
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
   * @param callbacks - Event callbacks for incremental tokens, provider metadata, and failover warnings.
   */
  public async streamMessage(
    messages: { role: string; content: string }[],
    callbacks: ChatServiceCallbacks = {}
  ): Promise<void> {
    const url = `${this.baseUrl}/api/chat/stream`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({ messages }),
    });

    if (!response.ok) {
      const errText = await response.text();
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
   * Fetches the curated LLM priority chain and configuration status for each model from the backend.
   */
  public async getAvailableModels(): Promise<ModelConfigStatus[]> {
    const result = await this.apiClient.get<{ models?: ModelConfigStatus[] }>('/api/chat/models');
    if (result.models) {
      return result.models;
    }
    return [];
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
}
