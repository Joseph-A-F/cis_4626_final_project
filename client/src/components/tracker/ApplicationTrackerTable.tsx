/**
 * @file ApplicationTrackerTable.tsx
 * @description Pending job applications table tracking application stages, elapsed days, and open resume gaps.
 *
 * Purpose:
 * Implements the application tracking dashboard described in `spec/proposal.md` so users can
 * monitor pending applications, how long ago they applied, and jump back into any tailored resume.
 *
 * How it accomplishes this:
 * 1. Displays summary counters for active drafts, pending applications, and interviews/offers.
 * 2. Renders a table with Company/Role, Stage selector, Applied Date, Time Since Applied, Open Gaps, and Actions.
 * 3. Uses `formatTimeSinceApplied()` to compute elapsed days/hours dynamically.
 */

import React from 'react';
import { ApplicationStage, JobApplicationRecord } from '../../types/resume';
import { formatTimeSinceApplied } from '../../services/storage/StorageRepository';

/**
 * Props for `ApplicationTrackerTable`.
 */
export interface ApplicationTrackerTableProps {
  applications: JobApplicationRecord[];
  activeApplicationId: string;
  onOpenApplication: (id: string) => void;
  onCreateApplication: () => void;
  onMarkAsApplied: (id: string) => void;
  onChangeStage: (id: string, stage: ApplicationStage) => void;
  onDeleteApplication: (id: string) => void;
}

const STAGE_OPTIONS: Array<{ value: ApplicationStage; label: string }> = [
  { value: 'drafting', label: 'Drafting Resume' },
  { value: 'applied', label: 'Applied (Pending)' },
  { value: 'screening', label: 'Phone / Tech Screen' },
  { value: 'interview', label: 'Interviewing' },
  { value: 'offer', label: 'Offer' },
  { value: 'rejected', label: 'Rejected' },
];

/**
 * Returns stage badge background and text colors using explicit `if/else` branches.
 */
function getStageBadgeColors(stage: ApplicationStage): { bg: string; fg: string } {
  if (stage === 'drafting') {
    return { bg: '#f1f5f9', fg: '#475569' };
  }
  if (stage === 'applied') {
    return { bg: '#dbeafe', fg: '#1e40af' };
  }
  if (stage === 'screening' || stage === 'interview') {
    return { bg: '#fef3c7', fg: '#92400e' };
  }
  if (stage === 'offer') {
    return { bg: '#dcfce7', fg: '#166534' };
  }
  return { bg: '#fee2e2', fg: '#991b1b' };
}

/**
 * Formats an ISO timestamp into a concise local date string.
 */
function formatShortDate(isoString?: string): string {
  if (!isoString) {
    return '—';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleDateString();
}

/**
 * Renders the job application tracking table and quick-create controls.
 */
export const ApplicationTrackerTable: React.FC<ApplicationTrackerTableProps> = ({
  applications,
  activeApplicationId,
  onOpenApplication,
  onCreateApplication,
  onMarkAsApplied,
  onChangeStage,
  onDeleteApplication,
}) => {
  const appliedCount = applications.filter((a) => a.stage !== 'drafting').length;
  const draftingCount = applications.filter((a) => a.stage === 'drafting').length;

  /**
   * Renders either the empty-state message or the tracked job applications table.
   */
  const renderTableContent = () => {
    if (applications.length === 0) {
      return (
        <div style={{ padding: '2.5rem', textAlign: 'center', color: '#6b7280' }}>
          No job applications tracked yet. Click <strong>+ New Job Application</strong> to clone
          your Master Resume and start tailoring!
        </div>
      );
    }

    return (
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          fontSize: '0.86rem',
          textAlign: 'left',
        }}
      >
        <thead>
          <tr
            style={{
              backgroundColor: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              color: '#475569',
              fontSize: '0.78rem',
              textTransform: 'uppercase',
              letterSpacing: '0.03em',
            }}
          >
            <th style={{ padding: '12px 14px' }}>Company &amp; Role</th>
            <th style={{ padding: '12px 14px' }}>Stage</th>
            <th style={{ padding: '12px 14px' }}>Applied On</th>
            <th style={{ padding: '12px 14px' }}>Time Since Applied</th>
            <th style={{ padding: '12px 14px' }}>Gaps / Pending Diffs</th>
            <th style={{ padding: '12px 14px', textAlign: 'right' }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {applications.map((record) => {
            const openGaps = record.tailoredResume.gaps.filter((g) => g.status === 'open').length;
            const pendingDiffs = record.pendingSuggestions.filter(
              (s) => s.status === 'pending'
            ).length;
            const stageColors = getStageBadgeColors(record.stage);
            const isActive = record.id === activeApplicationId;

            let rowBackground = '#ffffff';
            if (isActive) {
              rowBackground = '#f8fafc';
            }

            return (
              <tr
                key={record.id}
                style={{
                  borderBottom: '1px solid #f1f5f9',
                  backgroundColor: rowBackground,
                }}
              >
                <td style={{ padding: '12px 14px' }}>
                  <div style={{ fontWeight: 700, color: '#0f172a' }}>{record.company}</div>
                  <div style={{ fontSize: '0.82rem', color: '#475569' }}>{record.roleTitle}</div>
                </td>

                <td style={{ padding: '12px 14px' }}>
                  <select
                    value={record.stage}
                    onChange={(e) =>
                      onChangeStage(record.id, e.target.value as ApplicationStage)
                    }
                    aria-label={`Stage for ${record.company}`}
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      padding: '4px 8px',
                      borderRadius: '9999px',
                      border: '1px solid #cbd5e1',
                      backgroundColor: stageColors.bg,
                      color: stageColors.fg,
                      cursor: 'pointer',
                    }}
                  >
                    {STAGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </td>

                <td style={{ padding: '12px 14px', color: '#334155' }}>
                  {formatShortDate(record.appliedAt)}
                </td>

                <td style={{ padding: '12px 14px', color: '#334155', fontWeight: 500 }}>
                  {formatTimeSinceApplied(record.appliedAt)}
                </td>

                <td style={{ padding: '12px 14px', color: '#475569', fontSize: '0.8rem' }}>
                  {openGaps} gap(s) · {pendingDiffs} diff(s)
                </td>

                <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => onOpenApplication(record.id)}
                      style={{
                        fontSize: '0.76rem',
                        padding: '4px 10px',
                        borderRadius: '6px',
                        border: '1px solid #bfdbfe',
                        backgroundColor: '#eff6ff',
                        color: '#1d4ed8',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Open Review
                    </button>

                    {record.stage === 'drafting' && (
                      <button
                        type="button"
                        onClick={() => onMarkAsApplied(record.id)}
                        style={{
                          fontSize: '0.76rem',
                          padding: '4px 10px',
                          borderRadius: '6px',
                          border: 'none',
                          backgroundColor: '#16a34a',
                          color: '#ffffff',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Mark Applied
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onDeleteApplication(record.id)}
                      style={{
                        fontSize: '0.76rem',
                        padding: '4px 8px',
                        borderRadius: '6px',
                        border: '1px solid #fecaca',
                        backgroundColor: '#ffffff',
                        color: '#b91c1c',
                        cursor: 'pointer',
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  };

  return (
    <div style={{ maxWidth: '1160px', margin: '0 auto', display: 'grid', gap: '1rem' }}>
      <div
        className="card"
        style={{
          padding: '1rem 1.25rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '1.15rem', color: '#111827' }}>
            Job Applications Tracker
          </h2>
          <p style={{ margin: '2px 0 0 0', fontSize: '0.84rem', color: '#4b5563' }}>
            {appliedCount} submitted application(s) · {draftingCount} resume draft(s) in progress
          </p>
        </div>

        <button
          type="button"
          onClick={onCreateApplication}
          style={{
            fontSize: '0.84rem',
            padding: '7px 14px',
            borderRadius: '8px',
            border: 'none',
            backgroundColor: '#2563eb',
            color: '#ffffff',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          + New Job Application
        </button>
      </div>

      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        {renderTableContent()}
      </div>
    </div>
  );
};
