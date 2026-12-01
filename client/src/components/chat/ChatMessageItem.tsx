/**
 * @file ChatMessageItem.tsx
 * @description Renders individual chat message bubbles. Styles assistant responses
 * with distinctive branding colors, borders, and badges reflecting the active AI provider.
 */

import React from 'react';
import { ChatMessage } from '../../types/chat';
import { getProviderTheme } from '../../theme/providerThemes';
import { ProviderBadge } from './ProviderBadge';

interface ChatMessageItemProps {
  message: ChatMessage;
}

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

  // Assistant Message styled dynamically according to the provider branding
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
          boxShadow: `0 2px 8px rgba(0, 0, 0, 0.05)`,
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
          <span style={{ fontSize: '0.7rem', color: '#6b7280' }}>
            {message.timestamp}
          </span>
        </div>

        <div
          style={{
            fontSize: '0.92rem',
            lineHeight: 1.6,
            whiteSpace: 'pre-wrap',
            color: '#111827',
          }}
        >
          {!message.content && message.isStreaming ? (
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
              <span>{message.statusMessage || 'Waiting for response...'}</span>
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
          ) : (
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
          )}
        </div>
      </div>
    </div>
  );
};
