/**
 * @file MockLlmRunner.ts
 * @description Local mock LLM fallback runtime simulating token streaming and session persistence.
 *
 * Purpose:
 * Guarantees that the chat endpoint remains functional for offline development, demos, and
 * automated tests when all external AI providers are unconfigured or fail at runtime.
 *
 * How it accomplishes this:
 * 1. Generates deterministic, domain-relevant assistant replies from the latest user prompt.
 * 2. Streams the reply word-by-word with a configurable delay to exercise SSE streaming paths.
 * 3. Persists lightweight audit entries in `mockTempDir/chat_session.jsonl` and exposes `cleanup()`.
 */

import fs from 'fs';
import path from 'path';
import { ChatInputMessage } from '../../types/llm.js';

/**
 * Handles deterministic local mock streaming and temporary runtime directory cleanup.
 */
export class MockLlmRunner {
  private readonly mockTempDir: string;
  private readonly mockDelayMs: number;

  /**
   * Initializes the mock runner with the temporary directory path and inter-token delay.
   */
  constructor(mockTempDir: string, mockDelayMs: number) {
    this.mockTempDir = mockTempDir;
    this.mockDelayMs = mockDelayMs;
  }

  /**
   * Simulates token streaming using the local mock fallback runtime and records session logs.
   */
  public async streamResponse(
    messages: ChatInputMessage[],
    onChunk: (chunk: string) => void
  ): Promise<string> {
    if (!fs.existsSync(this.mockTempDir)) {
      fs.mkdirSync(this.mockTempDir, { recursive: true });
    }

    const query = this.extractLastUserQuery(messages);
    const responseText = this.composeMockResponse(query);

    this.recordMockSession(messages, responseText);

    const words = responseText.split(' ');
    for (let i = 0; i < words.length; i++) {
      let chunk = words[i];
      if (i > 0) {
        chunk = ` ${words[i]}`;
      }
      onChunk(chunk);

      if (this.mockDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.mockDelayMs));
      }
    }

    return responseText;
  }

  /**
   * Deletes the runtime temporary directory created by the local mock fallback.
   */
  public cleanup(): void {
    if (fs.existsSync(this.mockTempDir)) {
      fs.rmSync(this.mockTempDir, { recursive: true, force: true });
    }
  }

  /**
   * Finds the most recent user message content, defaulting to `'Hello'` if none exists.
   */
  private extractLastUserQuery(messages: ChatInputMessage[]): string {
    const reversedMessages = [...messages].reverse();
    const lastUserMessage = reversedMessages.find((message) => {
      return message.role === 'user';
    });

    if (lastUserMessage && lastUserMessage.content) {
      return lastUserMessage.content;
    }

    return 'Hello';
  }

  /**
   * Generates a deterministic mock assistant reply tailored to resume or general queries.
   */
  private composeMockResponse(query: string): string {
    const lower = query.toLowerCase();
    const isResumeTopic =
      lower.includes('resume') || lower.includes('job') || lower.includes('skill');

    if (isResumeTopic) {
      return (
        `[Local Mock Fallback] I received your inquiry about "${query.slice(0, 40)}...". ` +
        'As your job application assistant, I have analyzed your master resume against the target role. ' +
        'Identified strengths include solid software engineering fundamentals. ' +
        'Suggested improvements: Highlight quantifiable metrics (e.g. % performance increase) ' +
        'and ensure key technologies from the job posting are explicitly cited.'
      );
    }

    return (
      `[Local Mock Fallback] Hello! I am running via the local fallback runtime. ` +
      `Your message was: "${query}". All external AI provider failovers functioned properly, ` +
      'and this response is streaming from your local runtime sandbox.'
    );
  }

  /**
   * Appends a lightweight audit record of a mock-runtime exchange to `chat_session.jsonl`.
   */
  private recordMockSession(messages: ChatInputMessage[], response: string): void {
    try {
      const sessionFile = path.join(this.mockTempDir, 'chat_session.jsonl');
      const currentDate = new Date();
      const timestamp = currentDate.toISOString();
      const payload = JSON.stringify({
        timestamp,
        messagesCount: messages.length,
        responseSnippet: response.slice(0, 100),
      });
      const record = `${payload}\n`;
      fs.appendFileSync(sessionFile, record, 'utf-8');
    } catch {
      // Non-blocking in case of filesystem permissions
    }
  }
}
