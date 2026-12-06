/**
 * @file ProviderFailoverBanner.tsx
 * @description Displays expanded error and failover details when selected from the chat toolbar.
 *
 * Purpose:
 * Keeps failover and provider error details accessible without cluttering the chat window by
 * rendering the full error payloads, diagnosis hints, and fallback targets inside an expandable panel.
 *
 * How it accomplishes this:
 * 1. Returns `null` when both `notices` and `streamError` are empty.
 * 2. Renders a panel header with dismiss-all and collapse controls.
 * 3. Renders the full `streamError` (when present) and each dismissible `FailoverNotice` card.
 */

import React from 'react';
import { FailoverNotice } from '../../types/chat';

/**
 * Props for the `ProviderFailoverBanner` component.
 */
interface ProviderFailoverBannerProps {
  notices: FailoverNotice[];
  streamError?: string | null;
  onDismiss: (index: number) => void;
  onDismissStreamError?: () => void;
  onClearAll: () => void;
  onClose?: () => void;
}

/**
 * Renders the expanded panel of full provider error and failover notices.
 */
export const ProviderFailoverBanner: React.FC<ProviderFailoverBannerProps> = ({
  notices,
  streamError = null,
  onDismiss,
  onDismissStreamError,
  onClearAll,
  onClose,
}) => {
  let streamErrorCount = 0;
  if (streamError) {
    streamErrorCount = 1;
  }
  const totalCount = notices.length + streamErrorCount;
  if (totalCount === 0) {
    return null;
  }

  return (
    <div
      className="failover-banner-container"
      style={{
        flexShrink: 0,
        borderBottom: '1px solid #e5e7eb',
        backgroundColor: '#fffdf7',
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
        <div style={{ fontWeight: 600, color: '#78350f' }}>
          Provider Error &amp; Failover Details ({totalCount})
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            onClick={onClearAll}
            style={{
              background: 'none',
              border: 'none',
              color: '#b45309',
              fontSize: '0.75rem',
              textDecoration: 'underline',
              cursor: 'pointer',
              padding: 0,
            }}
          >
            Dismiss all
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Hide error and failover details"
              style={{
                fontSize: '0.75rem',
                padding: '3px 8px',
                borderRadius: '6px',
                border: '1px solid #d1d5db',
                backgroundColor: '#ffffff',
                color: '#374151',
                cursor: 'pointer',
              }}
            >
              Hide
            </button>
          )}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
          maxHeight: '200px',
          overflowY: 'auto',
        }}
      >
        {streamError && (
          <div
            className="failover-banner-item"
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '12px',
              padding: '10px 14px',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderLeft: '4px solid #ef4444',
              borderRadius: '6px',
              fontSize: '0.83rem',
              color: '#991b1b',
            }}
          >
            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', minWidth: 0 }}>
              <span style={{ fontSize: '1.05rem', lineHeight: 1 }}>⚠️</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, color: '#b91c1c' }}>Request Error</div>
                <pre
                  style={{
                    margin: '4px 0 0 0',
                    backgroundColor: 'rgba(239, 68, 68, 0.08)',
                    padding: '6px 8px',
                    borderRadius: '4px',
                    fontSize: '0.78rem',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {streamError}
                </pre>
              </div>
            </div>

            {onDismissStreamError && (
              <button
                type="button"
                onClick={onDismissStreamError}
                aria-label="Dismiss error"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#b91c1c',
                  fontSize: '1rem',
                  cursor: 'pointer',
                  padding: '2px 6px',
                  borderRadius: '4px',
                  lineHeight: 1,
                }}
              >
                ✕
              </button>
            )}
          </div>
        )}

        {notices.map((notice, idx) => (
          <div
            key={`${notice.failedProvider}-${notice.timestamp}-${idx}`}
            className="failover-banner-item"
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '12px',
              padding: '10px 14px',
              backgroundColor: '#fffbeb',
              border: '1px solid #fde68a',
              borderLeft: '4px solid #f59e0b',
              borderRadius: '6px',
              fontSize: '0.83rem',
              color: '#92400e',
            }}
          >
            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', minWidth: 0 }}>
              <span style={{ fontSize: '1.05rem', lineHeight: 1 }}>⚠️</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, color: '#b45309' }}>
                  Provider Error &amp; Failover Triggered
                </div>
                <div style={{ marginTop: '2px' }}>
                  <strong>{notice.failedProvider}</strong> encountered an error:
                </div>
                <pre
                  style={{
                    margin: '4px 0 0 0',
                    backgroundColor: 'rgba(245, 158, 11, 0.14)',
                    padding: '6px 8px',
                    borderRadius: '4px',
                    fontSize: '0.78rem',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {notice.error}
                </pre>
                {notice.diagnosis && (
                  <div style={{ marginTop: '4px', color: '#92400e', fontWeight: 500 }}>
                    💡 {notice.diagnosis}
                  </div>
                )}
                {notice.nextProvider && (
                  <div style={{ marginTop: '2px', color: '#78350f' }}>
                    ↳ Automatically switching to: <strong>{notice.nextProvider}</strong>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onDismiss(idx)}
              aria-label="Dismiss alert"
              style={{
                background: 'transparent',
                border: 'none',
                color: '#b45309',
                fontSize: '1rem',
                cursor: 'pointer',
                padding: '2px 6px',
                borderRadius: '4px',
                lineHeight: 1,
              }}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
