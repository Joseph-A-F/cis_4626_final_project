/**
 * @file ChatMessageItem.tsx
 * @description Renders individual chat message bubbles with provider-specific branding.
 *
 * Purpose:
 * Visually distinguishes user prompts from assistant responses and dynamically styles
 * assistant bubbles using the active AI provider's theme colors and badge.
 *
 * How it accomplishes this:
 * 1. Renders right-aligned blue bubbles for user messages.
 * 2. Looks up the provider's `ProviderTheme` via `getProviderTheme()` for assistant messages.
 * 3. Uses `renderAssistantContent()` with explicit `if/else` branches to display wait notices,
 *    streaming cursors, or completed response text.
 */

import React from 'react';
import { ChatMessage } from '../../types/chat';
import { getProviderTheme, ProviderTheme } from '../../theme/providerThemes';
import { ProviderBadge } from './ProviderBadge';

/**
 * Props for `ChatMessageItem`.
 */
interface ChatMessageItemProps {
  message: ChatMessage;
}

/**
 * Renders the body of an assistant message bubble, switching cleanly between
 * initial wait notices and streamed/completed text.
 */
function renderAssistantContent(message: ChatMessage, theme: ProviderTheme): React.ReactNode {
  if (!message.content && message.isStreaming) {
    let waitText = 'Waiting for response...';
    if (message.statusMessage) {
      waitText = message.statusMessage;
    }

    return (
      <div
        className="chat-wait-notice"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          color: '#4b5563',
          fontSize: '0.86rem',
          fontStyle: 'italic',
        }}
      >
        <span>⏳</span>
        <span>{waitText}</span>
        <span
          className="streaming-cursor"
          style={{
            display: 'inline-block',
            width: '7px',
            height: '14px',
            backgroundColor: theme.primaryColor,
            verticalAlign: 'middle',
            animation: 'blink 1s infinite',
          }}
        />
      </div>
    );
  }

  if (!message.content && !message.isStreaming) {
    return (
      <span style={{ color: '#6b7280', fontStyle: 'italic' }}>
        (No text response returned.)
      </span>
    );
  }

  return (
    <>
      {message.content}
      {message.isStreaming && (
        <span
          className="streaming-cursor"
          style={{
            display: 'inline-block',
            width: '7px',
            height: '14px',
            backgroundColor: theme.primaryColor,
            marginLeft: '4px',
            verticalAlign: 'middle',
            animation: 'blink 1s infinite',
          }}
        />
      )}
      {message.isStreaming && message.statusMessage && (
        <div
          className="chat-wait-notice"
          style={{
            marginTop: '8px',
            fontSize: '0.78rem',
            color: '#6b7280',
            fontStyle: 'italic',
          }}
        >
          ⏳ {message.statusMessage}
        </div>
      )}
    </>
  );
}

/**
 * Renders a single user or assistant message row inside the chat history list.
 */
export const ChatMessageItem: React.FC<ChatMessageItemProps> = ({ message }) => {
  const isUser = message.role === 'user';
  const theme = getProviderTheme(message.provider?.id);

  if (isUser) {
    return (
      <div
        className="chat-message-row user-row"
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          marginBottom: '1rem',
        }}
      >
        <div
          className="chat-bubble user-bubble"
          style={{
            maxWidth: '78%',
            backgroundColor: '#2563eb',
            color: '#ffffff',
            padding: '10px 14px',
            borderRadius: '16px 16px 2px 16px',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.1)',
            wordBreak: 'break-word',
          }}
        >
          {message.attachments && message.attachments.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '6px' }}>
              {message.attachments.map((att, idx) => {
                let icon = '🖼️';
                if (att.kind === 'pdf') {
                  icon = '📄';
                }
                return (
                  <span
                    key={`${att.fileName}-${idx}`}
                    style={{
                      fontSize: '0.72rem',
                      padding: '2px 7px',
                      borderRadius: '9999px',
                      backgroundColor: 'rgba(255, 255, 255, 0.2)',
                    }}
                  >
                    {icon} {att.fileName}
                  </span>
                );
              })}
            </div>
          )}
          <div style={{ fontSize: '0.92rem', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
            {message.content}
          </div>
          <div
            style={{
              fontSize: '0.7rem',
              color: 'rgba(255, 255, 255, 0.75)',
              textAlign: 'right',
              marginTop: '4px',
            }}
          >
            {message.timestamp}
          </div>
        </div>
      </div>
    );
  }

  // Assistant message styled dynamically according to the active AI provider theme.
  return (
    <div
      className="chat-message-row assistant-row"
      style={{
        display: 'flex',
        justifyContent: 'flex-start',
        marginBottom: '1rem',
      }}
    >
      <div
        className="chat-bubble assistant-bubble"
        style={{
          maxWidth: '85%',
          background: theme.backgroundColor,
          color: '#1f2937',
          padding: '12px 16px',
          borderRadius: '16px 16px 16px 2px',
          border: `1.5px solid ${theme.borderColor}`,
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)',
          wordBreak: 'break-word',
          position: 'relative',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '8px',
            gap: '8px',
            borderBottom: '1px solid rgba(0,0,0,0.06)',
            paddingBottom: '6px',
          }}
        >
          <ProviderBadge
            providerId={message.provider?.id}
            brandName={message.provider?.brandName}
            model={message.provider?.model}
          />
          <span style={{ fontSize: '0.7rem', color: '#6b7280' }}>{message.timestamp}</span>
        </div>

        <div
          style={{
            fontSize: '0.92rem',
            lineHeight: 1.6,
            whiteSpace: 'pre-wrap',
            color: '#111827',
          }}
        >
          {renderAssistantContent(message, theme)}
        </div>

        {(Boolean(message.suggestionCount) || Boolean(message.gapCount)) && (
          <div
            style={{
              marginTop: '8px',
              paddingTop: '6px',
              borderTop: '1px solid rgba(0,0,0,0.06)',
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px',
              fontSize: '0.75rem',
            }}
          >
            {Boolean(message.gapCount) && (
              <span
                style={{
                  backgroundColor: '#fef3c7',
                  color: '#92400e',
                  padding: '2px 8px',
                  borderRadius: '9999px',
                  fontWeight: 600,
                }}
              >
                🔍 {message.gapCount} gap(s) added to Resume pane
              </span>
            )}
            {Boolean(message.suggestionCount) && (
              <span
                style={{
                  backgroundColor: '#dcfce7',
                  color: '#166534',
                  padding: '2px 8px',
                  borderRadius: '9999px',
                  fontWeight: 600,
                }}
              >
                ✨ {message.suggestionCount} suggested edit(s) awaiting confirmation
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
