/**
 * @file ReactComponentsUI.test.ts
 * @description Unit tests verifying React UI components for resume editing, tracking, token spend, and chat input.
 *
 * Purpose:
 * Satisfies `spec/05_evaluation.md` by ensuring core React UI components—not only backend services
 * and client utilities—are covered by automated unit tests.
 *
 * How it accomplishes this:
 * 1. Renders `ModelStatusPanel`, `ResumeSuggestionDiffCard`, `ApplicationTrackerTable`,
 *    `MasterResumeView`, and `ChatInput` via `renderToStaticMarkup`.
 * 2. Asserts key DOM output, diff markers, token spend badges, context state, and stage labels.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { ChatInput } from '../src/components/chat/ChatInput';
import { ChatMessageItem } from '../src/components/chat/ChatMessageItem';
import { ModelStatusPanel } from '../src/components/chat/ModelStatusPanel';
import { ProfileAccountSelector } from '../src/components/evaluation/ProfileAccountSelector';
import { MasterResumeView } from '../src/components/master/MasterResumeView';
import { ResumeReviewWorkspace } from '../src/components/resume/ResumeReviewWorkspace';
import { ResumeSuggestionDiffCard } from '../src/components/resume/ResumeSuggestionDiffCard';
import { ApplicationTrackerTable } from '../src/components/tracker/ApplicationTrackerTable';
import {
  JobApplicationStore,
  MasterResumeStore,
  InMemoryStorage,
} from '../src/services/storage/StorageRepository';
import { ResumeEditSuggestion } from '../src/types/resume';

describe('React UI Component Unit Tests', () => {
  it('renders ModelStatusPanel with LLM context snapshot and per-model token spend', () => {
    const html = renderToStaticMarkup(
      React.createElement(ModelStatusPanel, {
        models: [
          {
            rawId: 'gemini:gemini-2.5-flash',
            providerId: 'gemini',
            model: 'gemini-2.5-flash',
            brandName: 'Google Gemini',
            configured: true,
          },
          {
            rawId: 'anthropic:claude-3-7-sonnet-latest',
            providerId: 'anthropic',
            model: 'claude-3-7-sonnet-latest',
            brandName: 'Anthropic Claude',
            configured: false,
            issueCode: 'MISSING_API_KEY',
            reason: 'Missing ANTHROPIC_API_KEY environment variable.',
          },
        ],
        isLoading: false,
        error: null,
        onRefresh: () => {},
        tokenUsage: [
          {
            providerId: 'gemini',
            brandName: 'Google Gemini',
            model: 'gemini-2.5-flash',
            inputTokens: 400,
            outputTokens: 150,
            totalTokens: 550,
            requestCount: 2,
            source: 'provider_usage',
            updatedAt: '2026-12-06T00:00:00.000Z',
          },
        ],
        contextSnapshot: {
          promptMode: 'resume_review',
          company: 'Acme Cloud',
          roleTitle: 'Backend Engineer',
          sectionCount: 5,
          openGapCount: 1,
          jobPostingChars: 1200,
          messageCount: 4,
        },
        onResetTokenUsage: () => {},
      })
    );

    expect(html).toContain('Configured LLM Priority Chain (1/2 ready)');
    expect(html).toContain('LLM Context &amp; Token Spend (550 total tokens)');
    expect(html).toContain('Resume Review (Tool-Calling)');
    expect(html).toContain('Acme Cloud — Backend Engineer');
    expect(html).toContain('550 tok (400 in / 150 out · 2 req)');
    expect(html).toContain('MISSING_API_KEY');
  });

  it('renders ResumeSuggestionDiffCard with original-vs-proposed diff and Master sync option', () => {
    const suggestion: ResumeEditSuggestion = {
      id: 'sug-1',
      operation: 'fill_gap',
      targetSectionId: 'sec-skills',
      targetSectionHeading: 'Technical Skills',
      originalText: '[GAP: Docker] Have you used Docker?',
      proposedText: 'Docker & Docker Compose container orchestration',
      rationale: 'Addresses required containerization skill',
      status: 'pending',
      createdAt: '2026-12-06T00:00:00.000Z',
    };

    const html = renderToStaticMarkup(
      React.createElement(ResumeSuggestionDiffCard, {
        suggestion,
        canSaveToMaster: true,
        onAccept: () => {},
        onReject: () => {},
      })
    );

    expect(html).toContain('Fill Gap');
    expect(html).toContain('Technical Skills');
    expect(html).toContain('[GAP: Docker] Have you used Docker?');
    expect(html).toContain('Docker &amp; Docker Compose container orchestration');
    expect(html).toContain('Also save to Master Resume');
    expect(html).toContain('Edit &amp; Accept');
    expect(html).toContain('Accept ✓');
  });

  it('renders ApplicationTrackerTable with pending applications, stages, and gap/diff counts', () => {
    const storage = new InMemoryStorage();
    const master = new MasterResumeStore(storage).load();
    const jobStore = new JobApplicationStore(storage);
    const job = jobStore.createFromMaster(master, {
      company: 'Horizon AI',
      roleTitle: 'Full-Stack Intern',
    });
    const appliedJob = jobStore.markAsApplied(job.id);
    expect(appliedJob).not.toBeNull();
    const applicationsList = [];
    if (appliedJob) {
      applicationsList.push(appliedJob);
    }

    const html = renderToStaticMarkup(
      React.createElement(ApplicationTrackerTable, {
        applications: applicationsList,
        activeApplicationId: job.id,
        onOpenApplication: () => {},
        onCreateApplication: () => {},
        onMarkAsApplied: () => {},
        onChangeStage: () => {},
        onDeleteApplication: () => {},
      })
    );

    expect(html).toContain('Job Applications Tracker');
    expect(html).toContain('Horizon AI');
    expect(html).toContain('Full-Stack Intern');
    expect(html).toContain('1 submitted application(s)');
    expect(html).toContain('Open Review');
  });

  it('renders MasterResumeView and ChatInput character/token estimates', () => {
    const storage = new InMemoryStorage();
    const master = new MasterResumeStore(storage).load();

    const masterHtml = renderToStaticMarkup(
      React.createElement(MasterResumeView, {
        masterResume: master,
        onChangeMasterResume: () => {},
        onResetDefault: () => {},
        onStartJobApplication: () => {},
      })
    );

    expect(masterHtml).toContain('Master Resume Configuration');
    expect(masterHtml).toContain('Alex Morgan');
    expect(masterHtml).toContain('Upload Resume PDF');

    const inputHtml = renderToStaticMarkup(
      React.createElement(ChatInput, {
        onSendMessage: () => {},
        controlledText: 'Tailor my resume for Kubernetes.',
      })
    );

    expect(inputHtml).toContain('32 chars · ~8 est. tokens');
  });

  it('renders ProfileAccountSelector in user and active persona evaluation modes', () => {
    const storage = new InMemoryStorage();
    const master = new MasterResumeStore(storage).load();

    const personas = [
      {
        id: 'marathon-applier',
        label: 'Marathon Applier',
        shortTag: 'Persona 1',
        summary: 'Tests hobby and hackathon projects.',
        targetCompany: 'Veloce Labs',
        targetRoleTitle: 'Product Engineer',
        jobDescriptionText: 'React and Python',
        initialReviewPrompt: 'Analyze posting',
        masterResume: master,
      },
    ];

    const userHtml = renderToStaticMarkup(
      React.createElement(ProfileAccountSelector, {
        activeProfileId: 'user',
        personas,
        onSelectProfile: () => {},
      })
    );
    expect(userHtml).toContain('My Profile');
    expect(userHtml).toContain('Persona 1: Marathon Applier');
    expect(userHtml).not.toContain('Eval Mode');

    const personaHtml = renderToStaticMarkup(
      React.createElement(ProfileAccountSelector, {
        activeProfileId: 'marathon-applier',
        personas,
        onSelectProfile: () => {},
        onResetPersona: () => {},
      })
    );
    expect(personaHtml).toContain('Eval Mode');
    expect(personaHtml).toContain('Reset Preset');
  });

  it('renders topbar active model indicator, Undo button, Wipe Session Data button, and workspace', () => {
    const appHtml = renderToStaticMarkup(React.createElement(App));
    expect(appHtml).toContain('Model: Resolving...');
    expect(appHtml).toContain('Undo (0)');
    expect(appHtml).toContain('Wipe Session Data');

    const storage = new InMemoryStorage();
    const master = new MasterResumeStore(storage).load();
    const jobStore = new JobApplicationStore(storage);
    const job = jobStore.createFromMaster(master, {
      company: 'Acme',
      roleTitle: 'Engineer',
    });

    const workspaceHtml = renderToStaticMarkup(
      React.createElement(ResumeReviewWorkspace, {
        application: job,
        masterResume: master,
        allApplications: [job],
        onSelectApplication: () => {},
        onCreateNewApplication: () => {},
        onUpdateApplication: () => {},
        onUpdateMasterResume: () => {},
        onMarkAsApplied: () => {},
      })
    );
    expect(workspaceHtml).toContain('Acme');

    const emptyBubbleHtml = renderToStaticMarkup(
      React.createElement(ChatMessageItem, {
        message: {
          id: 'msg-empty',
          role: 'assistant',
          content: '',
          timestamp: '05:54 PM',
          isStreaming: false,
          provider: {
            id: 'gemini',
            brandName: 'Google Gemini',
            brandColor: '#1a73e8',
            model: 'gemini-3.5-flash-lite',
          },
        },
      })
    );
    expect(emptyBubbleHtml).toContain('No text response returned.');
  });
});
