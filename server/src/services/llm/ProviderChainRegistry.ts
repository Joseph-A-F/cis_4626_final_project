/**
 * @file ProviderChainRegistry.ts
 * @description Registry, parser, and credential validator for `<provider>:<model>` failover chains.
 *
 * Purpose:
 * Isolates provider metadata, alias normalization, priority-chain parsing, and environment
 * credential validation from runtime LLM streaming and error logging.
 *
 * How it accomplishes this:
 * 1. Maintains `PROVIDER_SPECS` and `PROVIDER_ALIASES` lookup tables for supported backends.
 * 2. Parses raw `<provider>:<model>` strings into normalized `ModelChainEntry` items, appending
 *    the local mock fallback if no mock entry is already present.
 * 3. Inspects `ConfigService` credentials and URLs to produce structured `ModelConfigStatus` diagnostics.
 */

import { ConfigService } from '../../core/ConfigService.js';
import {
  CanonicalProviderId,
  ChainBuildItem,
  ModelChainEntry,
  ModelConfigIssueCode,
  ModelConfigStatus,
  ProviderSpec,
} from '../../types/llm.js';

/**
 * Default model identifier assigned to the local mock fallback provider.
 */
export const DEFAULT_MOCK_MODEL = 'mock-resume-agent-v1';

/**
 * Branding, credential environment variable names, and endpoint kinds per canonical provider.
 */
export const PROVIDER_SPECS: Record<CanonicalProviderId, ProviderSpec> = {
  gemini: {
    brandName: 'Google Gemini',
    brandColor: '#1a73e8',
    envVars: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
    kind: 'api_key',
  },
  openai: {
    brandName: 'OpenAI',
    brandColor: '#10a37f',
    envVars: ['OPENAI_API_KEY'],
    kind: 'api_key',
  },
  anthropic: {
    brandName: 'Anthropic Claude',
    brandColor: '#d97757',
    envVars: ['ANTHROPIC_API_KEY'],
    kind: 'api_key',
  },
  ollama: {
    brandName: 'Ollama (Local)',
    brandColor: '#475569',
    envVars: ['OLLAMA_BASE_URL'],
    kind: 'url',
    exampleEnvValue: 'http://localhost:11434',
  },
  mock: {
    brandName: 'Local Mock Provider',
    brandColor: '#4f46e5',
    envVars: [],
    kind: 'local_mock',
  },
};

/**
 * Maps common provider prefixes and aliases to their canonical identifier.
 */
const PROVIDER_ALIASES: Record<string, CanonicalProviderId> = {
  gemini: 'gemini',
  google: 'gemini',
  'google-genai': 'gemini',
  openai: 'openai',
  anthropic: 'anthropic',
  claude: 'anthropic',
  ollama: 'ollama',
  mock: 'mock',
  local: 'mock',
};

/**
 * Known unreplaced template strings rejected during credential validation.
 */
const PLACEHOLDER_EXACT_VALUES = new Set([
  'changeme',
  'change_me',
  'change-me',
  'replace_me',
  'replace-me',
  'placeholder',
  'todo',
  'none',
  'null',
  'undefined',
  'api_key',
  'apikey',
]);

/**
 * Parses and validates `<provider>:<model>` priority chains against runtime `ConfigService` values.
 */
export class ProviderChainRegistry {
  private readonly config: ConfigService;

  /**
   * Initializes the registry with the server configuration used for credential lookups.
   */
  constructor(config: ConfigService) {
    this.config = config;
  }

  /**
   * Parses an ordered list of `<provider>:<model>` strings and guarantees a trailing mock fallback.
   */
  public buildModelEntries(rawIds: string[]): {
    entries: ModelChainEntry[];
    chainItems: ChainBuildItem[];
  } {
    const entries: ModelChainEntry[] = [];
    const chainItems: ChainBuildItem[] = [];

    // Parse each configured entry while keeping invalid entries in `chainItems` for diagnostics.
    for (const rawId of rawIds) {
      const parsed = this.parseModelEntry(rawId);
      chainItems.push(parsed);
      if (parsed.kind === 'valid') {
        entries.push(parsed.entry);
      }
    }

    const hasMockEntry = entries.some((entry) => {
      return entry.providerId === 'mock';
    });

    // Always append the local mock fallback so the chain has a guaranteed final responder.
    if (!hasMockEntry) {
      const fallback = this.parseModelEntry(`mock:${DEFAULT_MOCK_MODEL}`);
      if (fallback.kind === 'valid') {
        entries.push(fallback.entry);
        chainItems.push(fallback);
      }
    }

    return { entries, chainItems };
  }

  /**
   * Evaluates configuration readiness for every parsed and unparsed item in the chain.
   */
  public getModelConfigStatuses(chainItems: ChainBuildItem[]): ModelConfigStatus[] {
    return chainItems.map((item) => {
      if (item.kind === 'invalid') {
        return { ...item.status };
      }
      return this.getEntryConfigStatus(item.entry);
    });
  }

  /**
   * Validates runtime credentials or endpoint URLs for a single normalized chain entry.
   */
  public getEntryConfigStatus(entry: ModelChainEntry): ModelConfigStatus {
    const spec = PROVIDER_SPECS[entry.providerId];
    const baseStatus = {
      rawId: entry.rawId,
      providerId: entry.providerId,
      model: entry.model,
      brandName: entry.brandName,
      envVars: spec.envVars,
    };

    if (spec.kind === 'local_mock') {
      return { ...baseStatus, configured: true };
    }

    const rawValue = this.getCredentialValue(entry.providerId);
    let trimmed = '';
    if (rawValue) {
      trimmed = rawValue.trim();
    }

    const primaryEnvVar = spec.envVars[0];
    const envVarLabel = spec.envVars.join(' or ');

    if (spec.kind === 'url') {
      return this.validateUrlCredential(entry, spec, baseStatus, trimmed, primaryEnvVar, envVarLabel);
    }

    return this.validateApiKeyCredential(entry, baseStatus, trimmed, primaryEnvVar, envVarLabel);
  }

  /**
   * Validates URL-based provider settings such as Ollama's `OLLAMA_BASE_URL`.
   */
  private validateUrlCredential(
    entry: ModelChainEntry,
    spec: ProviderSpec,
    baseStatus: Omit<ModelConfigStatus, 'configured'>,
    trimmed: string,
    primaryEnvVar: string,
    envVarLabel: string
  ): ModelConfigStatus {
    if (!trimmed) {
      return {
        ...baseStatus,
        configured: false,
        issueCode: 'MISSING_BASE_URL',
        reason: `Missing ${envVarLabel} environment variable.`,
        suggestion:
          `Set ${primaryEnvVar} (e.g. ${spec.exampleEnvValue}) in your .env file to enable ` +
          `${entry.brandName} (${entry.model}).`,
      };
    }

    const hasInvalidUrl =
      ProviderChainRegistry.isPlaceholderValue(trimmed) ||
      !ProviderChainRegistry.isValidHttpUrl(trimmed);

    if (hasInvalidUrl) {
      return {
        ...baseStatus,
        configured: false,
        issueCode: 'INVALID_BASE_URL',
        reason: `${primaryEnvVar} ("${trimmed}") is not a valid http:// or https:// URL.`,
        suggestion: `Set ${primaryEnvVar} to a valid URL such as ${spec.exampleEnvValue}.`,
      };
    }

    return { ...baseStatus, configured: true };
  }

  /**
   * Validates API-key-based provider credentials for presence, placeholders, and whitespace.
   */
  private validateApiKeyCredential(
    entry: ModelChainEntry,
    baseStatus: Omit<ModelConfigStatus, 'configured'>,
    trimmed: string,
    primaryEnvVar: string,
    envVarLabel: string
  ): ModelConfigStatus {
    if (!trimmed) {
      return {
        ...baseStatus,
        configured: false,
        issueCode: 'MISSING_API_KEY',
        reason: `Missing ${envVarLabel} environment variable.`,
        suggestion:
          `Set ${primaryEnvVar} in your .env file to enable ` +
          `${entry.brandName} (${entry.model}).`,
      };
    }

    if (ProviderChainRegistry.isPlaceholderValue(trimmed)) {
      return {
        ...baseStatus,
        configured: false,
        issueCode: 'PLACEHOLDER_VALUE',
        reason: `${primaryEnvVar} is set to a placeholder value ("${trimmed}").`,
        suggestion: `Replace ${primaryEnvVar} in your .env file with a valid ${entry.brandName} API key.`,
      };
    }

    if (/\s/.test(trimmed)) {
      return {
        ...baseStatus,
        configured: false,
        issueCode: 'MALFORMED_API_KEY',
        reason: `${primaryEnvVar} contains whitespace, which is invalid for an API key.`,
        suggestion: `Remove spaces or line breaks from ${primaryEnvVar} in your .env file.`,
      };
    }

    return { ...baseStatus, configured: true };
  }

  /**
   * Parses and validates a single `<provider>:<model>` string from the priority chain.
   */
  private parseModelEntry(rawId: string): ChainBuildItem {
    const trimmed = rawId.trim();
    if (!trimmed) {
      return this.buildInvalidParseItem(
        rawId,
        'INVALID_FORMAT',
        'Empty model ID entry in priority chain.',
        'Provide a "<provider>:<model>" entry or remove the blank item.'
      );
    }

    const colonIdx = trimmed.indexOf(':');
    let rawPrefixSection = trimmed;
    let explicitModel = '';

    // Split `<provider>:<model>` cleanly on the first colon when present.
    if (colonIdx >= 0) {
      rawPrefixSection = trimmed.slice(0, colonIdx);
      const rawModelSection = trimmed.slice(colonIdx + 1);
      explicitModel = rawModelSection.trim();
    }

    const lowercasePrefix = rawPrefixSection.toLowerCase();
    const rawPrefix = lowercasePrefix.trim();

    if (!rawPrefix) {
      return this.buildInvalidParseItem(
        trimmed,
        'INVALID_FORMAT',
        `Missing provider prefix in "${rawId}".`,
        'Use "<provider>:<model>" format (supported providers: gemini, openai, anthropic, ollama, mock).'
      );
    }

    const canonicalId = PROVIDER_ALIASES[rawPrefix];
    if (!canonicalId) {
      return this.buildInvalidParseItem(
        trimmed,
        'UNKNOWN_PROVIDER',
        `Unknown provider "${rawPrefix}" in model ID "${rawId}".`,
        'Supported providers: gemini (google, google-genai), openai, anthropic (claude), ollama, mock (local).'
      );
    }

    const spec = PROVIDER_SPECS[canonicalId];
    let model = explicitModel;
    if (canonicalId === 'mock' && !model) {
      model = DEFAULT_MOCK_MODEL;
    }

    if (!model) {
      return this.buildInvalidParseItem(
        trimmed,
        'MISSING_MODEL_NAME',
        `Missing model name in "${rawId}". Expected "<provider>:<model>" format.`,
        `Specify a model name, e.g. "${canonicalId}:<model-name>".`,
        canonicalId,
        spec.brandName
      );
    }

    if (/\s/.test(model)) {
      return this.buildInvalidParseItem(
        trimmed,
        'INVALID_MODEL_NAME',
        `Invalid model name "${model}" in "${rawId}": model identifiers must not contain whitespace.`,
        `Remove stray whitespace from "${rawId}" in the priority chain.`,
        canonicalId,
        spec.brandName,
        model
      );
    }

    return {
      kind: 'valid',
      entry: {
        rawId: trimmed,
        providerId: canonicalId,
        model,
        brandName: spec.brandName,
        brandColor: spec.brandColor,
      },
    };
  }

  /**
   * Logs a parse warning and constructs a standardized invalid `ChainBuildItem`.
   */
  private buildInvalidParseItem(
    rawId: string,
    issueCode: ModelConfigIssueCode,
    reason: string,
    suggestion: string,
    providerId?: CanonicalProviderId,
    brandName?: string,
    model?: string
  ): ChainBuildItem {
    console.warn(`[LlmService] ${reason} ${suggestion}`);
    return {
      kind: 'invalid',
      status: {
        rawId,
        providerId,
        model,
        brandName,
        configured: false,
        issueCode,
        reason,
        suggestion,
      },
    };
  }

  /**
   * Retrieves the configured API key or base URL for a given canonical provider ID.
   */
  private getCredentialValue(providerId: CanonicalProviderId): string | undefined {
    switch (providerId) {
      case 'gemini':
        return this.config.geminiApiKey;
      case 'openai':
        return this.config.openaiApiKey;
      case 'anthropic':
        return this.config.anthropicApiKey;
      case 'ollama':
        return this.config.ollamaBaseUrl;
      case 'mock':
        return undefined;
    }
  }

  /**
   * Checks whether an environment value looks like an unreplaced template placeholder.
   */
  private static isPlaceholderValue(value: string): boolean {
    const trimmed = value.trim();
    const normalized = trimmed.toLowerCase();

    if (PLACEHOLDER_EXACT_VALUES.has(normalized)) {
      return true;
    }
    if (normalized.startsWith('your_') || normalized.startsWith('your-')) {
      return true;
    }
    if (normalized.startsWith('<') && normalized.endsWith('>')) {
      return true;
    }
    return /^([a-z0-9*._-])\1{3,}$/i.test(normalized);
  }

  /**
   * Validates that a string is a syntactically valid `http://` or `https://` URL with a hostname.
   */
  private static isValidHttpUrl(value: string): boolean {
    try {
      const parsed = new URL(value);
      const isHttpProtocol = parsed.protocol === 'http:' || parsed.protocol === 'https:';
      return isHttpProtocol && Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }
}
