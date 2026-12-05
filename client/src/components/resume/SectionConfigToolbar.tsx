/**
 * @file SectionConfigToolbar.tsx
 * @description Reusable UI controls for configuring resume sections (add, rename, reorder, layout, visibility, delete).
 *
 * Purpose:
 * Allows users to customize the structure of both their Master Resume and per-job tailored resumes
 * without hardcoding fixed section templates.
 *
 * How it accomplishes this:
 * 1. Exports `SectionHeaderControls` for inline renaming, up/down reordering, layout switching,
 *    visibility toggling, and deleting an individual `ResumeSection`.
 * 2. Exports `AddSectionBar` with one-click preset pills and a custom section creation form.
 */

import React, { useState } from 'react';
import {
  ResumeSection,
  ResumeSectionCategory,
  ResumeSectionLayout,
} from '../../types/resume';
import { AddSectionOptions } from '../../services/resume/ResumePatchApplier';

/**
 * Props for `SectionHeaderControls`.
 */
export interface SectionHeaderControlsProps {
  section: ResumeSection;
  isFirst: boolean;
  isLast: boolean;
  allowVisibilityToggle: boolean;
  onRename: (sectionId: string, newHeading: string) => void;
  onReorder: (sectionId: string, direction: 'up' | 'down') => void;
  onChangeLayout: (sectionId: string, layout: ResumeSectionLayout) => void;
  onToggleVisibility: (sectionId: string) => void;
  onDelete: (sectionId: string) => void;
  onAddEntry: (sectionId: string) => void;
}

const SECTION_PRESETS: Array<{
  label: string;
  category: ResumeSectionCategory;
  layout: ResumeSectionLayout;
}> = [
  { label: 'Certifications', category: 'certifications', layout: 'skill_groups' },
  { label: 'Leadership', category: 'custom', layout: 'entries' },
  { label: 'Volunteer Work', category: 'custom', layout: 'entries' },
  { label: 'Publications', category: 'custom', layout: 'entries' },
];

const iconButtonStyle: React.CSSProperties = {
  fontSize: '0.72rem',
  padding: '2px 7px',
  borderRadius: '5px',
  border: '1px solid #d1d5db',
  backgroundColor: '#ffffff',
  color: '#374151',
  cursor: 'pointer',
};

/**
 * Inline toolbar rendered alongside each resume section header (hidden when printing).
 */
export const SectionHeaderControls: React.FC<SectionHeaderControlsProps> = ({
  section,
  isFirst,
  isLast,
  allowVisibilityToggle,
  onRename,
  onReorder,
  onChangeLayout,
  onToggleVisibility,
  onDelete,
  onAddEntry,
}) => {
  const [isRenaming, setIsRenaming] = useState<boolean>(false);
  const [draftHeading, setDraftHeading] = useState<string>(section.heading);

  /**
   * Commits the renamed heading and exits inline rename mode.
   */
  const handleSaveRename = () => {
    const trimmed = draftHeading.trim();
    if (trimmed) {
      onRename(section.id, trimmed);
    }
    setIsRenaming(false);
  };

  if (isRenaming) {
    return (
      <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <input
          type="text"
          value={draftHeading}
          onChange={(e) => setDraftHeading(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              handleSaveRename();
            }
          }}
          style={{
            fontSize: '0.8rem',
            padding: '3px 8px',
            borderRadius: '5px',
            border: '1px solid #2563eb',
          }}
        />
        <button type="button" onClick={handleSaveRename} style={iconButtonStyle}>
          Save
        </button>
        <button
          type="button"
          onClick={() => {
            setDraftHeading(section.heading);
            setIsRenaming(false);
          }}
          style={iconButtonStyle}
        >
          Cancel
        </button>
      </div>
    );
  }

  let upCursor = 'pointer';
  let upOpacity = 1;
  if (isFirst) {
    upCursor = 'not-allowed';
    upOpacity = 0.45;
  }

  let downCursor = 'pointer';
  let downOpacity = 1;
  if (isLast) {
    downCursor = 'not-allowed';
    downOpacity = 0.45;
  }

  return (
    <div
      className="no-print"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
        flexWrap: 'wrap',
      }}
    >
      <button
        type="button"
        onClick={() => onAddEntry(section.id)}
        title="Add entry to this section"
        style={iconButtonStyle}
      >
        + Entry
      </button>

      <button
        type="button"
        onClick={() => {
          setDraftHeading(section.heading);
          setIsRenaming(true);
        }}
        title="Rename section heading"
        style={iconButtonStyle}
      >
        Rename
      </button>

      <select
        value={section.layout}
        onChange={(e) => onChangeLayout(section.id, e.target.value as ResumeSectionLayout)}
        title="Section layout format"
        style={{
          fontSize: '0.72rem',
          padding: '2px 4px',
          borderRadius: '5px',
          border: '1px solid #d1d5db',
          backgroundColor: '#ffffff',
          color: '#374151',
        }}
      >
        <option value="entries">Entries</option>
        <option value="prose">Prose</option>
        <option value="skill_groups">Skill Groups</option>
      </select>

      <button
        type="button"
        disabled={isFirst}
        onClick={() => onReorder(section.id, 'up')}
        title="Move section up"
        style={{ ...iconButtonStyle, cursor: upCursor, opacity: upOpacity }}
      >
        ↑
      </button>

      <button
        type="button"
        disabled={isLast}
        onClick={() => onReorder(section.id, 'down')}
        title="Move section down"
        style={{ ...iconButtonStyle, cursor: downCursor, opacity: downOpacity }}
      >
        ↓
      </button>

      {allowVisibilityToggle && (
        <button
          type="button"
          onClick={() => onToggleVisibility(section.id)}
          title="Hide section from this tailored copy without deleting"
          style={iconButtonStyle}
        >
          Hide
        </button>
      )}

      <button
        type="button"
        onClick={() => onDelete(section.id)}
        title="Delete section"
        style={{ ...iconButtonStyle, color: '#b91c1c', borderColor: '#fecaca' }}
      >
        ×
      </button>
    </div>
  );
};

/**
 * Props for `AddSectionBar`.
 */
export interface AddSectionBarProps {
  onAddSection: (options: AddSectionOptions) => void;
}

/**
 * Bottom toolbar allowing users to append preset or custom sections to their resume.
 */
export const AddSectionBar: React.FC<AddSectionBarProps> = ({ onAddSection }) => {
  const [showCustomForm, setShowCustomForm] = useState<boolean>(false);
  const [heading, setHeading] = useState<string>('');
  const [layout, setLayout] = useState<ResumeSectionLayout>('entries');

  /**
   * Submits the custom section form when a non-empty heading is entered.
   */
  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = heading.trim();
    if (!trimmed) {
      return;
    }

    onAddSection({
      heading: trimmed,
      category: 'custom',
      layout,
      isCustom: true,
    });
    setHeading('');
    setShowCustomForm(false);
  };

  return (
    <div
      className="no-print"
      style={{
        marginTop: '1.25rem',
        padding: '0.85rem 1rem',
        borderRadius: '8px',
        border: '1px dashed #cbd5e1',
        backgroundColor: '#f8fafc',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569' }}>
          Configure Sections — Quick Add:
        </span>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {SECTION_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() =>
                onAddSection({
                  heading: preset.label,
                  category: preset.category,
                  layout: preset.layout,
                  isCustom: true,
                })
              }
              style={iconButtonStyle}
            >
              + {preset.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setShowCustomForm((prev) => !prev)}
            style={{
              ...iconButtonStyle,
              backgroundColor: '#eff6ff',
              borderColor: '#bfdbfe',
              color: '#1d4ed8',
              fontWeight: 600,
            }}
          >
            + Custom Section
          </button>
        </div>
      </div>

      {showCustomForm && (
        <form
          onSubmit={handleCreateCustom}
          style={{
            display: 'flex',
            gap: '8px',
            marginTop: '10px',
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          <input
            type="text"
            value={heading}
            onChange={(e) => setHeading(e.target.value)}
            placeholder="Section title (e.g. Awards, Open Source)"
            style={{
              flex: 1,
              minWidth: '180px',
              fontSize: '0.82rem',
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
            }}
          />
          <select
            value={layout}
            onChange={(e) => setLayout(e.target.value as ResumeSectionLayout)}
            style={{
              fontSize: '0.82rem',
              padding: '5px 8px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              backgroundColor: '#ffffff',
            }}
          >
            <option value="entries">Entries (Title + Bullets)</option>
            <option value="prose">Prose Paragraph</option>
            <option value="skill_groups">Skill / Tag Groups</option>
          </select>
          <button
            type="submit"
            style={{
              fontSize: '0.8rem',
              padding: '5px 12px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: '#2563eb',
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Add Section
          </button>
        </form>
      )}
    </div>
  );
};
