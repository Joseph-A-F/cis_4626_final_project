/**
 * @file LlmFailoverManager.test.ts
 * @description Comprehensive unit tests validating the multi-provider failover chain,
 * error logging behavior, and mock runtime temporary directory management.
 */

import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ChatInputMessage,
  FailoverEvent,
  ILlmProviderStrategy,
  ProviderMetadata,
} from '../src/services/llm/ILlmProviderStrategy.js';
import {
  LlmFailoverManager,
} from '../src/services/llm/LlmFailoverManager.js';
import { MockRuntimeProvider } from '../src/services/llm/MockRuntimeProvider.js';

class MockFailingProvider implements ILlmProviderStrategy {
  public readonly id: string;
  public readonly brandName: string;
  public readonly brandColor = '#ff0000';
  public readonly model: string;
  public readonly iconUrl = 'https://example.com/fail.svg';
  private readonly failureError: Error;

  constructor(id: string, brandName: string, model: string, error: Error) {
    this.id = id;
    this.brandName = brandName;
    this.model = model;
    this.failureError = error;
  }

  public isConfigured(): boolean {
    return true;
  }

  public async fetchAndSaveIcon(targetDir?: string): Promise<string> {
    const dir = targetDir || '/tmp';
    return path.join(dir, `${this.id}.svg`);
  }

  public async getSvgIcon(): Promise<string> {
    return '<svg><text>Mock Failing</text></svg>';
  }

  public async generateStream(): Promise<string> {
    throw this.failureError;
  }
}

class MockSuccessfulProvider implements ILlmProviderStrategy {
  public readonly id: string;
  public readonly brandName: string;
  public readonly brandColor: string;
  public readonly model: string;
  public readonly iconUrl = 'https://example.com/success.svg';
  private readonly cannedResponse: string;

  constructor(
    id: string,
    brandName: string,
    brandColor: string,
    model: string,
    cannedResponse: string = 'Success from ' + brandName
  ) {
    this.id = id;
    this.brandName = brandName;
    this.brandColor = brandColor;
    this.model = model;
    this.cannedResponse = cannedResponse;
  }

  public isConfigured(): boolean {
    return true;
  }

  public async fetchAndSaveIcon(targetDir?: string): Promise<string> {
    const dir = targetDir || '/tmp';
    return path.join(dir, `${this.id}.svg`);
  }

  public async getSvgIcon(): Promise<string> {
    return '<svg><text>Mock Success</text></svg>';
  }

  public async generateStream(
    _messages: ChatInputMessage[],
    onChunk: (chunk: string) => void
  ): Promise<string> {
    const tokens = this.cannedResponse.split(' ');
    for (const t of tokens) {
      onChunk(t + ' ');
    }
    return this.cannedResponse;
  }
}

describe('LlmFailoverManager Unit Tests', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('should immediately return response when the primary provider succeeds', async () => {
    const primary = new MockSuccessfulProvider(
      'gemini',
      'Google Gemini',
      '#1a73e8',
      'gemini-1.5-flash',
      'Hello from Gemini!'
    );
    const backup = new MockSuccessfulProvider(
      'openai',
      'OpenAI',
      '#10a37f',
      'gpt-4o-mini',
      'Hello from OpenAI!'
    );

    const manager = new LlmFailoverManager([primary, backup]);

    const receivedChunks: string[] = [];
    let receivedMeta: ProviderMetadata | null = null;
    const failoverEvents: FailoverEvent[] = [];

    const result = await manager.executeStream(
      [{ role: 'user', content: 'Hi' }],
      {
        onChunk: (c) => receivedChunks.push(c),
        onMeta: (m) => {
          receivedMeta = m;
        },
        onFailover: (f) => failoverEvents.push(f),
      }
    );

    expect(result.content).toBe('Hello from Gemini!');
    expect(result.provider.id).toBe('gemini');
    expect(receivedMeta).toEqual({
      id: 'gemini',
      brandName: 'Google Gemini',
      brandColor: '#1a73e8',
      model: 'gemini-1.5-flash',
      iconUrl: 'https://example.com/success.svg',
    });
    expect(receivedChunks.join('').trim()).toBe('Hello from Gemini!');
    expect(failoverEvents.length).toBe(0);
    expect(result.failoverHistory.length).toBe(0);
  });

  it('should bounce to backup provider when primary provider throws error and print server log', async () => {
    const failingPrimary = new MockFailingProvider(
      'openai',
      'OpenAI',
      'gpt-4o-mini',
      new Error('429 Too Many Requests - Rate limit exceeded')
    );
    const successfulBackup = new MockSuccessfulProvider(
      'gemini',
      'Google Gemini',
      '#1a73e8',
      'gemini-1.5-flash',
      'Rescued by Gemini!'
    );

    const manager = new LlmFailoverManager([failingPrimary, successfulBackup]);

    const failoverEvents: FailoverEvent[] = [];
    let receivedMeta: ProviderMetadata | null = null;

    const result = await manager.executeStream(
      [{ role: 'user', content: 'Review my resume' }],
      {
        onFailover: (f) => failoverEvents.push(f),
        onMeta: (m) => {
          receivedMeta = m;
        },
      }
    );

    // Verify fallback succeeded
    expect(result.content).toBe('Rescued by Gemini!');
    expect(result.provider.id).toBe('gemini');
    expect((receivedMeta as ProviderMetadata | null)?.id).toBe('gemini');

    // Verify failover event was captured
    expect(failoverEvents.length).toBe(1);
    expect(failoverEvents[0].failedProvider).toBe('OpenAI');
    expect(failoverEvents[0].error).toContain('429 Too Many Requests');
    expect(failoverEvents[0].nextProvider).toBe('Google Gemini');

    // Verify error was printed in server process
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it('should throw an error and log fatal warning if all providers in the chain fail', async () => {
    const failing1 = new MockFailingProvider(
      'openai',
      'OpenAI',
      'gpt-4o',
      new Error('Invalid API Key')
    );
    const failing2 = new MockFailingProvider(
      'anthropic',
      'Anthropic Claude',
      'claude-3-5',
      new Error('500 Internal Server Error')
    );

    const manager = new LlmFailoverManager([failing1, failing2]);
    const failoverEvents: FailoverEvent[] = [];

    await expect(
      manager.executeStream([{ role: 'user', content: 'Test' }], {
        onFailover: (f) => failoverEvents.push(f),
      })
    ).rejects.toThrow('All AI providers in the failover chain failed');

    expect(failoverEvents.length).toBe(2);
    expect(consoleErrorSpy).toHaveBeenCalled();
  });

  it('MockRuntimeProvider should create temporary directory files and support deletion at runtime', async () => {
    const testTempDir = path.resolve(process.cwd(), 'temp/test_mock_runtime_' + Date.now());
    const mockProvider = new MockRuntimeProvider(testTempDir, 1);

    expect(mockProvider.isConfigured()).toBe(true);

    const chunks: string[] = [];
    const response = await mockProvider.generateStream(
      [{ role: 'user', content: 'Analyze resume for frontend developer' }],
      (c) => chunks.push(c)
    );

    expect(response).toContain('[Local Mock Fallback]');
    expect(chunks.length).toBeGreaterThan(0);

    // Verify temporary directory and session file were created
    expect(fs.existsSync(testTempDir)).toBe(true);
    expect(fs.existsSync(path.join(testTempDir, 'chat_session.jsonl'))).toBe(true);

    // Clean up temporary directory at runtime
    mockProvider.cleanupTempDirectory();
    expect(fs.existsSync(testTempDir)).toBe(false);
  });
});
