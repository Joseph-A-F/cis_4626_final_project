/**
 * @file IController.ts
 * @description Interface defining the structural contract for all HTTP controllers in the application.
 * 
 * Purpose:
 * Enforces Interface Segregation and enables polymorphic controller registration. Allows `ServerApp`
 * to mount any controller onto the Express application without knowing concrete controller implementation details.
 * 
 * How it accomplishes this:
 * Declares two mandatory properties for every controller:
 * - `path`: The base URL prefix (e.g. `/api/health`).
 * - `router`: The Express `Router` containing the controller's endpoints and middleware.
 */

import { Router } from 'express';

export interface IController {
  readonly path: string;
  readonly router: Router;
}
