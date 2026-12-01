/**
 * @file ConfigService.ts
 * @description Centralized client-side configuration service managing runtime environment settings.
 * 
 * Purpose:
 * Implements the Singleton pattern to provide a single, typed source of truth for client runtime
 * configuration (such as the backend API base URL), preventing hardcoded URLs across UI components.
 * 
 * How it accomplishes this:
 * 1. Reads environment variables exposed by Vite (`import.meta.env.VITE_API_BASE_URL`).
 * 2. Uses a private constructor and a static `getInstance()` method to enforce a singleton instance.
 * 3. Provides a clean default (empty string `""`) so that by default, requests use relative paths (`/api`)
 *    which are automatically forwarded to the backend via Vite's local dev server proxy.
 */

/**
 * Singleton configuration container supplying client runtime settings from Vite environment variables.
 */
export class ConfigService {
  private static instance: ConfigService;

  /**
   * Base URL prefix for backend API requests (empty string uses Vite's dev proxy).
   */
  public readonly apiBaseUrl: string;

  /**
   * Private constructor reading `VITE_API_BASE_URL` on first initialization.
   */
  private constructor() {
    this.apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? '';
  }

  /**
   * Returns the shared `ConfigService` singleton instance, creating it on first access.
   */
  public static getInstance(): ConfigService {
    if (!ConfigService.instance) {
      ConfigService.instance = new ConfigService();
    }
    return ConfigService.instance;
  }
}
