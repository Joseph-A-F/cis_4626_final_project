/**
 * @file ProviderFailoverBanner.tsx
 * @description Displays alert notifications whenever an upstream AI provider bounces back an error
 * and the system automatically falls back to an alternate provider.
 *
 * Purpose:
 * Keeps failover behavior transparent to the user by surfacing provider error details,
 * diagnostic hints, and the fallback target model.
 *
 * How it accomplishes this:
 * 1. Returns `null` when `notices` is empty.
 * 2. Renders a dismissible warning card per `FailoverNotice`, including diagnosis and next provider.
 * 3. Provides a "Dismiss all notices" control when multiple notices are shown.
 */

import React from 'react';
import { FailoverNotice } from '../../types/chat';

/**
 * Props for the `ProviderFailoverBanner` component.
 */
interface ProviderFailoverBannerProps {
  notices: FailoverNotice[];
  onDismiss: (index: number) => void;
  onClearAll: () => void;
}

/**
 * Renders dismissible alert banners for model failover events and diagnostic hints.
 */
export const ProviderFailoverBanner: React.FC<ProviderFailoverBannerProps> = ({
  notices,
  onDismiss,
  onClearAll,
}) => {
  if (notices.length === 0) {
    return null;
  }

  return (
    <div className="failover-banner-container" style={{ marginBottom: '1rem' }}>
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
            marginBottom: '6px',
            fontSize: '0.85rem',
            color: '#92400e',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          }}
        >
          <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
            <span style={{ fontSize: '1.1rem', lineHeight: 1 }}>⚠️</span>
            <div>
              <div style={{ fontWeight: 600, color: '#b45309' }}>
                Provider Error &amp; Failover Triggered
              </div>
              <div style={{ marginTop: '2px' }}>
                <strong>{notice.failedProvider}</strong> encountered an error:{' '}
                <code
                  style={{
                    backgroundColor: 'rgba(245, 158, 11, 0.15)',
                    padding: '2px 5px',
                    borderRadius: '4px',
                    fontSize: '0.8rem',
                  }}
                >
                  {notice.error}
                </code>
              </div>
              {notice.diagnosis && (
                <div style={{ marginTop: '3px', color: '#92400e', fontWeight: 500 }}>
                  💡 {notice.diagnosis}
                </div>
              )}
              {notice.nextProvider && (
                <div style={{ marginTop: '2px', color: '#78350f' }}>
                  ↳ Automatically switching to: <strong>{notice.nextProvider}</strong>
                </div>
              )}
              <div
                style={{
                  fontSize: '0.75rem',
                  color: '#a16207',
                  marginTop: '4px',
                  fontStyle: 'italic',
                }}
              >
                (Full stack trace and error payload printed to the backend server process terminal)
              </div>
            </div>
          </div>

          <button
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

      {notices.length > 1 && (
        <button
          onClick={onClearAll}
          style={{
            background: 'none',
            border: 'none',
            color: '#b45309',
            fontSize: '0.75rem',
            textDecoration: 'underline',
            cursor: 'pointer',
            padding: 0,
            marginTop: '2px',
          }}
        >
          Dismiss all notices
        </button>
      )}
    </div>
  );
};
