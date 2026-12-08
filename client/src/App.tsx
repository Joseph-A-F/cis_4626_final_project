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

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChatService } from './services/ChatService';
import { EvaluationService } from './services/EvaluationService';
import { HealthService, HealthStatus } from './services/HealthService';
import {
  ResumeEditSnapshot,
  ResumeSnapshotManager,
} from './services/resume/ResumeSnapshotManager';
import {
  ActiveProfileStore,
  JobApplicationStore,
  MasterResumeStore,
  buildProfileStorageKeys,
  clearAllAppLocalStorage,
} from './services/storage/StorageRepository';
import { getProviderTheme } from './theme/providerThemes';
import { ProviderMetadata } from './types/chat';
import { AutoPromptTrigger } from './hooks/useChatStream';
import {
  EvaluationPersonaPreset,
  EvaluationSessionMetadata,
} from './types/evaluation';
import {
  ApplicationStage,
  JobApplicationRecord,
  ResumeDocument,
} from './types/resume';
import { ProviderBadge } from './components/chat/ProviderBadge';
import { ProfileAccountSelector } from './components/evaluation/ProfileAccountSelector';
import { ResumeReviewWorkspace } from './components/resume/ResumeReviewWorkspace';
import { MasterResumeView } from './components/master/MasterResumeView';
import { ApplicationTrackerTable } from './components/tracker/ApplicationTrackerTable';

type WorkspaceTab = 'review' | 'master' | 'tracker';

const healthService = new HealthService();
const evaluationService = new EvaluationService();
const topbarChatService = new ChatService();
const snapshotManager = new ResumeSnapshotManager();

/**
 * Computes styling for the topbar Undo button without inline ternaries.
 */
function getTopbarUndoButtonStyle(hasSnapshots: boolean): React.CSSProperties {
  let backgroundColor = '#f8fafc';
  let borderColor = '#cbd5e1';
  let color = '#94a3b8';
  let cursor = 'not-allowed';

  if (hasSnapshots) {
    backgroundColor = '#fffbeb';
    borderColor = '#f59e0b';
    color = '#92400e';
    cursor = 'pointer';
  }

  return {
    fontSize: '0.75rem',
    padding: '4px 10px',
    borderRadius: '6px',
    border: `1px solid ${borderColor}`,
    backgroundColor,
    color,
    fontWeight: 600,
    cursor,
  };
}

/**
 * Resolves or generates a stable per-tab session ID stored in `sessionStorage`.
 */
function resolveEvaluationSessionId(): string {
  const storageKey = 'cis4626.eval_session_id';
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const existing = window.sessionStorage.getItem(storageKey);
      if (existing && existing.trim()) {
        return existing.trim();
      }
      const nowMs = Date.now();
      const randVal = Math.random();
      const randBase36 = randVal.toString(36);
      const suffix = randBase36.slice(2, 7);
      const created = `sess-${nowMs.toString(36)}-${suffix}`;
      window.sessionStorage.setItem(storageKey, created);
      return created;
    }
  } catch {
    // Ignore restricted sessionStorage access.
  }
  const fallbackMs = Date.now();
  return `sess-${fallbackMs.toString(36)}`;
}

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
  const activeProfileStore = useMemo(() => new ActiveProfileStore(), []);
  const sessionId = useMemo(() => resolveEvaluationSessionId(), []);
  const [activeProfileId, setActiveProfileId] = useState<string>(() => activeProfileStore.load());
  const [personas, setPersonas] = useState<EvaluationPersonaPreset[]>([]);
  const [personasLoading, setPersonasLoading] = useState<boolean>(true);
  const [autoPrompt, setAutoPrompt] = useState<AutoPromptTrigger | undefined>(undefined);

  const masterStore = useMemo(() => {
    const keys = buildProfileStorageKeys(activeProfileId);
    const matchingPersona = personas.find((preset) => preset.id === activeProfileId);
    if (matchingPersona) {
      return new MasterResumeStore(undefined, keys.masterKey, () => matchingPersona.masterResume);
    }
    return new MasterResumeStore(undefined, keys.masterKey);
  }, [activeProfileId, personas]);

  const jobStore = useMemo(() => {
    const keys = buildProfileStorageKeys(activeProfileId);
    return new JobApplicationStore(undefined, undefined, keys.jobsKey);
  }, [activeProfileId]);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('review');
  const [masterResume, setMasterResume] = useState<ResumeDocument>(() => {
    const keys = buildProfileStorageKeys(activeProfileStore.load());
    const initialStore = new MasterResumeStore(undefined, keys.masterKey);
    return initialStore.load();
  });
  const [applications, setApplications] = useState<JobApplicationRecord[]>(() => {
    const initialProfileId = activeProfileStore.load();
    const keys = buildProfileStorageKeys(initialProfileId);
    const initialMasterStore = new MasterResumeStore(undefined, keys.masterKey);
    const initialMaster = initialMasterStore.load();
    const initialJobStore = new JobApplicationStore(undefined, undefined, keys.jobsKey);
    const existing = initialJobStore.getAll();
    if (existing.length > 0) {
      return existing;
    }
    const initialDraft = initialJobStore.createFromMaster(initialMaster, {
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
  const [topbarProvider, setTopbarProvider] = useState<ProviderMetadata | null>(null);
  const [workspaceResetEpoch, setWorkspaceResetEpoch] = useState<number>(0);
  const [wipeNotice, setWipeNotice] = useState<string | null>(null);
  const [snapshotsByProfile, setSnapshotsByProfile] = useState<
    Record<string, ResumeEditSnapshot[]>
  >({});

  const masterResumeRef = useRef<ResumeDocument>(masterResume);
  const applicationsRef = useRef<JobApplicationRecord[]>(applications);
  useEffect(() => {
    masterResumeRef.current = masterResume;
  }, [masterResume]);
  useEffect(() => {
    applicationsRef.current = applications;
  }, [applications]);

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

  // Load server-defined evaluation persona presets on initial mount.
  useEffect(() => {
    let isCancelled = false;

    async function loadPersonas() {
      try {
        const list = await evaluationService.getPersonas();
        if (!isCancelled) {
          setPersonas(list);
        }
      } catch {
        // Leave persona list empty if backend is offline.
      } finally {
        if (!isCancelled) {
          setPersonasLoading(false);
        }
      }
    }

    void loadPersonas();
    return () => {
      isCancelled = true;
    };
  }, []);

  // Load the primary configured LLM provider on mount so the topbar always shows the active model.
  useEffect(() => {
    let isCancelled = false;

    async function loadInitialActiveModel() {
      try {
        const models = await topbarChatService.getAvailableModels();
        if (isCancelled) {
          return;
        }
        const firstReady = models.find((m) => m.configured);
        if (firstReady) {
          const providerId = firstReady.providerId || 'mock';
          const theme = getProviderTheme(providerId);
          setTopbarProvider((existing) => {
            if (existing) {
              return existing;
            }
            return {
              id: providerId,
              brandName: firstReady.brandName || theme.brandName,
              brandColor: theme.primaryColor,
              model: firstReady.model || firstReady.rawId,
            };
          });
        }
      } catch {
        // Ignore model diagnostic fetch errors when backend is offline.
      }
    }

    void loadInitialActiveModel();
    return () => {
      isCancelled = true;
    };
  }, []);

  /**
   * Records a UI interaction event in the server evaluation JSON log.
   */
  const logUiInteraction = useCallback(
    (
      action: string,
      targetId?: string,
      detail?: string,
      metadata?: Record<string, unknown>
    ) => {
      let profileMode: 'user' | 'persona' = 'user';
      let personaId: string | undefined;
      if (activeProfileId !== 'user') {
        profileMode = 'persona';
        personaId = activeProfileId;
      }

      void evaluationService.logInteraction({
        profileMode,
        sessionId,
        personaId,
        applicationId: activeApplicationId,
        action,
        targetId,
        detail,
        metadata,
      });
    },
    [activeProfileId, activeApplicationId, sessionId]
  );

  /**
   * Switches between the user's personal profile and a server-defined evaluation persona.
   */
  const handleSelectProfile = (nextProfileId: string) => {
    const savedProfileId = activeProfileStore.save(nextProfileId);
    setActiveProfileId(savedProfileId);

    const keys = buildProfileStorageKeys(savedProfileId);
    if (savedProfileId === 'user') {
      const userMasterStore = new MasterResumeStore(undefined, keys.masterKey);
      const userJobStore = new JobApplicationStore(undefined, undefined, keys.jobsKey);
      const userMaster = userMasterStore.load();
      let userApps = userJobStore.getAll();
      if (userApps.length === 0) {
        userApps = [
          userJobStore.createFromMaster(userMaster, {
            company: 'Target Company',
            roleTitle: 'New Job Application',
            sourceLabel: 'Starter Workspace',
          }),
        ];
      }
      setMasterResume(userMaster);
      setApplications(userApps);
      setActiveApplicationId(userApps[0].id);
      setAutoPrompt(undefined);
      void evaluationService.logInteraction({
        profileMode: 'user',
        sessionId,
        applicationId: userApps[0].id,
        action: 'persona_switched',
        targetId: 'user',
        detail: 'Switched back to user personal profile.',
      });
      return;
    }

    const preset = personas.find((item) => item.id === savedProfileId);
    if (!preset) {
      return;
    }

    const personaMasterStore = new MasterResumeStore(
      undefined,
      keys.masterKey,
      () => preset.masterResume
    );
    const personaJobStore = new JobApplicationStore(undefined, undefined, keys.jobsKey);
    const loadedMaster = personaMasterStore.load();
    let personaApps = personaJobStore.getAll();

    if (personaApps.length === 0) {
      const savedPresetMaster = personaMasterStore.save(preset.masterResume);
      const seededJob = personaJobStore.createFromMaster(savedPresetMaster, {
        company: preset.targetCompany,
        roleTitle: preset.targetRoleTitle,
        sourceLabel: `Persona Preset (${preset.shortTag})`,
        jobDescriptionText: preset.jobDescriptionText,
      });
      setMasterResume(savedPresetMaster);
      personaApps = [seededJob];
    } else {
      setMasterResume(loadedMaster);
    }

    const targetJob = personaApps[0];
    setApplications(personaApps);
    setActiveApplicationId(targetJob.id);
    setActiveTab('review');

    if (targetJob.chatHistory.length === 0) {
      setAutoPrompt({
        key: `${preset.id}:${targetJob.id}:${Date.now()}`,
        text: preset.initialReviewPrompt,
        personaId: preset.id,
      });
    } else {
      setAutoPrompt(undefined);
    }

    void evaluationService.logInteraction({
      profileMode: 'persona',
      sessionId,
      personaId: preset.id,
      applicationId: targetJob.id,
      action: 'persona_switched',
      targetId: preset.id,
      detail: `Switched to ${preset.label}.`,
    });
  };

  /**
   * Resets an evaluation persona back to its server preset and re-triggers the auto-review prompt.
   */
  const handleResetPersona = (personaId: string) => {
    const preset = personas.find((item) => item.id === personaId);
    if (!preset) {
      return;
    }

    const keys = buildProfileStorageKeys(preset.id);
    const personaMasterStore = new MasterResumeStore(
      undefined,
      keys.masterKey,
      () => preset.masterResume
    );
    const personaJobStore = new JobApplicationStore(undefined, undefined, keys.jobsKey);
    personaMasterStore.clear();
    personaJobStore.clearAll();

    const freshMaster = personaMasterStore.save(preset.masterResume);
    const freshJob = personaJobStore.createFromMaster(freshMaster, {
      company: preset.targetCompany,
      roleTitle: preset.targetRoleTitle,
      sourceLabel: `Persona Preset (${preset.shortTag})`,
      jobDescriptionText: preset.jobDescriptionText,
    });

    setMasterResume(freshMaster);
    setApplications([freshJob]);
    setActiveApplicationId(freshJob.id);
    setActiveTab('review');
    setAutoPrompt({
      key: `${preset.id}:${freshJob.id}:${Date.now()}`,
      text: preset.initialReviewPrompt,
      personaId: preset.id,
    });

    void evaluationService.logInteraction({
      profileMode: 'persona',
      sessionId,
      personaId: preset.id,
      applicationId: freshJob.id,
      action: 'persona_reset',
      targetId: preset.id,
      detail: `Reset preset for ${preset.label}.`,
    });
  };

  /**
   * Persists Master Resume updates into `localStorage`.
   */
  const handleUpdateMasterResume = useCallback(
    (nextMaster: ResumeDocument) => {
      const saved = masterStore.save(nextMaster);
      masterResumeRef.current = saved;
      setMasterResume(saved);
    },
    [masterStore]
  );

  /**
   * Captures a resume snapshot before an AI edit, human edit, or model response.
   */
  const captureResumeSnapshot = useCallback(
    (
      label: string,
      options: {
        targetScope?: 'application' | 'master';
        applicationId?: string;
        includeMaster?: boolean;
      } = {}
    ) => {
      let scope: 'application' | 'master' = 'application';
      if (options.targetScope === 'master') {
        scope = 'master';
      }

      if (scope === 'master') {
        const masterSnap = snapshotManager.createSnapshot(
          label,
          masterResumeRef.current,
          [],
          masterResumeRef.current,
          { targetScope: 'master' }
        );
        setSnapshotsByProfile((prev) => {
          const existing = prev[activeProfileId] || [];
          return {
            ...prev,
            [activeProfileId]: snapshotManager.pushSnapshot(existing, masterSnap),
          };
        });
        return;
      }

      const currentApps = applicationsRef.current;
      let targetAppId = activeApplicationId;
      if (options.applicationId) {
        targetAppId = options.applicationId;
      }
      const targetApp =
        currentApps.find((item) => item.id === targetAppId) || currentApps[0];
      if (!targetApp) {
        return;
      }

      let masterToCapture: ResumeDocument | undefined;
      if (options.includeMaster) {
        masterToCapture = masterResumeRef.current;
      }

      const appSnap = snapshotManager.createSnapshot(
        label,
        targetApp.tailoredResume,
        targetApp.pendingSuggestions,
        masterToCapture,
        { targetScope: 'application', applicationId: targetApp.id }
      );
      setSnapshotsByProfile((prev) => {
        const existing = prev[activeProfileId] || [];
        return {
          ...prev,
          [activeProfileId]: snapshotManager.pushSnapshot(existing, appSnap),
        };
      });
    },
    [activeProfileId, activeApplicationId]
  );

  /**
   * Captures a snapshot before Master Resume edits initiated in `MasterResumeView`.
   */
  const handleMasterViewChange = (nextMaster: ResumeDocument) => {
    captureResumeSnapshot('Human edit (Master Resume)', { targetScope: 'master' });
    handleUpdateMasterResume(nextMaster);
  };

  /**
   * Resets Master Resume back to the default configurable starter template.
   */
  const handleResetMasterDefault = () => {
    captureResumeSnapshot('Reset Master Resume', { targetScope: 'master' });
    const reset = masterStore.resetToDefault();
    masterResumeRef.current = reset;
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
    logUiInteraction('created_application', created.id);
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
        let nextList: JobApplicationRecord[];
        if (!existsInState) {
          nextList = [saved, ...prev];
        } else {
          nextList = prev.map((item) => {
            if (item.id === saved.id) {
              return saved;
            }
            return item;
          });
        }
        applicationsRef.current = nextList;
        return nextList;
      });
    },
    [jobStore]
  );

  const currentSnapshots = useMemo(() => {
    const list = snapshotsByProfile[activeProfileId];
    if (list) {
      return list;
    }
    return [];
  }, [snapshotsByProfile, activeProfileId]);

  /**
   * Walks back the latest resume snapshot (AI edit, human edit, or model response).
   */
  const handleUndoResumeChange = useCallback(() => {
    const existingStack = snapshotsByProfile[activeProfileId] || [];
    const { popped, remaining } = snapshotManager.popSnapshot(existingStack);
    if (!popped) {
      return;
    }

    setSnapshotsByProfile((prev) => {
      return {
        ...prev,
        [activeProfileId]: remaining,
      };
    });

    if (popped.targetScope === 'master' && popped.masterResume) {
      handleUpdateMasterResume(popped.masterResume);
      setActiveTab('master');
    } else {
      let restoreAppId = activeApplicationId;
      if (popped.applicationId) {
        restoreAppId = popped.applicationId;
      }
      handleUpdateApplication(restoreAppId, (current) => {
        return {
          ...current,
          tailoredResume: popped.tailoredResume,
          pendingSuggestions: popped.pendingSuggestions,
        };
      });
      if (popped.masterResume) {
        handleUpdateMasterResume(popped.masterResume);
      }
      setActiveApplicationId(restoreAppId);
      setActiveTab('review');
    }

    setWipeNotice(`Undid: ${popped.label}`);
    setTimeout(() => {
      setWipeNotice(null);
    }, 3500);
    logUiInteraction('resume_snapshot_undone', popped.id, popped.label);
  }, [
    snapshotsByProfile,
    activeProfileId,
    activeApplicationId,
    handleUpdateApplication,
    handleUpdateMasterResume,
    logUiInteraction,
  ]);

  // Global Ctrl+Z / Cmd+Z shortcut walking back resume snapshots outside active text inputs.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const targetObj = event.target as { tagName?: string; isContentEditable?: boolean } | null;
      const shouldUndo = snapshotManager.isUndoShortcut({
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        key: event.key,
        target: targetObj,
      });

      if (shouldUndo && currentSnapshots.length > 0) {
        event.preventDefault();
        handleUndoResumeChange();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [currentSnapshots.length, handleUndoResumeChange]);

  /**
   * Marks a job application as `'applied'` and navigates to the tracker table.
   */
  const handleMarkAsApplied = (id: string) => {
    jobStore.markAsApplied(id);
    setApplications(jobStore.getAll());
    setActiveTab('tracker');
    logUiInteraction('marked_applied', id);
  };

  /**
   * Updates the pipeline stage for a tracked job application.
   */
  const handleChangeStage = (id: string, stage: ApplicationStage) => {
    jobStore.updateStage(id, stage);
    setApplications(jobStore.getAll());
    logUiInteraction('stage_changed', id, stage);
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

  /**
   * Wipes all persisted localStorage session data (user resume, apps, persona caches, token counters)
   * and re-initializes the workspace from a clean starter template.
   */
  const handleWipeSessionData = () => {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      const confirmed = window.confirm(
        'Wipe all locally stored resumes, job applications, persona drafts, and token counters?'
      );
      if (!confirmed) {
        return;
      }
    }

    const removedKeys = clearAllAppLocalStorage();
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem('cis4626.eval_session_id');
      }
    } catch {
      // Ignore restricted sessionStorage access.
    }

    setActiveProfileId('user');
    const userKeys = buildProfileStorageKeys('user');
    const freshMasterStore = new MasterResumeStore(undefined, userKeys.masterKey);
    const freshJobStore = new JobApplicationStore(undefined, undefined, userKeys.jobsKey);

    const freshMaster = freshMasterStore.resetToDefault();
    const freshDraft = freshJobStore.createFromMaster(freshMaster, {
      company: 'Target Company',
      roleTitle: 'New Job Application',
      sourceLabel: 'Starter Workspace',
    });

    setMasterResume(freshMaster);
    setApplications([freshDraft]);
    setActiveApplicationId(freshDraft.id);
    setAutoPrompt(undefined);
    setActiveTab('review');
    setSnapshotsByProfile({});
    setWorkspaceResetEpoch((prev) => prev + 1);
    setWipeNotice(`Cleared ${removedKeys} local storage session item(s).`);
    setTimeout(() => {
      setWipeNotice(null);
    }, 4000);

    logUiInteraction('wiped_local_storage', 'user', `Removed ${removedKeys} keys`);
  };

  const activeApplication =
    applications.find((item) => item.id === activeApplicationId) || applications[0];

  const evaluationMeta: EvaluationSessionMetadata = useMemo(() => {
    let profileMode: 'user' | 'persona' = 'user';
    let personaId: string | undefined;
    if (activeProfileId !== 'user') {
      profileMode = 'persona';
      personaId = activeProfileId;
    }

    let applicationId: string | undefined;
    if (activeApplication) {
      applicationId = activeApplication.id;
    }

    return {
      profileMode,
      sessionId,
      personaId,
      applicationId,
    };
  }, [activeProfileId, activeApplication, sessionId]);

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

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {topbarProvider && (
            <ProviderBadge
              providerId={topbarProvider.id}
              brandName={topbarProvider.brandName}
              model={topbarProvider.model}
            />
          )}
          {!topbarProvider && (
            <span className="badge badge-loading" title="Checking configured LLM priority chain">
              Model: Resolving...
            </span>
          )}

          <ProfileAccountSelector
            activeProfileId={activeProfileId}
            personas={personas}
            isLoading={personasLoading}
            onSelectProfile={handleSelectProfile}
            onResetPersona={handleResetPersona}
          />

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

          <button
            type="button"
            onClick={handleUndoResumeChange}
            disabled={currentSnapshots.length === 0}
            title="Undo last resume change (AI edit, human edit, or model response) — Ctrl+Z"
            style={getTopbarUndoButtonStyle(currentSnapshots.length > 0)}
          >
            ↩ Undo ({currentSnapshots.length})
          </button>

          <button
            type="button"
            onClick={handleWipeSessionData}
            title="Wipe all user session data and persona caches from browser localStorage"
            style={{
              fontSize: '0.75rem',
              padding: '4px 9px',
              borderRadius: '6px',
              border: '1px solid #fecaca',
              backgroundColor: '#fef2f2',
              color: '#b91c1c',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            🗑️ Wipe Session Data
          </button>
        </div>
      </header>

      {wipeNotice && (
        <div
          className="card no-print"
          style={{
            padding: '0.6rem 1rem',
            backgroundColor: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: '0.84rem',
            fontWeight: 500,
          }}
        >
          ✓ {wipeNotice}
        </div>
      )}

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
          key={`workspace-${workspaceResetEpoch}-${activeApplication.id}`}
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
          evaluationMeta={evaluationMeta}
          autoPrompt={autoPrompt}
          onLogInteraction={logUiInteraction}
          onActiveProviderChange={setTopbarProvider}
          onCaptureSnapshot={(label, includeMaster) => {
            captureResumeSnapshot(label, {
              targetScope: 'application',
              applicationId: activeApplication.id,
              includeMaster,
            });
          }}
        />
      )}

      {activeTab === 'master' && (
        <MasterResumeView
          masterResume={masterResume}
          onChangeMasterResume={handleMasterViewChange}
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
