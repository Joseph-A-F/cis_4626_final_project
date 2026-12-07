/**
 * @file ChatService.test.ts
 * @description Unit tests for client-side ChatService SSE streaming and event parsing.
 *
 * Purpose:
 * Verifies that `ChatService` parses Server-Sent Events streams (`status`, `failover`,
 * `meta`, `token`, `done`), handles HTTP errors, and calls model/cleanup REST endpoints.
 *
 * How it accomplishes this:
 * 1. Stubs `globalThis.fetch` with synthetic `ReadableStream` SSE payloads and JSON responses.
 * 2. Exercises `streamMessage()`, `deleteMockRuntime()`, and `getAvailableModels()`.
 * 3. Asserts callback payloads, HTTP error propagation, and parsed model diagnostics.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChatService } from '../src/services/ChatService';
import { ConfigService } from '../src/core/ConfigService';
import {
  FailoverNotice,
  ProviderMetadata,
  StreamStatusNotice,
  TokenUsageSummary,
} from '../src/types/chat';
import { GapReportSummary, ResumeEditSuggestion } from '../src/types/resume';
import { createDefaultMasterResume } from '../src/services/storage/StorageRepository';

describe('ChatService Client Unit Tests', () => {
  let chatService: ChatService;

  beforeEach(() => {
    const configService = ConfigService.getInstance();
    chatService = new ChatService(configService);
    vi.restoreAllMocks();
  });

  it('should parse streaming SSE status, tokens, metadata, failover alerts, and done events', async () => {
    const ssePayload = [
      'event: status\ndata: {"providerId":"gemini","brandName":"Google Gemini","model":"gemini-3.8-flash","phase":"waiting","message":"Waiting for response from Google Gemini (gemini-3.8-flash)...","elapsedMs":3000,"timeoutMs":20000,"timestamp":"2026-12-01T00:00:00.000Z"}\n\n',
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

    const receivedStatuses: StreamStatusNotice[] = [];
    const receivedTokens: string[] = [];
    let receivedMeta: ProviderMetadata | null = null;
    const receivedFailovers: FailoverNotice[] = [];
    let isDone = false;

    await chatService.streamMessage(
      [{ role: 'user', content: 'Test message' }],
      {
        onStatus: (s) => receivedStatuses.push(s),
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

    expect(receivedStatuses).toHaveLength(1);
    expect(receivedStatuses[0].model).toBe('gemini-3.8-flash');
    expect(receivedStatuses[0].phase).toBe('waiting');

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

  it('should fetch available models and their configuration statuses', async () => {
    const mockModels = [
      {
        rawId: 'gemini:gemini-2.5-flash',
        providerId: 'gemini',
        model: 'gemini-2.5-flash',
        brandName: 'Google Gemini',
        configured: true,
      },
      {
        rawId: 'openai:gpt-4o-mini',
        providerId: 'openai',
        model: 'gpt-4o-mini',
        brandName: 'OpenAI',
        configured: false,
        issueCode: 'MISSING_API_KEY',
        reason: 'Missing OPENAI_API_KEY environment variable.',
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { models: mockModels } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const models = await chatService.getAvailableModels();
    expect(models).toEqual(mockModels);
  });

  it('should parse gap_report and suggestion SSE events and forward resumeContext', async () => {
    const ssePayload = [
      'event: gap_report\ndata: {"company":"CloudCo","roleTitle":"SWE","missingSkills":["Docker"],"gaps":[{"id":"gap-1","sectionId":"sec-skills","requiredSkill":"Docker","promptQuestion":"Have you used Docker?","status":"open"}]}\n\n',
      'event: suggestion\ndata: {"id":"sug-1","operation":"fill_gap","targetSectionId":"sec-skills","targetGapId":"gap-1","originalText":"","proposedText":"Docker & Kubernetes","rationale":"Matches posting","status":"pending","createdAt":"2026-12-04T00:00:00.000Z"}\n\n',
      'event: done\ndata: {"status":"completed"}\n\n',
    ].join('');

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(ssePayload));
        controller.close();
      },
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      })
    );

    const reports: GapReportSummary[] = [];
    const suggestions: ResumeEditSuggestion[] = [];
    const master = createDefaultMasterResume();

    await chatService.streamMessage(
      [{ role: 'user', content: 'Analyze job posting' }],
      {
        onGapReport: (r) => reports.push(r),
        onSuggestion: (s) => suggestions.push(s),
      },
      {
        resumeContext: {
          masterResume: master,
          tailoredResume: master,
          jobPostingText: 'Looking for Docker skills',
          company: 'CloudCo',
          roleTitle: 'SWE',
        },
      }
    );

    expect(reports).toHaveLength(1);
    expect(reports[0].missingSkills).toEqual(['Docker']);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].proposedText).toBe('Docker & Kubernetes');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('should surface JSON error messages from 413 Payload Too Large responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: false,
          error: 'Uploaded request payload exceeds the 50 MB server limit.',
        }),
        {
          status: 413,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    );

    await expect(
      chatService.streamMessage([{ role: 'user', content: 'Upload large PDF' }])
    ).rejects.toThrow('HTTP 413: Uploaded request payload exceeds the 50 MB server limit.');
  });

  it('should parse usage SSE events and fetch model diagnostics with tokenUsage', async () => {
    const ssePayload = [
      'event: usage\ndata: {"providerId":"gemini","brandName":"Google Gemini","model":"gemini-2.5-flash","inputTokens":150,"outputTokens":40,"totalTokens":190,"requestCount":1,"source":"provider_usage","updatedAt":"2026-12-06T00:00:00.000Z"}\n\n',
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

    const usages: TokenUsageSummary[] = [];
    await chatService.streamMessage([{ role: 'user', content: 'Check usage' }], {
      onUsage: (u) => usages.push(u),
    });

    expect(usages).toHaveLength(1);
    expect(usages[0].totalTokens).toBe(190);
    expect(usages[0].model).toBe('gemini-2.5-flash');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            models: [],
            tokenUsage: usages,
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      )
    );

    const diagnostics = await chatService.getModelDiagnostics();
    expect(diagnostics.tokenUsage).toHaveLength(1);
    expect(diagnostics.tokenUsage[0].totalTokens).toBe(190);
  });

  it('should stream server-initiated persona review SSE events', async () => {
    const ssePayload = [
      'event: meta\ndata: {"id":"mock","brandName":"Local Mock Provider","brandColor":"#4f46e5","model":"mock-resume-agent-v1"}\n\n',
      'event: token\ndata: {"chunk":"Reviewing persona..."}\n\n',
      'event: usage\ndata: {"providerId":"mock","brandName":"Local Mock Provider","model":"mock-resume-agent-v1","inputTokens":80,"outputTokens":20,"totalTokens":100,"requestCount":1,"source":"estimated","updatedAt":"2026-12-07T00:00:00.000Z"}\n\n',
      'event: done\ndata: {"status":"completed"}\n\n',
    ].join('');

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(ssePayload));
        controller.close();
      },
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      })
    );

    const tokens: string[] = [];
    let isDone = false;
    await chatService.streamPersonaReview(
      'marathon-applier',
      { sessionId: 'sess-1', applicationId: 'job-1' },
      {
        onToken: (t) => tokens.push(t),
        onDone: () => {
          isDone = true;
        },
      }
    );

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/evaluation/personas/marathon-applier/review'),
      expect.objectContaining({ method: 'POST' })
    );
    expect(tokens.join('')).toBe('Reviewing persona...');
    expect(isDone).toBe(true);
  });
});
