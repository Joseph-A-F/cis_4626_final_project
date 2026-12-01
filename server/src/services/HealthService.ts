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

/**
 * Snapshot payload describing current backend service health and runtime metadata.
 */
export interface HealthStatus {
  status: 'ok' | 'degraded' | 'error';
  uptimeSeconds: number;
  timestamp: string;
  environment: string;
}

/**
 * Domain service computing server health status independently from Express transport details.
 */
export class HealthService extends BaseService {
  /**
   * Evaluates current Node process uptime and returns a typed `HealthStatus` snapshot.
   */
  public getHealthStatus(environment: string): HealthStatus {
    const currentDate = new Date();
    const timestamp = currentDate.toISOString();
    const uptimeSeconds = Math.floor(process.uptime());

    return {
      status: 'ok',
      uptimeSeconds,
      timestamp,
      environment,
    };
  }
}
