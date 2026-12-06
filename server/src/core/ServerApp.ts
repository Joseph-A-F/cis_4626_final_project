/**
 * @file ServerApp.ts
 * @description Encapsulated Application Facade managing the Express server lifecycle and configuration.
 * 
 * Purpose:
 * Serves as the central orchestrator for the backend web server. Completely isolates Express framework-specific
 * setup, middleware attachment, controller routing, and HTTP server lifecycle management (`start`, `stop`)
 * from application business logic and test runners.
 * 
 * How it accomplishes this:
 * 1. Instantiates the Express application instance and injects `ConfigService`.
 * 2. Configures essential HTTP middleware (`express.json()` for parsing JSON payloads, `cors()` for Cross-Origin Resource Sharing).
 * 3. Provides `registerController(controller)` to mount polymorphic `IController` instances to the router.
 * 4. Manages the underlying Node.js HTTP server lifecycle via Promise-based `start()` and `stop()` methods,
 *    and provides `getApp()` to expose the Express instance for supertest integration testing.
 */

import express, { Express, NextFunction, Request, Response } from 'express';
import cors from 'cors';
import { Server } from 'http';
import { IController } from './IController.js';
import { ConfigService } from './ConfigService.js';

const JSON_BODY_LIMIT = '50mb';

interface ExpressHttpError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

export class ServerApp {
  /**
   * The underlying Express application instance handling request routing and middleware.
   */
  private readonly app: Express;

  /**
   * Reference to the running Node.js HTTP server instance, or null if not currently listening.
   */
  private httpServer: Server | null = null;

  /**
   * Configuration provider supplying environment-specific settings (port, CORS origins, etc.).
   */
  private readonly configService: ConfigService;

  /**
   * Initializes a new instance of the ServerApp.
   *
   * @param configService - Configuration service dependency (defaults to the singleton instance).
   */
  constructor(configService: ConfigService = ConfigService.getInstance()) {
    this.app = express();
    this.configService = configService;
    this.setupMiddleware();
  }

  /**
   * Configures global middleware such as CORS headers, JSON body parsing, and request error handling.
   */
  private setupMiddleware(): void {
    this.app.use(
      cors({
        origin: this.configService.corsOrigin,
        credentials: true,
      })
    );
    this.app.use(express.json({ limit: JSON_BODY_LIMIT }));
    this.app.use(this.handleRequestParsingError.bind(this));
  }

  /**
   * Formats body-parser errors (such as `PayloadTooLargeError` or malformed JSON) as clean JSON envelopes.
   */
  private handleRequestParsingError(
    err: unknown,
    _req: Request,
    res: Response,
    next: NextFunction
  ): void {
    if (!err) {
      next();
      return;
    }

    const httpErr = err as ExpressHttpError;
    const statusCode = this.resolveErrorStatus(httpErr);

    if (statusCode === 413 || httpErr.type === 'entity.too.large') {
      console.warn('[ServerApp] Rejected oversized JSON request payload (limit: 50mb).');
      const responseWithStatus = res.status(413);
      responseWithStatus.json({
        success: false,
        error:
          'Uploaded request payload exceeds the 50 MB server limit. Please upload a smaller PDF or fewer attachments.',
      });
      return;
    }

    if (statusCode === 400 && httpErr.type === 'entity.parse.failed') {
      const responseWithStatus = res.status(400);
      responseWithStatus.json({
        success: false,
        error: 'Malformed JSON request body.',
      });
      return;
    }

    let message = 'Internal server error.';
    if (httpErr instanceof Error && httpErr.message) {
      message = httpErr.message;
    }
    const responseWithStatus = res.status(statusCode);
    responseWithStatus.json({
      success: false,
      error: message,
    });
  }

  /**
   * Extracts a valid HTTP error status code from a middleware error object, defaulting to 500.
   */
  private resolveErrorStatus(err: ExpressHttpError): number {
    if (typeof err.status === 'number' && err.status >= 400) {
      return err.status;
    }
    if (typeof err.statusCode === 'number' && err.statusCode >= 400) {
      return err.statusCode;
    }
    return 500;
  }

  /**
   * Mounts a controller's router to the Express application at its designated base path.
   *
   * @param controller - The controller instance implementing `IController`.
   */
  public registerController(controller: IController): void {
    this.app.use(controller.path, controller.router);
  }

  /**
   * Exposes the underlying Express application instance.
   * Primarily used for integration testing with tools like Supertest.
   *
   * @returns The Express application instance.
   */
  public getApp(): Express {
    return this.app;
  }

  /**
   * Starts the HTTP server on the specified port.
   *
   * @param port - The port to listen on (defaults to configured port).
   * @returns A promise that resolves to the running HTTP Server instance once bound.
   */
  public start(port: number = this.configService.port): Promise<Server> {
    return new Promise((resolve) => {
      this.httpServer = this.app.listen(port, () => {
        console.log(`[ServerApp] Backend listening on port ${port} (${this.configService.nodeEnv})`);
        resolve(this.httpServer!);
      });
    });
  }

  /**
   * Gracefully shuts down the running HTTP server.
   *
   * @returns A promise that resolves when the server has successfully closed, or rejects on error.
   */
  public stop(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.httpServer) {
        resolve();
        return;
      }
      this.httpServer.close((err) => {
        if (err) {
          reject(err);
        } else {
          this.httpServer = null;
          resolve();
        }
      });
    });
  }
}
