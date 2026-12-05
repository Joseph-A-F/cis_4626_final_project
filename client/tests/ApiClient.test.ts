/**
 * @file ApiClient.test.ts
 * @description Automated unit test suite for the client-side ApiClient and HealthService.
 * 
 * Purpose:
 * Verifies that the client's HTTP abstraction layer correctly formats requests, deserializes JSON
 * response envelopes, and maps both HTTP transport errors and API application errors into typed exceptions.
 * 
 * How it accomplishes this:
 * 1. Mocks the global `window.fetch` API using Vitest's `vi.fn()`.
 * 2. Simulates successful 200 OK responses to assert that `HealthService.checkHealth()` unwraps `{ success: true, data }`.
 * 3. Simulates business logic failure responses (`{ success: false, error }`) to assert that the client throws the error message.
 * 4. Simulates HTTP transport errors (e.g., HTTP 500) to assert that proper HTTP status exceptions are raised.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ApiClient } from '../src/core/ApiClient';
import { HealthService } from '../src/services/HealthService';

describe('ApiClient & HealthService Unit Tests', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('should parse successful JSON response correctly', async () => {
    const mockHealthData = {
      status: 'ok' as const,
      uptimeSeconds: 42,
      timestamp: '2026-11-12T23:00:00.000Z',
      environment: 'test',
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: mockHealthData,
      }),
    } as Response);

    const client = new ApiClient();
    const service = new HealthService(client);
    const result = await service.checkHealth();

    expect(result).toEqual(mockHealthData);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('should throw an error when API returns success: false', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: false,
        error: 'Database connection failed',
      }),
    } as Response);

    const client = new ApiClient();
    const service = new HealthService(client);

    await expect(service.checkHealth()).rejects.toThrow('Database connection failed');
  });

  it('should throw an error on HTTP 500 error', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
    } as Response);

    const client = new ApiClient();
    const service = new HealthService(client);

    await expect(service.checkHealth()).rejects.toThrow('HTTP error 500: Internal Server Error');
  });

  it('should unwrap JSON error message on HTTP 400 error', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: async () => ({
        success: false,
        error: 'Could not extract selectable text from resume.pdf.',
      }),
    } as Response);

    const client = new ApiClient();
    const service = new HealthService(client);

    await expect(service.checkHealth()).rejects.toThrow(
      'Could not extract selectable text from resume.pdf.'
    );
  });
});
