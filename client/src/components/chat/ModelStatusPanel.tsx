/**
 * @file ModelStatusPanel.tsx
 * @description Displays the ordered backend LLM priority chain and configuration diagnostics
 * for each model (configured vs. misconfigured with specific reasons and suggestions).
 *
 * Purpose:
 * Gives developers and users immediate visibility into which models in the backend failover
 * chain are ready and why any unconfigured entries will be skipped.
 *
 * How it accomplishes this:
 * 1. Summarizes total ready models out of the full priority chain and offers a refresh button.
 * 2. Renders individual model cards via `renderModelCard()` with explicit `if/else` helpers
 *    for status labels, badge colors, and border styles.
 * 3. Displays actionable remediation hints when a model lacks credentials or valid configuration.
 */

import React from 'react';
import {
  LlmContextSnapshot,
  ModelConfigStatus,
  TokenUsageSummary,
} from '../../types/chat';

/**
 * Props for the `ModelStatusPanel` component.
 */
interface ModelStatusPanelProps {
  /** Backend priority-chain model diagnostics. */
  models: ModelConfigStatus[];
  /** Whether model diagnostics are currently loading. */
  isLoading: boolean;
  /** Error message returned when fetching diagnostics, if any. */
  error: string | null;
  /** Callback to reload model readiness from the backend. */
  onRefresh: () => void;
  /** Optional cumulative token usage records grouped by model. */
  tokenUsage?: TokenUsageSummary[];
  /** Optional live LangChain prompt/context snapshot for transparency. */
  contextSnapshot?: LlmContextSnapshot;
  /** Optional callback to reset client-stored token spend counters. */
  onResetTokenUsage?: () => void;
}

/**
 * Returns the cursor style for the panel refresh button.
 */
function getRefreshButtonCursor(isLoading: boolean): string {
  if (isLoading) {
    return 'not-allowed';
  }
  return 'pointer';
}

/**
 * Returns the text label for the panel refresh button.
 */
function getRefreshButtonLabel(isLoading: boolean): string {
  if (isLoading) {
    return 'Refreshing...';
  }
  return '↻ Refresh';
}

/**
 * Returns the border style for a model diagnostic card based on configuration readiness.
 */
function getModelCardBorder(configured: boolean): string {
  if (configured) {
    return '1px solid #bbf7d0';
  }
  return '1px solid #fde68a';
}

/**
 * Computes badge colors for a model's readiness pill.
 */
function getStatusBadgeStyle(configured: boolean): React.CSSProperties {
  let backgroundColor = '#fef3c7';
  let color = '#92400e';

  if (configured) {
    backgroundColor = '#dcfce7';
    color = '#166534';
  }

  return {
    fontSize: '0.72rem',
    fontWeight: 600,
    padding: '2px 7px',
    borderRadius: '999px',
    backgroundColor,
    color,
  };
}

/**
 * Determines the human-readable badge text for a model status entry.
 */
function getStatusBadgeLabel(item: ModelConfigStatus): string {
  if (item.configured) {
    return 'Ready';
  }
  if (item.issueCode) {
    return item.issueCode;
  }
  return 'Not Configured';
}

/**
 * Formats the display label for a model card, prefixing its brand name when known.
 */
function formatModelTitle(item: ModelConfigStatus): React.ReactNode {
  let brandPrefix = '';
  if (item.brandName) {
    brandPrefix = `${item.brandName} — `;
  }

  let modelName = item.rawId;
  if (item.model) {
    modelName = item.model;
  }

  return (
    <strong style={{ color: '#0f172a' }}>
      {brandPrefix}
      <code>{modelName}</code>
    </strong>
  );
}

/**
 * Computes total tokens spent across all tracked models.
 */
function sumTotalTokens(tokenUsage: TokenUsageSummary[]): number {
  let total = 0;
  for (const item of tokenUsage) {
    total += item.totalTokens;
  }
  return total;
}

/**
 * Builds a lookup map from `<providerId>:<model>` to cumulative token spend.
 */
function indexUsageByModel(tokenUsage: TokenUsageSummary[]): Map<string, TokenUsageSummary> {
  const map = new Map<string, TokenUsageSummary>();
  for (const item of tokenUsage) {
    const key = `${item.providerId}:${item.model}`;
    map.set(key, item);
  }
  return map;
}

/**
 * Formats a concise human-readable label for the active LangChain context mode.
 */
function formatPromptModeLabel(contextSnapshot: LlmContextSnapshot): string {
  if (contextSnapshot.promptMode === 'resume_review') {
    return 'Resume Review (Tool-Calling)';
  }
  return 'General Chat';
}

/**
 * Renders the live LangChain context state and total token spend summary box.
 */
function renderContextAndTokenSummary(
  contextSnapshot: LlmContextSnapshot | undefined,
  tokenUsage: TokenUsageSummary[],
  onResetTokenUsage?: () => void
): React.ReactNode {
  if (!contextSnapshot && tokenUsage.length === 0) {
    return null;
  }

  const totalTokens = sumTotalTokens(tokenUsage);

  return (
    <div
      className="llm-context-summary"
      style={{
        backgroundColor: '#ffffff',
        border: '1px solid #cbd5e1',
        borderRadius: '6px',
        padding: '8px 10px',
        marginBottom: '8px',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        fontSize: '0.76rem',
        color: '#334155',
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
        <strong style={{ color: '#0f172a' }}>
          LLM Context &amp; Token Spend ({totalTokens.toLocaleString()} total tokens)
        </strong>
        {tokenUsage.length > 0 && onResetTokenUsage && (
          <button
            type="button"
            onClick={onResetTokenUsage}
            style={{
              fontSize: '0.72rem',
              padding: '2px 7px',
              borderRadius: '5px',
              border: '1px solid #cbd5e1',
              backgroundColor: '#f8fafc',
              color: '#475569',
              cursor: 'pointer',
            }}
          >
            Reset Counters
          </button>
        )}
      </div>

      {contextSnapshot && (
        <div style={{ color: '#475569' }}>
          <strong>Mode:</strong> {formatPromptModeLabel(contextSnapshot)}
          {contextSnapshot.company && (
            <>
              {' '}
              · <strong>Target:</strong> {contextSnapshot.company}
              {contextSnapshot.roleTitle && ` — ${contextSnapshot.roleTitle}`}
            </>
          )}
          {' '}
          · <strong>Sections:</strong> {contextSnapshot.sectionCount}
          {' '}
          · <strong>Open Gaps:</strong> {contextSnapshot.openGapCount}
          {' '}
          · <strong>Job Text:</strong> {contextSnapshot.jobPostingChars} chars
          {' '}
          · <strong>Turns:</strong> {contextSnapshot.messageCount}
        </div>
      )}
    </div>
  );
}

/**
 * Renders a single model status diagnostic card, including tracked token spend when available.
 */
function renderModelCard(
  item: ModelConfigStatus,
  idx: number,
  usageByModel: Map<string, TokenUsageSummary>
): React.ReactNode {
  const showDiagnosticDetails = !item.configured && (item.reason || item.suggestion);
  const modelKey = `${item.providerId || ''}:${item.model || ''}`;
  const modelUsage = usageByModel.get(modelKey);

  return (
    <div
      key={`${item.rawId}-${idx}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
        padding: '8px 10px',
        borderRadius: '6px',
        backgroundColor: '#ffffff',
        border: getModelCardBorder(item.configured),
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
          {formatModelTitle(item)}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {modelUsage && (
            <span
              style={{
                fontSize: '0.71rem',
                fontWeight: 600,
                padding: '2px 7px',
                borderRadius: '999px',
                backgroundColor: '#eff6ff',
                color: '#1d4ed8',
              }}
              title={`Input: ${modelUsage.inputTokens} | Output: ${modelUsage.outputTokens} (${modelUsage.source})`}
            >
              {modelUsage.totalTokens.toLocaleString()} tok ({modelUsage.inputTokens} in /{' '}
              {modelUsage.outputTokens} out · {modelUsage.requestCount} req)
            </span>
          )}
          <span style={getStatusBadgeStyle(item.configured)}>{getStatusBadgeLabel(item)}</span>
        </div>
      </div>

      {showDiagnosticDetails && (
        <div style={{ color: '#78350f', fontSize: '0.76rem', marginTop: '2px' }}>
          {item.reason} {item.suggestion}
        </div>
      )}
    </div>
  );
}

/**
 * Collapsible panel listing all curated backend models in priority order along with
 * readiness status, tracked token spend, active LLM context state, and configuration diagnostics.
 */
export const ModelStatusPanel: React.FC<ModelStatusPanelProps> = ({
  models,
  isLoading,
  error,
  onRefresh,
  tokenUsage = [],
  contextSnapshot,
  onResetTokenUsage,
}) => {
  const configuredModels = models.filter((model) => {
    return model.configured;
  });
  const usageByModel = indexUsageByModel(tokenUsage);

  return (
    <div
      style={{
        flexShrink: 0,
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
          Configured LLM Priority Chain ({configuredModels.length}/{models.length} ready)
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
            cursor: getRefreshButtonCursor(isLoading),
          }}
        >
          {getRefreshButtonLabel(isLoading)}
        </button>
      </div>

      {renderContextAndTokenSummary(contextSnapshot, tokenUsage, onResetTokenUsage)}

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

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
          maxHeight: '220px',
          overflowY: 'auto',
        }}
      >
        {models.map((item, idx) => renderModelCard(item, idx, usageByModel))}
      </div>
    </div>
  );
};
