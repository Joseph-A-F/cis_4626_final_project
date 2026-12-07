/**
 * @file EvaluationController.test.ts
 * @description Unit and integration tests for server evaluation persona presets, plain `.json` folder logs,
 * server-initiated persona review SSE, and `/api/evaluation` routes.
 *
 * Purpose:
 * Verifies that:
 * 1. All 4 spec user personas exist with `ResumeDocument` presets.
 * 2. Logs are written as plain `.json` files in `<logDir>/<serverStartDate>/<sessionId>/<personaId>/log.json`.
 * 3. Every `llm_turn` log includes top-level `sessionIdentifiers`, `inputs`, `tokenUsage`,
 *    `contextSnapshot`, `modelRouting`, and `rawOutputs` (`status`, `error`).
 * 4. `POST /api/evaluation/personas/:id/review` automatically sends the persona review prompt over SSE.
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
import { EvaluationSessionJsonFile } from '../src/types/evaluation.js';

describe('Evaluation Presets, Plain JSON Folder Logging & Controller Tests', () => {
  const tempDirsToClean: string[] = [];

  afterEach(() => {
    for (const dir of tempDirsToClean) {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
    tempDirsToClean.length = 0;
  });

  it('writes plain .json logs separated by server start date, sessionId, and personaId', async () => {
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
          sessionId: 'sess-alpha',
          personaId: marathon.id,
          applicationId: 'job-eval-1',
          turnIndex: 1,
        },
      }
    );

    const expectedFile = logService.getSessionLogFilePath('sess-alpha', 'marathon-applier');
    expect(expectedFile).toBe(
      path.join(tempDir, logService.getServerStartDate(), 'sess-alpha', 'marathon-applier', 'log.json')
    );
    expect(fs.existsSync(expectedFile)).toBe(true);

    const rawFileText = fs.readFileSync(expectedFile, 'utf-8');
    const parsedFile = JSON.parse(rawFileText) as EvaluationSessionJsonFile;
    expect(parsedFile.sessionId).toBe('sess-alpha');
    expect(parsedFile.personaId).toBe('marathon-applier');
    expect(parsedFile.entries).toHaveLength(1);

    const turnLog = parsedFile.entries[0];
    expect(turnLog.recordType).toBe('llm_turn');
    if (turnLog.recordType === 'llm_turn') {
      expect(turnLog.sessionIdentifiers.serverStartDate).toBe(logService.getServerStartDate());
      expect(turnLog.sessionIdentifiers.sessionId).toBe('sess-alpha');
      expect(turnLog.sessionIdentifiers.personaId).toBe('marathon-applier');
      expect(turnLog.inputs.renderedSystemPrompt).toContain(marathon.targetCompany);
      expect(turnLog.inputs.userMessage).toBe(marathon.initialReviewPrompt);
      expect(turnLog.tokenUsage?.totalTokens).toBeGreaterThan(0);
      expect(turnLog.contextSnapshot.promptMode).toBe('resume_review');
      expect(turnLog.modelRouting.attemptedModels).toEqual(['mock:mock-resume-agent-v1']);
      expect(turnLog.rawOutputs.status).toBe('completed');
      expect(turnLog.rawOutputs.error).toBeUndefined();
      expect(turnLog.rawOutputs.toolCalls.length).toBeGreaterThan(0);
    }
  });

  it('serves personas, initiates server-side persona review SSE, and logs UI interactions', async () => {
    const tempDir = path.resolve(process.cwd(), 'temp/test_eval_http_' + Date.now());
    tempDirsToClean.push(tempDir);

    const mockConfig = {
      mockTempDir: path.join(tempDir, 'mock_runtime'),
      evalLogDir: tempDir,
      llmRequestTimeoutMs: 5000,
      llmWaitNoticeIntervalMs: 1000,
      llmMaxRetries: 0,
    } as ConfigService;

    const logService = new EvaluationLogService(mockConfig, tempDir);
    const evalService = new EvaluationService(mockConfig, logService);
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

    const serverApp = new ServerApp();
    serverApp.registerController(new EvaluationController(evalService, chatService));

    const httpRequest = request(serverApp.getApp());
    const personasGet = httpRequest.get('/api/evaluation/personas');
    const personasRes = await personasGet.expect(200);
    expect(personasRes.body.success).toBe(true);
    expect(personasRes.body.data.personas).toHaveLength(4);

    // Trigger server-initiated persona review SSE stream
    const reviewPost = httpRequest.post('/api/evaluation/personas/senior-undergrad-thin/review');
    const reviewBody = reviewPost.send({
      sessionId: 'sess-beta',
      applicationId: 'job-beta-1',
    });
    const reviewHeader = reviewBody.expect('Content-Type', /text\/event-stream/);
    const reviewRes = await reviewHeader.expect(200);

    expect(reviewRes.text).toContain('event: meta');
    expect(reviewRes.text).toContain('event: token');
    expect(reviewRes.text).toContain('event: gap_report');
    expect(reviewRes.text).toContain('event: usage');
    expect(reviewRes.text).toContain('event: done');

    // Log a UI interaction into the same session/persona plain .json folder
    const interactionPost = httpRequest.post('/api/evaluation/interaction');
    const interactionBody = interactionPost.send({
      profileMode: 'persona',
      sessionId: 'sess-beta',
      personaId: 'senior-undergrad-thin',
      applicationId: 'job-beta-1',
      action: 'suggestion_accepted',
      targetId: 'sug-99',
      detail: 'fill_gap',
    });
    const interactionRes = await interactionBody.expect(200);
    expect(interactionRes.body.success).toBe(true);

    const betaJsonPath = logService.getSessionLogFilePath('sess-beta', 'senior-undergrad-thin');
    expect(fs.existsSync(betaJsonPath)).toBe(true);
    const betaDoc = JSON.parse(fs.readFileSync(betaJsonPath, 'utf-8')) as EvaluationSessionJsonFile;
    expect(betaDoc.entries).toHaveLength(2);
    expect(betaDoc.entries[0].recordType).toBe('llm_turn');
    expect(betaDoc.entries[1].recordType).toBe('user_interaction');

    const logsGet = httpRequest.get('/api/evaluation/logs?limit=10');
    const logsRes = await logsGet.expect(200);
    expect(logsRes.body.success).toBe(true);
    expect(logsRes.body.data.logs).toHaveLength(2);
  });
});
