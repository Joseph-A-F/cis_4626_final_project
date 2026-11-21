/**
 * @file ChatController.test.ts
 * @description Integration tests for ChatController HTTP endpoints and streaming SSE behavior.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { ServerApp } from '../src/core/ServerApp.js';
import { ChatController } from '../src/controllers/ChatController.js';
import { IChatService } from '../src/services/ChatService.js';
import {
  ChatInputMessage,
  StreamExecutionCallbacks,
  StreamExecutionResult,
} from '../src/services/llm/LlmFailoverManager.js';

class StubChatService implements IChatService {
  public cleanedUp = false;
  public failFirst = false;

  public async streamChat(
    messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks
  ): Promise<StreamExecutionResult> {
    if (this.failFirst) {
      callbacks.onFailover?.({
        failedProvider: 'OpenAI',
        error: 'Rate limit exceeded',
        timestamp: new Date().toISOString(),
        nextProvider: 'Google Gemini',
      });
    }

    callbacks.onMeta?.({
      id: 'gemini',
      brandName: 'Google Gemini',
      brandColor: '#1a73e8',
      model: 'gemini-1.5-flash',
    });

    callbacks.onChunk?.('Hello');
    callbacks.onChunk?.(' world');

    return {
      content: 'Hello world',
      provider: {
        id: 'gemini',
        brandName: 'Google Gemini',
        brandColor: '#1a73e8',
        model: 'gemini-1.5-flash',
      },
      failoverHistory: this.failFirst
        ? [
            {
              failedProvider: 'OpenAI',
              error: 'Rate limit exceeded',
              timestamp: new Date().toISOString(),
              nextProvider: 'Google Gemini',
            },
          ]
        : [],
    };
  }

  public cleanupMockRuntime(): void {
    this.cleanedUp = true;
  }

  public async fetchAllProviderIcons(targetDir?: string): Promise<Record<string, string>> {
    return {
      gemini: '/tmp/icons/gemini.svg',
      openai: '/tmp/icons/openai.svg',
      mock: '/tmp/icons/mock.svg',
    };
  }

  public async getProviderSvgIcon(providerId: string, targetDir?: string): Promise<string | null> {
    if (providerId === 'gemini') {
      return '<svg><text>Gemini</text></svg>';
    }
    return null;
  }
}

describe('ChatController Integration Tests', () => {
  let stubService: StubChatService;
  let serverApp: ServerApp;

  beforeEach(() => {
    stubService = new StubChatService();
    serverApp = new ServerApp();
    serverApp.registerController(new ChatController(stubService));
  });

  it('POST /api/chat should return 200 OK with success JSON envelope', async () => {
    const response = await request(serverApp.getApp())
      .post('/api/chat')
      .send({
        messages: [{ role: 'user', content: 'Help with my resume' }],
      })
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data.content).toBe('Hello world');
    expect(response.body.data.provider.id).toBe('gemini');
  });

  it('POST /api/chat should reject invalid body with 400 Bad Request', async () => {
    const response = await request(serverApp.getApp())
      .post('/api/chat')
      .send({})
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.error).toContain('messages');
  });

  it('POST /api/chat/stream should return text/event-stream with failover, meta, token, and done events', async () => {
    stubService.failFirst = true;

    const response = await request(serverApp.getApp())
      .post('/api/chat/stream')
      .send({
        messages: [{ role: 'user', content: 'Test stream' }],
      })
      .expect('Content-Type', /text\/event-stream/)
      .expect(200);

    const raw = response.text;
    expect(raw).toContain('event: failover');
    expect(raw).toContain('OpenAI');
    expect(raw).toContain('event: meta');
    expect(raw).toContain('Google Gemini');
    expect(raw).toContain('event: token');
    expect(raw).toContain('event: done');
  });

  it('DELETE /api/chat/mock-temp should trigger cleanup and return 200', async () => {
    const response = await request(serverApp.getApp())
      .delete('/api/chat/mock-temp')
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(stubService.cleanedUp).toBe(true);
  });

  it('GET /api/chat/icons should return 200 with map of saved provider icons', async () => {
    const response = await request(serverApp.getApp())
      .get('/api/chat/icons')
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data.gemini).toBe('/tmp/icons/gemini.svg');
  });

  it('GET /api/chat/icons/:providerId should serve SVG icon or 404', async () => {
    const successRes = await request(serverApp.getApp())
      .get('/api/chat/icons/gemini')
      .expect('Content-Type', /image\/svg\+xml/)
      .expect(200);

    const svgContent =
      successRes.text ||
      (Buffer.isBuffer(successRes.body)
        ? successRes.body.toString('utf-8')
        : String(successRes.body || ''));

    expect(svgContent).toContain('<svg');

    await request(serverApp.getApp())
      .get('/api/chat/icons/nonexistent')
      .expect(404);
  });
});
