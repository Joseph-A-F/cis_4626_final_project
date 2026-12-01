/**
 * @file ChatInput.tsx
 * @description Chatbot input form featuring an auto-expanding textarea, keyboard shortcuts
 * (Enter to send, Shift+Enter for new line), and dynamic disabled/loading state indicators.
 */

import React, { useState, useRef, useEffect } from 'react';

interface ChatInputProps {
  onSendMessage: (content: string) => void;
  disabled?: boolean;
  placeholder?: string;
  loadingLabel?: string;
}

export const ChatInput: React.FC<ChatInputProps> = ({
  onSendMessage,
  disabled = false,
  placeholder = 'Ask about your resume, paste a job posting, or request suggestions...',
  loadingLabel = 'Waiting...',
}) => {
  const [text, setText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea height as text expands
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(
        textareaRef.current.scrollHeight,
        140
      )}px`;
    }
  }, [text]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || disabled) return;

    onSendMessage(trimmed);
    setText('');

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="chat-input-form"
      style={{
        display: 'flex',
        gap: '8px',
        padding: '0.75rem 1rem',
        borderTop: '1px solid #e5e7eb',
        backgroundColor: '#ffffff',
        alignItems: 'flex-end',
      }}
    >
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        placeholder={placeholder}
        rows={1}
        style={{
          flex: 1,
          resize: 'none',
          padding: '10px 14px',
          fontSize: '0.9rem',
          lineHeight: 1.4,
          borderRadius: '10px',
          border: '1px solid #d1d5db',
          outline: 'none',
          boxSizing: 'border-box',
          fontFamily: 'inherit',
          maxHeight: '140px',
          overflowY: 'auto',
          transition: 'border-color 0.15s ease',
        }}
        onFocus={(e) => (e.target.style.borderColor = '#2563eb')}
        onBlur={(e) => (e.target.style.borderColor = '#d1d5db')}
      />

      <button
        type="submit"
        disabled={disabled || !text.trim()}
        style={{
          height: '40px',
          padding: '0 16px',
          borderRadius: '10px',
          border: 'none',
          backgroundColor: disabled || !text.trim() ? '#93c5fd' : '#2563eb',
          color: '#ffffff',
          fontWeight: 600,
          fontSize: '0.88rem',
          cursor: disabled || !text.trim() ? 'not-allowed' : 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          transition: 'background-color 0.15s ease',
          whiteSpace: 'nowrap',
        }}
      >
        {disabled ? (
          <>
            <span className="spinner" style={{ display: 'inline-block', animation: 'spin 1s linear infinite' }}>
              ⏳
            </span>
            <span>{loadingLabel}</span>
          </>
        ) : (
          <>
            <span>Send</span>
            <span>↗</span>
          </>
        )}
      </button>
    </form>
  );
};
