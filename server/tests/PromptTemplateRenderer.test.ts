/**
 * @file PromptTemplateRenderer.test.ts
 * @description Unit tests for `server/src/prompts/` templates and `PromptTemplateRenderer`.
 *
 * Purpose:
 * Verifies that the prompt templates in `server/src/prompts/` match `spec/03_prompt-engineering.md`,
 * that `PromptTemplateRenderer` handles empty templates and `{{PLACEHOLDER}}` substitution cleanly,
 * and that `ResumeToolRegistry.buildResumeSystemPrompt()` renders general and workspace-scoped prompts.
 *
 * How it accomplishes this:
 * 1. Asserts the exported prompt constants match the templates transferred from `spec/03_prompt-engineering.md`.
 * 2. Tests `PromptTemplateRenderer.render()` with empty and populated templates.
 * 3. Verifies `ResumeToolRegistry.buildResumeSystemPrompt()` renders `GENERAL_CHAT_SYSTEM_PROMPT` and
 *    `RESUME_REVIEW_SYSTEM_PROMPT` with live workspace variables substituted.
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
  it('should define prompt templates transferred from spec/03_prompt-engineering.md', () => {
    expect(GENERAL_CHAT_SYSTEM_PROMPT).toContain(
      'You are a resume-tailoring assisstant helping the user adapt their Master Resume'
    );
    expect(GENERAL_CHAT_SYSTEM_PROMPT).toContain('At the moment no resume review is being done right now.');

    expect(RESUME_REVIEW_SYSTEM_PROMPT).toContain('{{COMPANY}}');
    expect(RESUME_REVIEW_SYSTEM_PROMPT).toContain('{{ROLE_TITLE}}');
    expect(RESUME_REVIEW_SYSTEM_PROMPT).toContain('{{JOB_POSTING_TEXT}}');
    expect(RESUME_REVIEW_SYSTEM_PROMPT).toContain('{{RESUME_SECTIONS}}');
    expect(RESUME_REVIEW_SYSTEM_PROMPT).toContain('emit_gap_summary');
    expect(RESUME_REVIEW_SYSTEM_PROMPT).toContain('insert_gap_placeholder');
    expect(RESUME_REVIEW_SYSTEM_PROMPT).toContain('propose_resume_edit');
    expect(RESUME_REVIEW_SYSTEM_PROMPT).toContain(
      'call insert_gap_placeholder for missing requirements and call propose_resume_edit only to align already-evidenced bullets.'
    );
    expect(RESUME_REVIEW_SYSTEM_PROMPT).toContain(
      'When the user answers a gap question: call propose_resume_edit (fill_gap with the existing gapId and bulletId if present, otherwise add_bullet/replace_bullet).'
    );

    expect(RESUME_PDF_IMPORT_SYSTEM_PROMPT).toContain(
      'You are a resume-parsing extractor converting raw PDF text into JSON'
    );
    expect(RESUME_PDF_IMPORT_SYSTEM_PROMPT).toContain('"fullName": ""');
    expect(RESUME_PDF_IMPORT_SYSTEM_PROMPT).toContain(
      '"category": "summary|experience|projects|skills|education|certifications|custom"'
    );
    expect(RESUME_PDF_IMPORT_SYSTEM_PROMPT).toContain('"layout": "prose|entries|skill_groups"');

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

  it('should render general and resume review system prompts from ResumeToolRegistry', () => {
    const registry = new ResumeToolRegistry();
    expect(registry.buildResumeSystemPrompt()).toBe(GENERAL_CHAT_SYSTEM_PROMPT);

    const reviewPrompt = registry.buildResumeSystemPrompt({
      masterResume: { sections: [] },
      tailoredResume: {
        sections: [
          {
            id: 'sec-exp',
            heading: 'Experience',
            category: 'experience',
            visible: true,
            items: [
              {
                id: 'item-1',
                title: 'Software Engineer',
                bullets: [{ id: 'bul-1', text: 'Built TypeScript APIs', isGapPlaceholder: false }],
              },
            ],
          },
        ],
      },
      company: 'Acme',
      roleTitle: 'SWE',
      jobPostingText: 'Looking for TypeScript experience.',
    });

    expect(reviewPrompt).toContain('Target Company: Acme');
    expect(reviewPrompt).toContain('Target Role: SWE');
    expect(reviewPrompt).toContain('Looking for TypeScript experience.');
    expect(reviewPrompt).toContain('Section [id="sec-exp"');
    expect(reviewPrompt).toContain('Bullet [id="bul-1"]: Built TypeScript APIs');
    expect(reviewPrompt).not.toContain('{{COMPANY}}');
    expect(reviewPrompt).not.toContain('{{ROLE_TITLE}}');
    expect(reviewPrompt).not.toContain('{{JOB_POSTING_TEXT}}');
    expect(reviewPrompt).not.toContain('{{RESUME_SECTIONS}}');
  });
});
