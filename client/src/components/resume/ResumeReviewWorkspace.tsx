/**
 * @file ResumeReviewWorkspace.tsx
 * @description Split-pane Resume Review & Tailoring workspace pairing the left-hand resume editor
 * with the right-hand AI chatbot window.
 *
 * Purpose:
 * Implements the core layout and iterative workflow from `spec/proposal.md`:
 * - Left pane: job-specific resume copied from Master Resume with inline manual editing,
 *   `[GAP]` placeholders, and confirmable AI diff cards (including optional Master Resume sync).
 * - Right pane: streaming chatbot accepting job posting PDFs/screenshots and running gap-filling Q&A.
 *
 * How it accomplishes this:
 * 1. Renders a workspace header bar with editable Company/Role fields, Print-to-PDF, and Mark as Applied.
 * 2. Wires `ChatWindow` SSE `gap_report` and `suggestion` callbacks into `ResumePatchApplier` state transitions.
 * 3. Persists every tailored resume edit, suggestion decision, and chat turn through parent store callbacks.
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ChatMessage, ProviderMetadata } from '../../types/chat';
import { EvaluationSessionMetadata } from '../../types/evaluation';
import { AutoPromptTrigger } from '../../hooks/useChatStream';
import {
  GapReportSummary,
  JobApplicationRecord,
  ResumeContextPayload,
  ResumeDocument,
  ResumeEditSuggestion,
} from '../../types/resume';
import { ResumePatchApplier } from '../../services/resume/ResumePatchApplier';
import { ResumeImportResponse } from '../../services/resume/ResumeImportService';
import { ChatWindow } from '../chat/ChatWindow';
import { ResumeDocumentPane, appendGapPromptTemplate } from './ResumeDocumentPane';
import { ResumeImportButton } from './ResumeImportButton';

export type JobApplicationUpdater =
  | JobApplicationRecord
  | ((current: JobApplicationRecord) => JobApplicationRecord);

/**
 * Props for `ResumeReviewWorkspace`.
 */
export interface ResumeReviewWorkspaceProps {
  /** Active job application record being reviewed and tailored. */
  application: JobApplicationRecord;
  /** User's current Master Resume (sent as context and updated when dual-save is checked). */
  masterResume: ResumeDocument;
  /** All tracked applications for quick job switching in the workspace header. */
  allApplications: JobApplicationRecord[];
  /** Switches to a different job application draft/record. */
  onSelectApplication: (applicationId: string) => void;
  /** Creates a brand-new job application cloned from the Master Resume. */
  onCreateNewApplication: () => void;
  /** Persists updates to the active `JobApplicationRecord` (supports functional updaters). */
  onUpdateApplication: (nextOrUpdater: JobApplicationUpdater) => void;
  /** Persists updates to the Master Resume when the user enables "Also save to Master Resume". */
  onUpdateMasterResume: (nextMaster: ResumeDocument) => void;
  /** Marks the active job application as `'applied'` and navigates or notifies. */
  onMarkAsApplied: (applicationId: string) => void;
  /** Optional evaluation profile/session metadata forwarded to chat requests. */
  evaluationMeta?: EvaluationSessionMetadata;
  /** Optional initial prompt auto-sent once for a fresh persona workspace. */
  autoPrompt?: AutoPromptTrigger;
  /** Optional callback recording UI interaction events for evaluation logs. */
  onLogInteraction?: (
    action: string,
    targetId?: string,
    detail?: string,
    metadata?: Record<string, unknown>
  ) => void;
  /** Notifies topbar whenever the active LLM provider updates during streaming or failover. */
  onActiveProviderChange?: (provider: ProviderMetadata | null) => void;
  /** Captures a pre-change resume snapshot before human edits, AI edits, or model responses. */
  onCaptureSnapshot?: (label: string, includeMaster?: boolean) => void;
}

const patchApplier = new ResumePatchApplier();

/**
 * Split-pane Resume Review workspace with live left-pane diff confirmation and right-pane AI chat.
 */
export const ResumeReviewWorkspace: React.FC<ResumeReviewWorkspaceProps> = ({
  application,
  masterResume,
  allApplications,
  onSelectApplication,
  onCreateNewApplication,
  onUpdateApplication,
  onUpdateMasterResume,
  onMarkAsApplied,
  evaluationMeta,
  autoPrompt,
  onLogInteraction,
  onActiveProviderChange,
  onCaptureSnapshot,
}) => {
  const [draftPrompt, setDraftPrompt] = useState<string>('');
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [lastImportedDoc, setLastImportedDoc] = useState<ResumeDocument | null>(null);
  const [previousTailoredDoc, setPreviousTailoredDoc] = useState<ResumeDocument | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const lastModelSnapshotAtRef = useRef<number>(0);

  const resumeContext: ResumeContextPayload = useMemo(() => {
    return {
      masterResume,
      tailoredResume: application.tailoredResume,
      jobPostingText: application.jobDescriptionText,
      company: application.company,
      roleTitle: application.roleTitle,
    };
  }, [
    masterResume,
    application.tailoredResume,
    application.jobDescriptionText,
    application.company,
    application.roleTitle,
  ]);

  /**
   * Displays a temporary confirmation toast in the workspace header.
   */
  const showToast = useCallback((msg: string) => {
    setStatusToast(msg);
    setTimeout(() => {
      setStatusToast(null);
    }, 3500);
  }, []);

  /**
   * Persists direct manual edits or section config changes on the tailored resume.
   */
  const handleDocumentChange = (nextDoc: ResumeDocument) => {
    if (onCaptureSnapshot) {
      onCaptureSnapshot('Human edit');
    }
    onUpdateApplication((current) => {
      return {
        ...current,
        tailoredResume: nextDoc,
      };
    });
  };

  /**
   * Incorporates incoming SSE `gap_report` metadata and inserts `[GAP]` slots into the tailored resume.
   */
  const handleGapReportReceived = (report: GapReportSummary) => {
    if (onCaptureSnapshot) {
      onCaptureSnapshot('Model gap report');
      lastModelSnapshotAtRef.current = Date.now();
    }
    onUpdateApplication((current) => {
      let nextDoc = current.tailoredResume;
      for (const gap of report.gaps) {
        nextDoc = patchApplier.insertGapPlaceholder(nextDoc, gap);
      }

      let nextCompany = current.company;
      if (report.company && current.company === 'Target Company') {
        nextCompany = report.company;
      }

      let nextRole = current.roleTitle;
      if (report.roleTitle && current.roleTitle === 'New Job Application') {
        nextRole = report.roleTitle;
      }

      let nextJobText = current.jobDescriptionText;
      if (report.transcribedJobText && report.transcribedJobText.trim()) {
        nextJobText = report.transcribedJobText;
      }

      let nextMissing = current.missingSkillsSummary;
      if (report.missingSkills.length > 0) {
        nextMissing = report.missingSkills;
      }

      return {
        ...current,
        company: nextCompany,
        roleTitle: nextRole,
        jobDescriptionText: nextJobText,
        missingSkillsSummary: nextMissing,
        tailoredResume: nextDoc,
      };
    });
  };

  /**
   * Queues an incoming SSE `suggestion` for explicit user confirmation on the left pane.
   */
  const handleSuggestionReceived = (suggestion: ResumeEditSuggestion) => {
    const now = Date.now();
    if (onCaptureSnapshot && now - lastModelSnapshotAtRef.current > 1000) {
      onCaptureSnapshot('Model suggestion');
      lastModelSnapshotAtRef.current = now;
    }
    onUpdateApplication((current) => {
      const alreadyQueued = current.pendingSuggestions.some((s) => s.id === suggestion.id);
      if (alreadyQueued) {
        return current;
      }

      return {
        ...current,
        pendingSuggestions: [...current.pendingSuggestions, suggestion],
      };
    });
  };

  /**
   * Applies a confirmed suggestion to the tailored resume and optionally syncs to Master Resume.
   */
  const handleAcceptSuggestion = (
    suggestion: ResumeEditSuggestion,
    saveToMaster: boolean,
    overrideText?: string
  ) => {
    const snapshotTailored = application.tailoredResume;
    if (onCaptureSnapshot) {
      onCaptureSnapshot(`AI edit (${suggestion.operation})`, saveToMaster);
    }

    onUpdateApplication((current) => {
      const updatedTailored = patchApplier.applySuggestion(
        current.tailoredResume,
        suggestion,
        overrideText
      );

      const updatedSuggestions = current.pendingSuggestions.map((s) => {
        if (s.id === suggestion.id) {
          return {
            ...s,
            status: 'accepted' as const,
          };
        }
        return s;
      });

      return {
        ...current,
        tailoredResume: updatedTailored,
        pendingSuggestions: updatedSuggestions,
      };
    });

    if (saveToMaster) {
      const updatedMaster = patchApplier.syncSuggestionToMaster(
        masterResume,
        snapshotTailored,
        suggestion,
        overrideText
      );
      onUpdateMasterResume(updatedMaster);
      showToast('Confirmed edit applied to tailored resume & saved to Master Resume.');
    } else {
      showToast('Confirmed edit applied to tailored resume.');
    }

    if (onLogInteraction) {
      onLogInteraction('suggestion_accepted', suggestion.id, suggestion.operation, {
        saveToMaster,
        editedBeforeAccept: Boolean(overrideText && overrideText !== suggestion.proposedText),
        targetSectionId: suggestion.targetSectionId,
      });
    }
  };

  /**
   * Marks a pending AI suggestion as rejected without altering the resume.
   */
  const handleRejectSuggestion = (suggestionId: string) => {
    onUpdateApplication((current) => {
      const updatedSuggestions = current.pendingSuggestions.map((s) => {
        if (s.id === suggestionId) {
          return {
            ...s,
            status: 'rejected' as const,
          };
        }
        return s;
      });

      return {
        ...current,
        pendingSuggestions: updatedSuggestions,
      };
    });

    if (onLogInteraction) {
      onLogInteraction('suggestion_rejected', suggestionId);
    }
  };

  /**
   * Accepts all currently pending AI suggestions onto the tailored resume.
   */
  const handleAcceptAllSuggestions = () => {
    const pendingCountSnapshot = application.pendingSuggestions.filter(
      (s) => s.status === 'pending'
    ).length;

    if (pendingCountSnapshot > 0 && onCaptureSnapshot) {
      onCaptureSnapshot(`Accept all AI edits (${pendingCountSnapshot})`);
    }

    onUpdateApplication((current) => {
      let nextDoc = current.tailoredResume;
      const pending = current.pendingSuggestions.filter((s) => s.status === 'pending');
      for (const sug of pending) {
        nextDoc = patchApplier.applySuggestion(nextDoc, sug);
      }

      const updatedSuggestions = current.pendingSuggestions.map((s) => {
        if (s.status === 'pending') {
          return {
            ...s,
            status: 'accepted' as const,
          };
        }
        return s;
      });

      return {
        ...current,
        tailoredResume: nextDoc,
        pendingSuggestions: updatedSuggestions,
      };
    });

    showToast(`Accepted ${pendingCountSnapshot} suggested edit(s) into tailored resume.`);
    if (onLogInteraction) {
      onLogInteraction('accepted_all_suggestions', application.id, undefined, {
        count: pendingCountSnapshot,
      });
    }
  };

  /**
   * Syncs persisted chat history turns onto `JobApplicationRecord`.
   */
  const handleMessagesChange = (messages: ChatMessage[]) => {
    onUpdateApplication((current) => {
      return {
        ...current,
        chatHistory: messages,
      };
    });
  };

  /**
   * Applies an uploaded current resume PDF directly into the left-hand resume view.
   */
  const handleImportedResumePdf = (result: ResumeImportResponse) => {
    if (onCaptureSnapshot) {
      onCaptureSnapshot('Import resume PDF');
    }
    setImportError(null);
    setPreviousTailoredDoc(application.tailoredResume);

    const appliedDoc: ResumeDocument = {
      ...result.resume,
      id: application.tailoredResume.id,
      title: `${application.company} — ${application.roleTitle}`,
    };
    setLastImportedDoc(appliedDoc);
    onUpdateApplication((current) => {
      return {
        ...current,
        tailoredResume: {
          ...result.resume,
          id: current.tailoredResume.id,
          title: `${current.company} — ${current.roleTitle}`,
        },
      };
    });
    showToast(
      `Applied uploaded resume PDF (${result.resume.sections.length} sections via ${result.parserLabel}).`
    );
  };

  /**
   * Saves the most recently imported resume PDF as the user's Master Resume too.
   */
  const handleSaveImportedAsMaster = () => {
    if (!lastImportedDoc) {
      return;
    }
    onUpdateMasterResume({
      ...lastImportedDoc,
      id: 'master-resume',
      title: 'Master Resume',
    });
    setLastImportedDoc(null);
    showToast('Saved imported resume as your Master Resume.');
  };

  /**
   * Reverts the left-hand resume view back to its pre-import snapshot.
   */
  const handleUndoImport = () => {
    if (!previousTailoredDoc) {
      return;
    }
    const restoreDoc = previousTailoredDoc;
    onUpdateApplication((current) => {
      return {
        ...current,
        tailoredResume: restoreDoc,
      };
    });
    setPreviousTailoredDoc(null);
    setLastImportedDoc(null);
    showToast('Reverted resume view to previous version.');
  };

  const openGapCount = application.tailoredResume.gaps.filter((g) => g.status === 'open').length;
  const pendingCount = application.pendingSuggestions.filter((s) => s.status === 'pending').length;
  const isApplied = application.stage !== 'drafting';

  let appliedButtonLabel = 'Mark as Applied ✓';
  let appliedButtonBg = '#16a34a';
  if (isApplied) {
    appliedButtonLabel = `Stage: ${application.stage}`;
    appliedButtonBg = '#0f766e';
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {/* Job Application Workspace Bar (Hidden when printing) */}
      <div
        className="card no-print"
        style={{
          padding: '0.75rem 1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <select
            value={application.id}
            onChange={(e) => onSelectApplication(e.target.value)}
            aria-label="Select active job application"
            style={{
              fontSize: '0.84rem',
              padding: '5px 8px',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              backgroundColor: '#f8fafc',
              fontWeight: 600,
            }}
          >
            {allApplications.map((job) => (
              <option key={job.id} value={job.id}>
                {job.company} — {job.roleTitle}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onCreateNewApplication}
            style={{
              fontSize: '0.78rem',
              padding: '5px 10px',
              borderRadius: '6px',
              border: '1px solid #bfdbfe',
              backgroundColor: '#eff6ff',
              color: '#1d4ed8',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            + New Job
          </button>

          <input
            type="text"
            value={application.company}
            onChange={(e) => {
              const nextCompany = e.target.value;
              onUpdateApplication((current) => {
                return { ...current, company: nextCompany };
              });
            }}
            aria-label="Target Company"
            placeholder="Company"
            style={{
              fontSize: '0.84rem',
              padding: '4px 8px',
              borderRadius: '6px',
              border: '1px solid #d1d5db',
              width: '140px',
            }}
          />

          <input
            type="text"
            value={application.roleTitle}
            onChange={(e) => {
              const nextRole = e.target.value;
              onUpdateApplication((current) => {
                return { ...current, roleTitle: nextRole };
              });
            }}
            aria-label="Target Role Title"
            placeholder="Role Title"
            style={{
              fontSize: '0.84rem',
              padding: '4px 8px',
              borderRadius: '6px',
              border: '1px solid #d1d5db',
              width: '175px',
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '0.75rem',
              padding: '3px 9px',
              borderRadius: '9999px',
              backgroundColor: '#fef3c7',
              color: '#92400e',
              fontWeight: 600,
            }}
          >
            {openGapCount} Open Gap(s)
          </span>
          <span
            style={{
              fontSize: '0.75rem',
              padding: '3px 9px',
              borderRadius: '9999px',
              backgroundColor: '#dcfce7',
              color: '#166534',
              fontWeight: 600,
            }}
          >
            {pendingCount} Pending Diff(s)
          </span>

          <ResumeImportButton
            label="📄 Upload Resume PDF"
            onImported={handleImportedResumePdf}
            onError={(msg) => setImportError(msg)}
          />

          <button
            type="button"
            onClick={() => window.print()}
            style={{
              fontSize: '0.8rem',
              padding: '6px 12px',
              borderRadius: '7px',
              border: '1px solid #cbd5e1',
              backgroundColor: '#ffffff',
              color: '#1e293b',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            🖨️ Print / Save PDF
          </button>

          <button
            type="button"
            onClick={() => onMarkAsApplied(application.id)}
            style={{
              fontSize: '0.8rem',
              padding: '6px 12px',
              borderRadius: '7px',
              border: 'none',
              backgroundColor: appliedButtonBg,
              color: '#ffffff',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {appliedButtonLabel}
          </button>
        </div>
      </div>

      {importError && (
        <div
          className="no-print"
          style={{
            padding: '6px 12px',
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

      {(statusToast || lastImportedDoc) && (
        <div
          className="no-print"
          style={{
            padding: '6px 12px',
            borderRadius: '8px',
            backgroundColor: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: '0.82rem',
            fontWeight: 500,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <span>✓ {statusToast || 'Resume PDF imported into left pane.'}</span>
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            {lastImportedDoc && (
              <button
                type="button"
                onClick={handleSaveImportedAsMaster}
                style={{
                  fontSize: '0.76rem',
                  padding: '2px 8px',
                  borderRadius: '5px',
                  border: '1px solid #059669',
                  backgroundColor: '#ffffff',
                  color: '#065f46',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Also save as Master Resume
              </button>
            )}
            {previousTailoredDoc && (
              <button
                type="button"
                onClick={handleUndoImport}
                style={{
                  fontSize: '0.76rem',
                  padding: '2px 8px',
                  borderRadius: '5px',
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Undo
              </button>
            )}
          </div>
        </div>
      )}

      {/* Split-Pane Layout: Resume Left, Chatbot Right */}
      <div className="split-pane-grid">
        <div className="split-pane-left">
          <ResumeDocumentPane
            document={application.tailoredResume}
            onChangeDocument={handleDocumentChange}
            mode="tailored"
            suggestions={application.pendingSuggestions}
            missingSkillsSummary={application.missingSkillsSummary}
            onAcceptSuggestion={handleAcceptSuggestion}
            onRejectSuggestion={handleRejectSuggestion}
            onAcceptAllSuggestions={handleAcceptAllSuggestions}
            onAskAiForGap={(promptText) => {
              setDraftPrompt((prev) => appendGapPromptTemplate(prev, promptText));
            }}
          />
        </div>

        <div className="split-pane-right no-print">
          <ChatWindow
            key={application.id}
            sessionKey={application.id}
            initialMessages={application.chatHistory}
            resumeContext={resumeContext}
            evaluationMeta={evaluationMeta}
            autoPrompt={autoPrompt}
            onMessagesChange={handleMessagesChange}
            onSuggestionReceived={handleSuggestionReceived}
            onGapReportReceived={handleGapReportReceived}
            draftPrompt={draftPrompt}
            onDraftPromptChange={setDraftPrompt}
            onActiveProviderChange={onActiveProviderChange}
            fullHeight
          />
        </div>
      </div>
    </div>
  );
};
