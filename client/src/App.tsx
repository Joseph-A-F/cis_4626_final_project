/**
 * @file App.tsx
 * @description Root UI shell orchestrating workspace tabs (Resume Review, Master Resume,
 * Applications Tracker), localStorage persistence, and collapsible backend health diagnostics.
 *
 * Purpose:
 * Connects the split-pane Resume Review workspace, Master Resume editor, and Pending
 * Applications Tracker inside a full-width top-tabbed layout while preserving the existing
 * `/api/health` connectivity monitor.
 *
 * How it accomplishes this:
 * 1. Initializes `MasterResumeStore` and `JobApplicationStore` from browser `localStorage` on mount.
 * 2. Checks `/api/health` via `HealthService` and renders a compact status pill with expandable details.
 * 3. Routes between `ResumeReviewWorkspace`, `MasterResumeView`, and `ApplicationTrackerTable`.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { HealthService, HealthStatus } from './services/HealthService';
import {
  JobApplicationStore,
  MasterResumeStore,
} from './services/storage/StorageRepository';
import {
  ApplicationStage,
  JobApplicationRecord,
  ResumeDocument,
} from './types/resume';
import { ResumeReviewWorkspace } from './components/resume/ResumeReviewWorkspace';
import { MasterResumeView } from './components/master/MasterResumeView';
import { ApplicationTrackerTable } from './components/tracker/ApplicationTrackerTable';

type WorkspaceTab = 'review' | 'master' | 'tracker';

const healthService = new HealthService();

/**
 * Extracts a human-readable error message from an unknown thrown value.
 */
function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    return err.message;
  }
  return fallback;
}

/**
 * Computes active vs. inactive styling for top workspace navigation tabs.
 */
function getTabButtonStyle(isActive: boolean): React.CSSProperties {
  let backgroundColor = '#ffffff';
  let color = '#4b5563';
  let borderColor = '#d1d5db';

  if (isActive) {
    backgroundColor = '#1e293b';
    color = '#ffffff';
    borderColor = '#1e293b';
  }

  return {
    fontSize: '0.84rem',
    fontWeight: 600,
    padding: '7px 14px',
    borderRadius: '8px',
    border: `1px solid ${borderColor}`,
    backgroundColor,
    color,
    cursor: 'pointer',
  };
}

/**
 * Root React component rendering the workspace navigation bar, collapsible health card, and active tab.
 */
export function App() {
  const masterStore = useMemo(() => new MasterResumeStore(), []);
  const jobStore = useMemo(() => new JobApplicationStore(), []);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('review');
  const [masterResume, setMasterResume] = useState<ResumeDocument>(() => masterStore.load());
  const [applications, setApplications] = useState<JobApplicationRecord[]>(() => {
    const existing = jobStore.getAll();
    if (existing.length > 0) {
      return existing;
    }
    const initialDraft = jobStore.createFromMaster(masterStore.load(), {
      company: 'Target Company',
      roleTitle: 'New Job Application',
      sourceLabel: 'Starter Workspace',
    });
    return [initialDraft];
  });

  const [activeApplicationId, setActiveApplicationId] = useState<string>(() => {
    return applications[0].id;
  });

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(true);
  const [showHealthDrawer, setShowHealthDrawer] = useState<boolean>(false);

  /**
   * Manually triggers a backend health ping when the user clicks "Ping Backend Again".
   */
  const handlePingBackend = async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const data = await healthService.checkHealth();
      setHealth(data);
    } catch (err) {
      setHealthError(extractErrorMessage(err, 'Failed to connect to backend server'));
    } finally {
      setHealthLoading(false);
    }
  };

  // Check backend health once on initial mount, guarding against state updates after unmount.
  useEffect(() => {
    let isCancelled = false;

    async function loadInitialHealth() {
      try {
        const data = await healthService.checkHealth();
        if (!isCancelled) {
          setHealth(data);
          setHealthError(null);
        }
      } catch (err) {
        if (!isCancelled) {
          setHealthError(extractErrorMessage(err, 'Failed to connect to backend server'));
        }
      } finally {
        if (!isCancelled) {
          setHealthLoading(false);
        }
      }
    }

    void loadInitialHealth();
    return () => {
      isCancelled = true;
    };
  }, []);

  /**
   * Persists Master Resume updates into `localStorage`.
   */
  const handleUpdateMasterResume = (nextMaster: ResumeDocument) => {
    const saved = masterStore.save(nextMaster);
    setMasterResume(saved);
  };

  /**
   * Resets Master Resume back to the default configurable starter template.
   */
  const handleResetMasterDefault = () => {
    const reset = masterStore.resetToDefault();
    setMasterResume(reset);
  };

  /**
   * Creates a new job application cloned from the Master Resume and opens the Review workspace.
   */
  const handleCreateNewApplication = () => {
    const created = jobStore.createFromMaster(masterResume);
    setApplications(jobStore.getAll());
    setActiveApplicationId(created.id);
    setActiveTab('review');
  };

  /**
   * Updates an existing `JobApplicationRecord` in `localStorage` and local state using either a
   * replacement record or a functional updater so rapid SSE callbacks never overwrite each other.
   */
  const handleUpdateApplication = useCallback(
    (
      targetId: string,
      nextOrUpdater:
        | JobApplicationRecord
        | ((current: JobApplicationRecord) => JobApplicationRecord)
    ) => {
      setApplications((prev) => {
        const current = prev.find((item) => item.id === targetId);
        let nextRecord: JobApplicationRecord;
        if (typeof nextOrUpdater === 'function') {
          if (!current) {
            return prev;
          }
          nextRecord = nextOrUpdater(current);
        } else {
          nextRecord = nextOrUpdater;
        }

        const saved = jobStore.upsert(nextRecord);
        const existsInState = prev.some((item) => item.id === saved.id);
        if (!existsInState) {
          return [saved, ...prev];
        }
        return prev.map((item) => {
          if (item.id === saved.id) {
            return saved;
          }
          return item;
        });
      });
    },
    [jobStore]
  );

  /**
   * Marks a job application as `'applied'` and navigates to the tracker table.
   */
  const handleMarkAsApplied = (id: string) => {
    jobStore.markAsApplied(id);
    setApplications(jobStore.getAll());
    setActiveTab('tracker');
  };

  /**
   * Updates the pipeline stage for a tracked job application.
   */
  const handleChangeStage = (id: string, stage: ApplicationStage) => {
    jobStore.updateStage(id, stage);
    setApplications(jobStore.getAll());
  };

  /**
   * Deletes a job application and selects a remaining draft (or seeds a fresh one).
   */
  const handleDeleteApplication = (id: string) => {
    jobStore.deleteById(id);
    let remaining = jobStore.getAll();
    if (remaining.length === 0) {
      const fresh = jobStore.createFromMaster(masterResume);
      remaining = [fresh];
    }
    setApplications(remaining);
    if (activeApplicationId === id) {
      setActiveApplicationId(remaining[0].id);
    }
  };

  const activeApplication =
    applications.find((item) => item.id === activeApplicationId) || applications[0];

  /**
   * Renders the compact backend status pill for the top navigation bar.
   */
  function renderCompactHealthBadge() {
    if (healthLoading) {
      return <span className="badge badge-loading">Backend: Connecting...</span>;
    }
    if (health) {
      return <span className="badge badge-online">Backend: Online ({health.uptimeSeconds}s)</span>;
    }
    return <span className="badge badge-error">Backend: Offline</span>;
  }

  let pingCursor = 'pointer';
  let pingLabel = 'Ping Backend Again';
  if (healthLoading) {
    pingCursor = 'not-allowed';
    pingLabel = 'Pinging Server...';
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Top Workspace Bar (Hidden when printing) */}
      <header
        className="card no-print"
        style={{
          padding: '0.85rem 1.25rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.25rem', color: '#111827', margin: 0 }}>
            Resume Builder &amp; Job Application Planner
          </h1>
          <p style={{ color: '#6b7280', margin: '2px 0 0 0', fontSize: '0.8rem' }}>
            Tailor against job postings, confirm AI diffs, and track pending applications.
          </p>
        </div>

        <nav style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setActiveTab('review')}
            style={getTabButtonStyle(activeTab === 'review')}
          >
            Resume Review
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('master')}
            style={getTabButtonStyle(activeTab === 'master')}
          >
            Master Resume
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tracker')}
            style={getTabButtonStyle(activeTab === 'tracker')}
          >
            Applications ({applications.length})
          </button>
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setShowHealthDrawer((prev) => !prev)}
            style={{
              background: 'transparent',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
            }}
            title="Click to inspect or refresh server health details"
          >
            {renderCompactHealthBadge()}
          </button>
        </div>
      </header>

      {/* Collapsible System Status Drawer */}
      {showHealthDrawer && (
        <div className="card no-print" style={{ padding: '1rem 1.25rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '0.75rem',
            }}
          >
            <h2 style={{ fontSize: '0.95rem', margin: 0, color: '#374151' }}>
              System Connectivity Diagnostics
            </h2>
            <button
              type="button"
              onClick={handlePingBackend}
              disabled={healthLoading}
              style={{
                fontSize: '0.75rem',
                padding: '4px 10px',
                borderRadius: '6px',
                border: '1px solid #d1d5db',
                backgroundColor: '#f9fafb',
                cursor: pingCursor,
              }}
            >
              {pingLabel}
            </button>
          </div>

          <div className="status-grid">
            <div className="status-item">
              <h3>Frontend (Client)</h3>
              <span className="badge badge-online">Online (Vite + React + TS)</span>
              <p style={{ fontSize: '0.82rem', color: '#6b7280', marginTop: '0.4rem', marginBottom: 0 }}>
                LocalStorage Persistence Active
              </p>
            </div>

            <div className="status-item">
              <h3>Backend (Server)</h3>
              {health && (
                <p style={{ fontSize: '0.82rem', color: '#4b5563', margin: '0.2rem 0 0 0' }}>
                  <strong>Environment:</strong> {health.environment} | <strong>Uptime:</strong>{' '}
                  {health.uptimeSeconds}s
                </p>
              )}
              {healthError && (
                <p style={{ fontSize: '0.82rem', color: '#dc2626', margin: '0.2rem 0 0 0' }}>
                  {healthError}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Active Workspace Tab */}
      {activeTab === 'review' && activeApplication && (
        <ResumeReviewWorkspace
          application={activeApplication}
          masterResume={masterResume}
          allApplications={applications}
          onSelectApplication={(id) => setActiveApplicationId(id)}
          onCreateNewApplication={handleCreateNewApplication}
          onUpdateApplication={(nextOrUpdater) => {
            handleUpdateApplication(activeApplication.id, nextOrUpdater);
          }}
          onUpdateMasterResume={handleUpdateMasterResume}
          onMarkAsApplied={handleMarkAsApplied}
        />
      )}

      {activeTab === 'master' && (
        <MasterResumeView
          masterResume={masterResume}
          onChangeMasterResume={handleUpdateMasterResume}
          onResetDefault={handleResetMasterDefault}
          onStartJobApplication={handleCreateNewApplication}
        />
      )}

      {activeTab === 'tracker' && (
        <ApplicationTrackerTable
          applications={applications}
          activeApplicationId={activeApplicationId}
          onOpenApplication={(id) => {
            setActiveApplicationId(id);
            setActiveTab('review');
          }}
          onCreateApplication={handleCreateNewApplication}
          onMarkAsApplied={handleMarkAsApplied}
          onChangeStage={handleChangeStage}
          onDeleteApplication={handleDeleteApplication}
        />
      )}
    </div>
  );
}

export default App;
