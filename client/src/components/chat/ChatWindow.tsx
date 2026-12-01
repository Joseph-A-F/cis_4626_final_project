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
 * Computes top margin for the failover alert container based on whether notices exist.
 */
function getBannerContainerMargin(noticeCount: number): string | number {
  if (noticeCount > 0) {
    return '0.75rem';
  }
  return 0;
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

  const {
    messages,
    isStreaming,
    currentProvider,
    failoverNotices,
    tempDirStatus,
    models,
    modelsLoading,
    modelsError,
    inputLoadingLabel,
    handleSendMessage,
    handleRefreshModels,
    handleDismissNotice,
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

  const bannerMarginTop = getBannerContainerMargin(failoverNotices.length);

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
        showModelsPanel={showModelsPanel}
        onToggleModelsPanel={handleToggleModelsPanel}
        onDeleteMockTemp={() => void handleDeleteMockTemp()}
        onClearChat={handleClearChat}
      />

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

      {/* Failover Error Banner */}
      <div style={{ padding: '0 1rem', marginTop: bannerMarginTop }}>
        <ProviderFailoverBanner
          notices={failoverNotices}
          onDismiss={handleDismissNotice}
          onClearAll={handleClearNotices}
        />
      </div>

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
