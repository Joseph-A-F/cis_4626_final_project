/**
 * @file ChatInput.tsx
 * @description Chatbot input form featuring an auto-expanding textarea, keyboard shortcuts,
 * and dynamic disabled/loading state indicators.
 *
 * Purpose:
 * Captures user prompts with comfortable multi-line editing (`Shift+Enter` for newlines,
 * `Enter` to submit) while preventing duplicate submissions during active streaming.
 *
 * How it accomplishes this:
 * 1. Adjusts the textarea height up to `140px` whenever `text` changes.
 * 2. Validates non-empty input before calling `onSendMessage` and resets the field.
 * 3. Uses explicit `if/else` helpers (`getSubmitButtonStyles`, `renderSubmitButtonContent`)
 *    for button appearance and loading indicators.
 */

import React, { useState, useRef, useEffect } from 'react';

/**
 * Props for `ChatInput`.
 */
interface ChatInputProps {
  onSendMessage: (content: string) => void;
  disabled?: boolean;
  placeholder?: string;
  loadingLabel?: string;
}

/**
 * Computes submit button styling based on whether submission is disabled or text is empty.
 */
function getSubmitButtonStyles(isInactive: boolean): React.CSSProperties {
  let backgroundColor = '#2563eb';
  let cursor = 'pointer';

  if (isInactive) {
    backgroundColor = '#93c5fd';
    cursor = 'not-allowed';
  }

  return {
    height: '40px',
    padding: '0 16px',
    borderRadius: '10px',
    border: 'none',
    backgroundColor,
    color: '#ffffff',
    fontWeight: 600,
    fontSize: '0.88rem',
    cursor,
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    transition: 'background-color 0.15s ease',
    whiteSpace: 'nowrap',
  };
}

/**
 * Renders the label and icon inside the submit button depending on streaming state.
 */
function renderSubmitButtonContent(disabled: boolean, loadingLabel: string): React.ReactNode {
  if (disabled) {
    return (
      <>
        <span
          className="spinner"
          style={{ display: 'inline-block', animation: 'spin 1s linear infinite' }}
        >
          ⏳
        </span>
        <span>{loadingLabel}</span>
      </>
    );
  }

  return (
    <>
      <span>Send</span>
      <span>↗</span>
    </>
  );
}

/**
 * Auto-resizing prompt input bar with keyboard submission support.
 */
export const ChatInput: React.FC<ChatInputProps> = ({
  onSendMessage,
  disabled = false,
  placeholder = 'Ask about your resume, paste a job posting, or request suggestions...',
  loadingLabel = 'Waiting...',
}) => {
  const [text, setText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea height up to 140px as the user types or clears content.
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const clampedHeight = Math.min(textareaRef.current.scrollHeight, 140);
      textareaRef.current.style.height = `${clampedHeight}px`;
    }
  }, [text]);

  /**
   * Validates trimmed input, invokes `onSendMessage`, and resets the textarea height.
   */
  const handleSubmit = (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
    }

    const trimmed = text.trim();
    if (!trimmed || disabled) {
      return;
    }

    onSendMessage(trimmed);
    setText('');

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  /**
   * Submits the message when pressing `Enter` without `Shift`.
   */
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const trimmedText = text.trim();
  const isSubmitDisabled = disabled || !trimmedText;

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
        onFocus={(e) => {
          e.target.style.borderColor = '#2563eb';
        }}
        onBlur={(e) => {
          e.target.style.borderColor = '#d1d5db';
        }}
      />

      <button
        type="submit"
        disabled={isSubmitDisabled}
        style={getSubmitButtonStyles(isSubmitDisabled)}
      >
        {renderSubmitButtonContent(disabled, loadingLabel)}
      </button>
    </form>
  );
};
