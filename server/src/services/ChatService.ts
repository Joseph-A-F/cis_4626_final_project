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
import { EvaluationLogService } from './evaluation/EvaluationLogService.js';
import { ResumeToolRegistry } from './llm/ResumeToolRegistry.js';
import {
  ChatInputMessage,
  FailoverEvent,
  GapReportEvent,
  LlmService,
  ModelConfigStatus,
  ProviderMetadata,
  RawToolCallRecord,
  ResumeContextPayload,
  ResumeEditSuggestionEvent,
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
  private readonly evaluationLogService: EvaluationLogService;

  /**
   * Creates a ChatService instance backed by the provided or default dependencies.
   */
  constructor(
    config: ConfigService = ConfigService.getInstance(),
    llmService?: LlmService,
    ingestionService: JobIngestionService = new JobIngestionService(),
    toolRegistry: ResumeToolRegistry = new ResumeToolRegistry(),
    evaluationLogService?: EvaluationLogService
  ) {
    super();
    if (llmService) {
      this.llmService = llmService;
    } else {
      this.llmService = new LlmService(config);
    }
    this.ingestionService = ingestionService;
    this.toolRegistry = toolRegistry;
    if (evaluationLogService) {
      this.evaluationLogService = evaluationLogService;
    } else {
      this.evaluationLogService = new EvaluationLogService(config);
    }
  }

  /**
   * Preprocesses attachments, augments messages with a domain system prompt, executes streaming generation,
   * and writes a structured JSON evaluation trace for the turn.
   */
  public async streamChat(
    messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks,
    abortSignal?: AbortSignal,
    options?: StreamExecutionOptions
  ): Promise<StreamExecutionResult> {
    const startTime = Date.now();
    const ingestedMessages = await this.ingestionService.preprocessMessages(messages);
    const { formattedMessages, renderedSystemPrompt } = this.ensureSystemPrompt(
      ingestedMessages,
      options?.resumeContext
    );

    const capturedFailovers: FailoverEvent[] = [];
    const capturedSuggestions: ResumeEditSuggestionEvent[] = [];
    const capturedToolCalls: RawToolCallRecord[] = [];
    let capturedGapReport: GapReportEvent | undefined;
    let capturedProvider: ProviderMetadata | undefined;
    let capturedUsage: TokenUsageSummary | undefined;
    let firstTokenMs: number | undefined;

    const wrappedCallbacks: StreamExecutionCallbacks = {
      onStatus: (status) => {
        if (callbacks.onStatus) {
          callbacks.onStatus(status);
        }
      },
      onMeta: (meta) => {
        capturedProvider = meta;
        if (callbacks.onMeta) {
          callbacks.onMeta(meta);
        }
      },
      onChunk: (chunk) => {
        if (firstTokenMs === undefined) {
          firstTokenMs = Date.now() - startTime;
        }
        if (callbacks.onChunk) {
          callbacks.onChunk(chunk);
        }
      },
      onFailover: (event) => {
        capturedFailovers.push(event);
        if (callbacks.onFailover) {
          callbacks.onFailover(event);
        }
      },
      onGapReport: (report) => {
        capturedGapReport = report;
        if (callbacks.onGapReport) {
          callbacks.onGapReport(report);
        }
      },
      onSuggestion: (suggestion) => {
        capturedSuggestions.push(suggestion);
        if (callbacks.onSuggestion) {
          callbacks.onSuggestion(suggestion);
        }
      },
      onUsage: (usage) => {
        capturedUsage = usage;
        if (callbacks.onUsage) {
          callbacks.onUsage(usage);
        }
      },
      onToolCalls: (invocations) => {
        for (const inv of invocations) {
          capturedToolCalls.push(inv);
        }
        if (callbacks.onToolCalls) {
          callbacks.onToolCalls(invocations);
        }
      },
    };

    try {
      const result = await this.llmService.executeStream(
        formattedMessages,
        wrappedCallbacks,
        abortSignal,
        options
      );

      this.logTurnOutcome({
        startTime,
        firstTokenMs,
        renderedSystemPrompt,
        ingestedMessages,
        options,
        attemptedModels: result.attemptedModels || [],
        finalProvider: result.provider,
        failoverHistory: result.failoverHistory,
        assistantText: result.content,
        toolCalls: capturedToolCalls,
        gapReport: capturedGapReport,
        suggestions: capturedSuggestions,
        tokenUsage: result.usage || capturedUsage,
        status: 'completed',
      });

      return result;
    } catch (err: unknown) {
      let status: 'aborted' | 'error' = 'error';
      if (abortSignal && abortSignal.aborted) {
        status = 'aborted';
      }

      let errorMessage = String(err);
      if (err instanceof Error) {
        errorMessage = err.message;
      }

      this.logTurnOutcome({
        startTime,
        firstTokenMs,
        renderedSystemPrompt,
        ingestedMessages,
        options,
        attemptedModels: [],
        finalProvider: capturedProvider,
        failoverHistory: capturedFailovers,
        assistantText: '',
        toolCalls: capturedToolCalls,
        gapReport: capturedGapReport,
        suggestions: capturedSuggestions,
        tokenUsage: capturedUsage,
        status,
        error: errorMessage,
      });

      throw err;
    }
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
  ): { formattedMessages: ChatInputMessage[]; renderedSystemPrompt: string } {
    const existingSystem = messages.find((m) => m.role === 'system');
    if (existingSystem) {
      return {
        formattedMessages: messages,
        renderedSystemPrompt: existingSystem.content,
      };
    }

    const renderedPrompt = this.toolRegistry.buildResumeSystemPrompt(resumeContext);
    if (!renderedPrompt.trim()) {
      return {
        formattedMessages: messages,
        renderedSystemPrompt: '',
      };
    }

    const defaultSystemMessage: ChatInputMessage = {
      role: 'system',
      content: renderedPrompt,
    };

    return {
      formattedMessages: [defaultSystemMessage, ...messages],
      renderedSystemPrompt: renderedPrompt,
    };
  }

  /**
   * Writes a structured JSON evaluation log record for a completed or failed chat turn.
   */
  private logTurnOutcome(params: {
    startTime: number;
    firstTokenMs?: number;
    renderedSystemPrompt: string;
    ingestedMessages: ChatInputMessage[];
    options?: StreamExecutionOptions;
    attemptedModels: string[];
    finalProvider?: ProviderMetadata;
    failoverHistory: FailoverEvent[];
    assistantText: string;
    toolCalls: RawToolCallRecord[];
    gapReport?: GapReportEvent;
    suggestions: ResumeEditSuggestionEvent[];
    tokenUsage?: TokenUsageSummary;
    status: 'completed' | 'aborted' | 'error';
    error?: string;
  }): void {
    const meta = params.options?.evaluationMeta;
    let profileMode: 'user' | 'persona' = 'user';
    if (meta && meta.profileMode === 'persona') {
      profileMode = 'persona';
    }

    const userTurns = params.ingestedMessages.filter((msg) => msg.role === 'user');
    let latestUserText = '';
    if (userTurns.length > 0) {
      latestUserText = userTurns[userTurns.length - 1].content;
    }

    let turnIndex = userTurns.length;
    if (meta && typeof meta.turnIndex === 'number' && meta.turnIndex > 0) {
      turnIndex = meta.turnIndex;
    }

    let sessionId = 'default-session';
    if (meta && meta.sessionId && meta.sessionId.trim()) {
      sessionId = meta.sessionId.trim();
    }

    let personaId = 'user';
    if (profileMode === 'persona' && meta && meta.personaId && meta.personaId.trim()) {
      personaId = meta.personaId.trim();
    }

    const currentDate = new Date();
    const timestamp = currentDate.toISOString();

    this.evaluationLogService.logLlmTurn({
      recordType: 'llm_turn',
      sessionIdentifiers: {
        traceId: this.evaluationLogService.createTraceId('turn'),
        timestamp,
        serverStartDate: this.evaluationLogService.getServerStartDate(),
        sessionId,
        profileMode,
        personaId,
        applicationId: meta?.applicationId,
        turnIndex,
      },
      inputs: {
        renderedSystemPrompt: params.renderedSystemPrompt,
        userMessage: latestUserText,
        historyMessageCount: params.ingestedMessages.length,
        attachments: this.evaluationLogService.summarizeAttachments(params.ingestedMessages),
      },
      tokenUsage: params.tokenUsage,
      contextSnapshot: this.evaluationLogService.buildContextSnapshot(
        params.options?.resumeContext
      ),
      modelRouting: {
        attemptedModels: params.attemptedModels,
        finalProvider: params.finalProvider,
        failoverHistory: params.failoverHistory,
        latencyMs: Date.now() - params.startTime,
        firstTokenMs: params.firstTokenMs,
      },
      rawOutputs: {
        assistantText: params.assistantText,
        toolCalls: params.toolCalls,
        gapReport: params.gapReport,
        suggestions: params.suggestions,
        status: params.status,
        error: params.error,
      },
    });
  }
}
