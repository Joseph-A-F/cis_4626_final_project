/**
 * @file ResumeSuggestionDiffCard.tsx
 * @description Inline confirmable AI diff card with Accept, Edit & Accept, Reject, and Master sync toggle.
 *
 * Purpose:
 * Ensures AI-proposed resume changes are never silently applied without user review, giving
 * the user visual original-vs-proposed diffs, rationale, inline editing before confirmation,
 * and an optional "Also save to Master Resume" checkbox.
 *
 * How it accomplishes this:
 * 1. Displays a visual diff of `originalText` vs `proposedText` alongside `rationale`.
 * 2. Lets the user toggle `saveToMaster` (defaulted on for `fill_gap` edits).
 * 3. Invokes `onAccept` (with optional user override text) or `onReject`.
 */

import React, { useState } from 'react';
import { ResumeEditSuggestion, ResumeSuggestionOperation } from '../../types/resume';

/**
 * Props for `ResumeSuggestionDiffCard`.
 */
export interface ResumeSuggestionDiffCardProps {
  suggestion: ResumeEditSuggestion;
  canSaveToMaster: boolean;
  onAccept: (
    suggestion: ResumeEditSuggestion,
    saveToMaster: boolean,
    overrideText?: string
  ) => void;
  onReject: (suggestionId: string) => void;
}

/**
 * Maps internal suggestion operation codes to concise user-facing badge labels.
 */
function formatOperationLabel(operation: ResumeSuggestionOperation): string {
  switch (operation) {
    case 'fill_gap':
      return 'Fill Gap';
    case 'replace_bullet':
      return 'Refine Bullet';
    case 'add_bullet':
      return 'Add Bullet';
    case 'insert_gap':
      return 'Flag Gap';
    case 'update_summary':
      return 'Update Summary';
    case 'add_section':
      return 'New Section';
  }
}

/**
 * Renders a confirmable inline AI edit diff card inside the left-hand resume pane.
 */
export const ResumeSuggestionDiffCard: React.FC<ResumeSuggestionDiffCardProps> = ({
  suggestion,
  canSaveToMaster,
  onAccept,
  onReject,
}) => {
  const defaultSaveToMaster = suggestion.operation === 'fill_gap';
  const [saveToMaster, setSaveToMaster] = useState<boolean>(defaultSaveToMaster);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [draftText, setDraftText] = useState<string>(suggestion.proposedText);

  const opLabel = formatOperationLabel(suggestion.operation);

  /**
   * Renders either the editable draft textarea or the read-only proposed text box.
   */
  const renderProposedContent = () => {
    if (isEditing) {
      return (
        <textarea
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          rows={3}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '7px 9px',
            fontSize: '0.84rem',
            borderRadius: '6px',
            border: '1px solid #2563eb',
            fontFamily: 'inherit',
            marginBottom: '8px',
          }}
        />
      );
    }

    return (
      <div
        style={{
          fontSize: '0.84rem',
          padding: '6px 8px',
          borderRadius: '6px',
          backgroundColor: '#f0fdf4',
          border: '1px solid #bbf7d0',
          color: '#14532d',
          marginBottom: '8px',
        }}
      >
        {suggestion.proposedText}
      </div>
    );
  };

  /**
   * Renders the optional "Also save to Master Resume" checkbox when in tailored review mode.
   */
  const renderMasterCheckbox = () => {
    if (!canSaveToMaster) {
      return <span />;
    }

    return (
      <label
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          fontSize: '0.76rem',
          color: '#334155',
          cursor: 'pointer',
        }}
      >
        <input
          type="checkbox"
          checked={saveToMaster}
          onChange={(e) => setSaveToMaster(e.target.checked)}
        />
        <span>Also save to Master Resume</span>
      </label>
    );
  };

  /**
   * Renders Accept / Edit & Accept / Reject controls depending on inline edit state.
   */
  const renderActionButtons = () => {
    if (isEditing) {
      return (
        <button
          type="button"
          onClick={() => onAccept(suggestion, saveToMaster, draftText)}
          style={{
            fontSize: '0.76rem',
            padding: '4px 12px',
            borderRadius: '6px',
            border: 'none',
            backgroundColor: '#16a34a',
            color: '#ffffff',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Save &amp; Accept
        </button>
      );
    }

    return (
      <>
        <button
          type="button"
          onClick={() => {
            setDraftText(suggestion.proposedText);
            setIsEditing(true);
          }}
          style={{
            fontSize: '0.76rem',
            padding: '4px 10px',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            backgroundColor: '#ffffff',
            color: '#334155',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Edit &amp; Accept
        </button>
        <button
          type="button"
          onClick={() => onAccept(suggestion, saveToMaster)}
          style={{
            fontSize: '0.76rem',
            padding: '4px 12px',
            borderRadius: '6px',
            border: 'none',
            backgroundColor: '#16a34a',
            color: '#ffffff',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Accept ✓
        </button>
      </>
    );
  };

  return (
    <div
      className="no-print resume-suggestion-diff-card"
      style={{
        marginTop: '6px',
        marginBottom: '8px',
        padding: '10px 12px',
        borderRadius: '8px',
        border: '1.5px solid #86efac',
        backgroundColor: '#f8fafc',
        boxShadow: '0 2px 6px rgba(22, 163, 74, 0.08)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '6px',
          gap: '8px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span
            style={{
              fontSize: '0.7rem',
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: '9999px',
              backgroundColor: '#dcfce7',
              color: '#166534',
            }}
          >
            ✨ AI Suggestion · {opLabel}
          </span>
          {suggestion.targetSectionHeading && (
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#334155' }}>
              Section: {suggestion.targetSectionHeading}
            </span>
          )}
        </div>

        <span style={{ fontSize: '0.73rem', color: '#475569' }}>{suggestion.rationale}</span>
      </div>

      {suggestion.originalText && (
        <div
          style={{
            fontSize: '0.82rem',
            padding: '6px 8px',
            borderRadius: '6px',
            backgroundColor: '#fef2f2',
            color: '#991b1b',
            textDecoration: 'line-through',
            marginBottom: '6px',
          }}
        >
          {suggestion.originalText}
        </div>
      )}

      {renderProposedContent()}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        {renderMasterCheckbox()}

        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => onReject(suggestion.id)}
            style={{
              fontSize: '0.76rem',
              padding: '4px 10px',
              borderRadius: '6px',
              border: '1px solid #fecaca',
              backgroundColor: '#ffffff',
              color: '#b91c1c',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reject
          </button>

          {renderActionButtons()}
        </div>
      </div>
    </div>
  );
};
