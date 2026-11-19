/**
 * @file BaseController.ts
 * @description Abstract base controller providing shared routing and response logic for all HTTP controllers.
 * 
 * Purpose:
 * Serves as the foundational Layer Supertype / Template Method for HTTP controllers in the Express backend.
 * Ensures that all API endpoints adhere to consistent response envelopes and uniform route registration patterns.
 * 
 * How it accomplishes this:
 * 1. Implements `IController` to expose a consistent route prefix (`path`) and Express `Router` instance.
 * 2. Mandates that concrete controllers implement the `initRoutes()` template method to bind their HTTP verbs and paths.
 * 3. Provides standardized helper methods (`sendSuccess` and `sendError`) to format all API responses into a predictable
 *    JSON payload (`{ success: true, data }` or `{ success: false, error }`).
 */

import { Router, Response } from 'express';
import { IController } from '../core/IController.js';

export abstract class BaseController implements IController {
  public readonly path: string;
  public readonly router: Router;

  constructor(path: string) {
    this.path = path;
    this.router = Router();
  }

  protected abstract initRoutes(): void;

  protected sendSuccess<T>(res: Response, data: T, statusCode: number = 200): Response {
    return res.status(statusCode).json({
      success: true,
      data,
    });
  }

  protected sendError(res: Response, message: string, statusCode: number = 500): Response {
    return res.status(statusCode).json({
      success: false,
      error: message,
    });
  }
}
