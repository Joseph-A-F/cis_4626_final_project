/**
 * @file ChatWindow.tsx
 * @description Central chatbot window component composing the header, model diagnostics panel,
 * failover alerts, message list, and input form with optional resume-workspace synchronization.
 *
 * Purpose:
 * Provides the interactive chat interface for sending prompts, uploading job posting PDFs or
 * screenshots, inspecting LLM priority-chain readiness, and routing AI edit suggestions to the resume pane.
 *
 * How it accomplishes this:
 * 1. Delegates streaming state, attachments, and SSE tool-call routing to `useChatStream`.
 * 2. Manages local toggle state for `ModelStatusPanel` and `ProviderFailoverBanner`.
 * 3. Renders `ChatHeader`, `ModelStatusPanel`, `ProviderFailoverBanner`, `ChatMessageList`, and `ChatInput`.
 */

import React, { useMemo, useState } from 'react';
import { ChatService } from '../../services/ChatService';
import { AutoPromptTrigger, useChatStream } from '../../hooks/useChatStream';
import { ChatMessage, ProviderMetadata } from '../../types/chat';
import { EvaluationSessionMetadata } from '../../types/evaluation';
import {
  GapReportSummary,
  ResumeContextPayload,
  ResumeEditSuggestion,
} from '../../types/resume';
import { ChatHeader } from './ChatHeader';
import { ChatMessageList } from './ChatMessageList';
import { ChatInput } from './ChatInput';
import { ProviderFailoverBanner } from './ProviderFailoverBanner';
import { ModelStatusPanel } from './ModelStatusPanel';

/**
 * Props for the `ChatWindow` component.
 */
interface ChatWindowProps {
  /** Optional injected `ChatService` instance for testing. */
  chatService?: ChatService;
  /** Unique session key (e.g., active `JobApplicationRecord.id`) to reload chat history on switch. */
  sessionKey?: string;
  /** Persisted chat history for the active job application. */
  initialMessages?: ChatMessage[];
  /** Live Master + tailored resume context sent with each chat request. */
  resumeContext?: ResumeContextPayload;
  /** Optional evaluation profile/session metadata forwarded on chat stream requests. */
  evaluationMeta?: EvaluationSessionMetadata;
  /** Optional initial prompt auto-sent once for a fresh persona evaluation. */
  autoPrompt?: AutoPromptTrigger;
  /** Callback invoked when message history updates. */
  onMessagesChange?: (messages: ChatMessage[]) => void;
  /** Callback invoked when the AI emits a confirmable resume suggestion over SSE. */
  onSuggestionReceived?: (suggestion: ResumeEditSuggestion) => void;
  /** Callback invoked when the AI emits a job-posting gap report over SSE. */
  onGapReportReceived?: (report: GapReportSummary) => void;
  /** Optional controlled prompt text prefilled from a left-pane `[GAP]` slot. */
  draftPrompt?: string;
  /** Updates `draftPrompt` when the user types or sends a message. */
  onDraftPromptChange?: (nextText: string) => void;
  /** Notifies parent workspace when the active or streaming LLM provider changes. */
  onActiveProviderChange?: (provider: ProviderMetadata | null) => void;
  /** Optional outer height style when mounted inside the split-pane workspace. */
  fullHeight?: boolean;
}

/**
 * Interactive chatbot window managing message streaming, attachments, failover notices, and resume sync.
 */
export const ChatWindow: React.FC<ChatWindowProps> = ({
  chatService,
  sessionKey,
  initialMessages,
  resumeContext,
  evaluationMeta,
  autoPrompt,
  onMessagesChange,
  onSuggestionReceived,
  onGapReportReceived,
  draftPrompt,
  onDraftPromptChange,
  onActiveProviderChange,
  fullHeight = false,
}) => {
  // Memoize the default ChatService instance so effect dependencies stay stable across renders.
  const resolvedChatService = useMemo(() => {
    if (chatService) {
      return chatService;
    }
    return new ChatService();
  }, [chatService]);

  const [showModelsPanel, setShowModelsPanel] = useState<boolean>(false);
  const [showFailoverPanel, setShowFailoverPanel] = useState<boolean>(false);

  const {
    messages,
    isStreaming,
    currentProvider,
    failoverNotices,
    streamError,
    tempDirStatus,
    models,
    modelsLoading,
    modelsError,
    tokenUsage,
    contextSnapshot,
    inputLoadingLabel,
    handleSendMessage,
    handleRefreshModels,
    handleResetTokenUsage,
    handleDismissNotice,
    handleDismissStreamError,
    handleClearNotices,
    handleClearChat,
    handleDeleteMockTemp,
  } = useChatStream(resolvedChatService, {
    sessionKey,
    initialMessages,
    resumeContext,
    evaluationMeta,
    autoPrompt,
    onMessagesChange,
    onSuggestionReceived,
    onGapReportReceived,
    onActiveProviderChange,
  });

  /**
   * Toggles visibility of the collapsible backend model diagnostics panel.
   */
  const handleToggleModelsPanel = () => {
    setShowModelsPanel((prev) => !prev);
  };

  /**
   * Toggles visibility of the expanded provider error and failover details panel.
   */
  const handleToggleFailoverPanel = () => {
    setShowFailoverPanel((prev) => !prev);
  };

  /**
   * Dismisses a single failover notice and collapses the panel if no notices remain.
   */
  const handleDismissNoticeAndCollapse = (index: number) => {
    const remainingFailovers = failoverNotices.length - 1;
    handleDismissNotice(index);
    if (remainingFailovers <= 0 && !streamError) {
      setShowFailoverPanel(false);
    }
  };

  /**
   * Dismisses the stream error and collapses the panel if no failover notices remain.
   */
  const handleDismissErrorAndCollapse = () => {
    handleDismissStreamError();
    if (failoverNotices.length === 0) {
      setShowFailoverPanel(false);
    }
  };

  /**
   * Clears all error/failover notices and resets the expanded panel back to discrete mode.
   */
  const handleClearAllNotices = () => {
    handleClearNotices();
    setShowFailoverPanel(false);
  };

  /**
   * Clears chat state and resets collapsible panels.
   */
  const handleClearChatWithPanels = () => {
    handleClearChat();
    setShowFailoverPanel(false);
  };

  const hasErrorOrFailover = failoverNotices.length > 0 || streamError !== null;
  let totalTokensSpent = 0;
  for (const entry of tokenUsage) {
    totalTokensSpent += entry.totalTokens;
  }

  let containerHeight: string | undefined;
  let marginTop = '1.5rem';
  if (fullHeight) {
    containerHeight = '100%';
    marginTop = '0';
  }

  return (
    <div
      className="chat-window-card"
      style={{
        backgroundColor: '#ffffff',
        borderRadius: '12px',
        border: '1px solid #e5e7eb',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.06)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        marginTop,
        height: containerHeight,
      }}
    >
      <ChatHeader
        currentProvider={currentProvider}
        models={models}
        failoverNotices={failoverNotices}
        streamError={streamError}
        showModelsPanel={showModelsPanel}
        showFailoverPanel={showFailoverPanel}
        onToggleModelsPanel={handleToggleModelsPanel}
        onToggleFailoverPanel={handleToggleFailoverPanel}
        onDeleteMockTemp={() => void handleDeleteMockTemp()}
        onClearChat={handleClearChatWithPanels}
        totalTokensSpent={totalTokensSpent}
      />

      {showFailoverPanel && hasErrorOrFailover && (
        <ProviderFailoverBanner
          notices={failoverNotices}
          streamError={streamError}
          onDismiss={handleDismissNoticeAndCollapse}
          onDismissStreamError={handleDismissErrorAndCollapse}
          onClearAll={handleClearAllNotices}
          onClose={() => setShowFailoverPanel(false)}
        />
      )}

      {showModelsPanel && (
        <ModelStatusPanel
          models={models}
          isLoading={modelsLoading}
          error={modelsError}
          onRefresh={() => void handleRefreshModels()}
          tokenUsage={tokenUsage}
          contextSnapshot={contextSnapshot}
          onResetTokenUsage={handleResetTokenUsage}
        />
      )}

      {tempDirStatus && (
        <div
          style={{
            flexShrink: 0,
            backgroundColor: '#f0fdf4',
            color: '#166534',
            padding: '6px 14px',
            fontSize: '0.78rem',
            borderBottom: '1px solid #bbf7d0',
          }}
        >
          ℹ️ {tempDirStatus}
        </div>
      )}

      {/* Messages */}
      <ChatMessageList
        messages={messages}
        fullHeight={fullHeight}
        onSelectSuggestion={(prompt) => void handleSendMessage(prompt)}
      />

      {/* Input Form */}
      <ChatInput
        onSendMessage={(content, attachments) => void handleSendMessage(content, attachments)}
        disabled={isStreaming}
        loadingLabel={inputLoadingLabel}
        controlledText={draftPrompt}
        onControlledTextChange={onDraftPromptChange}
      />
    </div>
  );
};
