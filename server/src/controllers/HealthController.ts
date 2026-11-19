/**
 * @file HealthController.ts
 * @description Controller responsible for exposing the system health and connectivity status endpoint.
 * 
 * Purpose:
 * Provides an HTTP endpoint (`GET /api/health`) allowing clients, monitoring tools, and load balancers
 * to verify that the backend server is reachable, operational, and running in the expected environment.
 * 
 * How it accomplishes this:
 * 1. Extends `BaseController` with the `/api/health` route prefix.
 * 2. Injects `HealthService` and `ConfigService` via constructor dependency injection.
 * 3. Implements `initRoutes()` to attach the `GET /` handler.
 * 4. In `getHealth()`, invokes `HealthService.getHealthStatus()` passing the current node environment,
 *    and sends a standardized HTTP 200 OK response using `this.sendSuccess()`.
 */

import { Request, Response } from 'express';
import { BaseController } from './BaseController.js';
import { HealthService } from '../services/HealthService.js';
import { ConfigService } from '../core/ConfigService.js';

export class HealthController extends BaseController {
  private readonly healthService: HealthService;
  private readonly configService: ConfigService;

  constructor(
    healthService: HealthService = new HealthService(),
    configService: ConfigService = ConfigService.getInstance()
  ) {
    super('/api/health');
    this.healthService = healthService;
    this.configService = configService;
    this.initRoutes();
  }

  protected initRoutes(): void {
    this.router.get('/', this.getHealth.bind(this));
  }

  public getHealth(_req: Request, res: Response): void {
    const status = this.healthService.getHealthStatus(this.configService.nodeEnv);
    this.sendSuccess(res, status);
  }
}
