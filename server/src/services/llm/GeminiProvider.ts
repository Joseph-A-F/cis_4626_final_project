/**
 * @file GeminiProvider.ts
 * @description Google Gemini provider strategy implementing LangChain's ChatGoogleGenerativeAI.
 */

import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { BaseLlmProvider } from './BaseLlmProvider.js';
import { ChatInputMessage } from './ILlmProviderStrategy.js';

export class GeminiProvider extends BaseLlmProvider {
  public readonly id = 'gemini';
  public readonly brandName = 'Google Gemini';
  public readonly brandColor = '#1a73e8';
  public readonly model: string;
  private readonly apiKey?: string;

  constructor(apiKey?: string, model: string = 'gemini-1.5-flash') {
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
      throw new Error(`Google Gemini provider is not configured with an API key.`);
    }

    const client = new ChatGoogleGenerativeAI({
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
