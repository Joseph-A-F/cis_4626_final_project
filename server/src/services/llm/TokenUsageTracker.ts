/**
 * @file TokenUsageTracker.ts
 * @description Tracks per-model token spend across chat completions with provider metadata and fallback estimation.
 *
 * Purpose:
 * Implements internal server-side token accounting per model required by `spec/01_intro_proposal.md`
 * ("The server or client should internally keep track of tokens spend and for what model") while
 * supporting both upstream LangChain `usage_metadata` and deterministic estimation for mock/local models.
 *
 * How it accomplishes this:
 * 1. Estimates prompt and completion token counts (~4 characters per token) when upstream metadata is absent.
 * 2. Aggregates cumulative `inputTokens`, `outputTokens`, `totalTokens`, and `requestCount` per `<provider>:<model>`.
 * 3. Returns immutable `TokenUsageSummary` snapshots for SSE events and `/api/chat/models` diagnostics.
 */

import {
  ChatInputMessage,
  ModelChainEntry,
  TokenUsageSource,
  TokenUsageSummary,
} from '../../types/llm.js';

/**
 * Raw token usage numbers extracted from an upstream LangChain stream.
 */
export interface RawModelTokenUsage {
  /** Reported prompt/input token count. */
  inputTokens: number;
  /** Reported completion/output token count. */
  outputTokens: number;
  /** Reported total token count. */
  totalTokens: number;
}

const CHARS_PER_TOKEN_ESTIMATE = 4;

/**
 * Stateful in-memory accumulator tracking tokens spent per AI model across requests.
 */
export class TokenUsageTracker {
  private readonly usageByModelKey = new Map<string, TokenUsageSummary>();

  /**
   * Estimates token count for a plain text string using a 4-character-per-token heuristic.
   */
  public estimateTokens(text: string): number {
    const trimmedLength = text.trim().length;
    if (trimmedLength === 0) {
      return 0;
    }
    return Math.ceil(trimmedLength / CHARS_PER_TOKEN_ESTIMATE);
  }

  /**
   * Estimates total prompt input tokens across all chat turns and extracted PDF attachments.
   */
  public estimateMessagesTokens(messages: ChatInputMessage[]): number {
    let totalCharacters = 0;

    for (const message of messages) {
      if (message.content) {
        totalCharacters += message.content.length;
      }

      if (message.attachments && message.attachments.length > 0) {
        for (const attachment of message.attachments) {
          if (attachment.extractedText) {
            totalCharacters += attachment.extractedText.length;
          } else if (attachment.kind === 'image') {
            // Count a conservative baseline for inline vision screenshot blocks.
            totalCharacters += 1024;
          }
        }
      }
    }

    if (totalCharacters === 0) {
      return 0;
    }

    return Math.ceil(totalCharacters / CHARS_PER_TOKEN_ESTIMATE);
  }

  /**
   * Records token spend for a completed model execution and updates the cumulative model total.
   */
  public recordUsage(
    entry: ModelChainEntry,
    inputTokens: number,
    outputTokens: number,
    source: TokenUsageSource,
    explicitTotalTokens?: number
  ): TokenUsageSummary {
    const safeInput = Math.max(0, Math.round(inputTokens));
    const safeOutput = Math.max(0, Math.round(outputTokens));

    let safeTotal = safeInput + safeOutput;
    if (explicitTotalTokens !== undefined && explicitTotalTokens > safeTotal) {
      safeTotal = Math.round(explicitTotalTokens);
    }

    const currentDate = new Date();
    const updatedAt = currentDate.toISOString();

    const turnSummary: TokenUsageSummary = {
      providerId: entry.providerId,
      brandName: entry.brandName,
      model: entry.model,
      inputTokens: safeInput,
      outputTokens: safeOutput,
      totalTokens: safeTotal,
      requestCount: 1,
      source,
      updatedAt,
    };

    const key = `${entry.providerId}:${entry.model}`;
    const existing = this.usageByModelKey.get(key);

    if (!existing) {
      this.usageByModelKey.set(key, { ...turnSummary });
      return turnSummary;
    }

    let resolvedSource: TokenUsageSource = existing.source;
    if (source === 'provider_usage') {
      resolvedSource = 'provider_usage';
    }

    const updatedCumulative: TokenUsageSummary = {
      providerId: entry.providerId,
      brandName: entry.brandName,
      model: entry.model,
      inputTokens: existing.inputTokens + safeInput,
      outputTokens: existing.outputTokens + safeOutput,
      totalTokens: existing.totalTokens + safeTotal,
      requestCount: existing.requestCount + 1,
      source: resolvedSource,
      updatedAt,
    };

    this.usageByModelKey.set(key, updatedCumulative);
    return turnSummary;
  }

  /**
   * Returns cumulative token spend summaries for every model invoked so far.
   */
  public getUsageByModel(): TokenUsageSummary[] {
    const summaries: TokenUsageSummary[] = [];
    for (const summary of this.usageByModelKey.values()) {
      summaries.push({ ...summary });
    }
    return summaries;
  }

  /**
   * Returns the sum of all tokens spent across every tracked model.
   */
  public getTotalTokens(): number {
    let total = 0;
    for (const summary of this.usageByModelKey.values()) {
      total += summary.totalTokens;
    }
    return total;
  }

  /**
   * Clears all accumulated token spend counters.
   */
  public reset(): void {
    this.usageByModelKey.clear();
  }
}
