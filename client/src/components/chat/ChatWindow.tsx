/**
 * @file ChatWindow.tsx
 * @description Central chatbot window component orchestrating conversational state,
 * real-time SSE stream consumption, failover notifications, and dynamic brand coloring.
 */

import React, { useState } from 'react';
import { ChatMessage, FailoverNotice, ProviderMetadata } from '../../types/chat';
import { ChatService } from '../../services/ChatService';
import { ChatMessageList } from './ChatMessageList';
import { ChatInput } from './ChatInput';
import { ProviderFailoverBanner } from './ProviderFailoverBanner';
import { ProviderBadge } from './ProviderBadge';

interface ChatWindowProps {
  chatService?: ChatService;
}

export const ChatWindow: React.FC<ChatWindowProps> = ({
  chatService = new ChatService(),
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [currentProvider, setCurrentProvider] = useState<ProviderMetadata | null>(null);
  const [failoverNotices, setFailoverNotices] = useState<FailoverNotice[]>([]);
  const [tempDirStatus, setTempDirStatus] = useState<string | null>(null);

  const handleSendMessage = async (userText: string) => {
    if (!userText.trim() || isStreaming) return;

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: userText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const assistantPlaceholderId = `assistant-${Date.now()}`;
    const assistantMessage: ChatMessage = {
      id: assistantPlaceholderId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isStreaming: true,
      provider: currentProvider || undefined,
    };

    const updatedMessages = [...messages, userMessage];
    setMessages([...updatedMessages, assistantMessage]);
    setIsStreaming(true);

    // Format conversation history for API
    const apiMessages = updatedMessages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    let accumulatedContent = '';

    try {
      await chatService.streamMessage(apiMessages, {
        onFailover: (notice) => {
          setFailoverNotices((prev) => [...prev, notice]);
        },
        onMeta: (meta) => {
          setCurrentProvider(meta);
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantPlaceholderId
                ? { ...msg, provider: meta }
                : msg
            )
          );
        },
        onToken: (token) => {
          accumulatedContent += token;
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantPlaceholderId
                ? { ...msg, content: accumulatedContent }
                : msg
            )
          );
        },
        onDone: () => {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantPlaceholderId
                ? { ...msg, isStreaming: false }
                : msg
            )
          );
          setIsStreaming(false);
        },
        onError: (err) => {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantPlaceholderId
                ? {
                    ...msg,
                    content:
                      accumulatedContent ||
                      `⚠️ Error: ${err}. Please check your server console.`,
                    isStreaming: false,
                  }
                : msg
            )
          );
          setIsStreaming(false);
        },
      });
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to connect to chat API';
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === assistantPlaceholderId
            ? {
                ...msg,
                content: `⚠️ Network error: ${errorMsg}. Is the backend running?`,
                isStreaming: false,
              }
            : msg
        )
      );
      setIsStreaming(false);
    }
  };

  const handleDismissNotice = (index: number) => {
    setFailoverNotices((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleClearNotices = () => {
    setFailoverNotices([]);
  };

  const handleClearChat = () => {
    setMessages([]);
    setCurrentProvider(null);
    setFailoverNotices([]);
    setTempDirStatus(null);
  };

  const handleDeleteMockTemp = async () => {
    try {
      setTempDirStatus('Deleting temporary mock directory...');
      const res = await chatService.deleteMockRuntime();
      setTempDirStatus(res.message || 'Mock directory deleted.');
      setTimeout(() => setTempDirStatus(null), 4000);
    } catch (err) {
      setTempDirStatus(err instanceof Error ? err.message : 'Failed to delete');
      setTimeout(() => setTempDirStatus(null), 4000);
    }
  };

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
      {/* Header */}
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
            onClick={handleDeleteMockTemp}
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
            onClick={handleClearChat}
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
      <div style={{ padding: '0 1rem', marginTop: failoverNotices.length > 0 ? '0.75rem' : 0 }}>
        <ProviderFailoverBanner
          notices={failoverNotices}
          onDismiss={handleDismissNotice}
          onClearAll={handleClearNotices}
        />
      </div>

      {/* Messages */}
      <ChatMessageList
        messages={messages}
        onSelectSuggestion={(prompt) => handleSendMessage(prompt)}
      />

      {/* Input Form */}
      <ChatInput
        onSendMessage={handleSendMessage}
        disabled={isStreaming}
      />
    </div>
  );
};
