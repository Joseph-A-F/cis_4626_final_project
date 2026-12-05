/**
 * @file resume.ts
 * @description Domain TypeScript interfaces for configurable resumes, gap placeholders, AI suggestions, and job tracking.
 *
 * Purpose:
 * Establishes the canonical client-side data structures shared across the Master Resume editor,
 * split-pane Resume Review workspace, confirmable AI diff cards, localStorage repositories,
 * and backend chat context payloads.
 *
 * How it accomplishes this:
 * Defines strongly typed interfaces for user-configurable resume sections, provenance-tracked
 * bullets, missing-skill gap placeholders, pending AI edit suggestions, and application tracker records.
 */

import { ChatMessage } from './chat';

/**
 * Visual layout style used to render and print a resume section.
 */
export type ResumeSectionLayout = 'prose' | 'entries' | 'skill_groups';

/**
 * Semantic category hint for built-in resume sections, or `'custom'` for user-created sections.
 */
export type ResumeSectionCategory =
  | 'summary'
  | 'experience'
  | 'projects'
  | 'skills'
  | 'education'
  | 'certifications'
  | 'custom';

/**
 * Individual bullet point or prose block inside a resume item, tracking provenance from Master Resume.
 */
export interface ResumeBullet {
  /** Unique identifier for this bullet within the document. */
  id: string;
  /** Visible text content of the bullet or prose block. */
  text: string;
  /** True when this bullet is an unfilled gap marker waiting for user input. */
  isGapPlaceholder: boolean;
  /** Optional identifier linking back to a `GapPlaceholder` entry. */
  gapId?: string;
  /** Original section ID in the Master Resume when cloned. */
  sourceMasterSectionId?: string;
  /** Original item ID in the Master Resume when cloned. */
  sourceMasterItemId?: string;
  /** Original bullet ID in the Master Resume when cloned. */
  sourceMasterBulletId?: string;
}

/**
 * Single structured entry inside a resume section (e.g., job role, project, degree, or skill group).
 */
export interface ResumeItem {
  /** Unique identifier for this entry. */
  id: string;
  /** Primary title (e.g., role title, project name, degree, or skill group label). */
  title: string;
  /** Optional secondary line (e.g., company name, university, or tech stack). */
  subtitle?: string;
  /** Optional date range string (e.g., `"May 2024 – Present"`). */
  dateRange?: string;
  /** Ordered list of bullets or prose lines belonging to this entry. */
  bullets: ResumeBullet[];
}

/**
 * User-configurable resume section supporting custom headings, ordering, layout, and per-job visibility.
 */
export interface ResumeSection {
  /** Unique identifier for this section. */
  id: string;
  /** Semantic category hint used by templates and AI prompts. */
  category: ResumeSectionCategory;
  /** Display heading shown in the resume and print output. */
  heading: string;
  /** Visual rendering mode (`prose`, `entries`, or `skill_groups`). */
  layout: ResumeSectionLayout;
  /** Whether this section is visible in the current resume view and PDF print output. */
  visible: boolean;
  /** True when added by the user beyond the starter template. */
  isCustom: boolean;
  /** Ordered list of items inside this section. */
  items: ResumeItem[];
}

/**
 * Missing skill or experience requirement flagged against a job posting.
 */
export interface GapPlaceholder {
  /** Unique gap identifier. */
  id: string;
  /** Target section ID where the gap slot was inserted. */
  sectionId: string;
  /** Missing skill, tool, or qualification name from the job posting. */
  requiredSkill: string;
  /** Follow-up question posed to the user so they can supply relevant experience. */
  promptQuestion: string;
  /** Current lifecycle status of the gap. */
  status: 'open' | 'answered' | 'dismissed';
}

/**
 * Contact header information printed at the top of a resume document.
 */
export interface ResumeContact {
  /** Candidate full name. */
  fullName: string;
  /** Primary contact email address. */
  email: string;
  /** Optional phone number. */
  phone?: string;
  /** Optional city/state or remote indicator. */
  location?: string;
  /** Portfolio, GitHub, or LinkedIn URLs. */
  links: string[];
}

/**
 * Complete structured resume document used for both Master Resume and per-job tailored copies.
 */
export interface ResumeDocument {
  /** Unique document identifier. */
  id: string;
  /** Human-readable document label (e.g., `"Master Resume"` or `"Acme Corp — SWE"`). */
  title: string;
  /** Candidate contact header details. */
  contact: ResumeContact;
  /** Ordered array of user-configurable resume sections. */
  sections: ResumeSection[];
  /** Gap placeholders tracked for this document. */
  gaps: GapPlaceholder[];
  /** ISO-8601 timestamp of the last edit. */
  updatedAt: string;
}

/**
 * Supported edit operation kinds that an AI suggestion can propose.
 */
export type ResumeSuggestionOperation =
  | 'replace_bullet'
  | 'add_bullet'
  | 'fill_gap'
  | 'insert_gap'
  | 'update_summary'
  | 'add_section';

/**
 * Confirmable AI-proposed modification targeting a specific section, item, or bullet.
 */
export interface ResumeEditSuggestion {
  /** Unique suggestion identifier. */
  id: string;
  /** Type of document mutation proposed by the AI. */
  operation: ResumeSuggestionOperation;
  /** Identifier of the target section in the tailored resume. */
  targetSectionId: string;
  /** Human-readable heading for the target section (useful when adding a new section). */
  targetSectionHeading?: string;
  /** Optional target item ID within the section. */
  targetItemId?: string;
  /** Optional target bullet ID within the item. */
  targetBulletId?: string;
  /** Optional linked gap placeholder ID being addressed. */
  targetGapId?: string;
  /** Existing text before the proposed edit (empty for additions). */
  originalText: string;
  /** AI-proposed replacement or new text awaiting user confirmation. */
  proposedText: string;
  /** Concise explanation of why the edit helps match the job posting. */
  rationale: string;
  /** Confirmation state controlled by the user. */
  status: 'pending' | 'accepted' | 'rejected';
  /** ISO-8601 timestamp when the suggestion was generated. */
  createdAt: string;
}

/**
 * Structured gap-analysis summary emitted by the backend when transcribing a job posting.
 */
export interface GapReportSummary {
  /** Extracted company name, if detected from the posting. */
  company?: string;
  /** Extracted role title, if detected from the posting. */
  roleTitle?: string;
  /** Short list of required skills or qualifications missing from the Master Resume. */
  missingSkills: string[];
  /** Gap placeholders generated for the left-hand resume pane. */
  gaps: GapPlaceholder[];
  /** Optional plain-text transcription extracted from an uploaded PDF or screenshot. */
  transcribedJobText?: string;
}

/**
 * Application pipeline stage tracked in the Applications Tracker table.
 */
export type ApplicationStage =
  | 'drafting'
  | 'applied'
  | 'screening'
  | 'interview'
  | 'offer'
  | 'rejected';

/**
 * Persisted workspace record combining a job posting, tailored resume, AI suggestions, and chat history.
 */
export interface JobApplicationRecord {
  /** Unique job application identifier. */
  id: string;
  /** Employer or company name. */
  company: string;
  /** Target job title. */
  roleTitle: string;
  /** Label describing how the posting was added (e.g., `"LinkedIn PDF"` or `"Manual Entry"`). */
  sourceLabel: string;
  /** Transcribed or pasted job description text. */
  jobDescriptionText: string;
  /** Summary bullets describing missing skills vs. the Master Resume. */
  missingSkillsSummary: string[];
  /** Tailored resume document cloned from Master Resume and iterated by user + AI. */
  tailoredResume: ResumeDocument;
  /** Queue of AI-proposed edits awaiting user confirmation or already resolved. */
  pendingSuggestions: ResumeEditSuggestion[];
  /** Per-job chat history persisted alongside the application. */
  chatHistory: ChatMessage[];
  /** Current stage in the job application lifecycle. */
  stage: ApplicationStage;
  /** ISO-8601 timestamp recorded when the user checks off the job as applied. */
  appliedAt?: string;
  /** ISO-8601 timestamp of the latest modification. */
  updatedAt: string;
}

/**
 * Snapshot sent to the backend chat stream so AI tool calls reference live section and bullet IDs.
 */
export interface ResumeContextPayload {
  /** Snapshot of the user's current Master Resume. */
  masterResume: ResumeDocument;
  /** Snapshot of the active tailored resume on the left pane. */
  tailoredResume: ResumeDocument;
  /** Current job description text if already transcribed or pasted. */
  jobPostingText: string;
  /** Active company name. */
  company: string;
  /** Active target role title. */
  roleTitle: string;
}
