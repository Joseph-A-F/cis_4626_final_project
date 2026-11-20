/**
 * @file AnthropicProvider.ts
 * @description Anthropic Claude provider strategy implementing LangChain's ChatAnthropic.
 */

import { ChatAnthropic } from '@langchain/anthropic';
import { BaseLlmProvider } from './BaseLlmProvider.js';
import { ChatInputMessage } from './ILlmProviderStrategy.js';

export class AnthropicProvider extends BaseLlmProvider {
  public readonly id = 'anthropic';
  public readonly brandName = 'Anthropic Claude';
  public readonly brandColor = '#d97757';
  public readonly model: string;
  private readonly apiKey?: string;

  constructor(apiKey?: string, model: string = 'claude-3-5-sonnet-20241022') {
    super();
    this.apiKey = apiKey;
    this.model = model;
  }

  public isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  public async generateStream(
    messages: ChatInputMessage[],
    onChunk: (chunk: string) => void
  ): Promise<string> {
    if (!this.isConfigured()) {
      throw new Error(`Anthropic provider is not configured with an API key.`);
    }

    const client = new ChatAnthropic({
      apiKey: this.apiKey,
      model: this.model,
      temperature: 0.7,
    });

    const langChainMessages = this.toLangChainMessages(messages);
    const stream = await client.stream(langChainMessages);

    let accumulatedText = '';
    for await (const chunk of stream) {
      const text = typeof chunk.content === 'string' ? chunk.content : '';
      if (text) {
        accumulatedText += text;
        onChunk(text);
      }
    }

    return accumulatedText;
  }
}
