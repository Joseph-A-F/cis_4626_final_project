/**
 * @file ChatService.ts
 * @description Domain service handling chatbot message exchanges, prompt shaping, and failover orchestration.
 */

import { BaseService } from './BaseService.js';
import { ConfigService } from '../core/ConfigService.js';
import {
  ChatInputMessage,
  FailoverEvent,
  ProviderMetadata,
} from './llm/ILlmProviderStrategy.js';
import { LlmProviderFactory } from './llm/LlmProviderFactory.js';
import {
  LlmFailoverManager,
  StreamExecutionCallbacks,
  StreamExecutionResult,
} from './llm/LlmFailoverManager.js';
import { MockRuntimeProvider } from './llm/MockRuntimeProvider.js';

export interface IChatService {
  streamChat(
    messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks
  ): Promise<StreamExecutionResult>;
  cleanupMockRuntime(): void;
}

export class ChatService extends BaseService implements IChatService {
  private readonly failoverManager: LlmFailoverManager;
  private readonly config: ConfigService;

  constructor(
    config: ConfigService = ConfigService.getInstance(),
    failoverManager?: LlmFailoverManager
  ) {
    super();
    this.config = config;
    this.failoverManager =
      failoverManager ||
      new LlmFailoverManager(LlmProviderFactory.createChain(this.config));
  }

  /**
   * Augments user messages with domain system prompt and executes streaming generation.
   *
   * @param messages - Input conversation messages.
   * @param callbacks - Streaming callbacks.
   */
  public async streamChat(
    messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks
  ): Promise<StreamExecutionResult> {
    const formattedMessages = this.ensureSystemPrompt(messages);
    return this.failoverManager.executeStream(formattedMessages, callbacks);
  }

  /**
   * Deletes the runtime mock temporary directory.
   */
  public cleanupMockRuntime(): void {
    const mockProvider = this.failoverManager
      .getProviders()
      .find((p) => p instanceof MockRuntimeProvider) as MockRuntimeProvider | undefined;

    if (mockProvider) {
      mockProvider.cleanupTempDirectory();
    }
  }

  /**
   * Prepends a resume builder system prompt if one does not already exist.
   */
  private ensureSystemPrompt(messages: ChatInputMessage[]): ChatInputMessage[] {
    const hasSystem = messages.some((m) => m.role === 'system');
    if (hasSystem) {
      return messages;
    }

    const defaultSystemMessage: ChatInputMessage = {
      role: 'system',
      content:
        'You are an intelligent Job Application and Resume Assistant for the CIS 4626 Resume Builder. ' +
        'You help users analyze job postings, identify skill gaps against their master resume, ' +
        'and iterate on tailoring their resume experiences with concise, impactful bullet points.',
    };

    return [defaultSystemMessage, ...messages];
  }
}
