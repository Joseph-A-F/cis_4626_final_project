/**
 * @file resumeImportPrompts.ts
 * @description User-owned prompt templates for AI-assisted PDF resume parsing in `ResumeImportService`.
 *
 * Purpose:
 * Isolates the system and user prompts used when converting extracted resume PDF text into
 * structured JSON so you can customize parsing instructions without editing service code.
 *
 * How it accomplishes this:
 * Exports intentionally blank template constants (`RESUME_PDF_IMPORT_SYSTEM_PROMPT`,
 * `RESUME_PDF_IMPORT_USER_PROMPT`). When both are empty, `ResumeImportService` uses the local
 * heuristic parser automatically.
 */

/**
 * System prompt instructing an upstream LLM how to convert raw resume PDF text into JSON.
 *
 * Expected JSON output shape when authoring this prompt:
 * `{"contact":{"fullName":"","email":"","phone":"","location":"","links":[]},`
 * `"sections":[{"heading":"","category":"summary|experience|projects|skills|education|certifications|custom",`
 * `"layout":"prose|entries|skill_groups","items":[{"title":"","subtitle":"","dateRange":"","bullets":[""]}]}]}`
 */
export const RESUME_PDF_IMPORT_SYSTEM_PROMPT = '';

/**
 * User prompt wrapping the uploaded PDF filename and extracted text.
 *
 * Available placeholders:
 * - `{{FILE_NAME}}`: Uploaded PDF filename.
 * - `{{EXTRACTED_TEXT}}`: Line-structured text extracted from the uploaded PDF.
 */
export const RESUME_PDF_IMPORT_USER_PROMPT = '';
