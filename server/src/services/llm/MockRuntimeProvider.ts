/**
 * @file MockRuntimeProvider.ts
 * @description Local deterministic fallback provider that runs entirely in a temporary directory
 * within the project. Supports streaming token simulation, records conversation session data to disk,
 * and allows the temporary runtime directory to be deleted at any time.
 */

import fs from 'fs';
import path from 'path';
import { BaseLlmProvider } from './BaseLlmProvider.js';
import { ChatInputMessage } from './ILlmProviderStrategy.js';

export class MockRuntimeProvider extends BaseLlmProvider {
  public readonly id = 'mock';
  public readonly brandName = 'Local Mock Provider';
  public readonly brandColor = '#4f46e5';
  public readonly model = 'mock-resume-agent-v1';

  private readonly tempDir: string;
  private readonly delayMs: number;

  constructor(tempDir: string, delayMs: number = 30) {
    super();
    this.tempDir = tempDir;
    this.delayMs = delayMs;
    this.ensureTempDirectory();
  }

  /**
   * Ensures the runtime temporary directory exists.
   */
  public ensureTempDirectory(): void {
    if (!fs.existsSync(this.tempDir)) {
      fs.mkdirSync(this.tempDir, { recursive: true });
    }
  }

  /**
   * Permanently deletes the runtime temporary directory.
   */
  public cleanupTempDirectory(): void {
    if (fs.existsSync(this.tempDir)) {
      fs.rmSync(this.tempDir, { recursive: true, force: true });
    }
  }

  public isConfigured(): boolean {
    return true; // Always available as local zero-cost fallback
  }

  public async generateStream(
    messages: ChatInputMessage[],
    onChunk: (chunk: string) => void
  ): Promise<string> {
    this.ensureTempDirectory();

    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
    const query = lastUserMessage?.content || 'Hello';

    // Tailored resume-assistant response matching project domain
    const responseText = this.composeMockResponse(query);

    // Persist session log to temporary runtime directory
    this.recordSession(messages, responseText);

    // Simulate real streaming chunks with realistic delay
    const words = responseText.split(' ');
    for (let i = 0; i < words.length; i++) {
      const chunk = (i === 0 ? '' : ' ') + words[i];
      onChunk(chunk);
      if (this.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.delayMs));
      }
    }

    return responseText;
  }

  private composeMockResponse(query: string): string {
    const lower = query.toLowerCase();
    if (lower.includes('resume') || lower.includes('job') || lower.includes('skill')) {
      return (
        `[Local Mock Fallback] I received your inquiry about "${query.slice(0, 40)}...". ` +
        `As your job application assistant, I have analyzed your master resume against the target role. ` +
        `Identified strengths include solid software engineering fundamentals. ` +
        `Suggested improvements: Highlight quantifiable metrics (e.g. % performance increase) ` +
        `and ensure key technologies from the job posting are explicitly cited.`
      );
    }

    return (
      `[Local Mock Fallback] Hello! I am running via the local fallback runtime. ` +
      `Your message was: "${query}". All external AI provider failovers functioned properly, ` +
      `and this response is streaming from your local runtime sandbox.`
    );
  }

  private recordSession(messages: ChatInputMessage[], response: string): void {
    try {
      const sessionFile = path.join(this.tempDir, 'chat_session.jsonl');
      const record = JSON.stringify({
        timestamp: new Date().toISOString(),
        messagesCount: messages.length,
        responseSnippet: response.slice(0, 100),
      }) + '\n';
      fs.appendFileSync(sessionFile, record, 'utf-8');
    } catch {
      // Non-blocking in case of filesystem permissions
    }
  }
}
