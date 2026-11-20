/**
 * @file OpenAiProvider.ts
 * @description OpenAI provider strategy implementing LangChain's ChatOpenAI.
 */

import { ChatOpenAI } from '@langchain/openai';
import { BaseLlmProvider } from './BaseLlmProvider.js';
import { ChatInputMessage } from './ILlmProviderStrategy.js';

export class OpenAiProvider extends BaseLlmProvider {
  public readonly id = 'openai';
  public readonly brandName = 'OpenAI';
  public readonly brandColor = '#10a37f';
  public readonly model: string;
  private readonly apiKey?: string;

  constructor(apiKey?: string, model: string = 'gpt-4o-mini') {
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
      throw new Error(`OpenAI provider is not configured with an API key.`);
    }

    const client = new ChatOpenAI({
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
