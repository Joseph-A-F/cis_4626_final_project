/**
 * @file llmPriorityChain.ts
 * @description Ordered model-to-model failover priority chain for the server LLM service.
 *
 * Each entry uses `<provider>:<model>` format so failover operates on individual models
 * (including multiple models from the same provider) rather than whole providers.
 */

export const LLM_PRIORITY_CHAIN: string[] = [
  'gemini:gemini-2.5-flash',
  'gemini:gemini-3.8-flash',
  // 'gemini:gemini-2.0-flash',
  // 'openai:gpt-4o-mini',
  // 'openai:gpt-4o',
  // 'anthropic:claude-3-7-sonnet-latest',
  // 'ollama:llama3.3',
  'mock:mock-resume-agent-v1',
];
