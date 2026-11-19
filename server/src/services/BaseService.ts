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

export abstract class BaseService {
  protected log(message: string): void {
    console.log(`[${this.constructor.name}] ${message}`);
  }
}
