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
 * 3. Uses a `useRef` anchor and `useEffect` to smoothly scroll to the newest message.
 */

import React, { useEffect, useRef } from 'react';
import { ChatMessage } from '../../types/chat';
import { ChatMessageItem } from './ChatMessageItem';

/**
 * Props for `ChatMessageList`.
 */
interface ChatMessageListProps {
  messages: ChatMessage[];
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
  onSelectSuggestion,
}) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  // Scroll smoothly to the bottom anchor whenever a new message or token arrives.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div
        className="chat-empty-state"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2.5rem 1rem',
          textAlign: 'center',
          color: '#6b7280',
        }}
      >
        <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>💬</div>
        <h3 style={{ margin: '0 0 0.5rem 0', color: '#374151' }}>
          Resume Builder &amp; Job Application Assistant
        </h3>
        <p style={{ margin: 0, fontSize: '0.88rem', maxWidth: '420px', lineHeight: 1.5 }}>
          Send a message to compare job postings against your master resume, generate gap
          analyses, or get tailored improvement advice.
        </p>

        {onSelectSuggestion && (
          <div style={{ marginTop: '1.5rem', width: '100%', maxWidth: '480px' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#9ca3af', marginBottom: '0.5rem' }}>
              EXAMPLE PROMPTS
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {SUGGESTED_PROMPTS.map((prompt, i) => (
                <button
                  key={i}
                  onClick={() => onSelectSuggestion(prompt)}
                  style={{
                    background: '#f9fafb',
                    border: '1px solid #e5e7eb',
                    borderRadius: '8px',
                    padding: '8px 12px',
                    fontSize: '0.82rem',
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
    );
  }

  return (
    <div
      className="chat-messages-scroll"
      style={{
        flex: 1,
        overflowY: 'auto',
        padding: '1rem',
        minHeight: '260px',
        maxHeight: '480px',
      }}
    >
      {messages.map((msg) => (
        <ChatMessageItem key={msg.id} message={msg} />
      ))}
      <div ref={bottomRef} />
    </div>
  );
};
