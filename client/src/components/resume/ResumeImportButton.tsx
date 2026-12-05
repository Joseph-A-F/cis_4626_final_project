/**
 * @file ResumeImportButton.tsx
 * @description Reusable button and hidden file picker for uploading a current resume PDF.
 *
 * Purpose:
 * Gives the user a one-click control in both `MasterResumeView` and `ResumeReviewWorkspace`
 * to upload their current resume PDF and apply it straight to the active resume view.
 *
 * How it accomplishes this:
 * 1. Triggers a hidden `<input type="file" accept=".pdf,application/pdf">` when clicked.
 * 2. Calls `ResumeImportService.importPdfFile()` and tracks loading state.
 * 3. Forwards parsed `ResumeImportResponse` to `onImported` or error messages to `onError`.
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  ResumeImportResponse,
  ResumeImportService,
} from '../../services/resume/ResumeImportService';

/**
 * Props for `ResumeImportButton`.
 */
export interface ResumeImportButtonProps {
  /** Button label text. */
  label?: string;
  /** Optional injected service for testing. */
  importService?: ResumeImportService;
  /** Callback invoked with the parsed resume response on success. */
  onImported: (result: ResumeImportResponse) => void;
  /** Optional callback invoked when PDF parsing or network communication fails. */
  onError?: (errorMessage: string) => void;
}

/**
 * Upload button that parses a selected resume PDF and applies it to the resume view.
 */
export const ResumeImportButton: React.FC<ResumeImportButtonProps> = ({
  label = '📄 Upload Resume PDF',
  importService,
  onImported,
  onError,
}) => {
  const resolvedService = useMemo(() => {
    if (importService) {
      return importService;
    }
    return new ResumeImportService();
  }, [importService]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isImporting, setIsImporting] = useState<boolean>(false);

  /**
   * Reads and uploads the selected resume PDF when the file picker changes.
   */
  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) {
      return;
    }

    setIsImporting(true);
    try {
      const result = await resolvedService.importPdfFile(file);
      onImported(result);
    } catch (err: unknown) {
      let message = 'Failed to import resume PDF.';
      if (err instanceof Error) {
        message = err.message;
      }
      if (onError) {
        onError(message);
      }
    } finally {
      setIsImporting(false);
    }
  };

  let buttonText = label;
  let cursorStyle = 'pointer';
  let opacity = 1;
  if (isImporting) {
    buttonText = '⏳ Parsing PDF...';
    cursorStyle = 'not-allowed';
    opacity = 0.7;
  }

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={(e) => void handleFileSelected(e)}
        style={{ display: 'none' }}
      />
      <button
        type="button"
        disabled={isImporting}
        onClick={() => fileInputRef.current?.click()}
        title="Upload your current resume PDF to populate this resume view"
        style={{
          fontSize: '0.8rem',
          padding: '6px 12px',
          borderRadius: '7px',
          border: '1px solid #bfdbfe',
          backgroundColor: '#eff6ff',
          color: '#1d4ed8',
          fontWeight: 600,
          cursor: cursorStyle,
          opacity,
        }}
      >
        {buttonText}
      </button>
    </>
  );
};
