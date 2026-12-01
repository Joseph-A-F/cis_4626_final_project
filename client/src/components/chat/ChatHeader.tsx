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
import { ModelConfigStatus, ProviderMetadata } from '../../types/chat';
import { ProviderBadge } from './ProviderBadge';

/**
 * Props for the `ChatHeader` toolbar component.
 */
export interface ChatHeaderProps {
  currentProvider: ProviderMetadata | null;
  models: ModelConfigStatus[];
  showModelsPanel: boolean;
  onToggleModelsPanel: () => void;
  onDeleteMockTemp: () => void;
  onClearChat: () => void;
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
  showModelsPanel,
  onToggleModelsPanel,
  onDeleteMockTemp,
  onClearChat,
}) => {
  const configuredCount = countConfiguredModels(models);

  return (
    <div
      className="chat-window-header"
      style={{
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

        <button
          onClick={onToggleModelsPanel}
          title="Inspect backend LLM priority chain and configuration status"
          style={getModelsButtonStyle(showModelsPanel)}
        >
          🤖 Models ({configuredCount}/{models.length})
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
