/**
 * @file EvaluationController.test.ts
 * @description Unit and integration tests for server evaluation persona presets, JSON logging, and `/api/evaluation` routes.
 *
 * Purpose:
 * Verifies that server-defined persona presets match `spec/01a_user-persona.md`, `ChatService`
 * automatically logs user and persona LLM turns into the JSON log folder per `spec/05_evaluation.md`,
 * and `EvaluationController` serves presets and records UI interaction events.
 *
 * How it accomplishes this:
 * 1. Exercises `EvaluationService.getPersonas()` and verifies all 4 persona structures.
 * 2. Runs `ChatService.streamChat()` against a mock `LlmService` and inspects the written JSONL log record.
 * 3. Uses `supertest` on `EvaluationController` endpoints (`/personas`, `/interaction`, `/logs`).
 */

import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { EvaluationController } from '../src/controllers/EvaluationController.js';
import { ConfigService } from '../src/core/ConfigService.js';
import { ServerApp } from '../src/core/ServerApp.js';
import { ChatService } from '../src/services/ChatService.js';
import { JobIngestionService } from '../src/services/JobIngestionService.js';
import { LlmService } from '../src/services/LlmService.js';
import { EvaluationLogService } from '../src/services/evaluation/EvaluationLogService.js';
import { EvaluationService } from '../src/services/evaluation/EvaluationService.js';
import { ResumeToolRegistry } from '../src/services/llm/ResumeToolRegistry.js';

describe('Evaluation Presets, JSON Logging & Controller Tests', () => {
  const tempDirsToClean: string[] = [];

  afterEach(() => {
    for (const dir of tempDirsToClean) {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
    tempDirsToClean.length = 0;
  });

  it('should define all 4 spec user personas and log ChatService LLM turns as JSON', async () => {
    const tempDir = path.resolve(process.cwd(), 'temp/test_eval_logs_' + Date.now());
    tempDirsToClean.push(tempDir);

    const logService = new EvaluationLogService(ConfigService.getInstance(), tempDir);
    const evalService = new EvaluationService(ConfigService.getInstance(), logService);

    const personas = evalService.getPersonas();
    expect(personas).toHaveLength(4);
    expect(personas.map((p) => p.id)).toEqual([
      'marathon-applier',
      'senior-undergrad-thin',
      'career-switcher-it-qa',
      'last-minute-applicant',
    ]);

    const mockConfig = {
      mockTempDir: path.join(tempDir, 'mock_runtime'),
      evalLogDir: tempDir,
      llmRequestTimeoutMs: 5000,
      llmWaitNoticeIntervalMs: 1000,
      llmMaxRetries: 0,
    } as ConfigService;

    const llmService = new LlmService(mockConfig, {
      modelIds: ['mock:mock-resume-agent-v1'],
      mockDelayMs: 0,
    });
    const chatService = new ChatService(
      mockConfig,
      llmService,
      new JobIngestionService(),
      new ResumeToolRegistry(),
      logService
    );

    const marathon = personas[0];
    await chatService.streamChat(
      [{ role: 'user', content: marathon.initialReviewPrompt }],
      {},
      undefined,
      {
        resumeContext: {
          masterResume: marathon.masterResume as unknown as Record<string, unknown>,
          tailoredResume: marathon.masterResume as unknown as Record<string, unknown>,
          jobPostingText: marathon.jobDescriptionText,
          company: marathon.targetCompany,
          roleTitle: marathon.targetRoleTitle,
        },
        evaluationMeta: {
          profileMode: 'persona',
          personaId: marathon.id,
          applicationId: 'job-eval-1',
          turnIndex: 1,
        },
      }
    );

    const { logs, logFilePath } = evalService.getRecentLogs(10);
    expect(fs.existsSync(logFilePath)).toBe(true);
    expect(logs).toHaveLength(1);

    const turnLog = logs[0];
    expect(turnLog.recordType).toBe('llm_turn');
    if (turnLog.recordType === 'llm_turn') {
      expect(turnLog.sessionIdentifiers.profileMode).toBe('persona');
      expect(turnLog.sessionIdentifiers.personaId).toBe('marathon-applier');
      expect(turnLog.sessionIdentifiers.applicationId).toBe('job-eval-1');
      expect(turnLog.inputs.renderedSystemPrompt).toContain(marathon.targetCompany);
      expect(turnLog.inputs.userMessage).toBe(marathon.initialReviewPrompt);
      expect(turnLog.contextSnapshot.promptMode).toBe('resume_review');
      expect(turnLog.contextSnapshot.company).toBe(marathon.targetCompany);
      expect(turnLog.modelRouting.attemptedModels).toEqual(['mock:mock-resume-agent-v1']);
      expect(turnLog.rawOutputs.status).toBe('completed');
      expect(turnLog.rawOutputs.assistantText.length).toBeGreaterThan(0);
      expect(turnLog.rawOutputs.toolCalls.length).toBeGreaterThan(0);
      expect(turnLog.rawOutputs.tokenUsage?.totalTokens).toBeGreaterThan(0);
    }
  });

  it('should serve personas and log UI interactions over HTTP endpoints', async () => {
    const tempDir = path.resolve(process.cwd(), 'temp/test_eval_http_' + Date.now());
    tempDirsToClean.push(tempDir);

    const logService = new EvaluationLogService(ConfigService.getInstance(), tempDir);
    const evalService = new EvaluationService(ConfigService.getInstance(), logService);
    const serverApp = new ServerApp();
    serverApp.registerController(new EvaluationController(evalService));

    const httpRequest = request(serverApp.getApp());
    const personasRes = await httpRequest.get('/api/evaluation/personas').expect(200);
    expect(personasRes.body.success).toBe(true);
    expect(personasRes.body.data.personas).toHaveLength(4);

    const badPost = httpRequest.post('/api/evaluation/interaction');
    const badBody = badPost.send({});
    await badBody.expect(400);

    const interactionPost = httpRequest.post('/api/evaluation/interaction');
    const interactionBody = interactionPost.send({
      profileMode: 'persona',
      personaId: 'senior-undergrad-thin',
      applicationId: 'job-2',
      action: 'suggestion_accepted',
      targetId: 'sug-99',
      detail: 'fill_gap',
    });
    const interactionRes = await interactionBody.expect(200);

    expect(interactionRes.body.success).toBe(true);
    expect(interactionRes.body.data.recorded.recordType).toBe('user_interaction');

    const logsRes = await httpRequest.get('/api/evaluation/logs?limit=10').expect(200);
    expect(logsRes.body.success).toBe(true);
    expect(logsRes.body.data.logs).toHaveLength(1);
    expect(logsRes.body.data.logs[0].interaction.action).toBe('suggestion_accepted');
  });
});
