/**
 * @file StorageRepository.test.ts
 * @description Unit tests for localStorage repositories (`MasterResumeStore`, `JobApplicationStore`) and time formatting.
 *
 * Purpose:
 * Validates zero-database persistence, schema recovery on corrupted JSON, cloning from Master Resume,
 * and application stage/timestamp tracking without requiring browser globals.
 *
 * How it accomplishes this:
 * 1. Injects `InMemoryStorage` into `MasterResumeStore` and `JobApplicationStore`.
 * 2. Exercises load/save/reset, corrupt storage fallback, job cloning, and `markAsApplied()`.
 * 3. Tests `formatTimeSinceApplied()` across minutes, hours, and days.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  ActiveProfileStore,
  InMemoryStorage,
  JobApplicationStore,
  MasterResumeStore,
  TokenUsageStore,
  buildProfileStorageKeys,
  clearAllAppLocalStorage,
  formatTimeSinceApplied,
} from '../src/services/storage/StorageRepository';

describe('StorageRepository & Stores', () => {
  let storage: InMemoryStorage;
  let masterStore: MasterResumeStore;
  let jobStore: JobApplicationStore;

  beforeEach(() => {
    storage = new InMemoryStorage();
    masterStore = new MasterResumeStore(storage);
    jobStore = new JobApplicationStore(storage);
  });

  it('should seed a default Master Resume and persist edits', () => {
    const initial = masterStore.load();
    expect(initial.sections.length).toBeGreaterThanOrEqual(5);
    expect(initial.contact.fullName).toBe('Alex Morgan');

    const updated = {
      ...initial,
      contact: {
        ...initial.contact,
        fullName: 'Jordan Taylor',
      },
    };
    masterStore.save(updated);

    const reloaded = masterStore.load();
    expect(reloaded.contact.fullName).toBe('Jordan Taylor');
  });

  it('should recover cleanly with default Master Resume if localStorage contains invalid JSON', () => {
    storage.setItem('cis4626.master_resume', '{corrupted-json');
    const recovered = masterStore.load();
    expect(recovered.id).toBe('master-resume');
    expect(recovered.sections.length).toBeGreaterThan(0);
  });

  it('should clone Master Resume into a new JobApplicationRecord and mark it applied', () => {
    const master = masterStore.load();
    const job = jobStore.createFromMaster(master, {
      company: 'Acme Cloud',
      roleTitle: 'Backend Engineer',
      sourceLabel: 'LinkedIn PDF',
    });

    expect(job.company).toBe('Acme Cloud');
    expect(job.stage).toBe('drafting');
    expect(job.appliedAt).toBeUndefined();
    expect(job.tailoredResume.sections).toHaveLength(master.sections.length);

    const applied = jobStore.markAsApplied(job.id);
    expect(applied).not.toBeNull();
    expect(applied?.stage).toBe('applied');
    expect(applied?.appliedAt).toBeDefined();

    const stored = jobStore.getById(job.id);
    expect(stored?.stage).toBe('applied');
  });

  it('should format elapsed time since application accurately', () => {
    const baseMs = Date.UTC(2026, 11, 4, 12, 0, 0);
    expect(formatTimeSinceApplied(undefined, baseMs)).toBe('Not applied yet');

    const thirtyMinsAgo = new Date(baseMs - 30 * 60 * 1000).toISOString();
    expect(formatTimeSinceApplied(thirtyMinsAgo, baseMs)).toBe('Just now');

    const fiveHoursAgo = new Date(baseMs - 5 * 60 * 60 * 1000).toISOString();
    expect(formatTimeSinceApplied(fiveHoursAgo, baseMs)).toBe('5 hours ago');

    const threeDaysAgo = new Date(baseMs - 3 * 24 * 60 * 60 * 1000).toISOString();
    expect(formatTimeSinceApplied(threeDaysAgo, baseMs)).toBe('3 days ago');
  });

  it('should persist and aggregate per-model token spend in TokenUsageStore', () => {
    const tokenStore = new TokenUsageStore(storage);
    expect(tokenStore.load()).toHaveLength(0);
    expect(tokenStore.getTotalTokens()).toBe(0);

    tokenStore.recordTurn({
      providerId: 'gemini',
      brandName: 'Google Gemini',
      model: 'gemini-2.5-flash',
      inputTokens: 120,
      outputTokens: 60,
      totalTokens: 180,
      requestCount: 1,
      source: 'provider_usage',
      updatedAt: '2026-12-06T00:00:00.000Z',
    });
    tokenStore.recordTurn({
      providerId: 'gemini',
      brandName: 'Google Gemini',
      model: 'gemini-2.5-flash',
      inputTokens: 30,
      outputTokens: 20,
      totalTokens: 50,
      requestCount: 1,
      source: 'provider_usage',
      updatedAt: '2026-12-06T00:01:00.000Z',
    });

    const records = tokenStore.load();
    expect(records).toHaveLength(1);
    expect(records[0].totalTokens).toBe(230);
    expect(records[0].requestCount).toBe(2);
    expect(tokenStore.getTotalTokens()).toBe(230);

    tokenStore.clear();
    expect(tokenStore.getTotalTokens()).toBe(0);
  });

  it('should isolate user profile data from evaluation persona storage keys', () => {
    const profileStore = new ActiveProfileStore(storage);
    expect(profileStore.load()).toBe('user');

    profileStore.save('marathon-applier');
    expect(profileStore.load()).toBe('marathon-applier');

    const userKeys = buildProfileStorageKeys('user');
    const personaKeys = buildProfileStorageKeys('marathon-applier');
    expect(userKeys.masterKey).toBe('cis4626.master_resume');
    expect(personaKeys.masterKey).toBe('cis4626.persona.marathon-applier.master_resume');

    const userMaster = new MasterResumeStore(storage, userKeys.masterKey);
    const savedUser = userMaster.load();
    userMaster.save({
      ...savedUser,
      contact: { ...savedUser.contact, fullName: 'Real User' },
    });

    const personaMaster = new MasterResumeStore(storage, personaKeys.masterKey);
    const savedPersona = personaMaster.load();
    personaMaster.save({
      ...savedPersona,
      contact: { ...savedPersona.contact, fullName: 'Jordan Reyes' },
    });

    expect(userMaster.load().contact.fullName).toBe('Real User');
    expect(personaMaster.load().contact.fullName).toBe('Jordan Reyes');

    storage.setItem('unrelated.key', 'keep-me');
    const removedCount = clearAllAppLocalStorage(storage);
    expect(removedCount).toBe(3);
    expect(storage.getItem('cis4626.master_resume')).toBeNull();
    expect(storage.getItem('cis4626.persona.marathon-applier.master_resume')).toBeNull();
    expect(storage.getItem('cis4626.active_profile')).toBeNull();
    expect(storage.getItem('unrelated.key')).toBe('keep-me');
  });
});
