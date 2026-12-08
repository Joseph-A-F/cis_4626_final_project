/**
 * @file StorageRepository.ts
 * @description Browser localStorage repositories for Master Resume and Job Application records.
 *
 * Purpose:
 * Implements zero-database persistence per `spec/system-architecture.md` using clean OOP
 * repository abstractions that remain injectable and testable in Node/Vitest environments.
 *
 * How it accomplishes this:
 * 1. Defines `StorageLike` and `InMemoryStorage` so tests run without browser globals.
 * 2. Wraps JSON serialization in a versioned `StorageRepository<T>` base class with safe recovery.
 * 3. Provides `MasterResumeStore` and `JobApplicationStore` with starter templates and lifecycle helpers.
 */

import {
  ApplicationStage,
  JobApplicationRecord,
  ResumeDocument,
} from '../../types/resume';
import { TokenUsageSummary } from '../../types/chat';
import { ResumePatchApplier } from '../resume/ResumePatchApplier';

/**
 * Minimal subset of Web Storage API required by `StorageRepository`.
 */
export interface StorageLike {
  /** Reads a serialized string by key, or `null` if absent. */
  getItem(key: string): string | null;
  /** Persists a serialized string under `key`. */
  setItem(key: string, value: string): void;
  /** Removes any stored entry for `key`. */
  removeItem(key: string): void;
  /** Optional number of entries stored (supported by `localStorage` and `InMemoryStorage`). */
  readonly length?: number;
  /** Optional key lookup by index (supported by `localStorage` and `InMemoryStorage`). */
  key?(index: number): string | null;
}

/**
 * Versioned envelope stored in `localStorage` to support safe schema evolution.
 */
interface VersionedPayload<T> {
  version: number;
  data: T;
}

/**
 * In-memory `StorageLike` fallback used in Node unit tests or restricted browser environments.
 */
export class InMemoryStorage implements StorageLike {
  private readonly store: Map<string, string> = new Map();

  /**
   * Reads a value from the internal map.
   */
  public getItem(key: string): string | null {
    const value = this.store.get(key);
    if (value !== undefined) {
      return value;
    }
    return null;
  }

  /**
   * Writes a value into the internal map.
   */
  public setItem(key: string, value: string): void {
    this.store.set(key, value);
  }

  /**
   * Deletes an entry from the internal map.
   */
  public removeItem(key: string): void {
    this.store.delete(key);
  }

  /**
   * Returns the number of keys currently stored in memory.
   */
  public get length(): number {
    return this.store.size;
  }

  /**
   * Returns the key name at `index`, or `null` if out of bounds.
   */
  public key(index: number): string | null {
    const keys = Array.from(this.store.keys());
    if (index < 0 || index >= keys.length) {
      return null;
    }
    return keys[index];
  }
}

/**
 * Resolves `window.localStorage` when available, falling back to an in-memory store in Node tests.
 */
export function resolveDefaultStorage(): StorageLike {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      const candidate = globalThis.localStorage;
      if (candidate) {
        return candidate;
      }
    }
  } catch {
    // Ignore restricted storage access and fall back to memory.
  }
  return new InMemoryStorage();
}

/**
 * Generic typed repository persisting JSON payloads under a namespaced `localStorage` key.
 */
export class StorageRepository<T> {
  private readonly storageKey: string;
  private readonly schemaVersion: number;
  private readonly storage: StorageLike;
  private readonly createDefault: () => T;

  /**
   * Creates a repository bound to a storage key, schema version, and default value factory.
   */
  constructor(
    storageKey: string,
    schemaVersion: number,
    createDefault: () => T,
    storage: StorageLike = resolveDefaultStorage()
  ) {
    this.storageKey = storageKey;
    this.schemaVersion = schemaVersion;
    this.createDefault = createDefault;
    this.storage = storage;
  }

  /**
   * Loads and validates the stored payload, returning a fresh default if missing or corrupted.
   */
  public load(): T {
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) {
        return this.createDefault();
      }

      const parsed = JSON.parse(raw) as Partial<VersionedPayload<T>>;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        parsed.version !== this.schemaVersion ||
        parsed.data === undefined
      ) {
        return this.createDefault();
      }

      return parsed.data;
    } catch {
      return this.createDefault();
    }
  }

  /**
   * Persists the provided data inside a versioned envelope.
   */
  public save(data: T): void {
    const envelope: VersionedPayload<T> = {
      version: this.schemaVersion,
      data,
    };
    const serialized = JSON.stringify(envelope);
    this.storage.setItem(this.storageKey, serialized);
  }

  /**
   * Removes the stored key from backing storage.
   */
  public clear(): void {
    this.storage.removeItem(this.storageKey);
  }
}

/**
 * Returns the current UTC timestamp as an ISO-8601 string without chained calls.
 */
function nowIso(): string {
  const currentDate = new Date();
  return currentDate.toISOString();
}

/**
 * Builds the default starter Master Resume with configurable standard sections.
 */
export function createDefaultMasterResume(): ResumeDocument {
  const now = nowIso();

  return {
    id: 'master-resume',
    title: 'Master Resume',
    contact: {
      fullName: 'Alex Morgan',
      email: 'alex.morgan@example.com',
      phone: '(555) 234-5678',
      location: 'Austin, TX',
      links: ['github.com/alexmorgan', 'linkedin.com/in/alexmorgan'],
    },
    sections: [
      {
        id: 'sec-summary',
        category: 'summary',
        heading: 'Professional Summary',
        layout: 'prose',
        visible: true,
        isCustom: false,
        items: [
          {
            id: 'item-summary-1',
            title: 'Summary',
            bullets: [
              {
                id: 'bul-summary-1',
                text:
                  'Full-stack software engineering student experienced in TypeScript, React, ' +
                  'Node.js, and REST API design with a focus on maintainable, well-tested web applications.',
                isGapPlaceholder: false,
              },
            ],
          },
        ],
      },
      {
        id: 'sec-experience',
        category: 'experience',
        heading: 'Experience',
        layout: 'entries',
        visible: true,
        isCustom: false,
        items: [
          {
            id: 'item-exp-1',
            title: 'Software Engineering Intern',
            subtitle: 'BrightPath Systems',
            dateRange: 'May 2025 – Aug 2025',
            bullets: [
              {
                id: 'bul-exp-1',
                text:
                  'Built responsive React dashboard views and Express REST endpoints, ' +
                  'reducing average API response latency by 28%.',
                isGapPlaceholder: false,
              },
              {
                id: 'bul-exp-2',
                text:
                  'Wrote automated Vitest integration suites covering authentication and data validation paths.',
                isGapPlaceholder: false,
              },
            ],
          },
        ],
      },
      {
        id: 'sec-projects',
        category: 'projects',
        heading: 'Projects',
        layout: 'entries',
        visible: true,
        isCustom: false,
        items: [
          {
            id: 'item-proj-1',
            title: 'AI Resume & Job Application Planner',
            subtitle: 'TypeScript · React · Node.js · LangChain',
            dateRange: '2026',
            bullets: [
              {
                id: 'bul-proj-1',
                text:
                  'Designed a multi-provider LLM failover pipeline with Server-Sent Events (SSE) ' +
                  'streaming and decoupled frontend/backend workspaces.',
                isGapPlaceholder: false,
              },
            ],
          },
        ],
      },
      {
        id: 'sec-skills',
        category: 'skills',
        heading: 'Technical Skills',
        layout: 'skill_groups',
        visible: true,
        isCustom: false,
        items: [
          {
            id: 'item-skills-1',
            title: 'Languages & Frameworks',
            bullets: [
              {
                id: 'bul-skills-1',
                text: 'TypeScript, JavaScript, Python, React, Node.js, Express',
                isGapPlaceholder: false,
              },
            ],
          },
          {
            id: 'item-skills-2',
            title: 'Tools & Testing',
            bullets: [
              {
                id: 'bul-skills-2',
                text: 'Git, Vitest, ESLint, REST APIs, SSE Streaming',
                isGapPlaceholder: false,
              },
            ],
          },
        ],
      },
      {
        id: 'sec-education',
        category: 'education',
        heading: 'Education',
        layout: 'entries',
        visible: true,
        isCustom: false,
        items: [
          {
            id: 'item-edu-1',
            title: 'B.S. in Computer Information Systems',
            subtitle: 'State University',
            dateRange: 'Expected May 2027',
            bullets: [
              {
                id: 'bul-edu-1',
                text: 'Relevant Coursework: Software Engineering, Web Application Architecture, Databases',
                isGapPlaceholder: false,
              },
            ],
          },
        ],
      },
    ],
    gaps: [],
    updatedAt: now,
  };
}

/**
 * Store managing persistence of the user's Master Resume in `localStorage`.
 */
export class MasterResumeStore {
  private static readonly STORAGE_KEY = 'cis4626.master_resume';
  private static readonly SCHEMA_VERSION = 1;
  private readonly repository: StorageRepository<ResumeDocument>;

  /**
   * Initializes the Master Resume store with optional custom storage backend, key, and default factory.
   */
  constructor(
    storage: StorageLike = resolveDefaultStorage(),
    storageKey: string = MasterResumeStore.STORAGE_KEY,
    createDefault: () => ResumeDocument = createDefaultMasterResume
  ) {
    this.repository = new StorageRepository<ResumeDocument>(
      storageKey,
      MasterResumeStore.SCHEMA_VERSION,
      createDefault,
      storage
    );
  }

  /**
   * Removes the stored Master Resume key from backing storage.
   */
  public clear(): void {
    this.repository.clear();
  }

  /**
   * Loads the Master Resume from storage, creating a starter template if none exists.
   */
  public load(): ResumeDocument {
    return this.repository.load();
  }

  /**
   * Persists an updated Master Resume snapshot with a refreshed `updatedAt` timestamp.
   */
  public save(resume: ResumeDocument): ResumeDocument {
    const updated: ResumeDocument = {
      ...resume,
      updatedAt: nowIso(),
    };
    this.repository.save(updated);
    return updated;
  }

  /**
   * Resets the Master Resume back to the default starter template.
   */
  public resetToDefault(): ResumeDocument {
    const starter = createDefaultMasterResume();
    this.repository.save(starter);
    return starter;
  }
}

/**
 * Computes a human-readable relative duration string from an `appliedAt` ISO timestamp.
 */
export function formatTimeSinceApplied(
  appliedAt: string | undefined,
  nowMs: number = Date.now()
): string {
  if (!appliedAt) {
    return 'Not applied yet';
  }

  const parsedMs = Date.parse(appliedAt);
  if (Number.isNaN(parsedMs)) {
    return 'Unknown date';
  }

  const diffMs = Math.max(0, nowMs - parsedMs);
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  if (diffHours < 1) {
    return 'Just now';
  }
  if (diffHours < 24) {
    if (diffHours === 1) {
      return '1 hour ago';
    }
    return `${diffHours} hours ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) {
    return '1 day ago';
  }
  return `${diffDays} days ago`;
}

/**
 * Store managing all drafted and submitted `JobApplicationRecord` items in `localStorage`.
 */
export class JobApplicationStore {
  private static readonly STORAGE_KEY = 'cis4626.job_applications';
  private static readonly SCHEMA_VERSION = 1;
  private readonly repository: StorageRepository<JobApplicationRecord[]>;
  private readonly patchApplier: ResumePatchApplier;

  /**
   * Initializes the Job Application store with optional storage, patch applier, and custom storage key.
   */
  constructor(
    storage: StorageLike = resolveDefaultStorage(),
    patchApplier: ResumePatchApplier = new ResumePatchApplier(),
    storageKey: string = JobApplicationStore.STORAGE_KEY
  ) {
    this.repository = new StorageRepository<JobApplicationRecord[]>(
      storageKey,
      JobApplicationStore.SCHEMA_VERSION,
      () => [],
      storage
    );
    this.patchApplier = patchApplier;
  }

  /**
   * Removes all stored job applications for this store key.
   */
  public clearAll(): void {
    this.repository.clear();
  }

  /**
   * Returns all tracked job applications sorted by most recently updated first.
   */
  public getAll(): JobApplicationRecord[] {
    const records = this.repository.load();
    return [...records].sort((a, b) => {
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }

  /**
   * Finds a single job application record by ID, or `null` if not found.
   */
  public getById(id: string): JobApplicationRecord | null {
    const records = this.repository.load();
    const match = records.find((record) => {
      return record.id === id;
    });
    if (match) {
      return match;
    }
    return null;
  }

  /**
   * Creates a new job application draft by cloning the user's Master Resume.
   */
  public createFromMaster(
    masterResume: ResumeDocument,
    params: {
      company?: string;
      roleTitle?: string;
      sourceLabel?: string;
      jobDescriptionText?: string;
    } = {}
  ): JobApplicationRecord {
    const now = nowIso();
    let company = 'Target Company';
    if (params.company && params.company.trim()) {
      company = params.company.trim();
    }

    let roleTitle = 'New Job Application';
    if (params.roleTitle && params.roleTitle.trim()) {
      roleTitle = params.roleTitle.trim();
    }

    let sourceLabel = 'Manual / Chat Upload';
    if (params.sourceLabel && params.sourceLabel.trim()) {
      sourceLabel = params.sourceLabel.trim();
    }

    let jobDescriptionText = '';
    if (params.jobDescriptionText) {
      jobDescriptionText = params.jobDescriptionText;
    }

    const tailoredResume = this.patchApplier.cloneFromMaster(
      masterResume,
      `${company} — ${roleTitle}`
    );

    const record: JobApplicationRecord = {
      id: this.patchApplier.createId('job'),
      company,
      roleTitle,
      sourceLabel,
      jobDescriptionText,
      missingSkillsSummary: [],
      tailoredResume,
      pendingSuggestions: [],
      chatHistory: [],
      stage: 'drafting',
      updatedAt: now,
    };

    const existing = this.repository.load();
    this.repository.save([record, ...existing]);
    return record;
  }

  /**
   * Inserts or updates a job application record and persists the collection.
   */
  public upsert(record: JobApplicationRecord): JobApplicationRecord {
    const updatedRecord: JobApplicationRecord = {
      ...record,
      updatedAt: nowIso(),
    };
    const records = this.repository.load();
    const exists = records.some((item) => {
      return item.id === updatedRecord.id;
    });

    let nextRecords: JobApplicationRecord[];
    if (exists) {
      nextRecords = records.map((item) => {
        if (item.id === updatedRecord.id) {
          return updatedRecord;
        }
        return item;
      });
    } else {
      nextRecords = [updatedRecord, ...records];
    }

    this.repository.save(nextRecords);
    return updatedRecord;
  }

  /**
   * Marks a job application as `'applied'`, setting `appliedAt` if not already recorded.
   */
  public markAsApplied(id: string): JobApplicationRecord | null {
    const record = this.getById(id);
    if (!record) {
      return null;
    }

    let appliedAt = record.appliedAt;
    if (!appliedAt) {
      appliedAt = nowIso();
    }

    return this.upsert({
      ...record,
      stage: 'applied',
      appliedAt,
    });
  }

  /**
   * Updates the pipeline stage for a tracked job application.
   */
  public updateStage(id: string, stage: ApplicationStage): JobApplicationRecord | null {
    const record = this.getById(id);
    if (!record) {
      return null;
    }

    let appliedAt = record.appliedAt;
    if (stage !== 'drafting' && !appliedAt) {
      appliedAt = nowIso();
    }

    return this.upsert({
      ...record,
      stage,
      appliedAt,
    });
  }

  /**
   * Deletes a job application record by ID.
   */
  public deleteById(id: string): void {
    const records = this.repository.load();
    const filtered = records.filter((item) => {
      return item.id !== id;
    });
    this.repository.save(filtered);
  }
}

/**
 * Store managing cumulative per-model token spend persisted in browser `localStorage`.
 */
export class TokenUsageStore {
  private static readonly STORAGE_KEY = 'cis4626.token_usage';
  private static readonly SCHEMA_VERSION = 1;
  private readonly repository: StorageRepository<TokenUsageSummary[]>;

  /**
   * Initializes the token usage store with an optional custom storage backend.
   */
  constructor(storage: StorageLike = resolveDefaultStorage()) {
    this.repository = new StorageRepository<TokenUsageSummary[]>(
      TokenUsageStore.STORAGE_KEY,
      TokenUsageStore.SCHEMA_VERSION,
      () => [],
      storage
    );
  }

  /**
   * Loads all persisted per-model token usage records.
   */
  public load(): TokenUsageSummary[] {
    return this.repository.load();
  }

  /**
   * Accumulates a single request's token usage into the matching `<providerId>:<model>` record.
   */
  public recordTurn(turnUsage: TokenUsageSummary): TokenUsageSummary[] {
    const current = this.repository.load();
    const key = `${turnUsage.providerId}:${turnUsage.model}`;
    let found = false;

    const updated = current.map((item) => {
      const itemKey = `${item.providerId}:${item.model}`;
      if (itemKey !== key) {
        return item;
      }

      found = true;
      let resolvedSource = item.source;
      if (turnUsage.source === 'provider_usage') {
        resolvedSource = 'provider_usage';
      }

      return {
        ...item,
        inputTokens: item.inputTokens + turnUsage.inputTokens,
        outputTokens: item.outputTokens + turnUsage.outputTokens,
        totalTokens: item.totalTokens + turnUsage.totalTokens,
        requestCount: item.requestCount + turnUsage.requestCount,
        source: resolvedSource,
        updatedAt: turnUsage.updatedAt,
      };
    });

    if (!found) {
      updated.push({ ...turnUsage });
    }

    this.repository.save(updated);
    return updated;
  }

  /**
   * Computes total tokens spent across all tracked models.
   */
  public getTotalTokens(): number {
    const records = this.repository.load();
    let total = 0;
    for (const record of records) {
      total += record.totalTokens;
    }
    return total;
  }

  /**
   * Clears all persisted per-model token usage records.
   */
  public clear(): void {
    this.repository.clear();
  }
}

/**
 * Resolves isolated `localStorage` keys for `'user'` vs. server-defined evaluation personas.
 */
export function buildProfileStorageKeys(profileId: string): {
  masterKey: string;
  jobsKey: string;
} {
  if (profileId === 'user' || !profileId.trim()) {
    return {
      masterKey: 'cis4626.master_resume',
      jobsKey: 'cis4626.job_applications',
    };
  }
  const safeId = profileId.trim();
  return {
    masterKey: `cis4626.persona.${safeId}.master_resume`,
    jobsKey: `cis4626.persona.${safeId}.job_applications`,
  };
}

/**
 * Persists which profile (`'user'` or persona ID) is currently selected in the top-right account selector.
 */
export class ActiveProfileStore {
  private static readonly STORAGE_KEY = 'cis4626.active_profile';
  private static readonly SCHEMA_VERSION = 1;
  private readonly repository: StorageRepository<{ activeProfileId: string }>;

  /**
   * Initializes the active profile store.
   */
  constructor(storage: StorageLike = resolveDefaultStorage()) {
    this.repository = new StorageRepository<{ activeProfileId: string }>(
      ActiveProfileStore.STORAGE_KEY,
      ActiveProfileStore.SCHEMA_VERSION,
      () => ({ activeProfileId: 'user' }),
      storage
    );
  }

  /**
   * Loads the currently active profile identifier (`'user'` by default).
   */
  public load(): string {
    const record = this.repository.load();
    if (record && typeof record.activeProfileId === 'string' && record.activeProfileId.trim()) {
      return record.activeProfileId.trim();
    }
    return 'user';
  }

  /**
   * Persists the selected profile identifier.
   */
  public save(profileId: string): string {
    let resolved = 'user';
    if (profileId && profileId.trim()) {
      resolved = profileId.trim();
    }
    this.repository.save({ activeProfileId: resolved });
    return resolved;
  }
}

const KNOWN_APP_STORAGE_KEYS = [
  'cis4626.master_resume',
  'cis4626.job_applications',
  'cis4626.token_usage',
  'cis4626.active_profile',
];

/**
 * Removes all `cis4626.*` session keys (user data, persona caches, and token counters) from `localStorage`.
 */
export function clearAllAppLocalStorage(
  storage: StorageLike = resolveDefaultStorage()
): number {
  const keysToRemove = new Set<string>(KNOWN_APP_STORAGE_KEYS);

  if (typeof storage.length === 'number' && typeof storage.key === 'function') {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith('cis4626.')) {
        keysToRemove.add(k);
      }
    }
  }

  let removedCount = 0;
  for (const keyName of keysToRemove) {
    if (storage.getItem(keyName) !== null) {
      removedCount += 1;
    }
    storage.removeItem(keyName);
  }

  return removedCount;
}
