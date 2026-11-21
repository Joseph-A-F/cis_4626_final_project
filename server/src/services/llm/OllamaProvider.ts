/**
 * @file OllamaProvider.ts
 * @description Local Ollama provider strategy implementing LangChain's ChatOllama
 * with SVG icon fetching and local disk caching.
 */

import { ChatOllama } from '@langchain/ollama';
import { BaseLlmProvider } from './BaseLlmProvider.js';
import { ChatInputMessage } from './ILlmProviderStrategy.js';

export class OllamaProvider extends BaseLlmProvider {
  public readonly id = 'ollama';
  public readonly brandName = 'Ollama (Local)';
  public readonly brandColor = '#475569';
  public readonly model: string;

  /**
   * Remote URL for the Ollama SVG icon.
   */
  public readonly iconUrl =
    'https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/ollama.svg';

  /**
   * Embedded fallback SVG icon representing Ollama.
   */
  protected readonly fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="#475569">
  <circle cx="12" cy="12" r="10" stroke="#475569" stroke-width="2" fill="none"/>
  <circle cx="9" cy="10" r="1.5" fill="#475569"/>
  <circle cx="15" cy="10" r="1.5" fill="#475569"/>
  <path d="M8 15s1.5 2 4 2 4-2 4-2" stroke="#475569" stroke-width="2" stroke-linecap="round"/>
</svg>`;

  private readonly baseUrl: string;

  constructor(baseUrl: string = 'http://localhost:11434', model: string = 'llama3.3') {
    super();
    this.baseUrl = baseUrl;
    this.model = model;
  }

  public isConfigured(): boolean {
    return Boolean(this.baseUrl && this.baseUrl.trim().length > 0);
  }

  public async generateStream(
    messages: ChatInputMessage[],
    onChunk: (chunk: string) => void
  ): Promise<string> {
    const client = new ChatOllama({
      baseUrl: this.baseUrl,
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
