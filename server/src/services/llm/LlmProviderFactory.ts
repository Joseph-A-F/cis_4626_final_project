/**
 * @file LlmProviderFactory.ts
 * @description Factory for instantiating LLM provider strategies based on runtime configuration.
 */

import { ConfigService } from '../../core/ConfigService.js';
import { ILlmProviderStrategy } from './ILlmProviderStrategy.js';
import { GeminiProvider } from './GeminiProvider.js';
import { OpenAiProvider } from './OpenAiProvider.js';
import { AnthropicProvider } from './AnthropicProvider.js';
import { OllamaProvider } from './OllamaProvider.js';
import { MockRuntimeProvider } from './MockRuntimeProvider.js';

export class LlmProviderFactory {
  /**
   * Creates a provider strategy given its string identifier and configuration.
   *
   * @param providerId - e.g. 'gemini', 'openai', 'anthropic', 'ollama', 'mock'
   * @param config - Central configuration service.
   * @returns ILlmProviderStrategy instance or null if unrecognized.
   */
  public static createProvider(
    providerId: string,
    config: ConfigService
  ): ILlmProviderStrategy | null {
    switch (providerId.toLowerCase()) {
      case 'gemini':
      case 'google':
        return new GeminiProvider(config.geminiApiKey, config.geminiModel);
      case 'openai':
        return new OpenAiProvider(config.openaiApiKey, config.openaiModel);
      case 'anthropic':
      case 'claude':
        return new AnthropicProvider(config.anthropicApiKey, config.anthropicModel);
      case 'ollama':
        return new OllamaProvider(config.ollamaBaseUrl, config.ollamaModel);
      case 'mock':
      case 'local':
        return new MockRuntimeProvider(config.mockTempDir);
      default:
        console.warn(`[LlmProviderFactory] Unknown provider identifier: "${providerId}"`);
        return null;
    }
  }

  /**
   * Creates an ordered list of providers based on the configured failover chain.
   *
   * @param config - Central configuration service.
   * @returns Ordered array of ILlmProviderStrategy instances.
   */
  public static createChain(config: ConfigService): ILlmProviderStrategy[] {
    const chain: ILlmProviderStrategy[] = [];
    for (const id of config.providerChain) {
      const provider = this.createProvider(id, config);
      if (provider) {
        chain.push(provider);
      }
    }

    // Always ensure at least the local MockRuntimeProvider exists at the end of the chain
    if (!chain.some((p) => p.id === 'mock')) {
      chain.push(new MockRuntimeProvider(config.mockTempDir));
    }

    return chain;
  }
}
