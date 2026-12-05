/**
 * @file chatPrompts.ts
 * @description User-owned prompt templates for general chat and split-pane resume review conversations.
 *
 * Purpose:
 * Centralizes all chatbot system prompt templates in `server/src/prompts/` so prompt engineering
 * can be authored and iterated independently of backend service and streaming code.
 *
 * How it accomplishes this:
 * Exports intentionally blank prompt template constants (`GENERAL_CHAT_SYSTEM_PROMPT`,
 * `RESUME_REVIEW_SYSTEM_PROMPT`) and documents supported `{{PLACEHOLDER}}` tokens rendered by
 * `PromptTemplateRenderer`.
 */

/**
 * System prompt used for standalone chat requests when no active resume workspace context is attached.
 *
 * Leave empty (`''`) to omit a system prompt, or author your custom assistant instructions here.
 */
export const GENERAL_CHAT_SYSTEM_PROMPT = '';

/**
 * System prompt used during split-pane Resume Review & Tailoring sessions.
 *
 * Available placeholders (replaced automatically by `PromptTemplateRenderer`):
 * - `{{COMPANY}}`: Target employer name from the active workspace.
 * - `{{ROLE_TITLE}}`: Target job title from the active workspace.
 * - `{{JOB_POSTING_TEXT}}`: Transcribed or pasted job posting text.
 * - `{{RESUME_SECTIONS}}`: Structured listing of the user's configured sections, items, bullets, and gaps.
 * - `{{WORKSPACE_CONTEXT}}`: Combined summary of company, role, job posting, and configured resume sections.
 *
 * Leave empty (`''`) until you author your prompt; when empty, no default system prompt is injected.
 */
export const RESUME_REVIEW_SYSTEM_PROMPT = '';
