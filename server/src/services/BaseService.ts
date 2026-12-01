/**
 * @file BaseService.ts
 * @description Abstract root class for backend business and domain services.
 * 
 * Purpose:
 * Implements the Layer Supertype pattern for the application's service tier.
 * Provides shared utility methods (such as contextual logging) across all domain services.
 * 
 * How it accomplishes this:
 * Defines common service-level behaviors like `log(message)` that automatically prefixes the log
 * message with the concrete service class name, establishing consistent logging patterns without boilerplate.
 */

/**
 * Layer Supertype base class providing shared logging utilities for backend domain services.
 */
export abstract class BaseService {
  /**
   * Prints a contextual log line prefixed with the concrete subclass name.
   */
  protected log(message: string): void {
    console.log(`[${this.constructor.name}] ${message}`);
  }
}
