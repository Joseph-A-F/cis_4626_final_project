/**
 * @file ModelStatusPanel.tsx
 * @description Displays the ordered backend LLM priority chain and configuration diagnostics
 * for each model (configured vs. misconfigured with specific reasons and suggestions).
 */

import React from 'react';
import { ModelConfigStatus } from '../../types/chat';

/**
 * Props for the `ModelStatusPanel` component.
 */
interface ModelStatusPanelProps {
  models: ModelConfigStatus[];
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

/**
 * Collapsible panel listing all curated backend models in priority order along with
 * readiness status and specific configuration diagnostics for unconfigured entries.
 */
export const ModelStatusPanel: React.FC<ModelStatusPanelProps> = ({
  models,
  isLoading,
  error,
  onRefresh,
}) => {
  return (
    <div
      style={{
        borderBottom: '1px solid #e5e7eb',
        backgroundColor: '#f8fafc',
        padding: '12px 16px',
        fontSize: '0.82rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '8px',
          gap: '8px',
        }}
      >
        <div style={{ fontWeight: 600, color: '#1e293b' }}>
          Configured LLM Priority Chain ({models.filter((m) => m.configured).length}/{models.length} ready)
        </div>
        <button
          onClick={onRefresh}
          disabled={isLoading}
          style={{
            fontSize: '0.75rem',
            padding: '3px 8px',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            backgroundColor: '#ffffff',
            color: '#334155',
            cursor: isLoading ? 'not-allowed' : 'pointer',
          }}
        >
          {isLoading ? 'Refreshing...' : '↻ Refresh'}
        </button>
      </div>

      {error && (
        <div
          style={{
            color: '#b91c1c',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '6px',
            padding: '6px 10px',
            marginBottom: '8px',
          }}
        >
          ⚠️ {error}
        </div>
      )}

      {!error && models.length === 0 && !isLoading && (
        <div style={{ color: '#64748b', fontStyle: 'italic' }}>
          No models reported by the backend.
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {models.map((item, idx) => (
          <div
            key={`${item.rawId}-${idx}`}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '2px',
              padding: '8px 10px',
              borderRadius: '6px',
              backgroundColor: '#ffffff',
              border: item.configured ? '1px solid #bbf7d0' : '1px solid #fde68a',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ color: '#64748b', fontWeight: 600 }}>#{idx + 1}</span>
                <strong style={{ color: '#0f172a' }}>
                  {item.brandName ? `${item.brandName} — ` : ''}
                  <code>{item.model ?? item.rawId}</code>
                </strong>
              </div>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  padding: '2px 7px',
                  borderRadius: '999px',
                  backgroundColor: item.configured ? '#dcfce7' : '#fef3c7',
                  color: item.configured ? '#166534' : '#92400e',
                }}
              >
                {item.configured ? 'Ready' : item.issueCode || 'Not Configured'}
              </span>
            </div>

            {!item.configured && (item.reason || item.suggestion) && (
              <div style={{ color: '#78350f', fontSize: '0.76rem', marginTop: '2px' }}>
                {item.reason} {item.suggestion}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
