/**
 * @file ApiClient.ts
 * @description HTTP client facade encapsulating network operations, request shaping, and error handling.
 * 
 * Purpose:
 * Implements the Facade & Adapter pattern for network requests. Shields UI components and services
 * from the low-level details of the browser `fetch` API, providing a typed, consistent interface for HTTP interactions.
 * 
 * How it accomplishes this:
 * 1. Reads the configured base URL from `ConfigService`.
 * 2. Normalizes endpoint paths and automatically attaches standard headers (`Content-Type: application/json`).
 * 3. Handles serialization of request bodies (for `POST`, `PUT`, etc.).
 * 4. Parses the backend's standardized JSON response envelope (`ApiResponse<T>`).
 * 5. Translates non-2xx HTTP status codes or explicit backend failure payloads (`success: false`) into typed JavaScript errors.
 */

import { ConfigService } from './ConfigService';

/**
 * Standard JSON response envelope returned by backend REST endpoints.
 */
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Typed HTTP client wrapping `fetch` with base URL resolution and response envelope validation.
 */
export class ApiClient {
  private readonly baseUrl: string;

  /**
   * Initializes the client using the configured API base URL.
   */
  constructor(configService: ConfigService = ConfigService.getInstance()) {
    this.baseUrl = configService.apiBaseUrl;
  }

  /**
   * Executes an HTTP `GET` request against `endpoint` and unwraps the JSON `data` payload.
   */
  public async get<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: 'GET' });
  }

  /**
   * Executes an HTTP `POST` request with a JSON body against `endpoint`.
   */
  public async post<T, B = unknown>(endpoint: string, body: B): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /**
   * Executes an HTTP `DELETE` request against `endpoint` and unwraps the JSON `data` payload.
   */
  public async delete<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: 'DELETE' });
  }

  /**
   * Sends a normalized HTTP request, checks status codes, and validates the `{ success, data }` envelope.
   */
  private async request<T>(endpoint: string, options: RequestInit): Promise<T> {
    let normalizedEndpoint = `/${endpoint}`;
    if (endpoint.startsWith('/')) {
      normalizedEndpoint = endpoint;
    }
    const url = `${this.baseUrl}${normalizedEndpoint}`;

    const headers = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    const response = await fetch(url, { ...options, headers });

    if (!response.ok) {
      let backendError = '';
      if (typeof response.json === 'function') {
        try {
          const errorBody = (await response.json()) as { error?: unknown };
          if (errorBody && typeof errorBody.error === 'string' && errorBody.error.trim()) {
            backendError = errorBody.error.trim();
          }
        } catch {
          // Ignore non-JSON error responses and fall back to HTTP status text.
        }
      }

      if (backendError) {
        throw new Error(backendError);
      }

      throw new Error(`HTTP error ${response.status}: ${response.statusText}`);
    }

    const payload: ApiResponse<T> = await response.json();

    if (!payload.success || payload.data === undefined) {
      throw new Error(payload.error || 'API returned an unsuccessful response');
    }

    return payload.data;
  }
}
