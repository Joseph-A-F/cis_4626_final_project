/**
 * @file HealthService.ts
 * @description Domain service responsible for computing server health metrics and runtime information.
 * 
 * Purpose:
 * Encapsulates the business/system logic of evaluating application health and uptime.
 * Keeps system inspection logic completely decoupled from HTTP protocols and Express request/response objects,
 * allowing it to be tested in isolation using pure unit tests.
 * 
 * How it accomplishes this:
 * 1. Extends `BaseService`.
 * 2. Defines the typed `HealthStatus` data transfer structure.
 * 3. In `getHealthStatus()`, inspects `process.uptime()` to determine total elapsed runtime,
 *    captures the current ISO timestamp, and incorporates the active environment identifier.
 */

import { BaseService } from './BaseService.js';

export interface HealthStatus {
  status: 'ok' | 'degraded' | 'error';
  uptimeSeconds: number;
  timestamp: string;
  environment: string;
}

export class HealthService extends BaseService {
  public getHealthStatus(environment: string): HealthStatus {
    return {
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      environment,
    };
  }
}
