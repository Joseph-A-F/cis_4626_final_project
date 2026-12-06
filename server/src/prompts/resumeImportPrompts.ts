/**
 * @file resumeImportPrompts.ts
 * @description Prompt templates for AI-assisted PDF resume parsing in `ResumeImportService`.
 *
 * Purpose:
 * Isolates the system and user prompts used when converting extracted resume PDF text into
 * structured JSON so parsing instructions stay aligned with `spec/03_prompt-engineering.md`
 * without editing service code.
 *
 * How it accomplishes this:
 * Exports `RESUME_PDF_IMPORT_SYSTEM_PROMPT` and `RESUME_PDF_IMPORT_USER_PROMPT`. When
 * `RESUME_PDF_IMPORT_USER_PROMPT` is empty, `ResumeImportService` sends the extracted PDF text
 * directly as the user message; when both are empty or no external model is configured, it uses
 * the local heuristic parser automatically.
 */

/**
 * System prompt instructing an upstream LLM how to convert raw resume PDF text into JSON.
 *
 * Expected JSON output shape:
 * `{"contact":{"fullName":"","email":"","phone":"","location":"","links":[]},`
 * `"sections":[{"heading":"","category":"summary|experience|projects|skills|education|certifications|custom",`
 * `"layout":"prose|entries|skill_groups","items":[{"title":"","subtitle":"","dateRange":"","bullets":[""]}]}]}`
 */
export const RESUME_PDF_IMPORT_SYSTEM_PROMPT = `- You are a resume-parsing extractor converting raw PDF text into JSON

\`\`{
  "contact": {
    "fullName": "",
    "email": "",
    "phone": "",
    "location": "",
    "links": []
  },
  "sections": [
    {
      "heading": "",
      "category": "summary|experience|projects|skills|education|certifications|custom",
      "layout": "prose|entries|skill_groups",
      "items": [
        {
          "title": "",
          "subtitle": "",
          "dateRange": "",
          "bullets": [""]
        }
      ]
    }
  ]
}\`\`

- Core Rules 
  - Copy dates, titles context info and all informatioon accurately from the text without inventing or rewriting. It should be the exact text 
  - Choose 
    - prose for summary paragraphs,
    - skill_groups for catagorized skills 
    - enteries for jobs, projects, education or certifications 
  - keep all sections found in the resume 
    - use custom for anything outside of standard 
  - output only standard json with no markdown prose or explaination.`;

/**
 * User prompt wrapping the uploaded PDF filename and extracted text.
 *
 * Available placeholders:
 * - `{{FILE_NAME}}`: Uploaded PDF filename.
 * - `{{EXTRACTED_TEXT}}`: Line-structured text extracted from the uploaded PDF.
 */
export const RESUME_PDF_IMPORT_USER_PROMPT = '';
