/**
 * @file EvaluationController.ts
 * @description HTTP controller exposing server-owned evaluation persona presets and JSON interaction logs.
 *
 * Purpose:
 * Implements the `/api/evaluation` REST endpoints specified by `spec/05_evaluation.md` so the client
 * account/persona switcher can load server-defined `ResumeDocument` presets and record UI actions.
 *
 * How it accomplishes this:
 * 1. Extends `BaseController` under `/api/evaluation`.
 * 2. Serves `GET /api/evaluation/personas` with all server-defined user persona presets.
 * 3. Accepts `POST /api/evaluation/interaction` to append user interaction events to the JSON log.
 * 4. Serves `GET /api/evaluation/logs` for inspecting recent logged turns and interactions.
 */

import { Request, Response } from 'express';
import { BaseController } from './BaseController.js';
import { EvaluationService, IEvaluationService } from '../services/evaluation/EvaluationService.js';
import { EvaluationUserInteractionInput } from '../types/evaluation.js';

/**
 * HTTP controller handling `/api/evaluation` persona presets and interaction logging.
 */
export class EvaluationController extends BaseController {
  private readonly evaluationService: IEvaluationService;

  /**
   * Initializes the controller under `/api/evaluation` with its backing `IEvaluationService`.
   */
  constructor(evaluationService: IEvaluationService = new EvaluationService()) {
    super('/api/evaluation');
    this.evaluationService = evaluationService;
    this.initRoutes();
  }

  /**
   * Registers evaluation API endpoints on the Express router.
   */
  protected initRoutes(): void {
    this.router.get('/personas', this.handleGetPersonas.bind(this));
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
   * Appends a client UI interaction event to the evaluation JSON log.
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

    const recorded = this.evaluationService.recordInteraction({
      profileMode,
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
   * Returns recent evaluation log entries and the log file path.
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
}
