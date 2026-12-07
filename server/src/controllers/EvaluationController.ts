/**
 * @file EvaluationController.ts
 * @description HTTP controller exposing server-owned evaluation persona presets, server-initiated persona
 * resume reviews, and plain `.json` interaction logs.
 *
 * Purpose:
 * Implements the `/api/evaluation` REST and SSE endpoints specified by `spec/05_evaluation.md`:
 * - Serves persona `ResumeDocument` presets (`GET /api/evaluation/personas`).
 * - Initiates the resume review prompt directly from the server when switching personas (`POST /api/evaluation/personas/:id/review`).
 * - Records client UI interaction events (`POST /api/evaluation/interaction`) and reads logs (`GET /api/evaluation/logs`).
 *
 * How it accomplishes this:
 * 1. Extends `BaseController` under `/api/evaluation`.
 * 2. Delegates preset/log operations to `IEvaluationService`.
 * 3. Streams server-initiated persona reviews through `IChatService.streamChat()`.
 */

import { Request, Response } from 'express';
import { BaseController } from './BaseController.js';
import { IChatService } from '../services/ChatService.js';
import { EvaluationService, IEvaluationService } from '../services/evaluation/EvaluationService.js';
import { EvaluationUserInteractionInput } from '../types/evaluation.js';

/**
 * HTTP controller handling `/api/evaluation` persona presets, auto-review streaming, and interaction logging.
 */
export class EvaluationController extends BaseController {
  private readonly evaluationService: IEvaluationService;
  private readonly chatService?: IChatService;

  /**
   * Initializes the controller under `/api/evaluation` with evaluation and optional chat services.
   */
  constructor(
    evaluationService: IEvaluationService = new EvaluationService(),
    chatService?: IChatService
  ) {
    super('/api/evaluation');
    this.evaluationService = evaluationService;
    this.chatService = chatService;
    this.initRoutes();
  }

  /**
   * Registers evaluation API endpoints on the Express router.
   */
  protected initRoutes(): void {
    this.router.get('/personas', this.handleGetPersonas.bind(this));
    this.router.post('/personas/:id/review', this.handleStartPersonaReview.bind(this));
    this.router.post('/interaction', this.handleLogInteraction.bind(this));
    this.router.get('/logs', this.handleGetLogs.bind(this));
  }

  /**
   * Returns all server-defined user persona presets for the top-right profile switcher.
   */
  public handleGetPersonas(_req: Request, res: Response): Response {
    const personas = this.evaluationService.getPersonas();
    return this.sendSuccess(res, { personas });
  }

  /**
   * Automatically sends the server-defined persona's resume review prompt to the LLM provider over SSE.
   */
  public async handleStartPersonaReview(req: Request, res: Response): Promise<void> {
    if (!this.chatService) {
      this.sendError(res, 'Chat service is not configured for persona reviews.', 503);
      return;
    }

    const rawPersonaId = req.params.id;
    let personaId = '';
    if (typeof rawPersonaId === 'string') {
      personaId = rawPersonaId.trim();
    }
    const preset = this.evaluationService.getPersonaById(personaId);
    if (!preset) {
      this.sendError(res, `Unknown evaluation persona "${personaId}".`, 404);
      return;
    }

    const body = req.body as
      | {
          sessionId?: unknown;
          applicationId?: unknown;
          tailoredResume?: unknown;
        }
      | undefined;

    let sessionId: string | undefined;
    if (body && typeof body.sessionId === 'string' && body.sessionId.trim()) {
      sessionId = body.sessionId.trim();
    }

    let applicationId: string | undefined;
    if (body && typeof body.applicationId === 'string' && body.applicationId.trim()) {
      applicationId = body.applicationId.trim();
    }

    let tailoredResume = preset.masterResume as unknown as Record<string, unknown>;
    if (body && body.tailoredResume && typeof body.tailoredResume === 'object') {
      tailoredResume = body.tailoredResume as Record<string, unknown>;
    }

    this.configureSseHeaders(res);

    const abortController = new AbortController();
    const handleClose = () => {
      if (!res.writableEnded) {
        abortController.abort(new Error('Client closed persona review stream.'));
      }
    };
    res.on('close', handleClose);

    const sendEvent = (eventName: string, data: unknown) => {
      if (!res.writableEnded) {
        const serializedData = JSON.stringify(data);
        res.write(`event: ${eventName}\ndata: ${serializedData}\n\n`);
      }
    };

    try {
      await this.chatService.streamChat(
        [{ role: 'user', content: preset.initialReviewPrompt }],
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
        {
          resumeContext: {
            masterResume: preset.masterResume as unknown as Record<string, unknown>,
            tailoredResume,
            jobPostingText: preset.jobDescriptionText,
            company: preset.targetCompany,
            roleTitle: preset.targetRoleTitle,
          },
          evaluationMeta: {
            profileMode: 'persona',
            personaId: preset.id,
            sessionId,
            applicationId,
            turnIndex: 1,
          },
        }
      );

      sendEvent('done', { status: 'completed' });
    } catch (err: unknown) {
      if (!abortController.signal.aborted) {
        const errorMessage = this.extractErrorMessage(err, 'Persona review streaming error');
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
   * Appends a client UI interaction event to the plain `.json` evaluation log.
   */
  public handleLogInteraction(req: Request, res: Response): Response {
    const body = req.body as Partial<EvaluationUserInteractionInput> | undefined;
    if (!body || typeof body.action !== 'string' || !body.action.trim()) {
      return this.sendError(res, 'Invalid request: "action" string is required.', 400);
    }

    let profileMode: 'user' | 'persona' = 'user';
    if (body.profileMode === 'persona') {
      profileMode = 'persona';
    }

    let sessionId: string | undefined;
    if (typeof body.sessionId === 'string' && body.sessionId.trim()) {
      sessionId = body.sessionId.trim();
    }

    const recorded = this.evaluationService.recordInteraction({
      profileMode,
      sessionId,
      personaId: body.personaId,
      applicationId: body.applicationId,
      action: body.action.trim(),
      targetId: body.targetId,
      detail: body.detail,
      metadata: body.metadata,
    });

    return this.sendSuccess(res, { recorded });
  }

  /**
   * Returns recent evaluation log entries and the root log folder path.
   */
  public handleGetLogs(req: Request, res: Response): Response {
    const rawLimit = req.query.limit;
    let limit = 50;
    if (typeof rawLimit === 'string') {
      const parsed = Number.parseInt(rawLimit, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        limit = Math.min(parsed, 500);
      }
    }

    const result = this.evaluationService.getRecentLogs(limit);
    return this.sendSuccess(res, result);
  }

  /**
   * Configures HTTP headers required for an unbuffered SSE stream.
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
