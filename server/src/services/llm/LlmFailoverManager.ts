/**
 * @file LlmFailoverManager.ts
 * @description Chain of Responsibility manager executing sequential fallback across multiple LLM providers.
 * 
 * Purpose:
 * Attempts each configured AI provider in sequence until one successfully produces a response.
 * If a provider encounters an error (rate limit, invalid API key, network timeout, quota exceeded):
 * 1. Outputs a detailed, structured error log in the server process.
 * 2. Emits a failover notification callback so clients can immediately inform the user.
 * 3. Immediately engages the next provider in the chain.
 */

export type {
  ChatInputMessage,
  FailoverEvent,
  ILlmProviderStrategy,
  ProviderMetadata,
} from './ILlmProviderStrategy.js';
import type {
  ChatInputMessage,
  FailoverEvent,
  ILlmProviderStrategy,
  ProviderMetadata,
} from './ILlmProviderStrategy.js';

export interface StreamExecutionCallbacks {
  onMeta?: (meta: ProviderMetadata) => void;
  onChunk?: (chunk: string) => void;
  onFailover?: (event: FailoverEvent) => void;
}

export interface StreamExecutionResult {
  content: string;
  provider: ProviderMetadata;
  failoverHistory: FailoverEvent[];
}

export class LlmFailoverManager {
  private readonly providers: ILlmProviderStrategy[];

  constructor(providers: ILlmProviderStrategy[]) {
    this.providers = providers;
  }

  /**
   * Returns the list of registered providers in their failover sequence.
   */
  public getProviders(): ILlmProviderStrategy[] {
    return [...this.providers];
  }

  /**
   * Commands all configured model providers to fetch their SVG icons from the internet
   * and save them to the specified temporary directory.
   *
   * @param targetDir - Temporary directory path where the SVG files will be stored.
   * @returns Record mapping provider IDs to the saved absolute file paths on disk.
   */
  public async fetchAllProviderIcons(targetDir?: string): Promise<Record<string, string>> {
    const results: Record<string, string> = {};
    for (const provider of this.providers) {
      try {
        const savedPath = await provider.fetchAndSaveIcon(targetDir);
        results[provider.id] = savedPath;
      } catch (err: unknown) {
        console.error(
          `[LlmFailoverManager] Failed to fetch SVG icon for provider [${provider.brandName}]:`,
          err
        );
      }
    }
    return results;
  }

  /**
   * Executes streaming chat generation across the provider chain until one succeeds.
   *
   * @param messages - Chat conversation messages.
   * @param callbacks - Event callbacks for metadata, tokens, and failovers.
   * @returns Complete generated response and execution metadata.
   */
  public async executeStream(
    messages: ChatInputMessage[],
    callbacks: StreamExecutionCallbacks = {}
  ): Promise<StreamExecutionResult> {
    const failoverHistory: FailoverEvent[] = [];

    for (let i = 0; i < this.providers.length; i++) {
      const provider = this.providers[i];

      // If provider is missing required keys or configuration, gracefully skip
      if (!provider.isConfigured()) {
        console.log(
          `[LlmFailoverManager] Skipping unconfigured provider '${provider.brandName}' (no API key/config found).`
        );
        continue;
      }

      const nextProvider = this.findNextConfiguredProvider(i + 1);

      try {
        console.log(
          `[LlmFailoverManager] Attempting generation with provider: [${provider.brandName}] (model: ${provider.model})...`
        );

        // Notify client about active provider metadata as soon as streaming begins
        let metaEmitted = false;
        const chunkInterceptor = (chunk: string) => {
          if (!metaEmitted) {
            callbacks.onMeta?.({
              id: provider.id,
              brandName: provider.brandName,
              brandColor: provider.brandColor,
              model: provider.model,
              iconUrl: provider.iconUrl,
            });
            metaEmitted = true;
          }
          callbacks.onChunk?.(chunk);
        };

        const resultText = await provider.generateStream(messages, chunkInterceptor);

        // If provider returned text without triggering chunks
        if (!metaEmitted) {
          callbacks.onMeta?.({
            id: provider.id,
            brandName: provider.brandName,
            brandColor: provider.brandColor,
            model: provider.model,
            iconUrl: provider.iconUrl,
          });
        }

        console.log(
          `[LlmFailoverManager] Successfully generated response using [${provider.brandName}].`
        );

        return {
          content: resultText,
          provider: {
            id: provider.id,
            brandName: provider.brandName,
            brandColor: provider.brandColor,
            model: provider.model,
            iconUrl: provider.iconUrl,
          },
          failoverHistory,
        };
      } catch (err: unknown) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        const stackTrace = err instanceof Error ? err.stack : undefined;
        const timestamp = new Date().toISOString();

        // PRINT ERROR IN SERVER PROCESS
        this.printServerErrorLog({
          timestamp,
          failedProvider: provider.brandName,
          model: provider.model,
          error: errorMessage,
          stack: stackTrace,
          nextProvider: nextProvider ? nextProvider.brandName : 'None (End of Chain)',
        });

        const failoverEvent: FailoverEvent = {
          failedProvider: provider.brandName,
          error: errorMessage,
          timestamp,
          nextProvider: nextProvider ? nextProvider.brandName : undefined,
        };

        failoverHistory.push(failoverEvent);

        // Notify caller/client about the bounced error
        callbacks.onFailover?.(failoverEvent);
      }
    }

    // If execution reached here, all providers failed
    const fatalMessage = `All AI providers in the failover chain failed. Attempted: ${failoverHistory.map((f) => f.failedProvider).join(', ')}`;
    console.error(`\n[LlmFailoverManager] 🚨 FATAL: ${fatalMessage}\n`);
    throw new Error(fatalMessage);
  }

  private findNextConfiguredProvider(startIndex: number): ILlmProviderStrategy | null {
    for (let j = startIndex; j < this.providers.length; j++) {
      if (this.providers[j].isConfigured()) {
        return this.providers[j];
      }
    }
    return null;
  }

  /**
   * Prints a formatted, highly visible error notification to the server console.
   */
  private printServerErrorLog(info: {
    timestamp: string;
    failedProvider: string;
    model: string;
    error: string;
    stack?: string;
    nextProvider: string;
  }): void {
    const divider = '='.repeat(80);
    console.error(`\n${divider}`);
    console.error(`[LlmFailoverManager] ⚠️  PROVIDER BOUNCED BACK AN ERROR`);
    console.error(`Timestamp:       ${info.timestamp}`);
    console.error(`Failed Provider: ${info.failedProvider} (${info.model})`);
    console.error(`Error Details:   ${info.error}`);
    if (info.stack) {
      console.error(`Stack Trace:     ${info.stack.split('\n').slice(0, 3).join('\n                 ')}`);
    }
    console.error(`Action Taken:    Bouncing to next provider -> ${info.nextProvider}`);
    console.error(`${divider}\n`);
  }
}
