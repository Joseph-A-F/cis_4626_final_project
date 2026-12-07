/**
 * @file evaluation.ts
 * @description Client-side TypeScript contracts for server-defined evaluation personas and interaction logging.
 *
 * Purpose:
 * Mirrors the `/api/evaluation` REST payloads and chat `evaluationMeta` fields so the top-right
 * account selector, storage repositories, and SSE chat stream stay strongly typed.
 *
 * How it accomplishes this:
 * Defines interfaces for `EvaluationPersonaPreset`, `EvaluationSessionMetadata`, and
 * `EvaluationInteractionPayload` with documentation on every member.
 */

import { ResumeDocument } from './resume';

/**
 * Server-defined user persona preset returned by `GET /api/evaluation/personas`.
 */
export interface EvaluationPersonaPreset {
  /** Stable persona identifier used in selector state and evaluation logs. */
  id: string;
  /** Human-readable persona display name shown in the account selector. */
  label: string;
  /** Short tag label (e.g., `"Persona 1"`). */
  shortTag: string;
  /** Concise summary of what scenario and edge cases this persona tests. */
  summary: string;
  /** Target employer name for the persona's sample job application. */
  targetCompany: string;
  /** Target role title for the persona's sample job application. */
  targetRoleTitle: string;
  /** Target job posting text containing intentional skill or terminology gaps. */
  jobDescriptionText: string;
  /** Initial resume-review prompt automatically sent when switching to this persona. */
  initialReviewPrompt: string;
  /** Server-defined Master Resume preset for this persona. */
  masterResume: ResumeDocument;
}

/**
 * Metadata forwarded on `POST /api/chat/stream` so server JSON logs identify user vs. persona runs.
 */
export interface EvaluationSessionMetadata {
  /** Active profile mode (`user` or `persona`). */
  profileMode: 'user' | 'persona';
  /** Client session identifier grouping interactions and turns within a session. */
  sessionId?: string;
  /** Persona identifier when `profileMode === 'persona'`. */
  personaId?: string;
  /** Active job application identifier. */
  applicationId?: string;
  /** 1-based user turn number within the active chat session. */
  turnIndex?: number;
}

/**
 * Client UI interaction payload sent to `POST /api/evaluation/interaction`.
 */
export interface EvaluationInteractionPayload {
  /** Active profile mode (`user` or `persona`). */
  profileMode: 'user' | 'persona';
  /** Client session identifier grouping related interactions. */
  sessionId?: string;
  /** Persona identifier when in persona mode. */
  personaId?: string;
  /** Active job application ID if applicable. */
  applicationId?: string;
  /** Interaction action name (e.g., `persona_switched`, `suggestion_accepted`, `marked_applied`). */
  action: string;
  /** Optional target entity ID. */
  targetId?: string;
  /** Optional human-readable description. */
  detail?: string;
  /** Optional structured metadata object. */
  metadata?: Record<string, unknown>;
}
