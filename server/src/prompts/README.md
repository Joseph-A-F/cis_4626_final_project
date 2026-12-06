# Prompt Templates (`server/src/prompts/`)

All LLM prompt templates live in this directory so prompt engineering stays cleanly separated from application logic and can be documented in `spec/prompt-engineering.md`.

By design, every prompt template constant starts **blank (`''`)** so you have full ownership over prompt authoring.

## Files

- `chatPrompts.ts`
  - `GENERAL_CHAT_SYSTEM_PROMPT`: Used for general chat when no active resume workspace is attached.
  - `RESUME_REVIEW_SYSTEM_PROMPT`: Used in the split-pane Resume Review workspace. Supports:
    - `{{COMPANY}}`
    - `{{ROLE_TITLE}}`
    - `{{JOB_POSTING_TEXT}}`
    - `{{RESUME_SECTIONS}}`
    - `{{WORKSPACE_CONTEXT}}` (combined block of company, role, job posting, and configured sections/IDs)
- `resumeImportPrompts.ts`
  - `RESUME_PDF_IMPORT_SYSTEM_PROMPT`: System instructions for LLM-based PDF resume structuring.
  - `RESUME_PDF_IMPORT_USER_PROMPT`: User message template wrapping `{{FILE_NAME}}` and `{{EXTRACTED_TEXT}}`.
  - *(While both are blank, `ResumeImportService` uses its built-in deterministic heuristic parser.)*
- `PromptTemplateRenderer.ts`: Safe `{{PLACEHOLDER}}` renderer used by `ChatService` and `ResumeImportService`.
