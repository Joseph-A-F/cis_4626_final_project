/**
 * @file ChatService.ts
 * @description Domain service handling chatbot message exchanges, prompt shaping, and LLM orchestration.
 *
 * Purpose:
 * Encapsulates resume-assistant conversation orchestration so HTTP controllers remain decoupled
 * from system prompt management and LLM failover execution.
 *
 * How it accomplishes this:
 * 1. Defines the `IChatService` contract for controller dependency injection and test stubbing.
 * 2. Injects `LlmService` (or a default instance configured via `ConfigService`).
 * 3. Ensures a domain system prompt is prepended before delegating streaming to `LlmService`.
 */

import { BaseService } from './BaseService.js';
import { ConfigService } from '../core/ConfigService.js';
import {
  ChatInputMessage,
  LlmService,
  ModelConfigStatus,
  StreamExecutionCallbacks,
  StreamExecutionResult,
} from './LlmService.js';

/**
 * Contract for chat domain services handling streaming completions, mock cleanup, and model diagnostics.
 */
export interface IChatService {
  streamChat(
    messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks,
    abortSignal?: AbortSignal
  ): Promise<StreamExecutionResult>;
  cleanupMockRuntime(): void;
  getModelConfigStatuses?(): ModelConfigStatus[];
  logConfigurationReport?(): void;
}

/**
 * Domain service coordinating resume-assistant prompt shaping and LLM priority-chain execution.
 */
export class ChatService extends BaseService implements IChatService {
  private readonly llmService: LlmService;

  /**
   * Creates a ChatService instance backed by the provided or default `LlmService`.
   */
  constructor(
    config: ConfigService = ConfigService.getInstance(),
    llmService?: LlmService
  ) {
    super();
    if (llmService) {
      this.llmService = llmService;
    } else {
      this.llmService = new LlmService(config);
    }
  }

  /**
   * Augments user messages with domain system prompt and executes streaming generation.
   */
  public async streamChat(
    messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks,
    abortSignal?: AbortSignal
  ): Promise<StreamExecutionResult> {
    const formattedMessages = this.ensureSystemPrompt(messages);
    return this.llmService.executeStream(formattedMessages, callbacks, abortSignal);
  }

  /**
   * Deletes the runtime mock temporary directory.
   */
  public cleanupMockRuntime(): void {
    this.llmService.cleanupMockRuntime();
  }

  /**
   * Returns configuration status for every model in the LLM priority chain.
   */
  public getModelConfigStatuses(): ModelConfigStatus[] {
    return this.llmService.getModelConfigStatuses();
  }

  /**
   * Logs the configuration status of all models in the LLM priority chain.
   */
  public logConfigurationReport(): void {
    this.llmService.logConfigurationReport();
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
