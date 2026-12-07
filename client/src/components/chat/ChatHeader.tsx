/**
 * @file ChatHeader.tsx
 * @description Header bar for the chat window displaying the active provider badge and toolbar controls.
 *
 * Purpose:
 * Extracts toolbar rendering and button state logic out of `ChatWindow` so the top-level window
 * remains concise and easy to follow.
 *
 * How it accomplishes this:
 * 1. Displays the chatbot title, active `ProviderBadge` (when available), and model count.
 * 2. Renders controls to toggle `ModelStatusPanel`, clean the mock temp directory, and clear chat history.
 * 3. Uses explicit `if/else` style helpers rather than inline ternaries for active panel states.
 */

import React from 'react';
import { FailoverNotice, ModelConfigStatus, ProviderMetadata } from '../../types/chat';
import { ProviderBadge } from './ProviderBadge';

/**
 * Props for the `ChatHeader` toolbar component.
 */
export interface ChatHeaderProps {
  currentProvider: ProviderMetadata | null;
  models: ModelConfigStatus[];
  failoverNotices: FailoverNotice[];
  streamError: string | null;
  showModelsPanel: boolean;
  showFailoverPanel: boolean;
  onToggleModelsPanel: () => void;
  onToggleFailoverPanel: () => void;
  onDeleteMockTemp: () => void;
  onClearChat: () => void;
  /** Optional cumulative tokens spent across all models in the session. */
  totalTokensSpent?: number;
}

/**
 * Computes active vs. inactive button colors for the "Models" toggle button.
 */
function getModelsButtonStyle(showModelsPanel: boolean): React.CSSProperties {
  let backgroundColor = '#ffffff';
  let color = '#4b5563';

  if (showModelsPanel) {
    backgroundColor = '#eff6ff';
    color = '#1d4ed8';
  }

  return {
    fontSize: '0.75rem',
    padding: '4px 8px',
    borderRadius: '6px',
    border: '1px solid #d1d5db',
    backgroundColor,
    color,
    cursor: 'pointer',
  };
}

/**
 * Computes compact label text for the discrete toolbar error/failover status pill.
 */
export function getNoticeStatusLabel(failoverCount: number, streamError: string | null): string {
  if (streamError && failoverCount > 0) {
    let failoverUnit = 'Failovers';
    if (failoverCount === 1) {
      failoverUnit = 'Failover';
    }
    return `Error · ${failoverCount} ${failoverUnit}`;
  }
  if (streamError) {
    return 'Error';
  }
  if (failoverCount === 1) {
    return '1 Failover';
  }
  return `${failoverCount} Failovers`;
}

/**
 * Computes pill button colors for the discrete toolbar error/failover status indicator.
 */
function getNoticeButtonStyle(showFailoverPanel: boolean, hasError: boolean): React.CSSProperties {
  let backgroundColor = '#fffbeb';
  let borderColor = '#fde68a';
  let color = '#92400e';

  if (hasError) {
    backgroundColor = '#fef2f2';
    borderColor = '#fecaca';
    color = '#b91c1c';
    if (showFailoverPanel) {
      backgroundColor = '#fee2e2';
      borderColor = '#ef4444';
      color = '#991b1b';
    }
  } else if (showFailoverPanel) {
    backgroundColor = '#fef3c7';
    borderColor = '#f59e0b';
    color = '#78350f';
  }

  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    fontSize: '0.75rem',
    fontWeight: 600,
    padding: '3px 10px',
    borderRadius: '9999px',
    border: `1px solid ${borderColor}`,
    backgroundColor,
    color,
    cursor: 'pointer',
    lineHeight: 1.2,
  };
}

/**
 * Counts how many models in the priority chain are currently marked configured.
 */
function countConfiguredModels(models: ModelConfigStatus[]): number {
  const configuredModels = models.filter((model) => {
    return model.configured;
  });
  return configuredModels.length;
}

/**
 * Renders the chatbot header title, active provider badge, and action buttons.
 */
export const ChatHeader: React.FC<ChatHeaderProps> = ({
  currentProvider,
  models,
  failoverNotices,
  streamError,
  showModelsPanel,
  showFailoverPanel,
  onToggleModelsPanel,
  onToggleFailoverPanel,
  onDeleteMockTemp,
  onClearChat,
  totalTokensSpent = 0,
}) => {
  const configuredCount = countConfiguredModels(models);
  const hasNotices = failoverNotices.length > 0 || streamError !== null;
  let chevron = '▾';
  if (showFailoverPanel) {
    chevron = '▴';
  }
  let modelsButtonLabel = `🤖 Models (${configuredCount}/${models.length})`;
  if (totalTokensSpent > 0) {
    modelsButtonLabel = `🤖 Models (${configuredCount}/${models.length}) · ${totalTokensSpent.toLocaleString()} tok`;
  }

  return (
    <div
      className="chat-window-header"
      style={{
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 16px',
        borderBottom: '1px solid #e5e7eb',
        backgroundColor: '#f9fafb',
        flexWrap: 'wrap',
        gap: '8px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <span style={{ fontSize: '1.3rem' }}>💼</span>
        <div>
          <h2
            style={{
              fontSize: '1rem',
              margin: 0,
              color: '#111827',
              fontWeight: 600,
            }}
          >
            Resume Builder Chatbot
          </h2>
          <div style={{ fontSize: '0.75rem', color: '#6b7280' }}>
            Multi-Provider LangChain Failover Active
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        {currentProvider && (
          <ProviderBadge
            providerId={currentProvider.id}
            brandName={currentProvider.brandName}
            model={currentProvider.model}
          />
        )}

        {hasNotices && (
          <button
            type="button"
            className="failover-status-pill"
            onClick={onToggleFailoverPanel}
            aria-expanded={showFailoverPanel}
            aria-label="Toggle error and failover details"
            title="View full provider error and failover details"
            style={getNoticeButtonStyle(showFailoverPanel, Boolean(streamError))}
          >
            <span aria-hidden="true">⚠️</span>
            <span>{getNoticeStatusLabel(failoverNotices.length, streamError)}</span>
            <span aria-hidden="true" style={{ fontSize: '0.68rem', opacity: 0.75 }}>
              {chevron}
            </span>
          </button>
        )}

        <button
          onClick={onToggleModelsPanel}
          title="Inspect backend LLM priority chain, context state, and token spend"
          style={getModelsButtonStyle(showModelsPanel)}
        >
          {modelsButtonLabel}
        </button>

        <button
          onClick={onDeleteMockTemp}
          title="Clean up mock provider runtime directory on the server"
          style={{
            fontSize: '0.75rem',
            padding: '4px 8px',
            borderRadius: '6px',
            border: '1px solid #d1d5db',
            backgroundColor: '#ffffff',
            color: '#4b5563',
            cursor: 'pointer',
          }}
        >
          🧹 Clean Temp Dir
        </button>

        <button
          onClick={onClearChat}
          style={{
            fontSize: '0.75rem',
            padding: '4px 8px',
            borderRadius: '6px',
            border: '1px solid #d1d5db',
            backgroundColor: '#ffffff',
            color: '#4b5563',
            cursor: 'pointer',
          }}
        >
          Clear Chat
        </button>
      </div>
    </div>
  );
};
