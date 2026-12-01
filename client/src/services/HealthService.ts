/**
 * @file HealthService.ts
 * @description Client-side domain service for communicating with the backend health check API.
 * 
 * Purpose:
 * Encapsulates system health queries away from UI components. Adheres to the Service Layer pattern
 * by exposing typed, high-level asynchronous methods rather than raw URLs or fetch calls.
 * 
 * How it accomplishes this:
 * 1. Accepts an injected `ApiClient` instance in its constructor (enabling easy mocking in tests).
 * 2. Defines the typed `HealthStatus` interface matching the server's health payload.
 * 3. Provides `checkHealth()` which delegates to `apiClient.get<HealthStatus>('/api/health')`
 *    and returns typed health data to the caller.
 */

import { ApiClient } from '../core/ApiClient';

/**
 * Health check payload returned by the backend `/api/health` endpoint.
 */
export interface HealthStatus {
  status: 'ok' | 'degraded' | 'error';
  uptimeSeconds: number;
  timestamp: string;
  environment: string;
}

/**
 * Client-side domain service querying the backend health check API via `ApiClient`.
 */
export class HealthService {
  private readonly apiClient: ApiClient;

  /**
   * Initializes the service with an `ApiClient` instance for HTTP requests.
   */
  constructor(apiClient: ApiClient = new ApiClient()) {
    this.apiClient = apiClient;
  }

  /**
   * Requests current server health, environment, and uptime diagnostics.
   */
  public async checkHealth(): Promise<HealthStatus> {
    return this.apiClient.get<HealthStatus>('/api/health');
  }
}
