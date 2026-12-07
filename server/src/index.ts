/**
 * @file index.ts
 * @description Application bootstrap entry point for the backend Express (Node.js) HTTP server.
 * 
 * Purpose:
 * Instantiates application-level dependencies, registers HTTP controllers, and initiates
 * the Express HTTP server listening process on the configured network port.
 * 
 * How it accomplishes this:
 * 1. Retrieves the runtime configuration from `ConfigService.getInstance()`.
 * 2. Instantiates the `ServerApp` facade with the configuration.
 * 3. Registers available controllers (`HealthController`, `ChatController`) with the server router.
 * 4. Calls `serverApp.start()` to begin accepting incoming HTTP requests, catching and logging fatal startup errors.
 */

import { ChatController } from './controllers/ChatController.js';
import { EvaluationController } from './controllers/EvaluationController.js';
import { HealthController } from './controllers/HealthController.js';
import { ResumeImportController } from './controllers/ResumeImportController.js';
import { ConfigService } from './core/ConfigService.js';
import { ServerApp } from './core/ServerApp.js';
import { ChatService } from './services/ChatService.js';
import { EvaluationLogService } from './services/evaluation/EvaluationLogService.js';
import { EvaluationService } from './services/evaluation/EvaluationService.js';
import { ResumeImportService } from './services/ResumeImportService.js';

const config = ConfigService.getInstance();
const serverApp = new ServerApp(config);
const evaluationLogService = new EvaluationLogService(config);
const evaluationService = new EvaluationService(config, evaluationLogService);
const chatService = new ChatService(
  config,
  undefined,
  undefined,
  undefined,
  evaluationLogService
);
const resumeImportService = new ResumeImportService(config);

chatService.logConfigurationReport();

serverApp.registerController(new HealthController());
serverApp.registerController(new ChatController(chatService));
serverApp.registerController(new ResumeImportController(resumeImportService));
serverApp.registerController(new EvaluationController(evaluationService, chatService));
serverApp.registerController(new EvaluationController(evaluationService));

// Start the HTTP server and exit cleanly with a diagnostic log if binding fails.
const startPromise = serverApp.start();
startPromise.catch((err) => {
  console.error('[ServerApp] Failed to start server:', err);
  process.exit(1);
});
