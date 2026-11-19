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

import express, { Express } from 'express';
import cors from 'cors';
import { Server } from 'http';
import { IController } from './IController.js';
import { ConfigService } from './ConfigService.js';

export class ServerApp {
  private readonly app: Express;
  private httpServer: Server | null = null;
  private readonly configService: ConfigService;

  constructor(configService: ConfigService = ConfigService.getInstance()) {
    this.app = express();
    this.configService = configService;
    this.setupMiddleware();
  }

  private setupMiddleware(): void {
    this.app.use(express.json());
    this.app.use(
      cors({
        origin: this.configService.corsOrigin,
        credentials: true,
      })
    );
  }

  public registerController(controller: IController): void {
    this.app.use(controller.path, controller.router);
  }

  public getApp(): Express {
    return this.app;
  }

  public start(port: number = this.configService.port): Promise<Server> {
    return new Promise((resolve) => {
      this.httpServer = this.app.listen(port, () => {
        console.log(`[ServerApp] Backend listening on port ${port} (${this.configService.nodeEnv})`);
        resolve(this.httpServer!);
      });
    });
  }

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
