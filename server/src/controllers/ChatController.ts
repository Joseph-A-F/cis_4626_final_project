/**
 * @file ChatController.ts
 * @description HTTP controller handling chat requests and real-time streaming feed with provider failover.
 */

import { Request, Response } from 'express';
import { BaseController } from './BaseController.js';
import { ChatService, IChatService } from '../services/ChatService.js';
import { ChatInputMessage } from '../services/LlmService.js';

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
    const models = this.chatService.getModelConfigStatuses?.() ?? [];
    return this.sendSuccess(res, { models });
  }

  /**
   * Handles real-time streaming chat via Server-Sent Events (SSE).
   * Emits `status` events while connecting/waiting on upstream providers,
   * `failover` events when errors bounce back from providers,
   * followed by `meta`, `token`, and `done` events.
   */
  public async handleStream(req: Request, res: Response): Promise<void> {
    const messages = req.body.messages as ChatInputMessage[] | undefined;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({
        success: false,
        error: 'Invalid request: "messages" array is required.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    const handleClose = () => {
      if (!res.writableEnded) {
        abortController.abort(new Error('Client closed streaming connection.'));
      }
    };
    res.on('close', handleClose);

    const sendEvent = (eventName: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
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
        },
        abortController.signal
      );

      sendEvent('done', { status: 'completed' });
    } catch (err: unknown) {
      if (!abortController.signal.aborted) {
        const errorMessage = err instanceof Error ? err.message : 'Unknown streaming error';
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
    const messages = req.body.messages as ChatInputMessage[] | undefined;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return this.sendError(res, 'Invalid request: "messages" array is required.', 400);
    }

    try {
      const result = await this.chatService.streamChat(messages, {});
      return this.sendSuccess(res, result);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Chat generation failed';
      return this.sendError(res, errorMessage, 503);
    }
  }

  /**
   * Wipes the runtime temporary directory created by the mock provider.
   */
  public handleDeleteMockTemp(req: Request, res: Response): Response {
    try {
      this.chatService.cleanupMockRuntime();
      return this.sendSuccess(res, {
        message: 'Runtime temporary directory successfully removed.',
      });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to delete mock directory';
      return this.sendError(res, errorMessage, 500);
    }
  }
}
