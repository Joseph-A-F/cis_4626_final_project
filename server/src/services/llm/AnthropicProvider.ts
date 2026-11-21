/**
 * @file AnthropicProvider.ts
 * @description Anthropic Claude provider strategy implementing LangChain's ChatAnthropic
 * with SVG icon fetching and local disk caching.
 */

import { ChatAnthropic } from '@langchain/anthropic';
import { BaseLlmProvider } from './BaseLlmProvider.js';
import { ChatInputMessage } from './ILlmProviderStrategy.js';

export class AnthropicProvider extends BaseLlmProvider {
  public readonly id = 'anthropic';
  public readonly brandName = 'Anthropic Claude';
  public readonly brandColor = '#d97757';
  public readonly model: string;

  /**
   * Remote URL for the Anthropic Claude SVG icon.
   */
  public readonly iconUrl =
    'https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/anthropic.svg';

  /**
   * Embedded fallback SVG icon representing Anthropic Claude.
   */
  protected readonly fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="#d97757">
  <path d="M13.827 3.518H10.17L3.455 20.482h3.691l1.455-3.791h6.799l1.455 3.791h3.691L13.827 3.518zm-4.073 10.655 2.246-5.855 2.246 5.855H9.754z"/>
</svg>`;

  private readonly apiKey?: string;

  constructor(apiKey?: string, model: string = 'claude-3-7-sonnet-latest') {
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
