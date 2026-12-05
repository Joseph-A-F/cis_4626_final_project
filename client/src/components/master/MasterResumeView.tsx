/**
 * @file MasterResumeView.tsx
 * @description View for editing, importing from PDF, and configuring the user's canonical Master Resume.
 *
 * Purpose:
 * Allows the user to maintain their foundational Master Resume—uploading an existing resume PDF,
 * configuring custom sections, updating contact info, and refining bullets—before cloning tailored copies.
 *
 * How it accomplishes this:
 * 1. Renders a header toolbar with `ResumeImportButton`, Undo Import, Reset Starter Template, and New Job CTA.
 * 2. Reuses `ResumeDocumentPane` in `master` mode for consistent inline editing and section configuration.
 */

import React, { useState } from 'react';
import { ResumeDocument } from '../../types/resume';
import { ResumeImportResponse } from '../../services/resume/ResumeImportService';
import { ResumeDocumentPane } from '../resume/ResumeDocumentPane';
import { ResumeImportButton } from '../resume/ResumeImportButton';

/**
 * Props for `MasterResumeView`.
 */
export interface MasterResumeViewProps {
  /** Current Master Resume persisted in `localStorage`. */
  masterResume: ResumeDocument;
  /** Callback invoked whenever the user modifies the Master Resume. */
  onChangeMasterResume: (nextDoc: ResumeDocument) => void;
  /** Resets the Master Resume back to the default starter template. */
  onResetDefault: () => void;
  /** Creates a new tailored job application from this Master Resume and opens the Review workspace. */
  onStartJobApplication: () => void;
}

/**
 * Master Resume management screen with PDF upload import, section config, and inline editing.
 */
export const MasterResumeView: React.FC<MasterResumeViewProps> = ({
  masterResume,
  onChangeMasterResume,
  onResetDefault,
  onStartJobApplication,
}) => {
  const [previousMaster, setPreviousMaster] = useState<ResumeDocument | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  /**
   * Applies an imported resume PDF onto the Master Resume while retaining a one-click undo snapshot.
   */
  const handleImportedPdf = (result: ResumeImportResponse) => {
    setPreviousMaster(masterResume);
    setImportError(null);

    const appliedDoc: ResumeDocument = {
      ...result.resume,
      id: 'master-resume',
      title: 'Master Resume',
    };
    onChangeMasterResume(appliedDoc);
    setImportNotice(
      `Imported resume applied (${result.resume.sections.length} section(s) parsed via ${result.parserLabel}).`
    );
  };

  /**
   * Reverts the Master Resume back to its pre-import state.
   */
  const handleUndoImport = () => {
    if (previousMaster) {
      onChangeMasterResume(previousMaster);
      setPreviousMaster(null);
      setImportNotice('Reverted to previous Master Resume.');
    }
  };

  return (
    <div style={{ maxWidth: '980px', margin: '0 auto', display: 'grid', gap: '1rem' }}>
      <div
        className="card no-print"
        style={{
          padding: '0.9rem 1.25rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '1.1rem', color: '#111827' }}>
            Master Resume Configuration
          </h2>
          <p style={{ margin: '2px 0 0 0', fontSize: '0.84rem', color: '#4b5563' }}>
            Upload your current resume PDF or edit sections below. Every new job application clones
            this Master Resume.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <ResumeImportButton
            label="📄 Upload Resume PDF"
            onImported={handleImportedPdf}
            onError={(msg) => {
              setImportNotice(null);
              setImportError(msg);
            }}
          />

          <button
            type="button"
            onClick={onResetDefault}
            style={{
              fontSize: '0.8rem',
              padding: '6px 12px',
              borderRadius: '7px',
              border: '1px solid #d1d5db',
              backgroundColor: '#ffffff',
              color: '#374151',
              cursor: 'pointer',
            }}
          >
            Reset Starter Template
          </button>

          <button
            type="button"
            onClick={onStartJobApplication}
            style={{
              fontSize: '0.82rem',
              padding: '6px 14px',
              borderRadius: '7px',
              border: 'none',
              backgroundColor: '#2563eb',
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            + Start Tailored Job Application →
          </button>
        </div>
      </div>

      {importError && (
        <div
          className="no-print"
          style={{
            padding: '8px 12px',
            borderRadius: '8px',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1c',
            fontSize: '0.82rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>⚠️ {importError}</span>
          <button
            type="button"
            onClick={() => setImportError(null)}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 700 }}
          >
            ×
          </button>
        </div>
      )}

      {importNotice && (
        <div
          className="no-print"
          style={{
            padding: '8px 12px',
            borderRadius: '8px',
            backgroundColor: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: '0.82rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <span>✓ {importNotice}</span>
          <div style={{ display: 'flex', gap: '8px' }}>
            {previousMaster && (
              <button
                type="button"
                onClick={handleUndoImport}
                style={{
                  fontSize: '0.76rem',
                  padding: '2px 8px',
                  borderRadius: '5px',
                  border: '1px solid #10b981',
                  backgroundColor: '#ffffff',
                  color: '#065f46',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Undo Import
              </button>
            )}
            <button
              type="button"
              onClick={() => setImportNotice(null)}
              style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 700 }}
            >
              ×
            </button>
          </div>
        </div>
      )}

      <ResumeDocumentPane
        document={masterResume}
        onChangeDocument={onChangeMasterResume}
        mode="master"
      />
    </div>
  );
};
