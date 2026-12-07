/**
 * @file ResumeDocumentPane.tsx
 * @description Interactive, printable resume canvas supporting manual editing, configurable sections,
 * missing-skill `[GAP]` placeholders, and inline confirmable AI suggestion diff cards.
 *
 * Purpose:
 * Serves as the left-hand resume review document (and Master Resume editor canvas) where users
 * maintain full editing control while reviewing AI-proposed diffs and gap placeholders in real time.
 *
 * How it accomplishes this:
 * 1. Renders a top summary strip of pending AI diffs and missing-skill gaps (hidden on print).
 * 2. Renders the formatted contact header and ordered visible sections (omitting hidden sections in print).
 * 3. Supports inline click-to-edit on contact fields, item headers, and bullets, plus `SectionConfigToolbar`.
 * 4. Embeds `ResumeSuggestionDiffCard` components at the exact bullet, item, or section they target.
 */

import React, { useState } from 'react';
import {
  GapPlaceholder,
  ResumeBullet,
  ResumeContact,
  ResumeDocument,
  ResumeEditSuggestion,
  ResumeItem,
  ResumeSection,
  ResumeSectionLayout,
} from '../../types/resume';
import { AddSectionOptions, ResumePatchApplier } from '../../services/resume/ResumePatchApplier';
import { ResumeSuggestionDiffCard } from './ResumeSuggestionDiffCard';
import { AddSectionBar, SectionHeaderControls } from './SectionConfigToolbar';

/**
 * Props for `ResumeDocumentPane`.
 */
export interface ResumeDocumentPaneProps {
  /** Resume document currently displayed and edited. */
  document: ResumeDocument;
  /** Callback invoked with the updated `ResumeDocument` after any user edit or config change. */
  onChangeDocument: (nextDoc: ResumeDocument) => void;
  /** Mode flag controlling visibility toggles and dual-save Master checkboxes. */
  mode: 'master' | 'tailored';
  /** Pending or resolved AI suggestions targeting `document` (used in `tailored` mode). */
  suggestions?: ResumeEditSuggestion[];
  /** Concise list of missing skills summarized from the job posting. */
  missingSkillsSummary?: string[];
  /** Callback invoked when the user confirms an AI suggestion (optionally saving to Master). */
  onAcceptSuggestion?: (
    suggestion: ResumeEditSuggestion,
    saveToMaster: boolean,
    overrideText?: string
  ) => void;
  /** Callback invoked when the user rejects an AI suggestion. */
  onRejectSuggestion?: (suggestionId: string) => void;
  /** Accepts all pending AI suggestions at once. */
  onAcceptAllSuggestions?: () => void;
  /** Prefills the right-hand chat input with a question or prompt for an open `[GAP]`. */
  onAskAiForGap?: (promptText: string) => void;
}

const patchApplier = new ResumePatchApplier();

const smallControlButtonStyle: React.CSSProperties = {
  fontSize: '0.72rem',
  padding: '2px 7px',
  borderRadius: '5px',
  border: '1px solid #d1d5db',
  backgroundColor: '#ffffff',
  color: '#374151',
  cursor: 'pointer',
};

/**
 * Partitioned placement buckets ensuring every pending suggestion renders in exactly one location.
 */
export interface PartitionedSuggestions {
  byBulletId: Map<string, ResumeEditSuggestion[]>;
  byItemId: Map<string, ResumeEditSuggestion[]>;
  bySectionId: Map<string, ResumeEditSuggestion[]>;
  addSections: ResumeEditSuggestion[];
  unmatched: ResumeEditSuggestion[];
}

/**
 * Appends a gap answer template onto a new line below any existing chat draft text.
 */
export function appendGapPromptTemplate(existingDraft: string, nextTemplate: string): string {
  const trimmedExisting = existingDraft.replace(/\s+$/g, '');
  if (!trimmedExisting) {
    return nextTemplate;
  }
  return `${trimmedExisting}\n${nextTemplate}`;
}

function appendToBucket(
  map: Map<string, ResumeEditSuggestion[]>,
  key: string,
  suggestion: ResumeEditSuggestion
): void {
  const existing = map.get(key);
  if (existing) {
    existing.push(suggestion);
  } else {
    map.set(key, [suggestion]);
  }
}

function findMatchingVisibleBulletId(
  visibleSections: ResumeSection[],
  suggestion: ResumeEditSuggestion
): string | null {
  for (const section of visibleSections) {
    for (const item of section.items) {
      for (const bullet of item.bullets) {
        if (suggestion.targetBulletId && bullet.id === suggestion.targetBulletId) {
          return bullet.id;
        }
        if (suggestion.targetGapId && bullet.gapId === suggestion.targetGapId) {
          return bullet.id;
        }
      }
    }
  }
  return null;
}

function resolveMatchingVisibleSection(
  visibleSections: ResumeSection[],
  suggestion: ResumeEditSuggestion
): ResumeSection | undefined {
  const byId = visibleSections.find((sec) => sec.id === suggestion.targetSectionId);
  if (byId) {
    return byId;
  }
  if (suggestion.targetSectionHeading) {
    const lower = suggestion.targetSectionHeading.toLowerCase();
    const byHeading = visibleSections.find((sec) => sec.heading.toLowerCase() === lower);
    if (byHeading) {
      return byHeading;
    }
  }
  if (suggestion.operation === 'update_summary') {
    return visibleSections.find((sec) => sec.category === 'summary');
  }
  return undefined;
}

/**
 * Assigns every pending AI suggestion to a visible bullet, item, section, add-section list, or fallback bucket.
 */
export function partitionPendingSuggestions(
  visibleSections: ResumeSection[],
  pendingSuggestions: ResumeEditSuggestion[]
): PartitionedSuggestions {
  const byBulletId = new Map<string, ResumeEditSuggestion[]>();
  const byItemId = new Map<string, ResumeEditSuggestion[]>();
  const bySectionId = new Map<string, ResumeEditSuggestion[]>();
  const addSections: ResumeEditSuggestion[] = [];
  const unmatched: ResumeEditSuggestion[] = [];

  for (const sug of pendingSuggestions) {
    if (sug.operation === 'add_section') {
      addSections.push(sug);
      continue;
    }

    const bulletId = findMatchingVisibleBulletId(visibleSections, sug);
    if (bulletId) {
      appendToBucket(byBulletId, bulletId, sug);
      continue;
    }

    const matchedSection = resolveMatchingVisibleSection(visibleSections, sug);
    if (matchedSection) {
      const matchedItem = matchedSection.items.find((item) => item.id === sug.targetItemId);
      if (matchedItem) {
        appendToBucket(byItemId, matchedItem.id, sug);
      } else {
        appendToBucket(bySectionId, matchedSection.id, sug);
      }
      continue;
    }

    unmatched.push(sug);
  }

  return {
    byBulletId,
    byItemId,
    bySectionId,
    addSections,
    unmatched,
  };
}

/**
 * Renders the editable, printable resume canvas with inline diff cards and gap placeholders.
 */
export const ResumeDocumentPane: React.FC<ResumeDocumentPaneProps> = ({
  document,
  onChangeDocument,
  mode,
  suggestions = [],
  missingSkillsSummary = [],
  onAcceptSuggestion,
  onRejectSuggestion,
  onAcceptAllSuggestions,
  onAskAiForGap,
}) => {
  const [editingContact, setEditingContact] = useState<boolean>(false);
  const [contactDraft, setContactDraft] = useState<ResumeContact>(document.contact);
  const [editingBulletId, setEditingBulletId] = useState<string | null>(null);
  const [bulletDraftText, setBulletDraftText] = useState<string>('');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemDraft, setItemDraft] = useState<{
    title: string;
    subtitle: string;
    dateRange: string;
  }>({ title: '', subtitle: '', dateRange: '' });
  const [showGapSummary, setShowGapSummary] = useState<boolean>(true);

  const pendingSuggestions = suggestions.filter((s) => s.status === 'pending');
  const openGaps = document.gaps.filter((g) => g.status === 'open');
  const visibleSections = document.sections.filter((s) => s.visible);
  const hiddenSections = document.sections.filter((s) => !s.visible);

  /**
   * Saves edited contact details back into `document`.
   */
  const handleSaveContact = () => {
    const updated = patchApplier.updateContact(document, contactDraft);
    onChangeDocument(updated);
    setEditingContact(false);
  };

  /**
   * Begins inline editing of a single bullet or `[GAP]` placeholder.
   */
  const handleStartEditBullet = (bullet: ResumeBullet) => {
    setEditingBulletId(bullet.id);
    setBulletDraftText(bullet.text);
  };

  /**
   * Commits inline bullet edits to `document`.
   */
  const handleSaveBullet = (sectionId: string, itemId: string, bulletId: string) => {
    const trimmed = bulletDraftText.trim();
    if (trimmed) {
      const updated = patchApplier.updateBulletText(document, sectionId, itemId, bulletId, trimmed);
      onChangeDocument(updated);
    }
    setEditingBulletId(null);
  };

  /**
   * Begins inline editing of an entry's title, subtitle, and date range.
   */
  const handleStartEditItem = (item: ResumeItem) => {
    setEditingItemId(item.id);
    setItemDraft({
      title: item.title,
      subtitle: item.subtitle || '',
      dateRange: item.dateRange || '',
    });
  };

  /**
   * Commits inline entry metadata changes to `document`.
   */
  const handleSaveItem = (sectionId: string, itemId: string) => {
    const updated = patchApplier.updateItem(document, sectionId, itemId, {
      title: itemDraft.title.trim() || 'Untitled Entry',
      subtitle: itemDraft.subtitle.trim() || undefined,
      dateRange: itemDraft.dateRange.trim() || undefined,
    });
    onChangeDocument(updated);
    setEditingItemId(null);
  };

  const partitionedSuggestions = partitionPendingSuggestions(visibleSections, pendingSuggestions);

  /**
   * Returns pending AI suggestions attached to a specific bullet.
   */
  const getBulletSuggestions = (bulletId: string): ResumeEditSuggestion[] => {
    return partitionedSuggestions.byBulletId.get(bulletId) || [];
  };

  /**
   * Returns pending AI suggestions targeting an item.
   */
  const getItemLevelSuggestions = (itemId: string): ResumeEditSuggestion[] => {
    return partitionedSuggestions.byItemId.get(itemId) || [];
  };

  /**
   * Returns pending AI suggestions targeting a section broadly.
   */
  const getSectionLevelSuggestions = (sectionId: string): ResumeEditSuggestion[] => {
    return partitionedSuggestions.bySectionId.get(sectionId) || [];
  };

  const addSectionSuggestions = partitionedSuggestions.addSections;
  const unmatchedSuggestions = partitionedSuggestions.unmatched;

  /**
   * Finds the `GapPlaceholder` metadata associated with a bullet, if any.
   */
  const findGapForBullet = (bullet: ResumeBullet): GapPlaceholder | undefined => {
    if (!bullet.gapId) {
      return undefined;
    }
    return document.gaps.find((g) => g.id === bullet.gapId);
  };

  /**
   * Renders a single bullet or gap slot alongside any inline AI diff card targeting it.
   */
  const renderBulletRow = (section: ResumeSection, item: ResumeItem, bullet: ResumeBullet) => {
    const bulletSuggestions = getBulletSuggestions(bullet.id);
    const linkedGap = findGapForBullet(bullet);
    const isEditingThis = editingBulletId === bullet.id;

    let bulletContainerStyle: React.CSSProperties = {
      display: 'flex',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: '8px',
      padding: '3px 6px',
      borderRadius: '6px',
    };

    if (bullet.isGapPlaceholder) {
      bulletContainerStyle = {
        ...bulletContainerStyle,
        border: '1.5px dashed #f59e0b',
        backgroundColor: '#fffbeb',
        padding: '8px 10px',
        marginTop: '4px',
        marginBottom: '4px',
      };
    }

    let bulletPrefix: React.ReactNode = null;
    if (section.layout !== 'prose' && !bullet.isGapPlaceholder) {
      bulletPrefix = (
        <span style={{ color: '#4b5563', fontWeight: 700, marginRight: '6px' }}>•</span>
      );
    }

    let bulletRowClass: string | undefined;
    let bulletTextColor = '#1f2937';
    if (bullet.isGapPlaceholder) {
      bulletRowClass = 'no-print';
      bulletTextColor = '#92400e';
    }

    const renderBulletBody = () => {
      if (isEditingThis) {
        return (
          <div className="no-print" style={{ marginTop: '4px', marginBottom: '6px' }}>
            <textarea
              value={bulletDraftText}
              onChange={(e) => setBulletDraftText(e.target.value)}
              rows={2}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '6px 8px',
                fontSize: '0.86rem',
                borderRadius: '6px',
                border: '1px solid #2563eb',
                fontFamily: 'inherit',
              }}
            />
            <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => handleSaveBullet(section.id, item.id, bullet.id)}
                style={{
                  ...smallControlButtonStyle,
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  borderColor: '#2563eb',
                }}
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditingBulletId(null)}
                style={smallControlButtonStyle}
              >
                Cancel
              </button>
            </div>
          </div>
        );
      }

      return (
        <div style={bulletContainerStyle}>
          <div
            onClick={() => handleStartEditBullet(bullet)}
            title="Click to edit directly"
            style={{
              flex: 1,
              fontSize: '0.88rem',
              lineHeight: 1.5,
              color: bulletTextColor,
              cursor: 'text',
            }}
          >
            {bulletPrefix}
            {bullet.isGapPlaceholder && (
              <span style={{ fontWeight: 700, marginRight: '6px' }}>⚠️ GAP:</span>
            )}
            <span>{bullet.text}</span>
          </div>

          <div className="no-print" style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
            {bullet.isGapPlaceholder && onAskAiForGap && (
              <button
                type="button"
                onClick={() => {
                  let skillLabel = 'this gap';
                  if (linkedGap) {
                    skillLabel = linkedGap.requiredSkill;
                  }
                  onAskAiForGap(
                    `For the "${skillLabel}" gap in ${section.heading}, here is my relevant experience: `
                  );
                }}
                style={{
                  ...smallControlButtonStyle,
                  backgroundColor: '#fef3c7',
                  borderColor: '#f59e0b',
                  color: '#92400e',
                  fontWeight: 600,
                }}
              >
                Answer in Chat →
              </button>
            )}
            <button
              type="button"
              onClick={() => handleStartEditBullet(bullet)}
              title="Edit bullet"
              style={smallControlButtonStyle}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                const updated = patchApplier.deleteBullet(
                  document,
                  section.id,
                  item.id,
                  bullet.id
                );
                onChangeDocument(updated);
              }}
              title="Remove bullet"
              style={{ ...smallControlButtonStyle, color: '#b91c1c' }}
            >
              ×
            </button>
          </div>
        </div>
      );
    };

    return (
      <div key={bullet.id} className={bulletRowClass}>
        {renderBulletBody()}

        {onAcceptSuggestion &&
          onRejectSuggestion &&
          bulletSuggestions.map((sug) => (
            <ResumeSuggestionDiffCard
              key={sug.id}
              suggestion={sug}
              canSaveToMaster={mode === 'tailored'}
              onAccept={onAcceptSuggestion}
              onReject={onRejectSuggestion}
            />
          ))}
      </div>
    );
  };

  /**
   * Renders a single entry item (`ResumeItem`) inside a section.
   */
  const renderItemBlock = (section: ResumeSection, item: ResumeItem) => {
    const isEditingThisItem = editingItemId === item.id;
    const itemSuggestions = getItemLevelSuggestions(item.id);
    const showEntryHeader = section.layout !== 'prose';

    let bulletIndent = '4px';
    if (section.layout === 'prose') {
      bulletIndent = '0';
    }

    const renderItemHeader = () => {
      if (isEditingThisItem) {
        return (
          <div
            className="no-print"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px',
              padding: '6px',
              backgroundColor: '#f8fafc',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
            }}
          >
            <input
              type="text"
              value={itemDraft.title}
              onChange={(e) => setItemDraft({ ...itemDraft, title: e.target.value })}
              placeholder="Title / Role / Group"
              style={{ flex: 1, minWidth: '140px', padding: '4px 8px', fontSize: '0.84rem' }}
            />
            <input
              type="text"
              value={itemDraft.subtitle}
              onChange={(e) => setItemDraft({ ...itemDraft, subtitle: e.target.value })}
              placeholder="Company / School / Tech Stack"
              style={{ flex: 1, minWidth: '140px', padding: '4px 8px', fontSize: '0.84rem' }}
            />
            <input
              type="text"
              value={itemDraft.dateRange}
              onChange={(e) => setItemDraft({ ...itemDraft, dateRange: e.target.value })}
              placeholder="Dates (e.g. 2024 – Present)"
              style={{ width: '150px', padding: '4px 8px', fontSize: '0.84rem' }}
            />
            <button
              type="button"
              onClick={() => handleSaveItem(section.id, item.id)}
              style={{
                ...smallControlButtonStyle,
                backgroundColor: '#2563eb',
                color: '#ffffff',
              }}
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setEditingItemId(null)}
              style={smallControlButtonStyle}
            >
              Cancel
            </button>
          </div>
        );
      }

      return (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <span style={{ fontWeight: 700, fontSize: '0.94rem', color: '#111827' }}>
              {item.title}
            </span>
            {item.subtitle && (
              <span style={{ fontSize: '0.88rem', color: '#4b5563', marginLeft: '8px' }}>
                {item.subtitle}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {item.dateRange && (
              <span style={{ fontSize: '0.82rem', color: '#6b7280' }}>{item.dateRange}</span>
            )}
            <div className="no-print" style={{ display: 'flex', gap: '4px' }}>
              <button
                type="button"
                onClick={() => handleStartEditItem(item)}
                style={smallControlButtonStyle}
              >
                Edit Header
              </button>
              <button
                type="button"
                onClick={() => {
                  const updated = patchApplier.addBullet(
                    document,
                    section.id,
                    item.id,
                    'New accomplishment or skill detail...'
                  );
                  onChangeDocument(updated);
                }}
                style={smallControlButtonStyle}
              >
                + Bullet
              </button>
              {section.items.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const updated = patchApplier.deleteItem(document, section.id, item.id);
                    onChangeDocument(updated);
                  }}
                  style={{ ...smallControlButtonStyle, color: '#b91c1c' }}
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>
      );
    };

    return (
      <div key={item.id} style={{ marginBottom: '0.75rem' }}>
        {showEntryHeader && <div style={{ marginBottom: '4px' }}>{renderItemHeader()}</div>}

        <div style={{ paddingLeft: bulletIndent }}>
          {item.bullets.map((bullet) => renderBulletRow(section, item, bullet))}
        </div>

        {onAcceptSuggestion &&
          onRejectSuggestion &&
          itemSuggestions.map((sug) => (
            <ResumeSuggestionDiffCard
              key={sug.id}
              suggestion={sug}
              canSaveToMaster={mode === 'tailored'}
              onAccept={onAcceptSuggestion}
              onReject={onRejectSuggestion}
            />
          ))}
      </div>
    );
  };

  let gapToggleLabel = 'Show ▾';
  if (showGapSummary) {
    gapToggleLabel = 'Hide ▴';
  }

  const contactItems = [
    document.contact.email,
    document.contact.phone,
    document.contact.location,
    ...document.contact.links,
  ];
  const nonEmptyContact = contactItems.filter(Boolean);
  const contactLine = nonEmptyContact.join(' · ');

  /**
   * Renders either the contact edit form or the printable contact header.
   */
  const renderContactHeader = () => {
    if (editingContact) {
      return (
        <div className="no-print" style={{ display: 'grid', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              type="text"
              value={contactDraft.fullName}
              onChange={(e) => setContactDraft({ ...contactDraft, fullName: e.target.value })}
              placeholder="Full Name"
              style={{ flex: 1, minWidth: '160px', padding: '5px 8px', fontSize: '0.88rem' }}
            />
            <input
              type="email"
              value={contactDraft.email}
              onChange={(e) => setContactDraft({ ...contactDraft, email: e.target.value })}
              placeholder="Email"
              style={{ flex: 1, minWidth: '160px', padding: '5px 8px', fontSize: '0.88rem' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              type="text"
              value={contactDraft.phone || ''}
              onChange={(e) => setContactDraft({ ...contactDraft, phone: e.target.value })}
              placeholder="Phone"
              style={{ flex: 1, minWidth: '120px', padding: '5px 8px', fontSize: '0.84rem' }}
            />
            <input
              type="text"
              value={contactDraft.location || ''}
              onChange={(e) => setContactDraft({ ...contactDraft, location: e.target.value })}
              placeholder="City, State"
              style={{ flex: 1, minWidth: '120px', padding: '5px 8px', fontSize: '0.84rem' }}
            />
            <input
              type="text"
              value={contactDraft.links.join(', ')}
              onChange={(e) => {
                const parts = e.target.value.split(',');
                const trimmedParts = parts.map((p) => p.trim());
                const cleaned = trimmedParts.filter(Boolean);
                setContactDraft({ ...contactDraft, links: cleaned });
              }}
              placeholder="Links (comma separated)"
              style={{ flex: 2, minWidth: '180px', padding: '5px 8px', fontSize: '0.84rem' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              onClick={handleSaveContact}
              style={{
                ...smallControlButtonStyle,
                backgroundColor: '#2563eb',
                color: '#ffffff',
              }}
            >
              Save Contact
            </button>
            <button
              type="button"
              onClick={() => setEditingContact(false)}
              style={smallControlButtonStyle}
            >
              Cancel
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '8px',
        }}
      >
        <div>
          <h2
            style={{
              margin: 0,
              fontSize: '1.45rem',
              fontWeight: 700,
              color: '#0f172a',
              letterSpacing: '-0.01em',
            }}
          >
            {document.contact.fullName}
          </h2>
          <div style={{ fontSize: '0.84rem', color: '#475569', marginTop: '4px' }}>
            {contactLine}
          </div>
        </div>

        <button
          type="button"
          className="no-print"
          onClick={() => {
            setContactDraft(document.contact);
            setEditingContact(true);
          }}
          style={smallControlButtonStyle}
        >
          Edit Contact
        </button>
      </div>
    );
  };

  return (
    <div
      className="resume-document-sheet"
      style={{
        backgroundColor: '#ffffff',
        borderRadius: '12px',
        border: '1px solid #e5e7eb',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.05)',
        padding: '1.5rem 1.75rem',
        overflowY: 'auto',
      }}
    >
      {/* Pending AI Suggestions Summary Strip */}
      {mode === 'tailored' && pendingSuggestions.length > 0 && (
        <div
          className="no-print"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            padding: '10px 12px',
            marginBottom: '1rem',
            borderRadius: '8px',
            backgroundColor: '#f0fdf4',
            border: '1px solid #86efac',
          }}
        >
          <span style={{ fontSize: '0.84rem', fontWeight: 600, color: '#166534' }}>
            ✨ {pendingSuggestions.length} AI edit suggestion(s) awaiting your confirmation below
          </span>
          {onAcceptAllSuggestions && (
            <button
              type="button"
              onClick={onAcceptAllSuggestions}
              style={{
                fontSize: '0.78rem',
                padding: '4px 10px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: '#16a34a',
                color: '#ffffff',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Accept All to Tailored Resume
            </button>
          )}
        </div>
      )}

      {/* Missing Skills & Gap Summary Banner */}
      {mode === 'tailored' && (missingSkillsSummary.length > 0 || openGaps.length > 0) && (
        <div
          className="no-print"
          style={{
            marginBottom: '1rem',
            padding: '10px 12px',
            borderRadius: '8px',
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
            }}
            onClick={() => setShowGapSummary((prev) => !prev)}
          >
            <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#92400e' }}>
              🔍 Gap Summary ({missingSkillsSummary.length} missing skills · {openGaps.length} open slots)
            </span>
            <span style={{ fontSize: '0.76rem', color: '#92400e' }}>{gapToggleLabel}</span>
          </div>

          {showGapSummary && (
            <div style={{ marginTop: '8px', fontSize: '0.8rem', color: '#78350f' }}>
              {missingSkillsSummary.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '6px' }}>
                  {missingSkillsSummary.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      style={{
                        padding: '2px 8px',
                        borderRadius: '9999px',
                        backgroundColor: '#fef3c7',
                        border: '1px solid #fcd34d',
                        fontWeight: 600,
                      }}
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              )}
              <div>
                Respond to the chatbot on the right to fill any highlighted <strong>[GAP]</strong>{' '}
                slots, or click any slot to type directly.
              </div>
            </div>
          )}
        </div>
      )}

      {/* Contact Header */}
      <div
        style={{
          borderBottom: '2px solid #1e293b',
          paddingBottom: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        {renderContactHeader()}
      </div>

      {/* Visible Configured Sections */}
      {visibleSections.map((section, idx) => {
        const sectionSuggestions = getSectionLevelSuggestions(section.id);
        return (
          <section key={section.id} style={{ marginBottom: '1.15rem' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1px solid #cbd5e1',
                paddingBottom: '3px',
                marginBottom: '8px',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <h3
                style={{
                  margin: 0,
                  fontSize: '0.96rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  color: '#1e293b',
                }}
              >
                {section.heading}
              </h3>

              <SectionHeaderControls
                section={section}
                isFirst={idx === 0}
                isLast={idx === visibleSections.length - 1}
                allowVisibilityToggle={mode === 'tailored'}
                onRename={(id, heading) => {
                  onChangeDocument(patchApplier.renameSection(document, id, heading));
                }}
                onReorder={(id, dir) => {
                  onChangeDocument(patchApplier.reorderSection(document, id, dir));
                }}
                onChangeLayout={(id, nextLayout: ResumeSectionLayout) => {
                  onChangeDocument(patchApplier.updateSectionLayout(document, id, nextLayout));
                }}
                onToggleVisibility={(id) => {
                  onChangeDocument(patchApplier.toggleSectionVisibility(document, id));
                }}
                onDelete={(id) => {
                  onChangeDocument(patchApplier.deleteSection(document, id));
                }}
                onAddEntry={(id) => {
                  onChangeDocument(patchApplier.addItem(document, id));
                }}
              />
            </div>

            {section.items.map((item) => renderItemBlock(section, item))}

            {onAcceptSuggestion &&
              onRejectSuggestion &&
              sectionSuggestions.map((sug) => (
                <ResumeSuggestionDiffCard
                  key={sug.id}
                  suggestion={sug}
                  canSaveToMaster={mode === 'tailored'}
                  onAccept={onAcceptSuggestion}
                  onReject={onRejectSuggestion}
                />
              ))}
          </section>
        );
      })}

      {/* Pending AI Add-Section Suggestions */}
      {onAcceptSuggestion &&
        onRejectSuggestion &&
        addSectionSuggestions.map((sug) => (
          <ResumeSuggestionDiffCard
            key={sug.id}
            suggestion={sug}
            canSaveToMaster={mode === 'tailored'}
            onAccept={onAcceptSuggestion}
            onReject={onRejectSuggestion}
          />
        ))}

      {/* Fallback Bucket for Suggestions Targeting Hidden or Unmatched Sections */}
      {onAcceptSuggestion && onRejectSuggestion && unmatchedSuggestions.length > 0 && (
        <div
          className="no-print"
          style={{
            marginTop: '0.75rem',
            padding: '10px 12px',
            borderRadius: '8px',
            backgroundColor: '#f8fafc',
            border: '1px solid #cbd5e1',
          }}
        >
          <div
            style={{
              fontSize: '0.82rem',
              fontWeight: 700,
              color: '#334155',
              marginBottom: '6px',
            }}
          >
            Additional Pending AI Suggestions
          </div>
          {unmatchedSuggestions.map((sug) => (
            <ResumeSuggestionDiffCard
              key={sug.id}
              suggestion={sug}
              canSaveToMaster={mode === 'tailored'}
              onAccept={onAcceptSuggestion}
              onReject={onRejectSuggestion}
            />
          ))}
        </div>
      )}

      {/* Hidden Sections Tray (Tailored Mode Only, Never Printed) */}
      {hiddenSections.length > 0 && (
        <div
          className="no-print"
          style={{
            marginTop: '1rem',
            padding: '8px 12px',
            borderRadius: '8px',
            backgroundColor: '#f1f5f9',
            border: '1px solid #e2e8f0',
            fontSize: '0.78rem',
            color: '#475569',
          }}
        >
          <span style={{ fontWeight: 600, marginRight: '8px' }}>
            Hidden sections in this tailored copy:
          </span>
          {hiddenSections.map((sec) => (
            <button
              key={sec.id}
              type="button"
              onClick={() => onChangeDocument(patchApplier.toggleSectionVisibility(document, sec.id))}
              style={{ ...smallControlButtonStyle, marginRight: '6px' }}
            >
              Show {sec.heading}
            </button>
          ))}
        </div>
      )}

      {/* Configurable Section Quick-Add Toolbar */}
      <AddSectionBar
        onAddSection={(options: AddSectionOptions) => {
          onChangeDocument(patchApplier.addSection(document, options));
        }}
      />
    </div>
  );
};
