/**
 * @file ConfigService.ts
 * @description Centralized configuration service managing server environment variables and application settings.
 * 
 * Purpose:
 * Implements the Singleton pattern to serve as the single source of truth for runtime configuration
 * (e.g., listening port, CORS allowed origins, execution environment, and AI provider credentials),
 * preventing scattered and fragile `process.env` calls.
 * 
 * How it accomplishes this:
 * 1. Loads environment variables from `.env` on startup via `dotenv.config()`.
 * 2. Uses a private constructor and a static `getInstance()` method to enforce a single shared instance across the server.
 * 3. Parses, validates, and exposes typed, immutable properties with fallback defaults.
 */

import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const envSearchPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(currentDir, '../../.env'),
  path.resolve(currentDir, '../../../.env'),
];

for (const envPath of envSearchPaths) {
  dotenv.config({ path: envPath });
}

export class ConfigService {
  /**
   * The cached Singleton instance of ConfigService.
   */
  private static instance: ConfigService;

  /**
   * The port number on which the HTTP server should listen (defaults to 3001).
   */
  public readonly port: number;

  /**
   * Allowed origin URL for Cross-Origin Resource Sharing (CORS) (defaults to http://localhost:5173).
   */
  public readonly corsOrigin: string;

  /**
   * Current execution environment, e.g., 'development', 'production', or 'test' (defaults to 'development').
   */
  public readonly nodeEnv: string;

  /**
   * API Key for Google Gemini models.
   */
  public readonly geminiApiKey?: string;

  /**
   * API Key for OpenAI models.
   */
  public readonly openaiApiKey?: string;

  /**
   * API Key for Anthropic Claude models.
   */
  public readonly anthropicApiKey?: string;

  /**
   * Base URL for local Ollama instances (when configured in environment).
   */
  public readonly ollamaBaseUrl?: string;

  /**
   * Temporary runtime directory path for local/mock data, which can be deleted at runtime.
   */
  public readonly mockTempDir: string;

  /**
   * Directory path where server evaluation JSON logs are written.
   */
  public readonly evalLogDir: string;

  /**
   * Maximum milliseconds to wait for an upstream LLM response or next streamed chunk before timing out.
   */
  public readonly llmRequestTimeoutMs: number;

  /**
   * Interval in milliseconds between progress/wait notices while waiting on an upstream LLM response.
   */
  public readonly llmWaitNoticeIntervalMs: number;

  /**
   * Number of internal LangChain retries per model before failing over to the next model in the chain.
   */
  public readonly llmMaxRetries: number;

  /**
   * Private constructor to enforce the Singleton pattern.
   * Loads and parses runtime configuration values from environment variables with fallback defaults.
   */
  private constructor() {
    this.port = parseInt(process.env.PORT || '3001', 10);
    this.corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173';
    this.nodeEnv = process.env.NODE_ENV || 'development';

    // Trim optional AI provider credentials and treat blank strings as unconfigured.
    this.geminiApiKey =
      process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || undefined;
    this.openaiApiKey = process.env.OPENAI_API_KEY?.trim() || undefined;
    this.anthropicApiKey = process.env.ANTHROPIC_API_KEY?.trim() || undefined;
    this.ollamaBaseUrl = process.env.OLLAMA_BASE_URL?.trim() || undefined;

    this.mockTempDir = path.resolve(
      process.cwd(),
      process.env.MOCK_TEMP_DIR || 'temp/mock_runtime'
    );
    this.evalLogDir = path.resolve(
      process.cwd(),
      process.env.EVAL_LOG_DIR || 'logs'
    );

    // Parse LLM timeout, notice interval, and retry limits with safe lower bounds.
    this.llmRequestTimeoutMs = ConfigService.parseIntWithMinimum(
      process.env.LLM_REQUEST_TIMEOUT_MS,
      1,
      20000
    );
    this.llmWaitNoticeIntervalMs = ConfigService.parseIntWithMinimum(
      process.env.LLM_WAIT_NOTICE_INTERVAL_MS,
      1,
      3000
    );
    this.llmMaxRetries = ConfigService.parseIntWithMinimum(
      process.env.LLM_MAX_RETRIES,
      0,
      0
    );
  }

  /**
   * Parses an integer environment variable and enforces a minimum allowed value.
   * Returns `fallback` when the input is missing, non-numeric, or below `minValue`.
   */
  private static parseIntWithMinimum(
    raw: string | undefined,
    minValue: number,
    fallback: number
  ): number {
    if (!raw) {
      return fallback;
    }

    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= minValue) {
      return parsed;
    }

    return fallback;
  }

  /**
   * Retrieves the shared Singleton instance of ConfigService, initializing it on first call.
   *
   * @returns The shared `ConfigService` instance.
   */
  public static getInstance(): ConfigService {
    if (!ConfigService.instance) {
      ConfigService.instance = new ConfigService();
    }
    return ConfigService.instance;
  }
}
