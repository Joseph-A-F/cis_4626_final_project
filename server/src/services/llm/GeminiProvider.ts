/**
 * @file GeminiProvider.ts
 * @description Google Gemini provider strategy implementing LangChain's ChatGoogleGenerativeAI
 * with SVG icon fetching and local disk caching.
 */

import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { BaseLlmProvider } from './BaseLlmProvider.js';
import { ChatInputMessage } from './ILlmProviderStrategy.js';

export class GeminiProvider extends BaseLlmProvider {
  public readonly id = 'gemini';
  public readonly brandName = 'Google Gemini';
  public readonly brandColor = '#1a73e8';
  public readonly model: string;

  /**
   * Remote URL for the Google Gemini SVG icon.
   */
  public readonly iconUrl =
    'https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/googlegemini.svg';

  /**
   * Embedded fallback SVG icon representing Google Gemini.
   */
  protected readonly fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="#1a73e8">
  <path d="M12 0C12 6.627 6.627 12 0 12c6.627 0 12 5.627 12 12 0-6.627 5.627-12 12-12-6.627 0-12-5.627-12-12z"/>
</svg>`;

  private readonly apiKey?: string;

  constructor(apiKey?: string, model: string = 'gemini-2.5-flash') {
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
