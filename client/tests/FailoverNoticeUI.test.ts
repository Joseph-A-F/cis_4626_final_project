/**
 * @file FailoverNoticeUI.test.ts
 * @description Unit tests verifying the discrete toolbar failover/error status indicator and
 * expandable full error details panel.
 *
 * Purpose:
 * Ensures that error and failover notices render discreetly alongside the active provider in the
 * chat toolbar and expose full error details when expanded.
 *
 * How it accomplishes this:
 * 1. Validates `getNoticeStatusLabel()` formatting across failover counts and stream errors.
 * 2. Uses `renderToStaticMarkup` to verify `ChatHeader` renders the status pill only when notices exist
 *    and exposes `aria-expanded` state.
 * 3. Verifies `ProviderFailoverBanner` renders full error text, diagnoses, and fallback targets.
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { ChatHeader, getNoticeStatusLabel } from '../src/components/chat/ChatHeader';
import { ProviderFailoverBanner } from '../src/components/chat/ProviderFailoverBanner';
import { FailoverNotice } from '../src/types/chat';

const SAMPLE_NOTICE: FailoverNotice = {
  failedProvider: 'Google Gemini (gemini-2.5-flash)',
  error: '429 Too Many Requests: quota exceeded for gemini-2.5-flash',
  diagnosis: 'API quota limit reached; failing over to the next configured model.',
  timestamp: '2026-12-03T11:42:00.000Z',
  nextProvider: 'Google Gemini (gemini-3.5-flash-lite)',
};

describe('Discrete Error & Failover Notice UI Tests', () => {
  it('formats concise toolbar status labels for failovers and errors', () => {
    expect(getNoticeStatusLabel(1, null)).toBe('1 Failover');
    expect(getNoticeStatusLabel(3, null)).toBe('3 Failovers');
    expect(getNoticeStatusLabel(0, 'Upstream error')).toBe('Error');
    expect(getNoticeStatusLabel(1, 'Upstream error')).toBe('Error · 1 Failover');
    expect(getNoticeStatusLabel(2, 'Upstream error')).toBe('Error · 2 Failovers');
  });

  it('omits the discrete toolbar status pill when there are no errors or failovers', () => {
    const html = renderToStaticMarkup(
      React.createElement(ChatHeader, {
        currentProvider: {
          id: 'gemini',
          brandName: 'Google Gemini',
          brandColor: '#1a73e8',
          model: 'gemini-3.5-flash-lite',
        },
        models: [],
        failoverNotices: [],
        streamError: null,
        showModelsPanel: false,
        showFailoverPanel: false,
        onToggleModelsPanel: () => {},
        onToggleFailoverPanel: () => {},
        onDeleteMockTemp: () => {},
        onClearChat: () => {},
      })
    );

    expect(html).toContain('Google Gemini');
    expect(html).not.toContain('failover-status-pill');
    expect(html).not.toContain('Toggle error and failover details');
  });

  it('renders a discrete status pill alongside the provider badge when failovers or errors occur', () => {
    const collapsedHtml = renderToStaticMarkup(
      React.createElement(ChatHeader, {
        currentProvider: {
          id: 'gemini',
          brandName: 'Google Gemini',
          brandColor: '#1a73e8',
          model: 'gemini-3.5-flash-lite',
        },
        models: [],
        failoverNotices: [SAMPLE_NOTICE],
        streamError: null,
        showModelsPanel: false,
        showFailoverPanel: false,
        onToggleModelsPanel: () => {},
        onToggleFailoverPanel: () => {},
        onDeleteMockTemp: () => {},
        onClearChat: () => {},
      })
    );

    expect(collapsedHtml).toContain('failover-status-pill');
    expect(collapsedHtml).toContain('1 Failover');
    expect(collapsedHtml).toContain('aria-expanded="false"');
    // Full error text must not appear in the discrete toolbar pill itself.
    expect(collapsedHtml).not.toContain(SAMPLE_NOTICE.error);

    const expandedHtml = renderToStaticMarkup(
      React.createElement(ChatHeader, {
        currentProvider: {
          id: 'gemini',
          brandName: 'Google Gemini',
          brandColor: '#1a73e8',
          model: 'gemini-3.5-flash-lite',
        },
        models: [],
        failoverNotices: [SAMPLE_NOTICE],
        streamError: 'Final provider failed',
        showModelsPanel: false,
        showFailoverPanel: true,
        onToggleModelsPanel: () => {},
        onToggleFailoverPanel: () => {},
        onDeleteMockTemp: () => {},
        onClearChat: () => {},
      })
    );

    expect(expandedHtml).toContain('Error · 1 Failover');
    expect(expandedHtml).toContain('aria-expanded="true"');
  });

  it('renders the full error, diagnosis, and next provider details inside ProviderFailoverBanner', () => {
    const emptyHtml = renderToStaticMarkup(
      React.createElement(ProviderFailoverBanner, {
        notices: [],
        streamError: null,
        onDismiss: () => {},
        onClearAll: () => {},
      })
    );
    expect(emptyHtml).toBe('');

    const detailsHtml = renderToStaticMarkup(
      React.createElement(ProviderFailoverBanner, {
        notices: [SAMPLE_NOTICE],
        streamError: 'All upstream providers timed out',
        onDismiss: () => {},
        onDismissStreamError: () => {},
        onClearAll: () => {},
        onClose: () => {},
      })
    );

    expect(detailsHtml).toContain('Provider Error &amp; Failover Details (2)');
    expect(detailsHtml).toContain('All upstream providers timed out');
    expect(detailsHtml).toContain(SAMPLE_NOTICE.failedProvider);
    expect(detailsHtml).toContain(SAMPLE_NOTICE.error);
    expect(detailsHtml).toContain(SAMPLE_NOTICE.diagnosis);
    expect(detailsHtml).toContain(SAMPLE_NOTICE.nextProvider);
  });
});
