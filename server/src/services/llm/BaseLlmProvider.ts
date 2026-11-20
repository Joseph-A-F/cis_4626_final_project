/**
 * @file BaseLlmProvider.ts
 * @description Abstract base class for LangChain-backed AI model providers.
 */

import { BaseMessage, HumanMessage, AIMessage, SystemMessage } from '@langchain/core/messages';
import {
  ChatInputMessage,
  ILlmProviderStrategy,
} from './ILlmProviderStrategy.js';

export abstract class BaseLlmProvider implements ILlmProviderStrategy {
  public abstract readonly id: string;
  public abstract readonly brandName: string;
  public abstract readonly brandColor: string;
  public abstract readonly model: string;

  public abstract isConfigured(): boolean;

  public abstract generateStream(
    messages: ChatInputMessage[],
    onChunk: (chunk: string) => void
  ): Promise<string>;

  /**
   * Helper utility to convert application ChatInputMessage objects into LangChain BaseMessage instances.
   */
  protected toLangChainMessages(messages: ChatInputMessage[]): BaseMessage[] {
    return messages.map((m) => {
      switch (m.role) {
        case 'user':
          return new HumanMessage(m.content);
        case 'assistant':
          return new AIMessage(m.content);
        case 'system':
          return new SystemMessage(m.content);
        default:
          return new HumanMessage(m.content);
      }
    });
  }
}
