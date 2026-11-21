/**
 * @file ProviderIcons.test.ts
 * @description Comprehensive unit tests verifying that all LLM model providers can fetch their SVG icon
 * from the internet, fall back gracefully when offline, and save them to a temporary directory.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { GeminiProvider } from '../src/services/llm/GeminiProvider.js';
import { OpenAiProvider } from '../src/services/llm/OpenAiProvider.js';
import { AnthropicProvider } from '../src/services/llm/AnthropicProvider.js';
import { OllamaProvider } from '../src/services/llm/OllamaProvider.js';
import { MockRuntimeProvider } from '../src/services/llm/MockRuntimeProvider.js';
import { LlmFailoverManager } from '../src/services/llm/LlmFailoverManager.js';

describe('Model Provider SVG Icon Fetching and Caching Unit Tests', () => {
  const testTempDir = path.resolve(process.cwd(), 'temp/test_icons_' + Date.now());

  beforeEach(() => {
    if (fs.existsSync(testTempDir)) {
      fs.rmSync(testTempDir, { recursive: true, force: true });
    }
  });

  afterEach(() => {
    if (fs.existsSync(testTempDir)) {
      fs.rmSync(testTempDir, { recursive: true, force: true });
    }
    vi.restoreAllMocks();
  });

  it('each model provider should declare an internet iconUrl and fallback SVG', () => {
    const providers = [
      new GeminiProvider('test-key'),
      new OpenAiProvider('test-key'),
      new AnthropicProvider('test-key'),
      new OllamaProvider('http://localhost:11434'),
      new MockRuntimeProvider(testTempDir),
    ];

    for (const provider of providers) {
      expect(provider.iconUrl).toBeDefined();
      expect(typeof provider.iconUrl).toBe('string');
      expect(provider.iconUrl).toMatch(/^https?:\/\/.+\.svg$/);
    }
  });

  it('GeminiProvider should write its SVG icon to the temporary directory', async () => {
    const provider = new GeminiProvider('mock-key');
    const savedPath = await provider.fetchAndSaveIcon(testTempDir);

    expect(fs.existsSync(savedPath)).toBe(true);
    expect(savedPath).toBe(path.join(testTempDir, 'gemini.svg'));

    const content = fs.readFileSync(savedPath, 'utf-8');
    expect(content).toContain('<svg');
    expect(content).toContain('</svg>');
  });

  it('OpenAiProvider should write its SVG icon to the temporary directory', async () => {
    const provider = new OpenAiProvider('mock-key');
    const savedPath = await provider.fetchAndSaveIcon(testTempDir);

    expect(fs.existsSync(savedPath)).toBe(true);
    expect(savedPath).toBe(path.join(testTempDir, 'openai.svg'));

    const content = fs.readFileSync(savedPath, 'utf-8');
    expect(content).toContain('<svg');
    expect(content).toContain('</svg>');
  });

  it('AnthropicProvider should write its SVG icon to the temporary directory', async () => {
    const provider = new AnthropicProvider('mock-key');
    const savedPath = await provider.fetchAndSaveIcon(testTempDir);

    expect(fs.existsSync(savedPath)).toBe(true);
    expect(savedPath).toBe(path.join(testTempDir, 'anthropic.svg'));

    const content = fs.readFileSync(savedPath, 'utf-8');
    expect(content).toContain('<svg');
    expect(content).toContain('</svg>');
  });

  it('OllamaProvider should write its SVG icon to the temporary directory', async () => {
    const provider = new OllamaProvider('http://localhost:11434');
    const savedPath = await provider.fetchAndSaveIcon(testTempDir);

    expect(fs.existsSync(savedPath)).toBe(true);
    expect(savedPath).toBe(path.join(testTempDir, 'ollama.svg'));

    const content = fs.readFileSync(savedPath, 'utf-8');
    expect(content).toContain('<svg');
    expect(content).toContain('</svg>');
  });

  it('MockRuntimeProvider should default to saving SVG icon into its own tempDir', async () => {
    const provider = new MockRuntimeProvider(testTempDir);
    const savedPath = await provider.fetchAndSaveIcon();

    expect(fs.existsSync(savedPath)).toBe(true);
    expect(savedPath).toBe(path.join(testTempDir, 'mock.svg'));

    const content = fs.readFileSync(savedPath, 'utf-8');
    expect(content).toContain('<svg');
    expect(content).toContain('</svg>');

    // Verifying cleanupTempDirectory deletes the icon along with directory
    provider.cleanupTempDirectory();
    expect(fs.existsSync(testTempDir)).toBe(false);
  });

  it('should successfully save fetched SVG when internet fetch succeeds', async () => {
    const fakeRemoteSvg = '<svg xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="5"/></svg>';
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(fakeRemoteSvg, {
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml' },
      })
    );

    const provider = new GeminiProvider('test-key');
    const savedPath = await provider.fetchAndSaveIcon(testTempDir);

    const savedContent = fs.readFileSync(savedPath, 'utf-8');
    expect(savedContent).toBe(fakeRemoteSvg);
  });

  it('should fall back gracefully to embedded SVG when network fetch throws error', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Network offline or DNS error'));

    const provider = new OpenAiProvider('test-key');
    const savedPath = await provider.fetchAndSaveIcon(testTempDir);

    expect(fs.existsSync(savedPath)).toBe(true);
    const savedContent = fs.readFileSync(savedPath, 'utf-8');
    expect(savedContent).toContain('<svg');
    expect(savedContent).toContain('#10a37f'); // OpenAI green brand color in fallback
  });

  it('LlmFailoverManager.fetchAllProviderIcons should fetch and save icons for all providers in the chain', async () => {
    const providers = [
      new GeminiProvider('test-key'),
      new OpenAiProvider('test-key'),
      new AnthropicProvider('test-key'),
      new OllamaProvider('http://localhost:11434'),
      new MockRuntimeProvider(testTempDir),
    ];

    const manager = new LlmFailoverManager(providers);
    const results = await manager.fetchAllProviderIcons(testTempDir);

    expect(Object.keys(results)).toEqual(['gemini', 'openai', 'anthropic', 'ollama', 'mock']);
    for (const [id, filePath] of Object.entries(results)) {
      expect(fs.existsSync(filePath)).toBe(true);
      expect(filePath.endsWith(`${id}.svg`)).toBe(true);
    }
  });

  it('getSvgIcon should return cached SVG content directly if file exists', async () => {
    const provider = new AnthropicProvider('test-key');
    fs.mkdirSync(testTempDir, { recursive: true });
    const targetFile = path.join(testTempDir, 'anthropic.svg');
    fs.writeFileSync(targetFile, '<svg id="custom-cached-anthropic"></svg>', 'utf-8');

    const svg = await provider.getSvgIcon(testTempDir);
    expect(svg).toBe('<svg id="custom-cached-anthropic"></svg>');
  });
});
