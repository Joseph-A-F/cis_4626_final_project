/**
 * @file OllamaProvider.ts
 * @description Local Ollama provider strategy implementing LangChain's ChatOllama.
 */

import { ChatOllama } from '@langchain/ollama';
import { BaseLlmProvider } from './BaseLlmProvider.js';
import { ChatInputMessage } from './ILlmProviderStrategy.js';

export class OllamaProvider extends BaseLlmProvider {
  public readonly id = 'ollama';
  public readonly brandName = 'Ollama (Local)';
  public readonly brandColor = '#475569';
  public readonly model: string;
  private readonly baseUrl: string;

  constructor(baseUrl: string = 'http://localhost:11434', model: string = 'llama3') {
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
