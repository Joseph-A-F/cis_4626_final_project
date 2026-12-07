/**
 * @file ResumePatchApplier.test.ts
 * @description Unit tests for configurable resume sections, gap insertion, suggestion diffs, and Master sync.
 *
 * Purpose:
 * Verifies that `ResumePatchApplier` preserves Master provenance, executes section configuration
 * changes, applies or overrides AI suggestions, and propagates dual-save edits to Master Resume.
 *
 * How it accomplishes this:
 * 1. Clones a starter Master Resume via `createDefaultMasterResume()`.
 * 2. Tests adding, renaming, reordering, toggling visibility, and deleting sections.
 * 3. Tests inserting `[GAP]` slots, confirming `fill_gap` suggestions, and syncing back to Master.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { createDefaultMasterResume } from '../src/services/storage/StorageRepository';
import { ResumePatchApplier } from '../src/services/resume/ResumePatchApplier';
import {
  appendGapPromptTemplate,
  partitionPendingSuggestions,
} from '../src/components/resume/ResumeDocumentPane';
import { ResumeDocument, ResumeEditSuggestion } from '../src/types/resume';

describe('ResumePatchApplier Unit Tests', () => {
  let applier: ResumePatchApplier;
  let master: ResumeDocument;

  beforeEach(() => {
    applier = new ResumePatchApplier();
    master = createDefaultMasterResume();
  });

  it('should clone Master Resume with bullet provenance IDs', () => {
    const tailored = applier.cloneFromMaster(master, 'Acme — SWE');
    expect(tailored.title).toBe('Acme — SWE');
    expect(tailored.sections).toHaveLength(master.sections.length);

    const masterBullet = master.sections[1].items[0].bullets[0];
    const clonedBullet = tailored.sections[1].items[0].bullets[0];
    expect(clonedBullet.text).toBe(masterBullet.text);
    expect(clonedBullet.sourceMasterBulletId).toBe(masterBullet.id);
    expect(clonedBullet.sourceMasterSectionId).toBe(master.sections[1].id);
  });

  it('should support configurable sections: add, rename, reorder, toggle visibility, and delete', () => {
    let doc = applier.addSection(master, {
      heading: 'Certifications',
      category: 'certifications',
      layout: 'skill_groups',
      initialText: 'AWS Certified Developer',
    });

    const addedSection = doc.sections[doc.sections.length - 1];
    expect(addedSection.heading).toBe('Certifications');
    expect(addedSection.isCustom).toBe(true);
    expect(addedSection.visible).toBe(true);

    doc = applier.renameSection(doc, addedSection.id, 'Licenses & Certifications');
    const renamed = doc.sections.find((s) => s.id === addedSection.id);
    expect(renamed?.heading).toBe('Licenses & Certifications');

    const lastIndexBefore = doc.sections.length - 1;
    doc = applier.reorderSection(doc, addedSection.id, 'up');
    expect(doc.sections[lastIndexBefore - 1].id).toBe(addedSection.id);

    doc = applier.toggleSectionVisibility(doc, addedSection.id);
    const hidden = doc.sections.find((s) => s.id === addedSection.id);
    expect(hidden?.visible).toBe(false);

    doc = applier.deleteSection(doc, addedSection.id);
    const deleted = doc.sections.find((s) => s.id === addedSection.id);
    expect(deleted).toBeUndefined();
  });

  it('should insert a gap placeholder, fill it via confirmed suggestion, and optionally sync to Master', () => {
    let tailored = applier.cloneFromMaster(master, 'CloudCo — DevOps');
    const expSection = tailored.sections[1];
    const expItem = expSection.items[0];

    tailored = applier.insertGapPlaceholder(
      tailored,
      {
        id: 'gap-k8s',
        sectionId: expSection.id,
        requiredSkill: 'Kubernetes',
        promptQuestion: 'Have you deployed or managed services on Kubernetes?',
        status: 'open',
      },
      expItem.id
    );

    expect(tailored.gaps).toHaveLength(1);
    const gapBullet = tailored.sections[1].items[0].bullets.find((b) => b.isGapPlaceholder);
    expect(gapBullet).toBeDefined();
    expect(gapBullet?.text).toContain('Kubernetes');

    const suggestion: ResumeEditSuggestion = {
      id: 'sug-1',
      operation: 'fill_gap',
      targetSectionId: expSection.id,
      targetItemId: expItem.id,
      targetBulletId: gapBullet?.id,
      targetGapId: 'gap-k8s',
      originalText: gapBullet?.text || '',
      proposedText: 'Deployed containerized Node.js microservices to Kubernetes clusters using Helm.',
      rationale: 'Directly addresses the Kubernetes requirement from the job posting.',
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    const userTweakedText =
      'Deployed and monitored containerized Node.js microservices on Kubernetes with Helm charts.';

    tailored = applier.applySuggestion(tailored, suggestion, userTweakedText);
    const updatedGap = tailored.gaps.find((g) => g.id === 'gap-k8s');
    expect(updatedGap?.status).toBe('answered');

    const updatedBullet = tailored.sections[1].items[0].bullets.find((b) => b.id === gapBullet?.id);
    expect(updatedBullet?.isGapPlaceholder).toBe(false);
    expect(updatedBullet?.text).toBe(userTweakedText);

    const updatedMaster = applier.syncSuggestionToMaster(master, tailored, suggestion, userTweakedText);
    const masterBullets = updatedMaster.sections[1].items[0].bullets;
    const synced = masterBullets.find((b) => b.text === userTweakedText);
    expect(synced).toBeDefined();
  });

  it('should place every pending suggestion including mismatched bullets and unknown sections', () => {
    const tailored = applier.cloneFromMaster(master, 'Acme — SWE');
    const expSection = tailored.sections[1];
    const expItem = expSection.items[0];
    const expBullet = expItem.bullets[0];
    const now = new Date().toISOString();

    const suggestions: ResumeEditSuggestion[] = [
      {
        id: 'sug-bullet',
        operation: 'replace_bullet',
        targetSectionId: expSection.id,
        targetItemId: expItem.id,
        targetBulletId: expBullet.id,
        originalText: expBullet.text,
        proposedText: 'Updated bullet',
        rationale: 'Exact bullet match',
        status: 'pending',
        createdAt: now,
      },
      {
        id: 'sug-item-missing-bullet',
        operation: 'replace_bullet',
        targetSectionId: expSection.id,
        targetItemId: expItem.id,
        targetBulletId: 'nonexistent-bullet-id',
        originalText: '',
        proposedText: 'Item-level fallback bullet',
        rationale: 'Bullet ID not found so falls back to item',
        status: 'pending',
        createdAt: now,
      },
      {
        id: 'sug-heading-fallback',
        operation: 'add_bullet',
        targetSectionId: 'wrong-section-id',
        targetSectionHeading: expSection.heading,
        originalText: '',
        proposedText: 'Section heading fallback',
        rationale: 'Matched by heading',
        status: 'pending',
        createdAt: now,
      },
      {
        id: 'sug-unmatched',
        operation: 'add_bullet',
        targetSectionId: 'missing-section-id',
        originalText: '',
        proposedText: 'Fallback unmatched card',
        rationale: 'Should still appear in unmatched bucket',
        status: 'pending',
        createdAt: now,
      },
    ];

    const partitioned = partitionPendingSuggestions(tailored.sections, suggestions);

    expect(partitioned.byBulletId.get(expBullet.id)).toHaveLength(1);
    expect(partitioned.byItemId.get(expItem.id)).toHaveLength(1);
    expect(partitioned.bySectionId.get(expSection.id)).toHaveLength(1);
    expect(partitioned.unmatched).toHaveLength(1);
    expect(partitioned.unmatched[0].id).toBe('sug-unmatched');
  });

  it('should append new gap templates below existing draft text in chat input', () => {
    const first = appendGapPromptTemplate(
      '',
      'For the "Docker" gap in Skills, here is my relevant experience: '
    );
    expect(first).toBe('For the "Docker" gap in Skills, here is my relevant experience: ');

    const withAnswer = `${first}Built Docker Compose stacks.`;
    const second = appendGapPromptTemplate(
      withAnswer,
      'For the "CI/CD" gap in Projects, here is my relevant experience: '
    );
    expect(second).toBe(
      'For the "Docker" gap in Skills, here is my relevant experience: Built Docker Compose stacks.\n' +
        'For the "CI/CD" gap in Projects, here is my relevant experience: '
    );
  });
});
