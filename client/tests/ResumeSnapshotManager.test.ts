/**
 * @file ResumeSnapshotManager.test.ts
 * @description Unit tests for pre-AI-edit resume snapshotting and `Ctrl+Z` / `Cmd+Z` keyboard guards.
 *
 * Purpose:
 * Verifies the hallucination-mitigation snapshotting mechanism from `spec/07_ethics.md` so
 * accepted AI edits can be walked back cleanly without mutating prior snapshots or hijacking text inputs.
 *
 * How it accomplishes this:
 * 1. Captures snapshots before simulated AI edits and verifies deep-clone isolation.
 * 2. Tests multi-step `pushSnapshot()` and `popSnapshot()` rollback including optional Master Resume sync.
 * 3. Tests `isUndoShortcut()` across `Ctrl+Z`, `Cmd+Z`, `Ctrl+Shift+Z`, and editable DOM targets.
 */

import { describe, expect, it } from 'vitest';
import { ResumeSnapshotManager } from '../src/services/resume/ResumeSnapshotManager';
import {
  InMemoryStorage,
  MasterResumeStore,
} from '../src/services/storage/StorageRepository';
import { ResumeEditSuggestion } from '../src/types/resume';

describe('ResumeSnapshotManager Unit Tests', () => {
  it('captures deep-cloned snapshots and pops multi-step AI edit history', () => {
    const manager = new ResumeSnapshotManager();
    const storage = new InMemoryStorage();
    const master = new MasterResumeStore(storage).load();
    const tailored = new MasterResumeStore(storage).load();

    const suggestion: ResumeEditSuggestion = {
      id: 'sug-1',
      operation: 'fill_gap',
      targetSectionId: 'sec-skills',
      originalText: '',
      proposedText: 'Docker & Kubernetes',
      rationale: 'Matches job posting',
      status: 'pending',
      createdAt: '2026-12-07T00:00:00.000Z',
    };

    const firstSnap = manager.createSnapshot('Before fill_gap', tailored, [suggestion], master);
    tailored.contact.fullName = 'Modified Name';
    master.contact.fullName = 'Modified Master';

    expect(firstSnap.tailoredResume.contact.fullName).toBe('Alex Morgan');
    expect(firstSnap.masterResume?.contact.fullName).toBe('Alex Morgan');

    let stack = manager.pushSnapshot([], firstSnap);
    const secondSnap = manager.createSnapshot('Before replace_bullet', tailored, []);
    stack = manager.pushSnapshot(stack, secondSnap);
    expect(stack).toHaveLength(2);

    const firstPop = manager.popSnapshot(stack);
    expect(firstPop.popped?.label).toBe('Before replace_bullet');
    expect(firstPop.remaining).toHaveLength(1);

    const secondPop = manager.popSnapshot(firstPop.remaining);
    expect(secondPop.popped?.label).toBe('Before fill_gap');
    expect(secondPop.popped?.tailoredResume.contact.fullName).toBe('Alex Morgan');
    expect(secondPop.popped?.masterResume?.contact.fullName).toBe('Alex Morgan');
    expect(secondPop.remaining).toHaveLength(0);

    const emptyPop = manager.popSnapshot([]);
    expect(emptyPop.popped).toBeNull();
  });

  it('supports targetScope and applicationId for human edits, model responses, and Master Resume', () => {
    const manager = new ResumeSnapshotManager();
    const storage = new InMemoryStorage();
    const master = new MasterResumeStore(storage).load();
    const tailored = new MasterResumeStore(storage).load();

    const humanSnap = manager.createSnapshot('Human edit', tailored, [], undefined, {
      targetScope: 'application',
      applicationId: 'job-123',
    });
    const modelSnap = manager.createSnapshot('Model gap report', tailored, [], undefined, {
      targetScope: 'application',
      applicationId: 'job-123',
    });
    const masterSnap = manager.createSnapshot('Human edit (Master Resume)', master, [], master, {
      targetScope: 'master',
    });

    expect(humanSnap.targetScope).toBe('application');
    expect(humanSnap.applicationId).toBe('job-123');
    expect(modelSnap.label).toBe('Model gap report');
    expect(masterSnap.targetScope).toBe('master');
    expect(masterSnap.masterResume?.id).toBe('master-resume');
  });

  it('recognizes Ctrl+Z / Cmd+Z only outside editable input controls', () => {
    const manager = new ResumeSnapshotManager();

    expect(
      manager.isUndoShortcut({
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        key: 'z',
        target: { tagName: 'BODY', isContentEditable: false },
      })
    ).toBe(true);

    expect(
      manager.isUndoShortcut({
        ctrlKey: false,
        metaKey: true,
        shiftKey: false,
        altKey: false,
        key: 'Z',
        target: { tagName: 'DIV', isContentEditable: false },
      })
    ).toBe(true);

    expect(
      manager.isUndoShortcut({
        ctrlKey: true,
        metaKey: false,
        shiftKey: true,
        altKey: false,
        key: 'z',
        target: { tagName: 'BODY' },
      })
    ).toBe(false);

    expect(
      manager.isUndoShortcut({
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        key: 'z',
        target: { tagName: 'TEXTAREA', isContentEditable: false },
      })
    ).toBe(false);

    expect(
      manager.isUndoShortcut({
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        key: 'z',
        target: { tagName: 'INPUT', isContentEditable: false },
      })
    ).toBe(false);

    expect(
      manager.isUndoShortcut({
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        altKey: false,
        key: 'z',
        target: { tagName: 'DIV', isContentEditable: true },
      })
    ).toBe(false);
  });
});
