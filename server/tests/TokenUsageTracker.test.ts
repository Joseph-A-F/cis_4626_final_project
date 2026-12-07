/**
 * @file TokenUsageTracker.test.ts
 * @description Unit tests for per-model token spend tracking, estimation, and `LlmService` integration.
 *
 * Purpose:
 * Verifies that `TokenUsageTracker` and `LlmService` track input, output, and total tokens per model
 * using both LangChain `usage_metadata` and deterministic character-based fallback estimation.
 *
 * How it accomplishes this:
 * 1. Exercises `TokenUsageTracker.estimateTokens()`, `estimateMessagesTokens()`, `recordUsage()`, and `reset()`.
 * 2. Tests `LlmService.executeStream()` with fake `usage_metadata` chunks and without metadata (mock/estimated).
 * 3. Asserts cumulative per-model summaries via `LlmService.getTokenUsageSummaries()`.
 */

import path from 'path';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { describe, expect, it } from 'vitest';
import { LLM_PRIORITY_CHAIN } from '../src/config/llmPriorityChain.js';
import { ConfigService } from '../src/core/ConfigService.js';
import { LlmService, TokenUsageSummary } from '../src/services/LlmService.js';
import { TokenUsageTracker } from '../src/services/llm/TokenUsageTracker.js';
import { ModelChainEntry } from '../src/types/llm.js';

const GEMINI_ENTRY: ModelChainEntry = {
  rawId: 'gemini:gemini-2.5-flash',
  providerId: 'gemini',
  model: 'gemini-2.5-flash',
  brandName: 'Google Gemini',
  brandColor: '#1a73e8',
};

const CLAUDE_ENTRY: ModelChainEntry = {
  rawId: 'anthropic:claude-3-7-sonnet-latest',
  providerId: 'anthropic',
  model: 'claude-3-7-sonnet-latest',
  brandName: 'Anthropic Claude',
  brandColor: '#d97757',
};

describe('TokenUsageTracker & Priority Chain Tests', () => {
  it('should estimate tokens and accumulate spend independently per model', () => {
    const tracker = new TokenUsageTracker();

    expect(tracker.estimateTokens('')).toBe(0);
    expect(tracker.estimateTokens('12345678')).toBe(2);
    expect(
      tracker.estimateMessagesTokens([
        { role: 'user', content: 'Hello world!' },
        {
          role: 'user',
          content: '',
          attachments: [
            {
              kind: 'pdf',
              fileName: 'job.pdf',
              mimeType: 'application/pdf',
              base64Data: 'AAAA',
              extractedText: '12345678',
            },
          ],
        },
      ])
    ).toBe(5);

    const firstTurn = tracker.recordUsage(GEMINI_ENTRY, 100, 50, 'provider_usage');
    expect(firstTurn.totalTokens).toBe(150);
    expect(firstTurn.requestCount).toBe(1);

    tracker.recordUsage(GEMINI_ENTRY, 40, 20, 'provider_usage');
    tracker.recordUsage(CLAUDE_ENTRY, 80, 30, 'estimated');

    const summaries = tracker.getUsageByModel();
    expect(summaries).toHaveLength(2);
    expect(summaries[0]).toMatchObject({
      providerId: 'gemini',
      model: 'gemini-2.5-flash',
      inputTokens: 140,
      outputTokens: 70,
      totalTokens: 210,
      requestCount: 2,
      source: 'provider_usage',
    });
    expect(summaries[1]).toMatchObject({
      providerId: 'anthropic',
      model: 'claude-3-7-sonnet-latest',
      totalTokens: 110,
      requestCount: 1,
      source: 'estimated',
    });
    expect(tracker.getTotalTokens()).toBe(320);

    tracker.reset();
    expect(tracker.getTotalTokens()).toBe(0);
    expect(tracker.getUsageByModel()).toHaveLength(0);
  });

  it('should follow spec priority order: Gemini -> Claude -> OpenAI -> Ollama -> Mock', () => {
    const firstProviderIndex = (prefix: string) => {
      return LLM_PRIORITY_CHAIN.findIndex((item) => item.startsWith(prefix));
    };

    const geminiIdx = firstProviderIndex('gemini:');
    const claudeIdx = firstProviderIndex('anthropic:');
    const openaiIdx = firstProviderIndex('openai:');
    const ollamaIdx = firstProviderIndex('ollama:');
    const mockIdx = firstProviderIndex('mock:');

    expect(geminiIdx).toBeGreaterThanOrEqual(0);
    expect(claudeIdx).toBeGreaterThan(geminiIdx);
    expect(openaiIdx).toBeGreaterThan(claudeIdx);
    expect(ollamaIdx).toBeGreaterThan(openaiIdx);
    expect(mockIdx).toBeGreaterThan(ollamaIdx);
  });

  it('should extract LangChain usage_metadata during streaming and fall back to estimation for mock', async () => {
    const config = {
      geminiApiKey: 'test-gemini-key',
      mockTempDir: path.resolve(process.cwd(), 'temp/test_token_usage_' + Date.now()),
    } as ConfigService;

    const modelWithUsage = {
      async stream() {
        return (async function* () {
          yield {
            content: 'Tailored ',
            usage_metadata: { input_tokens: 120, output_tokens: 10, total_tokens: 130 },
          };
          yield {
            content: 'bullet.',
            usage_metadata: { input_tokens: 120, output_tokens: 45, total_tokens: 165 },
          };
        })();
      },
    } as unknown as BaseChatModel;

    const service = new LlmService(config, {
      modelIds: ['gemini:gemini-2.5-flash'],
      modelFactory: () => modelWithUsage,
      mockDelayMs: 0,
    });

    let emittedUsage: TokenUsageSummary | null = null;
    const result = await service.executeStream([{ role: 'user', content: 'Review resume' }], {
      onUsage: (u) => {
        emittedUsage = u;
      },
    });

    expect(result.usage).toMatchObject({
      providerId: 'gemini',
      model: 'gemini-2.5-flash',
      inputTokens: 120,
      outputTokens: 45,
      totalTokens: 165,
      source: 'provider_usage',
    });
    expect(emittedUsage).toEqual(result.usage);
    expect(service.getTokenUsageSummaries()).toHaveLength(1);

    const mockService = new LlmService(
      { mockTempDir: config.mockTempDir } as ConfigService,
      {
        modelIds: ['mock:mock-resume-agent-v1'],
        mockDelayMs: 0,
      }
    );

    const mockResult = await mockService.executeStream([{ role: 'user', content: 'Hi mock' }], {});
    expect(mockResult.usage?.providerId).toBe('mock');
    expect(mockResult.usage?.source).toBe('estimated');
    expect(mockResult.usage?.totalTokens).toBeGreaterThan(0);

    mockService.cleanupMockRuntime();
  });
});
