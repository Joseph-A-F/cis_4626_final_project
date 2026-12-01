/**
 * @file LlmDiagnostics.ts
 * @description Error diagnosis and structured console logging utilities for LLM failover execution.
 *
 * Purpose:
 * Centralizes configuration diagnostics reporting, runtime upstream error classification, and
 * formatted server-terminal error banners so `LlmService` stays focused on stream orchestration.
 *
 * How it accomplishes this:
 * 1. Matches runtime error messages against a table of keyword diagnostic rules (`DIAGNOSTIC_RULES`).
 * 2. Formats per-model configuration status reports for startup diagnostics.
 * 3. Prints detailed failure logs including timestamps, diagnoses, stack previews, and failover targets.
 */

import { ConfigService } from '../../core/ConfigService.js';
import { ModelChainEntry, ModelConfigStatus } from '../../types/llm.js';
import { PROVIDER_SPECS } from './ProviderChainRegistry.js';

/**
 * Input structure describing a runtime model failure logged to the server terminal.
 */
export interface ServerErrorLogInfo {
  timestamp: string;
  failedModel: string;
  error: string;
  diagnosis?: string;
  stack?: string;
  nextModel: string;
}

/**
 * Single diagnostic classification rule pairing error keywords with a message builder.
 */
interface DiagnosticRule {
  keywords: string[];
  buildMessage: (
    entry: ModelChainEntry,
    envVarLabel: string,
    config: ConfigService,
    requestTimeoutMs: number
  ) => string;
}

/**
 * Ordered diagnostic rules used to translate raw upstream provider errors into actionable guidance.
 */
const DIAGNOSTIC_RULES: DiagnosticRule[] = [
  {
    keywords: [
      '401',
      '403',
      'unauthorized',
      'api_key_invalid',
      'invalid_api_key',
      'incorrect api key',
      'authentication_error',
      'invalid x-api-key',
      'api key not valid',
    ],
    buildMessage: (entry, envVarLabel) => {
      return (
        `Authentication failed for ${entry.brandName}. ` +
        `Verify that ${envVarLabel} is valid, active, and has access to "${entry.model}".`
      );
    },
  },
  {
    keywords: ['404', 'model_not_found', 'not found', 'does not exist', 'unknown model'],
    buildMessage: (entry, _envVarLabel, config) => {
      if (entry.providerId === 'ollama') {
        return (
          `Model "${entry.model}" was not found on Ollama (${config.ollamaBaseUrl}). ` +
          `Run "ollama pull ${entry.model}" or update the model ID in llmPriorityChain.ts.`
        );
      }
      return (
        `Model "${entry.model}" was not found or is not accessible on ${entry.brandName}. ` +
        'Verify the model identifier in llmPriorityChain.ts.'
      );
    },
  },
  {
    keywords: ['econnrefused', 'enotfound', 'eai_again', 'fetch failed'],
    buildMessage: (entry, envVarLabel, config) => {
      if (entry.providerId === 'ollama') {
        return (
          `Cannot connect to Ollama at ${config.ollamaBaseUrl}. ` +
          `Ensure Ollama is running and ${envVarLabel} is reachable.`
        );
      }
      return (
        `Network request to ${entry.brandName} failed. ` +
        'Check network connectivity and provider endpoint configuration.'
      );
    },
  },
  {
    keywords: ['429', 'quota', 'rate limit', 'insufficient_quota'],
    buildMessage: (entry) => {
      return (
        `Rate limit or quota exceeded for ${entry.brandName} (${entry.model}). ` +
        'Check your provider billing/quota or retry later.'
      );
    },
  },
  {
    keywords: ['timed out', 'timeout'],
    buildMessage: (entry, _envVarLabel, _config, requestTimeoutMs) => {
      const timeoutSeconds = Math.max(1, Math.round(requestTimeoutMs / 1000));
      return (
        `${entry.brandName} (${entry.model}) did not respond within ${timeoutSeconds}s. ` +
        'The upstream API may be overloaded, stalled, or unsupported.'
      );
    },
  },
];

/**
 * Provides runtime error classification and terminal reporting for `LlmService`.
 */
export class LlmDiagnostics {
  private readonly config: ConfigService;
  private readonly requestTimeoutMs: number;

  /**
   * Initializes diagnostics with server configuration and the active request timeout budget.
   */
  constructor(config: ConfigService, requestTimeoutMs: number) {
    this.config = config;
    this.requestTimeoutMs = requestTimeoutMs;
  }

  /**
   * Logs a human-readable summary of configured and misconfigured models to the server console.
   */
  public logConfigurationReport(statuses: ModelConfigStatus[]): void {
    console.log('\n[LlmService] Model Priority Chain Configuration:');

    for (const status of statuses) {
      const label = this.formatStatusLabel(status);
      if (status.configured) {
        console.log(`  ✅ ${label}`);
      } else {
        let hint = '';
        if (status.suggestion) {
          hint = ` Hint: ${status.suggestion}`;
        }
        console.warn(`  ⚠️  ${label} — ${status.reason}${hint}`);
      }
    }

    console.log('');
  }

  /**
   * Infers a specific configuration or connectivity diagnosis from an upstream runtime error message.
   */
  public diagnoseRuntimeError(entry: ModelChainEntry, errorMessage: string): string | undefined {
    const lowerMessage = errorMessage.toLowerCase();
    const spec = PROVIDER_SPECS[entry.providerId];
    const envVarLabel = spec.envVars.join(' or ');

    // Match the first diagnostic rule whose keywords appear in the normalized error text.
    const matchedRule = DIAGNOSTIC_RULES.find((rule) => {
      return rule.keywords.some((keyword) => {
        return lowerMessage.includes(keyword);
      });
    });

    if (matchedRule) {
      return matchedRule.buildMessage(entry, envVarLabel, this.config, this.requestTimeoutMs);
    }

    return undefined;
  }

  /**
   * Formats and prints detailed model failure and diagnosis information to the server console.
   */
  public printServerErrorLog(info: ServerErrorLogInfo): void {
    const divider = '='.repeat(80);
    console.error(`\n${divider}`);
    console.error('[LlmService] ⚠️  MODEL BOUNCED BACK AN ERROR');
    console.error(`Timestamp:    ${info.timestamp}`);
    console.error(`Failed Model: ${info.failedModel}`);
    console.error(`Error:        ${info.error}`);

    if (info.diagnosis) {
      console.error(`Diagnosis:    ${info.diagnosis}`);
    }

    if (info.stack) {
      const stackLines = info.stack.split('\n');
      const topStackLines = stackLines.slice(0, 3);
      const formattedStack = topStackLines.join('\n              ');
      console.error(`Stack Trace:  ${formattedStack}`);
    }

    console.error(`Action Taken: Bouncing to next model -> ${info.nextModel}`);
    console.error(`${divider}\n`);
  }

  /**
   * Formats a display label for a `ModelConfigStatus` diagnostic line.
   */
  private formatStatusLabel(status: ModelConfigStatus): string {
    if (status.brandName) {
      return `[${status.brandName}] ${status.rawId}`;
    }
    if (status.rawId) {
      return status.rawId;
    }
    return '<empty>';
  }
}
