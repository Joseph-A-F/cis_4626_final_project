/**
 * @file ChatService.test.ts
 * @description Unit tests for client-side ChatService SSE streaming and event parsing.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChatService } from '../src/services/ChatService';
import { ConfigService } from '../src/core/ConfigService';
import { FailoverNotice, ProviderMetadata } from '../src/types/chat';

describe('ChatService Client Unit Tests', () => {
  let chatService: ChatService;

  beforeEach(() => {
    const configService = ConfigService.getInstance();
    chatService = new ChatService(configService);
    vi.restoreAllMocks();
  });

  it('should parse streaming SSE tokens, metadata, failover alerts, and done events', async () => {
    const ssePayload = [
      'event: failover\ndata: {"failedProvider":"OpenAI","error":"Rate limit reached","nextProvider":"Google Gemini"}\n\n',
      'event: meta\ndata: {"id":"gemini","brandName":"Google Gemini","brandColor":"#1a73e8","model":"gemini-1.5-flash"}\n\n',
      'event: token\ndata: {"chunk":"Hello"}\n\n',
      'event: token\ndata: {"chunk":" world!"}\n\n',
      'event: done\ndata: {"status":"completed"}\n\n',
    ].join('');

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(ssePayload));
        controller.close();
      },
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      })
    );

    const receivedTokens: string[] = [];
    let receivedMeta: ProviderMetadata | null = null;
    const receivedFailovers: FailoverNotice[] = [];
    let isDone = false;

    await chatService.streamMessage(
      [{ role: 'user', content: 'Test message' }],
      {
        onToken: (t) => receivedTokens.push(t),
        onMeta: (m) => {
          receivedMeta = m;
        },
        onFailover: (f) => receivedFailovers.push(f),
        onDone: () => {
          isDone = true;
        },
      }
    );

    expect(receivedFailovers.length).toBe(1);
    expect(receivedFailovers[0].failedProvider).toBe('OpenAI');
    expect(receivedFailovers[0].nextProvider).toBe('Google Gemini');

    expect(receivedMeta).toEqual({
      id: 'gemini',
      brandName: 'Google Gemini',
      brandColor: '#1a73e8',
      model: 'gemini-1.5-flash',
    });

    expect(receivedTokens.join('')).toBe('Hello world!');
    expect(isDone).toBe(true);
  });

  it('should throw an error on non-200 HTTP response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Internal Server Error', {
        status: 500,
        statusText: 'Internal Server Error',
      })
    );

    await expect(
      chatService.streamMessage([{ role: 'user', content: 'Hello' }])
    ).rejects.toThrow('HTTP 500');
  });

  it('should invoke deleteMockRuntime successfully', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { message: 'Deleted' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const result = await chatService.deleteMockRuntime();
    expect(result.message).toBe('Deleted');
  });
});
