/**
 * @file index.ts
 * @description Application bootstrap entry point for the backend server.
 * 
 * Purpose:
 * Instantiates application-level dependencies, registers HTTP controllers, and initiates
 * the server listening process on the configured network port.
 * 
 * How it accomplishes this:
 * 1. Retrieves the runtime configuration from `ConfigService.getInstance()`.
 * 2. Instantiates the `ServerApp` facade with the configuration.
 * 3. Registers available controllers (`HealthController`, `ChatController`) with the server router.
 * 4. Calls `serverApp.start()` to begin accepting incoming HTTP requests, catching and logging fatal startup errors.
 */

import { ServerApp } from './core/ServerApp.js';
import { HealthController } from './controllers/HealthController.js';
import { ChatController } from './controllers/ChatController.js';
import { ChatService } from './services/ChatService.js';
import { ConfigService } from './core/ConfigService.js';

const config = ConfigService.getInstance();
const serverApp = new ServerApp(config);
const chatService = new ChatService(config);

chatService.logConfigurationReport();

serverApp.registerController(new HealthController());
serverApp.registerController(new ChatController(chatService));

// Start the HTTP server and exit cleanly with a diagnostic log if binding fails.
const startPromise = serverApp.start();
startPromise.catch((err) => {
  console.error('[ServerApp] Failed to start server:', err);
  process.exit(1);
});
