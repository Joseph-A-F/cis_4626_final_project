/**
 * @file ConfigService.ts
 * @description Centralized configuration service managing server environment variables and application settings.
 * 
 * Purpose:
 * Implements the Singleton pattern to serve as the single source of truth for runtime configuration
 * (e.g., listening port, CORS allowed origins, and execution environment), preventing scattered and fragile `process.env` calls.
 * 
 * How it accomplishes this:
 * 1. Loads environment variables from `.env` on startup via `dotenv.config()`.
 * 2. Uses a private constructor and a static `getInstance()` method to enforce a single shared instance across the server.
 * 3. Parses, validates, and exposes typed, immutable properties with fallback defaults (e.g., port 3001, development mode).
 */

import dotenv from 'dotenv';

dotenv.config();

export class ConfigService {
  private static instance: ConfigService;

  public readonly port: number;
  public readonly corsOrigin: string;
  public readonly nodeEnv: string;

  private constructor() {
    this.port = parseInt(process.env.PORT || '3001', 10);
    this.corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173';
    this.nodeEnv = process.env.NODE_ENV || 'development';
  }

  public static getInstance(): ConfigService {
    if (!ConfigService.instance) {
      ConfigService.instance = new ConfigService();
    }
    return ConfigService.instance;
  }
}
