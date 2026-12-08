/**
 * @file LlmService.test.ts
 * @description Unit tests for the unified LlmService covering server-defined model-to-model
 * priority chains, failover across models (including same-provider models), and mock cleanup.
 *
 * Purpose:
 * Verifies priority-chain parsing, credential diagnostics, model-to-model failover, timeout
 * and abort handling, and local mock fallback behavior without making live external API calls.
 *
 * How it accomplishes this:
 * 1. Injects fake `BaseChatModel` instances via `modelFactory` to simulate streams, errors, and hangs.
 * 2. Exercises `executeStream`, `getModelConfigStatuses`, and `cleanupMockRuntime` against `ConfigService` stubs.
 * 3. Asserts emitted callbacks (`onStatus`, `onMeta`, `onChunk`, `onFailover`) and temporary file cleanup.
 */

import fs from 'fs';
import path from 'path';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LLM_PRIORITY_CHAIN } from '../src/config/llmPriorityChain.js';
import { ConfigService } from '../src/core/ConfigService.js';
import {
  ChatModelFactory,
  FailoverEvent,
  LlmService,
  ProviderMetadata,
  StreamStatusEvent,
} from '../src/services/LlmService.js';

function createFakeChatModel(chunks: unknown[], errorToThrow?: Error): BaseChatModel {
  return {
    async stream() {
      if (errorToThrow) {
        throw errorToThrow;
      }
      return (async function* () {
        for (const chunk of chunks) {
          yield chunk;
        }
      })();
    },
  } as unknown as BaseChatModel;
}

describe('LlmService Unit Tests', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;
  let consoleWarnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    consoleLogSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  it('should default to the server-defined LLM_PRIORITY_CHAIN and reject bare non-mock entries', () => {
    const config = {
      mockTempDir: path.resolve(process.cwd(), 'temp/test_llm_unused'),
    } as ConfigService;

    const defaultService = new LlmService(config);
    expect(defaultService.getModelEntries().map((e) => `${e.providerId}:${e.model}`)).toEqual(
      LLM_PRIORITY_CHAIN
    );

    const customService = new LlmService(config, {
      modelIds: [
        'google:gemini-2.0-flash',
        'openai', // missing model name -> skipped
        'claude:claude-3-7-sonnet-latest',
        'unknown:foo',
      ],
    });

    expect(customService.getModelEntries().map((e) => `${e.providerId}:${e.model}`)).toEqual([
      'gemini:gemini-2.0-flash',
      'anthropic:claude-3-7-sonnet-latest',
      'mock:mock-resume-agent-v1',
    ]);
    expect(consoleWarnSpy).toHaveBeenCalledTimes(2);
  });

  it('should stream immediately from the first configured model and handle content-block arrays', async () => {
    const config = {
      geminiApiKey: 'test-gemini-key',
      openaiApiKey: 'test-openai-key',
      mockTempDir: path.resolve(process.cwd(), 'temp/test_llm_unused'),
    } as ConfigService;

    const modelFactory: ChatModelFactory = (entry) => {
      if (entry.model === 'gemini-2.5-flash') {
        return createFakeChatModel([
          { content: [{ type: 'text', text: 'Hello ' }] },
          { content: 'from Gemini!' },
        ]);
      }
      return createFakeChatModel([{ content: 'Should not be called' }]);
    };

    const service = new LlmService(config, {
      modelIds: ['gemini:gemini-2.5-flash', 'openai:gpt-4o-mini'],
      modelFactory,
      mockDelayMs: 0,
    });

    const receivedChunks: string[] = [];
    let receivedMeta: ProviderMetadata | null = null;
    const failovers: FailoverEvent[] = [];

    const result = await service.executeStream([{ role: 'user', content: 'Hi' }], {
      onChunk: (c) => receivedChunks.push(c),
      onMeta: (m) => {
        receivedMeta = m;
      },
      onFailover: (f) => failovers.push(f),
    });

    expect(result.content).toBe('Hello from Gemini!');
    expect(receivedChunks).toEqual(['Hello ', 'from Gemini!']);
    expect(receivedMeta).toEqual({
      id: 'gemini',
      brandName: 'Google Gemini',
      brandColor: '#1a73e8',
      model: 'gemini-2.5-flash',
    });
    expect(failovers).toHaveLength(0);
  });

  it('should fail over model-to-model within the same provider before moving to the next provider', async () => {
    const config = {
      geminiApiKey: 'test-gemini-key',
      openaiApiKey: 'test-openai-key',
      mockTempDir: path.resolve(process.cwd(), 'temp/test_llm_unused'),
    } as ConfigService;

    const modelFactory: ChatModelFactory = (entry) => {
      if (entry.model === 'gemini-unavailable') {
        return createFakeChatModel([], new Error('404 Model not found'));
      }
      if (entry.model === 'gemini-2.0-flash') {
        return createFakeChatModel([{ content: 'Rescued by Gemini 2.0!' }]);
      }
      return createFakeChatModel([{ content: 'OpenAI fallback' }]);
    };

    const service = new LlmService(config, {
      modelIds: ['gemini:gemini-unavailable', 'gemini:gemini-2.0-flash', 'openai:gpt-4o-mini'],
      modelFactory,
      mockDelayMs: 0,
    });

    const failovers: FailoverEvent[] = [];
    let receivedMeta: ProviderMetadata | null = null;

    const result = await service.executeStream([{ role: 'user', content: 'Review my resume' }], {
      onFailover: (f) => failovers.push(f),
      onMeta: (m) => {
        receivedMeta = m;
      },
    });

    expect(result.content).toBe('Rescued by Gemini 2.0!');
    expect(result.provider.id).toBe('gemini');
    expect((receivedMeta as ProviderMetadata | null)?.model).toBe('gemini-2.0-flash');
    expect(failovers).toHaveLength(1);
    expect(failovers[0].failedProvider).toBe('Google Gemini (gemini-unavailable)');
    expect(failovers[0].error).toContain('404 Model not found');
    expect(failovers[0].nextProvider).toBe('Google Gemini (gemini-2.0-flash)');
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it('should skip unconfigured models/ollama without URL and fall back to local mock runtime', async () => {
    const testTempDir = path.resolve(process.cwd(), 'temp/test_mock_runtime_' + Date.now());
    const config = {
      geminiApiKey: '',
      openaiApiKey: 'bad-key',
      ollamaBaseUrl: undefined,
      mockTempDir: testTempDir,
    } as ConfigService;

    const modelFactory: ChatModelFactory = () =>
      createFakeChatModel([], new Error('401 Unauthorized'));

    const service = new LlmService(config, {
      modelIds: ['gemini:gemini-2.5-flash', 'openai:gpt-4o-mini', 'ollama:llama3.3'],
      modelFactory,
      mockDelayMs: 0,
    });

    const failovers: FailoverEvent[] = [];
    const chunks: string[] = [];

    const result = await service.executeStream(
      [{ role: 'user', content: 'Analyze resume for frontend developer' }],
      {
        onFailover: (f) => failovers.push(f),
        onChunk: (c) => chunks.push(c),
      }
    );

    expect(failovers).toHaveLength(1);
    expect(failovers[0].failedProvider).toBe('OpenAI (gpt-4o-mini)');
    expect(failovers[0].nextProvider).toBe('Local Mock Provider (mock-resume-agent-v1)');
    expect(result.provider.id).toBe('mock');
    expect(result.content).toContain('[Local Mock Fallback]');
    expect(chunks.length).toBeGreaterThan(0);

    expect(fs.existsSync(testTempDir)).toBe(true);
    expect(fs.existsSync(path.join(testTempDir, 'chat_session.jsonl'))).toBe(true);

    service.cleanupMockRuntime();
    expect(fs.existsSync(testTempDir)).toBe(false);
  });

  it('should report specific reasons and env vars for models that are not configured properly', () => {
    const config = {
      geminiApiKey: '',
      openaiApiKey: 'your_openai_api_key_here',
      anthropicApiKey: 'sk-ant-with spaces',
      ollamaBaseUrl: 'localhost:11434',
      mockTempDir: path.resolve(process.cwd(), 'temp/test_llm_unused'),
    } as ConfigService;

    const service = new LlmService(config, {
      modelIds: [
        'gemini:gemini-2.5-flash',
        'openai:gpt-4o-mini',
        'anthropic:claude-3-7-sonnet-latest',
        'ollama:llama3.3',
        ':missing-provider',
        'openai',
        'unknown:foo',
        'gemini:bad model',
      ],
    });

    const statuses = service.getModelConfigStatuses();
    const byRawId = new Map(statuses.map((s) => [s.rawId, s]));

    expect(byRawId.get('gemini:gemini-2.5-flash')).toMatchObject({
      configured: false,
      issueCode: 'MISSING_API_KEY',
      envVars: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    });
    expect(byRawId.get('gemini:gemini-2.5-flash')?.reason).toContain('GEMINI_API_KEY');

    expect(byRawId.get('openai:gpt-4o-mini')).toMatchObject({
      configured: false,
      issueCode: 'PLACEHOLDER_VALUE',
      envVars: ['OPENAI_API_KEY'],
    });
    expect(byRawId.get('openai:gpt-4o-mini')?.reason).toContain('placeholder');

    expect(byRawId.get('anthropic:claude-3-7-sonnet-latest')).toMatchObject({
      configured: false,
      issueCode: 'MALFORMED_API_KEY',
      envVars: ['ANTHROPIC_API_KEY'],
    });
    expect(byRawId.get('anthropic:claude-3-7-sonnet-latest')?.reason).toContain('whitespace');

    expect(byRawId.get('ollama:llama3.3')).toMatchObject({
      configured: false,
      issueCode: 'INVALID_BASE_URL',
      envVars: ['OLLAMA_BASE_URL'],
    });
    expect(byRawId.get('ollama:llama3.3')?.reason).toContain('http:// or https://');

    expect(byRawId.get(':missing-provider')?.issueCode).toBe('INVALID_FORMAT');
    expect(byRawId.get('openai')?.issueCode).toBe('MISSING_MODEL_NAME');
    expect(byRawId.get('unknown:foo')?.issueCode).toBe('UNKNOWN_PROVIDER');
    expect(byRawId.get('gemini:bad model')?.issueCode).toBe('INVALID_MODEL_NAME');

    expect(byRawId.get('mock:mock-resume-agent-v1')?.configured).toBe(true);
    expect(service.getUnconfiguredModels()).toHaveLength(8);
  });

  it('should log specific skip warnings and runtime configuration diagnoses on failover', async () => {
    const testTempDir = path.resolve(process.cwd(), 'temp/test_diag_runtime_' + Date.now());
    const config = {
      geminiApiKey: 'your_gemini_key',
      openaiApiKey: 'test-openai-key',
      ollamaBaseUrl: 'http://localhost:11434',
      mockTempDir: testTempDir,
    } as ConfigService;

    const modelFactory: ChatModelFactory = (entry) => {
      if (entry.providerId === 'openai') {
        return createFakeChatModel([], new Error('401 Incorrect API key provided'));
      }
      return createFakeChatModel([], new Error('fetch failed: ECONNREFUSED 127.0.0.1:11434'));
    };

    const service = new LlmService(config, {
      modelIds: ['gemini:gemini-2.5-flash', 'openai:gpt-4o-mini', 'ollama:llama3.3'],
      modelFactory,
      mockDelayMs: 0,
    });

    const failovers: FailoverEvent[] = [];
    await service.executeStream([{ role: 'user', content: 'Hello' }], {
      onFailover: (f) => failovers.push(f),
    });

    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining('GEMINI_API_KEY')
    );
    expect(failovers).toHaveLength(2);
    expect(failovers[0].diagnosis).toContain('OPENAI_API_KEY');
    expect(failovers[1].diagnosis).toContain('Ollama');
    expect(failovers[1].diagnosis).toContain('http://localhost:11434');

    service.logConfigurationReport();
    expect(consoleLogSpy).toHaveBeenCalledWith(
      expect.stringContaining('[LlmService] Model Priority Chain Configuration:')
    );

    service.cleanupMockRuntime();
  });

  it('should emit periodic wait notices and time out hanging models to fail over cleanly', async () => {
    const testTempDir = path.resolve(process.cwd(), 'temp/test_timeout_runtime_' + Date.now());
    const config = {
      geminiApiKey: 'test-gemini-key',
      mockTempDir: testTempDir,
    } as ConfigService;

    const hangingModel = {
      async stream(_messages: unknown, options?: { signal?: AbortSignal }) {
        return new Promise((_resolve, reject) => {
          options?.signal?.addEventListener(
            'abort',
            () => reject(options.signal?.reason ?? new Error('Aborted')),
            { once: true }
          );
        });
      },
    } as unknown as BaseChatModel;

    const service = new LlmService(config, {
      modelIds: ['gemini:gemini-3.8-flash'],
      modelFactory: () => hangingModel,
      mockDelayMs: 0,
      requestTimeoutMs: 90,
      waitNoticeIntervalMs: 30,
    });

    const statuses: StreamStatusEvent[] = [];
    const failovers: FailoverEvent[] = [];

    const result = await service.executeStream([{ role: 'user', content: 'Hello' }], {
      onStatus: (s) => statuses.push(s),
      onFailover: (f) => failovers.push(f),
    });

    expect(result.provider.id).toBe('mock');
    expect(failovers).toHaveLength(1);
    expect(failovers[0].failedProvider).toBe('Google Gemini (gemini-3.8-flash)');
    expect(failovers[0].error).toContain('timed out');
    expect(failovers[0].diagnosis).toContain('did not respond');
    expect(statuses.some((s) => s.phase === 'connecting' && s.model === 'gemini-3.8-flash')).toBe(true);
    expect(statuses.some((s) => s.phase === 'waiting' && s.model === 'gemini-3.8-flash')).toBe(true);
    expect(consoleLogSpy).toHaveBeenCalledWith(
      expect.stringContaining('Waiting for initial response from upstream API [Google Gemini] (gemini-3.8-flash)')
    );

    service.cleanupMockRuntime();
  });

  it('should time out stalled mid-stream iterators and abort without failing over when caller aborts', async () => {
    const testTempDir = path.resolve(process.cwd(), 'temp/test_abort_runtime_' + Date.now());
    const config = {
      geminiApiKey: 'test-gemini-key',
      mockTempDir: testTempDir,
    } as ConfigService;

    const stalledStreamModel = {
      async stream() {
        return {
          [Symbol.asyncIterator]() {
            return {
              next() {
                return new Promise(() => {
                  // Intentionally never resolves to simulate a hung stream iterator
                });
              },
            };
          },
        };
      },
    } as unknown as BaseChatModel;

    const service = new LlmService(config, {
      modelIds: ['gemini:gemini-3.8-flash'],
      modelFactory: () => stalledStreamModel,
      mockDelayMs: 0,
      requestTimeoutMs: 70,
      waitNoticeIntervalMs: 25,
    });

    const controller = new AbortController();
    setTimeout(() => controller.abort(new Error('Client disconnected')), 20);

    const failovers: FailoverEvent[] = [];
    await expect(
      service.executeStream(
        [{ role: 'user', content: 'Hello' }],
        { onFailover: (f) => failovers.push(f) },
        controller.signal
      )
    ).rejects.toThrow('Client disconnected');

    expect(failovers).toHaveLength(0);
    service.cleanupMockRuntime();
  });

  it('should emit gap_report and suggestion callbacks from tool-call chunks and mock resume fallback', async () => {
    const testTempDir = path.resolve(process.cwd(), 'temp/test_tools_runtime_' + Date.now());
    const config = {
      geminiApiKey: 'test-gemini-key',
      mockTempDir: testTempDir,
    } as ConfigService;

    const toolModel = createFakeChatModel([
      {
        content: 'Analyzing your resume...',
        tool_call_chunks: [
          {
            index: 0,
            id: 'call_1',
            name: 'propose_resume_edit',
            args: '{"operation":"add_bullet","targetSectionId":"sec-exp",',
          },
        ],
      },
      {
        content: ' Done.',
        tool_call_chunks: [
          {
            index: 0,
            args: '"proposedText":"Built Docker CI/CD pipelines.","rationale":"Matches DevOps requirement"}',
          },
        ],
      },
    ]);

    const service = new LlmService(config, {
      modelIds: ['gemini:gemini-2.5-flash'],
      modelFactory: () => toolModel,
      mockDelayMs: 0,
    });

    const receivedSuggestions: string[] = [];
    const resumeContext = {
      masterResume: { sections: [] },
      tailoredResume: {
        sections: [
          {
            id: 'sec-exp',
            heading: 'Experience',
            category: 'experience',
            visible: true,
            items: [
              {
                id: 'item-1',
                title: 'Engineer',
                bullets: [{ id: 'bul-1', text: 'Built APIs', isGapPlaceholder: false }],
              },
            ],
          },
        ],
      },
      company: 'Acme',
      roleTitle: 'DevOps',
    };

    await service.executeStream(
      [{ role: 'user', content: 'Analyze this job posting' }],
      {
        onSuggestion: (s) => receivedSuggestions.push(s.proposedText),
      },
      undefined,
      { resumeContext }
    );

    expect(receivedSuggestions).toEqual(['Built Docker CI/CD pipelines.']);

    // Exercise deterministic mock fallback tool emissions
    const mockOnlyService = new LlmService(
      { mockTempDir: testTempDir } as ConfigService,
      {
        modelIds: ['mock:mock-resume-agent-v1'],
        mockDelayMs: 0,
      }
    );

    let mockGapCount = 0;
    let mockSuggestionCount = 0;
    await mockOnlyService.executeStream(
      [{ role: 'user', content: 'Please tailor my resume for this job posting' }],
      {
        onGapReport: (r) => {
          mockGapCount = r.gaps.length;
        },
        onSuggestion: () => {
          mockSuggestionCount += 1;
        },
      },
      undefined,
      { resumeContext }
    );

    expect(mockGapCount).toBeGreaterThan(0);
    expect(mockSuggestionCount).toBeGreaterThan(0);

    service.cleanupMockRuntime();
    if (fs.existsSync(testTempDir)) {
      fs.rmSync(testTempDir, { recursive: true, force: true });
    }
  });

  it('should ignore intermediate empty tool_calls args and merge streamed tool_call_chunks by id', async () => {
    const testTempDir = path.resolve(process.cwd(), 'temp/test_tool_merge_' + Date.now());
    const config = {
      geminiApiKey: 'test-gemini-key',
      mockTempDir: testTempDir,
    } as ConfigService;

    const mergedToolModel = createFakeChatModel([
      {
        content: '',
        tool_call_chunks: [
          {
            index: 0,
            id: 'call_abc',
            name: 'propose_resume_edit',
            args: '{"operation":"add_bullet","targetSectionId":"sec-exp",',
          },
        ],
        tool_calls: [
          {
            id: 'call_abc',
            name: 'propose_resume_edit',
            args: {},
          },
        ],
      },
      {
        content: '',
        tool_call_chunks: [
          {
            index: 0,
            args: '"proposedText":"Automated Kubernetes deployments.","rationale":"Matches cloud skill"}',
          },
        ],
      },
    ]);

    const service = new LlmService(config, {
      modelIds: ['gemini:gemini-2.5-flash'],
      modelFactory: () => mergedToolModel,
      mockDelayMs: 0,
    });

    const suggestions: string[] = [];
    await service.executeStream(
      [{ role: 'user', content: 'Update my resume' }],
      {
        onSuggestion: (s) => suggestions.push(s.proposedText),
      },
      undefined,
      {
        resumeContext: {
          masterResume: { sections: [] },
          tailoredResume: { sections: [] },
        },
      }
    );

    expect(suggestions).toEqual(['Automated Kubernetes deployments.']);

    if (fs.existsSync(testTempDir)) {
      fs.rmSync(testTempDir, { recursive: true, force: true });
    }
  });

  it('should resolve multiple template gap answers in one batch turn in local mock fallback', async () => {
    const testTempDir = path.resolve(process.cwd(), 'temp/test_batch_gaps_' + Date.now());
    const service = new LlmService(
      { mockTempDir: testTempDir } as ConfigService,
      {
        modelIds: ['mock:mock-resume-agent-v1'],
        mockDelayMs: 0,
      }
    );

    const emittedSuggestions: Array<{ targetGapId?: string; proposedText: string }> = [];
    await service.executeStream(
      [
        {
          role: 'user',
          content:
            'For the "Docker" gap in Skills, here is my relevant experience: Built containers with Docker Compose.\n' +
            'For the "CI/CD" gap in Projects, here is my relevant experience: Configured GitHub Actions pipelines.',
        },
      ],
      {
        onSuggestion: (s) => {
          emittedSuggestions.push({
            targetGapId: s.targetGapId,
            proposedText: s.proposedText,
          });
        },
      },
      undefined,
      {
        resumeContext: {
          masterResume: { sections: [] },
          tailoredResume: {
            sections: [
              {
                id: 'sec-skills',
                heading: 'Skills',
                category: 'skills',
                visible: true,
                items: [
                  {
                    id: 'item-skills',
                    title: 'Tools',
                    bullets: [
                      {
                        id: 'bul-gap-1',
                        text: '[GAP: Docker] Have you used Docker?',
                        isGapPlaceholder: true,
                        gapId: 'gap-docker',
                      },
                    ],
                  },
                ],
              },
              {
                id: 'sec-proj',
                heading: 'Projects',
                category: 'projects',
                visible: true,
                items: [
                  {
                    id: 'item-proj',
                    title: 'Planner',
                    bullets: [
                      {
                        id: 'bul-gap-2',
                        text: '[GAP: CI/CD] Have you used CI/CD?',
                        isGapPlaceholder: true,
                        gapId: 'gap-cicd',
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      }
    );

    expect(emittedSuggestions).toHaveLength(2);
    expect(emittedSuggestions[0].targetGapId).toBe('gap-docker');
    expect(emittedSuggestions[0].proposedText).toContain('Docker Compose');
    expect(emittedSuggestions[1].targetGapId).toBe('gap-cicd');
    expect(emittedSuggestions[1].proposedText).toContain('GitHub Actions');

    service.cleanupMockRuntime();
    if (fs.existsSync(testTempDir)) {
      fs.rmSync(testTempDir, { recursive: true, force: true });
    }
  });

  it('should continue with a ToolMessage when a model stops after emit_gap_summary with empty text', async () => {
    const testTempDir = path.resolve(process.cwd(), 'temp/test_summary_followup_' + Date.now());
    const config = {
      geminiApiKey: 'test-gemini-key',
      mockTempDir: testTempDir,
    } as ConfigService;

    let streamCallCount = 0;
    const summaryThenFollowupModel = {
      bindTools() {
        return this;
      },
      async stream(messages: unknown[]) {
        streamCallCount += 1;
        if (streamCallCount === 1) {
          return (async function* () {
            yield {
              content: '',
              tool_calls: [
                {
                  id: 'call_summary_1',
                  name: 'emit_gap_summary',
                  args: {
                    company: 'Stratus Cloud',
                    roleTitle: 'Cloud Engineer',
                    missingSkills: ['Docker'],
                  },
                },
              ],
              usage_metadata: { input_tokens: 100, output_tokens: 20, total_tokens: 120 },
            };
          })();
        }

        // Verify the ToolMessage acknowledgment was appended for the second pass
        expect(messages.length).toBeGreaterThanOrEqual(3);
        return (async function* () {
          yield {
            content: 'I flagged Docker as a missing requirement—have you used it in projects?',
            tool_calls: [
              {
                id: 'call_gap_1',
                name: 'insert_gap_placeholder',
                args: {
                  sectionId: 'sec-skills',
                  requiredSkill: 'Docker',
                  promptQuestion: 'Have you used Docker in class or personal projects?',
                },
              },
            ],
            usage_metadata: { input_tokens: 150, output_tokens: 40, total_tokens: 190 },
          };
        })();
      },
    } as unknown as BaseChatModel;

    const service = new LlmService(config, {
      modelIds: ['gemini:gemini-3.5-flash-lite'],
      modelFactory: () => summaryThenFollowupModel,
      mockDelayMs: 0,
    });

    let gapReportMissing: string[] = [];
    let gapSlotCount = 0;
    const result = await service.executeStream(
      [{ role: 'user', content: 'Analyze this job posting' }],
      {
        onGapReport: (report) => {
          gapReportMissing = report.missingSkills;
          gapSlotCount = report.gaps.length;
        },
      },
      undefined,
      {
        resumeContext: {
          masterResume: { sections: [] },
          tailoredResume: { sections: [] },
          company: 'Stratus Cloud',
          roleTitle: 'Cloud Engineer',
        },
      }
    );

    expect(streamCallCount).toBe(2);
    expect(result.content).toContain('I flagged Docker as a missing requirement');
    expect(gapReportMissing).toEqual(['Docker']);
    expect(gapSlotCount).toBe(1);
    expect(result.usage?.inputTokens).toBe(250);
    expect(result.usage?.outputTokens).toBe(60);

    if (fs.existsSync(testTempDir)) {
      fs.rmSync(testTempDir, { recursive: true, force: true });
    }
  });
});
