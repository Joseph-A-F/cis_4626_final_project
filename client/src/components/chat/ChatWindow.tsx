/**
 * @file ChatWindow.tsx
 * @description Central chatbot window component composing the header, model diagnostics panel,
 * failover alerts, message list, and input form.
 *
 * Purpose:
 * Provides the top-level interactive chat interface for sending prompts, inspecting LLM
 * priority-chain readiness, and displaying streaming responses and failover alerts.
 *
 * How it accomplishes this:
 * 1. Delegates streaming state and backend communication to the `useChatStream` hook.
 * 2. Manages local toggle state for the collapsible `ModelStatusPanel`.
 * 3. Renders `ChatHeader`, `ModelStatusPanel`, `ProviderFailoverBanner`, `ChatMessageList`, and `ChatInput`.
 */

import React, { useMemo, useState } from 'react';
import { ChatService } from '../../services/ChatService';
import { useChatStream } from '../../hooks/useChatStream';
import { ChatHeader } from './ChatHeader';
import { ChatMessageList } from './ChatMessageList';
import { ChatInput } from './ChatInput';
import { ProviderFailoverBanner } from './ProviderFailoverBanner';
import { ModelStatusPanel } from './ModelStatusPanel';

/**
 * Props for the `ChatWindow` component.
 */
interface ChatWindowProps {
  chatService?: ChatService;
}

/**
 * Interactive chatbot window managing message streaming, failover notices, and model readiness.
 */
export const ChatWindow: React.FC<ChatWindowProps> = ({ chatService }) => {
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
    inputLoadingLabel,
    handleSendMessage,
    handleRefreshModels,
    handleDismissNotice,
    handleDismissStreamError,
    handleClearNotices,
    handleClearChat,
    handleDeleteMockTemp,
  } = useChatStream(resolvedChatService);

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
        marginTop: '1.5rem',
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
        />
      )}

      {tempDirStatus && (
        <div
          style={{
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
        onSelectSuggestion={(prompt) => void handleSendMessage(prompt)}
      />

      {/* Input Form */}
      <ChatInput
        onSendMessage={(content) => void handleSendMessage(content)}
        disabled={isStreaming}
        loadingLabel={inputLoadingLabel}
      />
    </div>
  );
};
