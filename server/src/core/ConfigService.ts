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

dotenv.config();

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
   * Base URL for local Ollama instances (defaults to http://localhost:11434).
   */
  public readonly ollamaBaseUrl: string;

  /**
   * Prioritized list of LLM provider keys for the failover chain.
   * Defaults to: ['gemini', 'openai', 'anthropic', 'mock']
   */
  public readonly providerChain: string[];

  /**
   * Temporary runtime directory path for local/mock data, which can be deleted at runtime.
   */
  public readonly mockTempDir: string;

  /**
   * Private constructor to enforce the Singleton pattern.
   * Loads and parses runtime configuration values from environment variables with fallback defaults.
   */
  private constructor() {
    this.port = parseInt(process.env.PORT || '3001', 10);
    this.corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173';
    this.nodeEnv = process.env.NODE_ENV || 'development';

    this.geminiApiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    this.openaiApiKey = process.env.OPENAI_API_KEY;
    this.anthropicApiKey = process.env.ANTHROPIC_API_KEY;
    this.ollamaBaseUrl = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';

    const rawChain = process.env.LLM_PROVIDER_CHAIN;
    this.providerChain = rawChain
      ? rawChain.split(',').map((p) => p.trim().toLowerCase())
      : ['gemini', 'openai', 'anthropic', 'mock'];

    this.mockTempDir = path.resolve(
      process.cwd(),
      process.env.MOCK_TEMP_DIR || 'temp/mock_runtime'
    );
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
