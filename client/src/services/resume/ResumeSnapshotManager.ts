/**
 * @file ResumeSnapshotManager.ts
 * @description Manages pre-AI-edit resume snapshots and `Ctrl+Z` / `Cmd+Z` undo keyboard guards.
 *
 * Purpose:
 * Implements the hallucination-mitigation snapshotting specification in `spec/07_ethics.md`
 * so every accepted AI edit captures the prior resume state and lets the user step backward
 * via the workspace Undo button or `Ctrl+Z` / `Cmd+Z`.
 *
 * How it accomplishes this:
 * 1. Deep-clones `tailoredResume`, `pendingSuggestions`, and optional `masterResume` into immutable snapshots.
 * 2. Maintains bounded per-application snapshot stacks with `pushSnapshot()` and `popSnapshot()`.
 * 3. Provides `isUndoShortcut()` to trigger undo on `Ctrl+Z` / `Cmd+Z` without hijacking text inputs.
 */

import { ResumeDocument, ResumeEditSuggestion } from '../../types/resume';

/**
 * Captured resume state immediately preceding an accepted AI suggestion or batch apply.
 */
export interface ResumeEditSnapshot {
  /** Unique snapshot identifier. */
  id: string;
  /** Human-readable description shown on the Undo button tooltip and toast. */
  label: string;
  /** Whether restoring this snapshot updates an application (`'application'`) or `'master'` resume. */
  targetScope?: 'application' | 'master';
  /** Target application ID when `targetScope === 'application'`. */
  applicationId?: string;
  /** Tailored resume state prior to applying the change. */
  tailoredResume: ResumeDocument;
  /** Pending/resolved suggestion queue prior to applying the change. */
  pendingSuggestions: ResumeEditSuggestion[];
  /** Optional Master Resume snapshot when the change affected Master Resume. */
  masterResume?: ResumeDocument;
  /** ISO-8601 timestamp when the snapshot was captured. */
  createdAt: string;
}

const DEFAULT_MAX_SNAPSHOTS = 25;

/**
 * Creates a deep, mutation-safe clone of plain JSON-serializable resume data.
 */
function deepClone<T>(value: T): T {
  const serialized = JSON.stringify(value);
  return JSON.parse(serialized) as T;
}

/**
 * Stateless manager for building and stepping through pre-AI-edit resume snapshots.
 */
export class ResumeSnapshotManager {
  private counter = 0;

  /**
   * Captures a deep-cloned snapshot of the tailored resume, suggestion queue, and optional Master Resume.
   */
  public createSnapshot(
    label: string,
    tailoredResume: ResumeDocument,
    pendingSuggestions: ResumeEditSuggestion[],
    masterResume?: ResumeDocument,
    options?: { targetScope?: 'application' | 'master'; applicationId?: string }
  ): ResumeEditSnapshot {
    this.counter += 1;
    const currentDate = new Date();
    const createdAt = currentDate.toISOString();
    const nowMs = Date.now();
    const ts = nowMs.toString(36);

    let clonedMaster: ResumeDocument | undefined;
    if (masterResume) {
      clonedMaster = deepClone(masterResume);
    }

    return {
      id: `snap-${ts}-${this.counter}`,
      label,
      targetScope: options?.targetScope,
      applicationId: options?.applicationId,
      tailoredResume: deepClone(tailoredResume),
      pendingSuggestions: deepClone(pendingSuggestions),
      masterResume: clonedMaster,
      createdAt,
    };
  }

  /**
   * Pushes a snapshot onto the end of `stack` while enforcing a maximum history length.
   */
  public pushSnapshot(
    stack: ResumeEditSnapshot[],
    snapshot: ResumeEditSnapshot,
    maxEntries: number = DEFAULT_MAX_SNAPSHOTS
  ): ResumeEditSnapshot[] {
    const next = [...stack, snapshot];
    if (next.length > maxEntries) {
      return next.slice(next.length - maxEntries);
    }
    return next;
  }

  /**
   * Pops the most recent snapshot from `stack`, returning `null` when empty.
   */
  public popSnapshot(stack: ResumeEditSnapshot[]): {
    popped: ResumeEditSnapshot | null;
    remaining: ResumeEditSnapshot[];
  } {
    if (stack.length === 0) {
      return { popped: null, remaining: [] };
    }

    const popped = stack[stack.length - 1];
    const remaining = stack.slice(0, stack.length - 1);
    return { popped, remaining };
  }

  /**
   * Checks whether a keyboard event represents `Ctrl+Z` (or `Cmd+Z`) outside editable text fields.
   */
  public isUndoShortcut(event: {
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
    key: string;
    target?: { tagName?: string; isContentEditable?: boolean } | null;
  }): boolean {
    if (!(event.ctrlKey || event.metaKey)) {
      return false;
    }
    if (event.shiftKey || event.altKey) {
      return false;
    }
    if (event.key.toLowerCase() !== 'z') {
      return false;
    }

    const target = event.target;
    if (target) {
      if (target.isContentEditable) {
        return false;
      }
      if (typeof target.tagName === 'string') {
        const tag = target.tagName.toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
          return false;
        }
      }
    }

    return true;
  }
}
