/**
 * @file ResumeImportController.ts
 * @description HTTP controller exposing `/api/resume` endpoints for importing a user's current resume PDF.
 *
 * Purpose:
 * Accepts uploaded resume PDFs from the frontend Master Resume or Resume Review views and returns
 * a parsed, structured `ResumeDocument` ready to apply directly to the UI.
 *
 * How it accomplishes this:
 * 1. Extends `BaseController` at `/api/resume` and registers `POST /import-pdf`.
 * 2. Validates the incoming `fileName`, `mimeType`, and `base64Data` fields.
 * 3. Delegates extraction and parsing to an injected `IResumeImportService`.
 */

import { Request, Response } from 'express';
import { BaseController } from './BaseController.js';
import {
  ResumeImportResult,
  ResumeImportService,
} from '../services/ResumeImportService.js';
import { ChatAttachment } from '../types/llm.js';

/**
 * Contract for resume import services used by `ResumeImportController`.
 */
export interface IResumeImportService {
  importFromPdf(attachment: ChatAttachment): Promise<ResumeImportResult>;
}

/**
 * Controller handling `/api/resume/import-pdf` requests.
 */
export class ResumeImportController extends BaseController {
  private readonly importService: IResumeImportService;

  /**
   * Initializes the controller at `/api/resume` with its backing import service.
   */
  constructor(importService: IResumeImportService = new ResumeImportService()) {
    super('/api/resume');
    this.importService = importService;
    this.initRoutes();
  }

  /**
   * Registers resume import routes on the Express router.
   */
  protected initRoutes(): void {
    this.router.post('/import-pdf', this.handleImportPdf.bind(this));
  }

  /**
   * Parses an uploaded resume PDF payload into a structured `ResumeDocument`.
   */
  public async handleImportPdf(req: Request, res: Response): Promise<Response> {
    const body = req.body as {
      fileName?: unknown;
      mimeType?: unknown;
      base64Data?: unknown;
    } | undefined;

    if (
      !body ||
      typeof body.fileName !== 'string' ||
      typeof body.base64Data !== 'string' ||
      !body.base64Data.trim()
    ) {
      return this.sendError(
        res,
        'Invalid request: "fileName" and base64-encoded "base64Data" are required.',
        400
      );
    }

    let mimeType = 'application/pdf';
    if (typeof body.mimeType === 'string' && body.mimeType.trim()) {
      mimeType = body.mimeType.trim();
    }

    try {
      const result = await this.importService.importFromPdf({
        kind: 'pdf',
        fileName: body.fileName.trim(),
        mimeType,
        base64Data: body.base64Data.trim(),
      });
      return this.sendSuccess(res, result);
    } catch (err: unknown) {
      const errorMessage = this.extractErrorMessage(err, 'Failed to import resume PDF.');
      return this.sendError(res, errorMessage, 400);
    }
  }
}
