/**
 * @file ChatController.test.ts
 * @description Integration tests for ChatController HTTP endpoints and streaming SSE behavior.
 *
 * Purpose:
 * Verifies that `ChatController` routes (`/api/chat`, `/api/chat/stream`, `/api/chat/models`,
 * and `/api/chat/mock-temp`) validate inputs, format JSON/SSE responses, and delegate to `IChatService`.
 *
 * How it accomplishes this:
 * 1. Defines an in-memory `StubChatService` implementing `IChatService` with controllable failover behavior.
 * 2. Mounts `ChatController` inside `ServerApp` and exercises each route with `supertest`.
 * 3. Asserts HTTP status codes, JSON envelopes, and SSE event sequences.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { ServerApp } from '../src/core/ServerApp.js';
import { ChatController } from '../src/controllers/ChatController.js';
import { IChatService } from '../src/services/ChatService.js';
import {
  ChatInputMessage,
  ModelConfigStatus,
  StreamExecutionCallbacks,
  StreamExecutionResult,
  TokenUsageSummary,
} from '../src/services/LlmService.js';

class StubChatService implements IChatService {
  public cleanedUp = false;
  public failFirst = false;

  public async streamChat(
    _messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks
  ): Promise<StreamExecutionResult> {
    const currentDate = new Date();
    const timestamp = currentDate.toISOString();

    callbacks.onStatus?.({
      providerId: 'gemini',
      brandName: 'Google Gemini',
      model: 'gemini-2.5-flash',
      phase: 'connecting',
      message: 'Waiting for response from Google Gemini (gemini-2.5-flash)...',
      elapsedMs: 0,
      timeoutMs: 20000,
      timestamp,
    });

    const failoverHistory = [];
    if (this.failFirst) {
      const failoverEvent = {
        failedProvider: 'OpenAI',
        error: 'Rate limit exceeded',
        timestamp,
        nextProvider: 'Google Gemini',
      };
      failoverHistory.push(failoverEvent);
      callbacks.onFailover?.(failoverEvent);
    }

    callbacks.onMeta?.({
      id: 'gemini',
      brandName: 'Google Gemini',
      brandColor: '#1a73e8',
      model: 'gemini-2.5-flash',
    });

    callbacks.onChunk?.('Hello');
    callbacks.onChunk?.(' world');

    callbacks.onGapReport?.({
      company: 'Acme',
      roleTitle: 'SWE',
      missingSkills: ['Kubernetes'],
      gaps: [
        {
          id: 'gap-1',
          sectionId: 'sec-skills',
          requiredSkill: 'Kubernetes',
          promptQuestion: 'Have you used Kubernetes?',
          status: 'open',
        },
      ],
    });

    callbacks.onSuggestion?.({
      id: 'sug-1',
      operation: 'replace_bullet',
      targetSectionId: 'sec-exp',
      originalText: 'Old bullet',
      proposedText: 'New tailored bullet',
      rationale: 'Aligns with posting',
      status: 'pending',
      createdAt: timestamp,
    });

    const usageSummary: TokenUsageSummary = {
      providerId: 'gemini',
      brandName: 'Google Gemini',
      model: 'gemini-2.5-flash',
      inputTokens: 110,
      outputTokens: 35,
      totalTokens: 145,
      requestCount: 1,
      source: 'provider_usage',
      updatedAt: timestamp,
    };
    callbacks.onUsage?.(usageSummary);

    return {
      content: 'Hello world',
      provider: {
        id: 'gemini',
        brandName: 'Google Gemini',
        brandColor: '#1a73e8',
        model: 'gemini-2.5-flash',
      },
      failoverHistory,
      usage: usageSummary,
    };
  }

  public getTokenUsageSummaries(): TokenUsageSummary[] {
    return [
      {
        providerId: 'gemini',
        brandName: 'Google Gemini',
        model: 'gemini-2.5-flash',
        inputTokens: 110,
        outputTokens: 35,
        totalTokens: 145,
        requestCount: 1,
        source: 'provider_usage',
        updatedAt: '2026-12-06T00:00:00.000Z',
      },
    ];
  }

  public cleanupMockRuntime(): void {
    this.cleanedUp = true;
  }

  public getModelConfigStatuses(): ModelConfigStatus[] {
    return [
      {
        rawId: 'gemini:gemini-2.5-flash',
        providerId: 'gemini',
        model: 'gemini-2.5-flash',
        brandName: 'Google Gemini',
        configured: false,
        issueCode: 'MISSING_API_KEY',
        envVars: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
        reason: 'Missing GEMINI_API_KEY or GOOGLE_API_KEY environment variable.',
      },
    ];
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
    const httpRequest = request(serverApp.getApp());
    const pendingPost = httpRequest.post('/api/chat');
    const pendingBody = pendingPost.send({
      messages: [{ role: 'user', content: 'Help with my resume' }],
    });
    const response = await pendingBody.expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data.content).toBe('Hello world');
    expect(response.body.data.provider.id).toBe('gemini');
  });

  it('POST /api/chat should reject invalid body with 400 Bad Request', async () => {
    const httpRequest = request(serverApp.getApp());
    const pendingPost = httpRequest.post('/api/chat');
    const pendingBody = pendingPost.send({});
    const response = await pendingBody.expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.error).toContain('messages');
  });

  it('POST /api/chat/stream should return text/event-stream with failover, meta, token, and done events', async () => {
    stubService.failFirst = true;

    const httpRequest = request(serverApp.getApp());
    const pendingPost = httpRequest.post('/api/chat/stream');
    const pendingBody = pendingPost.send({
      messages: [{ role: 'user', content: 'Test stream' }],
    });
    const pendingHeaderCheck = pendingBody.expect('Content-Type', /text\/event-stream/);
    const response = await pendingHeaderCheck.expect(200);

    const raw = response.text;
    expect(raw).toContain('event: status');
    expect(raw).toContain('event: failover');
    expect(raw).toContain('OpenAI');
    expect(raw).toContain('event: meta');
    expect(raw).toContain('Google Gemini');
    expect(raw).toContain('event: token');
    expect(raw).toContain('event: gap_report');
    expect(raw).toContain('Kubernetes');
    expect(raw).toContain('event: suggestion');
    expect(raw).toContain('New tailored bullet');
    expect(raw).toContain('event: usage');
    expect(raw).toContain('"totalTokens":145');
    expect(raw).toContain('event: done');
  });

  it('DELETE /api/chat/mock-temp should trigger cleanup and return 200', async () => {
    const httpRequest = request(serverApp.getApp());
    const pendingDelete = httpRequest.delete('/api/chat/mock-temp');
    const response = await pendingDelete.expect(200);

    expect(response.body.success).toBe(true);
    expect(stubService.cleanedUp).toBe(true);
  });

  it('GET /api/chat/models should return model configuration diagnostics', async () => {
    const httpRequest = request(serverApp.getApp());
    const pendingGet = httpRequest.get('/api/chat/models');
    const response = await pendingGet.expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data.models).toHaveLength(1);
    expect(response.body.data.models[0].issueCode).toBe('MISSING_API_KEY');
    expect(response.body.data.tokenUsage).toHaveLength(1);
    expect(response.body.data.tokenUsage[0].totalTokens).toBe(145);
  });

  it('POST /api/chat/stream should accept payloads over 15 MB without PayloadTooLargeError', async () => {
    const sixteenMbPadding = 'A'.repeat(16 * 1024 * 1024);
    const httpRequest = request(serverApp.getApp());
    const pendingPost = httpRequest.post('/api/chat/stream');
    const pendingBody = pendingPost.send({
      messages: [
        {
          role: 'user',
          content: 'Analyze this large PDF',
          attachments: [
            {
              kind: 'pdf',
              fileName: 'large_job_posting.pdf',
              mimeType: 'application/pdf',
              base64Data: sixteenMbPadding,
            },
          ],
        },
      ],
    });
    const response = await pendingBody.expect(200);

    expect(response.text).toContain('event: done');
  });

  it('POST /api/chat/stream should return a 413 JSON envelope when payload exceeds 50 MB', async () => {
    const fiftyOneMbPadding = 'A'.repeat(51 * 1024 * 1024);
    const httpRequest = request(serverApp.getApp());
    const pendingPost = httpRequest.post('/api/chat/stream');
    const pendingBody = pendingPost.send({
      messages: [
        {
          role: 'user',
          content: 'Analyze oversized PDF',
          attachments: [
            {
              kind: 'pdf',
              fileName: 'huge.pdf',
              mimeType: 'application/pdf',
              base64Data: fiftyOneMbPadding,
            },
          ],
        },
      ],
    });
    const response = await pendingBody.expect(413);

    expect(response.body.success).toBe(false);
    expect(response.body.error).toContain('50 MB');
  });
});
