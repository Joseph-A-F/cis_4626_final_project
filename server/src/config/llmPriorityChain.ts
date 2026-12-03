/**
 * @file llmPriorityChain.ts
 * @description Ordered model-to-model failover priority chain for the server LLM service.
 *
 * Purpose:
 * Serves as the single server-owned list defining the exact order in which AI models are
 * attempted before falling back to the local mock runtime.
 *
 * How it accomplishes this:
 * Exports `LLM_PRIORITY_CHAIN` as an array of `<provider>:<model>` strings consumed by
 * `LlmService` and `ProviderChainRegistry`, enabling model-by-model failover across providers.
 */

/**
 * Ordered priority chain of `<provider>:<model>` identifiers attempted during chat generation.
 */
export const LLM_PRIORITY_CHAIN: string[] = [
  'gemini:gemini-2.5-flash',
  'gemini:gemini-3.8-flash',
  'gemini:gemini-4-hydrogen',
  'gemini:gemini-4-neon',
  'gemini:gemini-4-argon',
  'gemini:gemini-4-carbon',
  'gemini:gemini-3.6-flash',
  'gemini:gemini-3.5-flash-lite',
  'gemini:gemini-3.1-flash-lite',
  'gemini:gemini-3.1-pro-preview',
  'gemini:gemini-2.5-flash-lite',
  // 'gemini:gemini-2.0-flash',
  // 'openai:gpt-4o-mini',
  // 'openai:gpt-4o',
  // 'anthropic:claude-3-7-sonnet-latest',
  // 'ollama:llama3.3',
  'mock:mock-resume-agent-v1',
];
