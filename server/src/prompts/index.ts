/**
 * @file index.ts
 * @description Barrel exports for all prompt templates and the `PromptTemplateRenderer`.
 *
 * Purpose:
 * Provides a single entry point for importing prompt templates and rendering utilities from `server/src/prompts/`.
 *
 * How it accomplishes this:
 * Re-exports `GENERAL_CHAT_SYSTEM_PROMPT`, `RESUME_REVIEW_SYSTEM_PROMPT`,
 * `RESUME_PDF_IMPORT_SYSTEM_PROMPT`, `RESUME_PDF_IMPORT_USER_PROMPT`, and `PromptTemplateRenderer`.
 */

export {
  GENERAL_CHAT_SYSTEM_PROMPT,
  RESUME_REVIEW_SYSTEM_PROMPT,
} from './chatPrompts.js';
export {
  RESUME_PDF_IMPORT_SYSTEM_PROMPT,
  RESUME_PDF_IMPORT_USER_PROMPT,
} from './resumeImportPrompts.js';
export { PromptTemplateRenderer } from './PromptTemplateRenderer.js';
export type { PromptVariables } from './PromptTemplateRenderer.js';
