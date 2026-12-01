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

  /**
   * Initializes the base controller with a route path prefix and an Express router instance.
   * 
   * @param path - The base URL prefix for all routes defined in this controller (e.g. `/api/health`).
   */
  constructor(path: string) {
    this.path = path;
    this.router = Router();
  }

  /**
   * Abstract hook method to register HTTP routes, handlers, and middleware on the controller router.
   * Must be implemented by concrete controller subclasses.
   */
  protected abstract initRoutes(): void;

  /**
   * Sends a standardized HTTP success response envelope.
   * 
   * @typeParam T - Type of the payload data.
   * @param res - The Express response object.
   * @param data - The payload to return under the `data` property.
   * @param statusCode - HTTP status code (defaults to 200 OK).
   * @returns The Express response.
   */
  protected sendSuccess<T>(res: Response, data: T, statusCode: number = 200): Response {
    const responseWithStatus = res.status(statusCode);
    return responseWithStatus.json({
      success: true,
      data,
    });
  }

  /**
   * Sends a standardized HTTP error response envelope.
   * 
   * @param res - The Express response object.
   * @param message - Descriptive error message to return under the `error` property.
   * @param statusCode - HTTP status code (defaults to 500 Internal Server Error).
   * @returns The Express response.
   */
  protected sendError(res: Response, message: string, statusCode: number = 500): Response {
    const responseWithStatus = res.status(statusCode);
    return responseWithStatus.json({
      success: false,
      error: message,
    });
  }

  /**
   * Extracts a readable error message from an unknown thrown value using an `if/else` check.
   * Returns `fallback` when the thrown value is not a standard `Error` instance.
   */
  protected extractErrorMessage(err: unknown, fallback: string): string {
    if (err instanceof Error) {
      return err.message;
    }
    return fallback;
  }
}
