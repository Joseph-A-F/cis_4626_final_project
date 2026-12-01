/**
 * @file ChatService.ts
 * @description Frontend client service managing chat communication, real-time SSE streaming feeds,
 * and failover event dispatching.
 */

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
 * Frontend service responsible for streaming chat exchanges, inspecting available backend models,
 * and managing the mock runtime directory.
 */
export class ChatService {
  private readonly baseUrl: string;

  /**
   * Initializes the chat service using the configured API base URL.
   */
  constructor(configService: ConfigService = ConfigService.getInstance()) {
    this.baseUrl = configService.apiBaseUrl;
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

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        // Keep the last partial block in buffer
        buffer = blocks.pop() || '';

        for (const block of blocks) {
          if (!block.trim()) continue;

          let eventType = 'message';
          let eventData = '';

          const lines = block.split('\n');
          for (const line of lines) {
            if (line.startsWith('event: ')) {
              eventType = line.slice(7).trim();
            } else if (line.startsWith('data: ')) {
              eventData = line.slice(6).trim();
            }
          }

          if (!eventData) continue;

          try {
            const parsed = JSON.parse(eventData);

            switch (eventType) {
              case 'status':
                callbacks.onStatus?.(parsed as StreamStatusNotice);
                break;
              case 'failover':
                callbacks.onFailover?.(parsed as FailoverNotice);
                break;
              case 'meta':
                callbacks.onMeta?.(parsed as ProviderMetadata);
                break;
              case 'token':
                if (typeof parsed.chunk === 'string') {
                  callbacks.onToken?.(parsed.chunk);
                }
                break;
              case 'done':
                callbacks.onDone?.();
                break;
              case 'error':
                callbacks.onError?.(parsed.error || 'Server streaming error');
                break;
            }
          } catch {
            // Non-JSON or corrupted line, safely ignore
          }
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
    const response = await fetch(`${this.baseUrl}/api/chat/models`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch available models: HTTP ${response.status}`);
    }

    const json = await response.json();
    return json.data?.models ?? json.models ?? [];
  }

  /**
   * Requests deletion of the backend mock runtime temporary directory.
   */
  public async deleteMockRuntime(): Promise<{ success: boolean; message: string }> {
    const response = await fetch(`${this.baseUrl}/api/chat/mock-temp`, {
      method: 'DELETE',
    });

    if (!response.ok) {
      throw new Error(`Failed to delete mock directory: HTTP ${response.status}`);
    }

    const json = await response.json();
    return json.data || json;
  }
}
