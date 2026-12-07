/**
 * @file ChatMessageList.tsx
 * @description Scrollable message history list with automatic scroll-to-bottom and empty state suggestions.
 *
 * Purpose:
 * Displays the conversation thread or an onboarding prompt list when no messages exist yet.
 *
 * How it accomplishes this:
 * 1. Renders suggested resume-building prompts when `messages` is empty.
 * 2. Maps each `ChatMessage` to a `ChatMessageItem` inside a scrollable container.
 * 3. Uses a `useRef` container reference and `useEffect` to keep the chat scrollbox pinned
 *    to the newest message without scrolling the outer page or resume view.
 */

import React, { useEffect, useRef } from 'react';
import { ChatMessage } from '../../types/chat';
import { ChatMessageItem } from './ChatMessageItem';

/**
 * Props for `ChatMessageList`.
 */
interface ChatMessageListProps {
  messages: ChatMessage[];
  fullHeight?: boolean;
  onSelectSuggestion?: (prompt: string) => void;
}

/**
 * Starter prompts displayed when the conversation history is empty.
 */
const SUGGESTED_PROMPTS = [
  'Analyze my master resume for missing skills in a Senior Software Engineer job posting.',
  'How do I tailor my project accomplishments using the STAR framework?',
  'What are the strongest technical keywords for cloud and microservices roles?',
];

/**
 * Renders either the empty-state prompt suggestions or the scrollable message history.
 */
export const ChatMessageList: React.FC<ChatMessageListProps> = ({
  messages,
  fullHeight = false,
  onSelectSuggestion,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const previousCountRef = useRef<number>(messages.length);

  // Scroll only the internal chat message container (never the outer resume page) when messages update.
  useEffect(() => {
    const container = scrollContainerRef.current;
    const prevCount = previousCountRef.current;
    previousCountRef.current = messages.length;

    if (!container) {
      return;
    }

    const addedMessage = messages.length > prevCount;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    const isNearBottom = distanceFromBottom <= 120;

    if (addedMessage || isNearBottom) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div
        className="chat-empty-state"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '1.25rem 1rem',
          textAlign: 'center',
          color: '#6b7280',
        }}
      >
        <div
          style={{
            margin: 'auto 0',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>💬</div>
          <h3 style={{ margin: '0 0 0.4rem 0', color: '#374151', fontSize: '1.05rem' }}>
            Resume Builder &amp; Job Application Assistant
          </h3>
          <p style={{ margin: 0, fontSize: '0.85rem', maxWidth: '420px', lineHeight: 1.45 }}>
            Send a message to compare job postings against your master resume, generate gap
            analyses, or get tailored improvement advice.
          </p>

          {onSelectSuggestion && (
            <div style={{ marginTop: '1rem', width: '100%', maxWidth: '480px' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#9ca3af', marginBottom: '0.45rem' }}>
                EXAMPLE PROMPTS
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                {SUGGESTED_PROMPTS.map((prompt, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onSelectSuggestion(prompt)}
                    style={{
                      background: '#f9fafb',
                      border: '1px solid #e5e7eb',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      fontSize: '0.8rem',
                      color: '#4b5563',
                      textAlign: 'left',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                    onMouseOver={(e) => {
                      e.currentTarget.style.backgroundColor = '#eff6ff';
                      e.currentTarget.style.borderColor = '#bfdbfe';
                    }}
                    onMouseOut={(e) => {
                      e.currentTarget.style.backgroundColor = '#f9fafb';
                      e.currentTarget.style.borderColor = '#e5e7eb';
                    }}
                  >
                    💡 {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  let minHeight: string | number = '260px';
  let maxHeight = '480px';
  if (fullHeight) {
    minHeight = 0;
    maxHeight = 'none';
  }

  return (
    <div
      ref={scrollContainerRef}
      className="chat-messages-scroll"
      style={{
        flex: 1,
        overflowY: 'auto',
        padding: '1rem',
        minHeight,
        maxHeight,
      }}
    >
      {messages.map((msg) => (
        <ChatMessageItem key={msg.id} message={msg} />
      ))}
    </div>
  );
};
