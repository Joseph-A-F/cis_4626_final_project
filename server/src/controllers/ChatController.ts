/**
 * @file ChatController.ts
 * @description HTTP controller handling chat requests, real-time streaming SSE feeds, and model diagnostics.
 *
 * Purpose:
 * Exposes the `/api/chat` REST and Server-Sent Events (SSE) endpoints so clients can inspect
 * model availability, stream AI responses with failover notifications, and clean up mock files.
 *
 * How it accomplishes this:
 * 1. Extends `BaseController` with the `/api/chat` prefix and binds endpoints in `initRoutes()`.
 * 2. Validates request payloads and translates client disconnects into `AbortController` signals.
 * 3. Delegates chat orchestration and diagnostics to an injected `IChatService` instance.
 */

import { Request, Response } from 'express';
import { BaseController } from './BaseController.js';
import { ChatService, IChatService } from '../services/ChatService.js';
import {
  ChatInputMessage,
  EvaluationSessionMetadata,
  ResumeContextPayload,
} from '../services/LlmService.js';

/**
 * HTTP controller exposing chat streaming (SSE), non-streaming chat, mock cleanup, and model status routes.
 */
export class ChatController extends BaseController {
  private readonly chatService: IChatService;

  /**
   * Initializes the controller under `/api/chat` with its backing chat service.
   */
  constructor(chatService: IChatService = new ChatService()) {
    super('/api/chat');
    this.chatService = chatService;
    this.initRoutes();
  }

  /**
   * Registers chat API endpoints on the Express router.
   */
  protected initRoutes(): void {
    this.router.get('/models', this.handleGetModels.bind(this));
    this.router.post('/stream', this.handleStream.bind(this));
    this.router.post('/', this.handleChat.bind(this));
    this.router.delete('/mock-temp', this.handleDeleteMockTemp.bind(this));
  }

  /**
   * Returns configuration diagnostics for every model in the LLM priority chain.
   */
  public handleGetModels(_req: Request, res: Response): Response {
    let models = this.chatService.getModelConfigStatuses?.();
    if (!models) {
      models = [];
    }
    let tokenUsage = this.chatService.getTokenUsageSummaries?.();
    if (!tokenUsage) {
      tokenUsage = [];
    }
    return this.sendSuccess(res, { models, tokenUsage });
  }

  /**
   * Handles real-time streaming chat via Server-Sent Events (SSE).
   * Emits `status`, `failover`, `meta`, `token`, `gap_report`, `suggestion`, and `done` events.
   */
  public async handleStream(req: Request, res: Response): Promise<void> {
    const messages = this.validateChatMessages(req);
    if (!messages) {
      this.sendError(res, 'Invalid request: "messages" array is required.', 400);
      return;
    }

    const resumeContext = this.extractResumeContext(req);
    const evaluationMeta = this.extractEvaluationMeta(req);
    this.configureSseHeaders(res);

    const abortController = new AbortController();
    const handleClose = () => {
      if (!res.writableEnded) {
        abortController.abort(new Error('Client closed streaming connection.'));
      }
    };
    res.on('close', handleClose);

    // Helper formatting named SSE events while guarding against writing to closed streams.
    const sendEvent = (eventName: string, data: unknown) => {
      if (!res.writableEnded) {
        const serializedData = JSON.stringify(data);
        res.write(`event: ${eventName}\ndata: ${serializedData}\n\n`);
      }
    };

    try {
      await this.chatService.streamChat(
        messages,
        {
          onStatus: (status) => {
            sendEvent('status', status);
          },
          onFailover: (event) => {
            sendEvent('failover', event);
          },
          onMeta: (meta) => {
            sendEvent('meta', meta);
          },
          onChunk: (chunk) => {
            sendEvent('token', { chunk });
          },
          onGapReport: (report) => {
            sendEvent('gap_report', report);
          },
          onSuggestion: (suggestion) => {
            sendEvent('suggestion', suggestion);
          },
          onUsage: (usage) => {
            sendEvent('usage', usage);
          },
        },
        abortController.signal,
        { resumeContext, evaluationMeta }
      );

      sendEvent('done', { status: 'completed' });
    } catch (err: unknown) {
      if (!abortController.signal.aborted) {
        const errorMessage = this.extractErrorMessage(err, 'Unknown streaming error');
        sendEvent('error', { error: errorMessage });
      }
    } finally {
      res.off('close', handleClose);
      if (!res.writableEnded) {
        res.end();
      }
    }
  }

  /**
   * Non-streaming fallback endpoint returning the complete response in a standard JSON envelope.
   */
  public async handleChat(req: Request, res: Response): Promise<Response | void> {
    const messages = this.validateChatMessages(req);
    if (!messages) {
      return this.sendError(res, 'Invalid request: "messages" array is required.', 400);
    }

    try {
      const result = await this.chatService.streamChat(messages, {});
      return this.sendSuccess(res, result);
    } catch (err: unknown) {
      const errorMessage = this.extractErrorMessage(err, 'Chat generation failed');
      return this.sendError(res, errorMessage, 503);
    }
  }

  /**
   * Wipes the runtime temporary directory created by the mock provider.
   */
  public handleDeleteMockTemp(_req: Request, res: Response): Response {
    try {
      this.chatService.cleanupMockRuntime();
      return this.sendSuccess(res, {
        message: 'Runtime temporary directory successfully removed.',
      });
    } catch (err: unknown) {
      const errorMessage = this.extractErrorMessage(err, 'Failed to delete mock directory');
      return this.sendError(res, errorMessage, 500);
    }
  }

  /**
   * Validates that `req.body.messages` is a non-empty array of chat turns.
   */
  private validateChatMessages(req: Request): ChatInputMessage[] | null {
    const body = req.body as { messages?: unknown } | undefined;
    if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
      return null;
    }
    return body.messages as ChatInputMessage[];
  }

  /**
   * Safely extracts optional `resumeContext` workspace snapshot from the request body.
   */
  private extractResumeContext(req: Request): ResumeContextPayload | undefined {
    const body = req.body as { resumeContext?: unknown } | undefined;
    if (!body || !body.resumeContext || typeof body.resumeContext !== 'object') {
      return undefined;
    }
    return body.resumeContext as ResumeContextPayload;
  }

  /**
   * Safely extracts optional `evaluationMeta` session tags from the request body.
   */
  private extractEvaluationMeta(req: Request): EvaluationSessionMetadata | undefined {
    const body = req.body as { evaluationMeta?: unknown } | undefined;
    if (!body || !body.evaluationMeta || typeof body.evaluationMeta !== 'object') {
      return undefined;
    }
    return body.evaluationMeta as EvaluationSessionMetadata;
  }

  /**
   * Configures HTTP headers required to keep a Server-Sent Events stream unbuffered and open.
   */
  private configureSseHeaders(res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (res.flushHeaders) {
      res.flushHeaders();
    }
  }
}
