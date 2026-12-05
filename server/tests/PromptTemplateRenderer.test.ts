/**
 * @file PromptTemplateRenderer.test.ts
 * @description Unit tests for `server/src/prompts/` templates and `PromptTemplateRenderer`.
 *
 * Purpose:
 * Verifies that all prompt templates in `server/src/prompts/` remain blank by default for
 * user ownership, that `ChatService` omits empty system prompts, and that `PromptTemplateRenderer`
 * substitutes `{{PLACEHOLDER}}` tokens cleanly.
 *
 * How it accomplishes this:
 * 1. Asserts all exported prompt constants in `server/src/prompts/` are empty strings.
 * 2. Tests `PromptTemplateRenderer.render()` with empty and populated templates.
 * 3. Verifies `ResumeToolRegistry.buildResumeSystemPrompt()` returns `''` while templates are blank.
 */

import { describe, it, expect } from 'vitest';
import {
  GENERAL_CHAT_SYSTEM_PROMPT,
  PromptTemplateRenderer,
  RESUME_PDF_IMPORT_SYSTEM_PROMPT,
  RESUME_PDF_IMPORT_USER_PROMPT,
  RESUME_REVIEW_SYSTEM_PROMPT,
} from '../src/prompts/index.js';
import { ResumeToolRegistry } from '../src/services/llm/ResumeToolRegistry.js';

describe('Prompt Templates & PromptTemplateRenderer Tests', () => {
  it('should leave all user-owned prompt templates blank by default', () => {
    expect(GENERAL_CHAT_SYSTEM_PROMPT).toBe('');
    expect(RESUME_REVIEW_SYSTEM_PROMPT).toBe('');
    expect(RESUME_PDF_IMPORT_SYSTEM_PROMPT).toBe('');
    expect(RESUME_PDF_IMPORT_USER_PROMPT).toBe('');
  });

  it('should return empty string for blank templates and substitute placeholders when populated', () => {
    const renderer = new PromptTemplateRenderer();

    expect(renderer.render('')).toBe('');
    expect(renderer.render('   \n  ', { COMPANY: 'Acme' })).toBe('');

    const rendered = renderer.render(
      'Role: {{ROLE_TITLE}} at {{COMPANY}}.\nSections:\n{{RESUME_SECTIONS}}',
      {
        COMPANY: 'Acme Corp',
        ROLE_TITLE: 'Software Engineer',
        RESUME_SECTIONS: '- Experience',
      }
    );

    expect(rendered).toBe('Role: Software Engineer at Acme Corp.\nSections:\n- Experience');
  });

  it('should return empty system prompt from ResumeToolRegistry when template is blank', () => {
    const registry = new ResumeToolRegistry();
    expect(registry.buildResumeSystemPrompt()).toBe('');
    expect(
      registry.buildResumeSystemPrompt({
        masterResume: { sections: [] },
        tailoredResume: { sections: [] },
        company: 'Acme',
        roleTitle: 'SWE',
      })
    ).toBe('');
  });
});
