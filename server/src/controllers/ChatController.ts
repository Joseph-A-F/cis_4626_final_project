/**
 * @file ChatController.ts
 * @description HTTP controller handling chat requests and real-time streaming feed with provider failover.
 */

import { Request, Response } from 'express';
import { BaseController } from './BaseController.js';
import { ChatService, IChatService } from '../services/ChatService.js';
import { ChatInputMessage } from '../services/llm/ILlmProviderStrategy.js';

export class ChatController extends BaseController {
  private readonly chatService: IChatService;

  constructor(chatService: IChatService = new ChatService()) {
    super('/api/chat');
    this.chatService = chatService;
    this.initRoutes();
  }

  protected initRoutes(): void {
    this.router.post('/stream', this.handleStream.bind(this));
    this.router.post('/', this.handleChat.bind(this));
    this.router.delete('/mock-temp', this.handleDeleteMockTemp.bind(this));
  }

  /**
   * Handles real-time streaming chat via Server-Sent Events (SSE).
   * Emits `failover` events when errors bounce back from providers,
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

    // Set Server-Sent Events (SSE) headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // Disable proxy buffering for instant delivery
    res.flushHeaders?.();

    const sendEvent = (eventName: string, data: unknown) => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      await this.chatService.streamChat(messages, {
        onFailover: (event) => {
          sendEvent('failover', event);
        },
        onMeta: (meta) => {
          sendEvent('meta', meta);
        },
        onChunk: (chunk) => {
          sendEvent('token', { chunk });
        },
      });

      sendEvent('done', { status: 'completed' });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown streaming error';
      sendEvent('error', { error: errorMessage });
    } finally {
      res.end();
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
