/**
 * @file ChatService.ts
 * @description Domain service handling chatbot message exchanges, attachment ingestion, prompt shaping, and LLM orchestration.
 *
 * Purpose:
 * Encapsulates resume-assistant conversation orchestration so HTTP controllers remain decoupled
 * from system prompt management, PDF/image preprocessing, and LLM failover execution.
 *
 * How it accomplishes this:
 * 1. Defines the `IChatService` contract for controller dependency injection and test stubbing.
 * 2. Preprocesses PDF/screenshot job posting attachments via `JobIngestionService`.
 * 3. Builds dynamic section-aware system prompts via `ResumeToolRegistry` when `resumeContext` is active.
 * 4. Delegates streaming and tool-call emission to `LlmService`.
 */

import { BaseService } from './BaseService.js';
import { ConfigService } from '../core/ConfigService.js';
import { JobIngestionService } from './JobIngestionService.js';
import { ResumeToolRegistry } from './llm/ResumeToolRegistry.js';
import {
  ChatInputMessage,
  LlmService,
  ModelConfigStatus,
  ResumeContextPayload,
  StreamExecutionCallbacks,
  StreamExecutionOptions,
  StreamExecutionResult,
  TokenUsageSummary,
} from './LlmService.js';

/**
 * Contract for chat domain services handling streaming completions, mock cleanup, and model diagnostics.
 */
export interface IChatService {
  streamChat(
    messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks,
    abortSignal?: AbortSignal,
    options?: StreamExecutionOptions
  ): Promise<StreamExecutionResult>;
  cleanupMockRuntime(): void;
  getModelConfigStatuses?(): ModelConfigStatus[];
  getTokenUsageSummaries?(): TokenUsageSummary[];
  logConfigurationReport?(): void;
}

/**
 * Domain service coordinating resume-assistant prompt shaping, attachment ingestion, and LLM failover execution.
 */
export class ChatService extends BaseService implements IChatService {
  private readonly llmService: LlmService;
  private readonly ingestionService: JobIngestionService;
  private readonly toolRegistry: ResumeToolRegistry;

  /**
   * Creates a ChatService instance backed by the provided or default dependencies.
   */
  constructor(
    config: ConfigService = ConfigService.getInstance(),
    llmService?: LlmService,
    ingestionService: JobIngestionService = new JobIngestionService(),
    toolRegistry: ResumeToolRegistry = new ResumeToolRegistry()
  ) {
    super();
    if (llmService) {
      this.llmService = llmService;
    } else {
      this.llmService = new LlmService(config);
    }
    this.ingestionService = ingestionService;
    this.toolRegistry = toolRegistry;
  }

  /**
   * Preprocesses attachments, augments messages with a domain system prompt, and executes streaming generation.
   */
  public async streamChat(
    messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks,
    abortSignal?: AbortSignal,
    options?: StreamExecutionOptions
  ): Promise<StreamExecutionResult> {
    const ingestedMessages = await this.ingestionService.preprocessMessages(messages);
    const formattedMessages = this.ensureSystemPrompt(
      ingestedMessages,
      options?.resumeContext
    );
    return this.llmService.executeStream(formattedMessages, callbacks, abortSignal, options);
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
   * Returns cumulative token spend summaries grouped by model.
   */
  public getTokenUsageSummaries(): TokenUsageSummary[] {
    return this.llmService.getTokenUsageSummaries();
  }

  /**
   * Logs the configuration status of all models in the LLM priority chain.
   */
  public logConfigurationReport(): void {
    this.llmService.logConfigurationReport();
  }

  /**
   * Prepends a rendered system prompt from `server/src/prompts/` when one is authored and non-empty.
   */
  private ensureSystemPrompt(
    messages: ChatInputMessage[],
    resumeContext?: ResumeContextPayload
  ): ChatInputMessage[] {
    const hasSystem = messages.some((m) => m.role === 'system');
    if (hasSystem) {
      return messages;
    }

    const renderedPrompt = this.toolRegistry.buildResumeSystemPrompt(resumeContext);
    if (!renderedPrompt.trim()) {
      return messages;
    }

    const defaultSystemMessage: ChatInputMessage = {
      role: 'system',
      content: renderedPrompt,
    };

    return [defaultSystemMessage, ...messages];
  }
}
