/**
 * @file health.test.ts
 * @description Automated unit and integration test suite for the backend health check system.
 * 
 * Purpose:
 * Validates the core backend architecture by testing both the domain logic (`HealthService`) in isolation
 * and the HTTP transport layer (`HealthController` & `ServerApp`) via integration testing.
 * 
 * How it accomplishes this:
 * 1. Unit Test: Directly invokes `HealthService.getHealthStatus()` to verify uptime calculation,
 *    timestamp generation, and status flags without starting any network listeners.
 * 2. Integration Test: Instantiates `ServerApp`, registers `HealthController`, and uses `supertest`
 *    to issue an HTTP GET request to `/api/health`, asserting that a 200 OK status and correct JSON envelope are returned.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { ServerApp } from '../src/core/ServerApp.js';
import { HealthController } from '../src/controllers/HealthController.js';
import { HealthService } from '../src/services/HealthService.js';

describe('HealthService Unit Test', () => {
  it('should return valid health status object', () => {
    const service = new HealthService();
    const status = service.getHealthStatus('test');

    expect(status.status).toBe('ok');
    expect(typeof status.uptimeSeconds).toBe('number');
    expect(status.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(status.environment).toBe('test');
    expect(new Date(status.timestamp).toString()).not.toBe('Invalid Date');
  });
});

describe('HealthController Integration Test', () => {
  let serverApp: ServerApp;

  beforeEach(() => {
    serverApp = new ServerApp();
    serverApp.registerController(new HealthController());
  });

  it('GET /api/health should return 200 OK with success envelope', async () => {
    const httpRequest = request(serverApp.getApp());
    const pendingGet = httpRequest.get('/api/health');
    const response = await pendingGet.expect(200);

    expect(response.body).toHaveProperty('success', true);
    expect(response.body).toHaveProperty('data');
    expect(response.body.data).toHaveProperty('status', 'ok');
    expect(response.body.data).toHaveProperty('uptimeSeconds');
    expect(response.body.data).toHaveProperty('timestamp');
  });
});
