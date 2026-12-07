/**
 * @file ChatInput.tsx
 * @description Chatbot input form featuring an auto-expanding textarea, job-posting PDF/screenshot
 * upload, clipboard image paste, keyboard shortcuts, and dynamic loading state indicators.
 *
 * Purpose:
 * Captures user prompts and job posting attachments (PDF or PNG/JPEG/WebP screenshots) with
 * comfortable multi-line editing (`Shift+Enter` for newlines, `Enter` to submit).
 *
 * How it accomplishes this:
 * 1. Adjusts the textarea height up to `140px` whenever `text` changes.
 * 2. Reads uploaded, dropped, or pasted PDF/image files into base64 `ChatAttachment` previews.
 * 3. Validates non-empty input or attachments before calling `onSendMessage` and resets fields.
 */

import React, { useState, useRef, useEffect } from 'react';
import { ChatAttachment } from '../../types/chat';

/**
 * Props for `ChatInput`.
 */
interface ChatInputProps {
  onSendMessage: (content: string, attachments?: ChatAttachment[]) => void;
  disabled?: boolean;
  placeholder?: string;
  loadingLabel?: string;
  /** Optional controlled input value when parent prefills prompts (e.g., from a `[GAP]` slot). */
  controlledText?: string;
  /** Change handler paired with `controlledText`. */
  onControlledTextChange?: (nextText: string) => void;
}

const ACCEPTED_FILE_TYPES = '.pdf,image/png,image/jpeg,image/webp';
const MAX_PDF_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_ATTACHMENT_BYTES = 35 * 1024 * 1024;

interface ParsedAttachmentResult {
  attachment: ChatAttachment | null;
  error?: string;
}

/**
 * Formats a byte count into a human-readable megabyte string.
 */
function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

/**
 * Estimates decoded byte length for an existing base64 attachment payload.
 */
function estimateAttachmentBytes(attachment: ChatAttachment): number {
  return Math.floor((attachment.base64Data.length * 3) / 4);
}

/**
 * Computes submit button styling based on whether submission is disabled or input is empty.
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
 * Validates file type/size and reads a browser `File` object into a base64 `ChatAttachment` payload.
 */
function readFileAsAttachment(file: File): Promise<ParsedAttachmentResult> {
  return new Promise((resolve) => {
    const lowerName = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const isImage =
      file.type === 'image/png' || file.type === 'image/jpeg' || file.type === 'image/webp';

    if (!isPdf && !isImage) {
      resolve({
        attachment: null,
        error: 'Only PDF files and PNG/JPEG/WebP screenshots are supported.',
      });
      return;
    }

    let kind: 'pdf' | 'image' = 'image';
    let mimeType = file.type;
    let maxBytes = MAX_IMAGE_UPLOAD_BYTES;
    let limitLabel = '10 MB image';

    if (isPdf) {
      kind = 'pdf';
      mimeType = 'application/pdf';
      maxBytes = MAX_PDF_UPLOAD_BYTES;
      limitLabel = '25 MB PDF';
    }

    if (file.size > maxBytes) {
      resolve({
        attachment: null,
        error: `"${file.name}" (${formatMegabytes(file.size)}) exceeds the ${limitLabel} upload limit.`,
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      let result = '';
      if (typeof reader.result === 'string') {
        result = reader.result;
      }
      const commaIndex = result.indexOf(',');
      let base64Data = result;
      if (commaIndex !== -1) {
        base64Data = result.slice(commaIndex + 1);
      }
      if (!base64Data) {
        resolve({
          attachment: null,
          error: `"${file.name}" appears to be empty.`,
        });
        return;
      }
      resolve({
        attachment: {
          kind,
          fileName: file.name || 'pasted-screenshot.png',
          mimeType,
          base64Data,
        },
      });
    };
    reader.onerror = () => {
      resolve({
        attachment: null,
        error: `Failed to read "${file.name}".`,
      });
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Auto-resizing prompt input bar with PDF/screenshot upload and keyboard submission support.
 */
export const ChatInput: React.FC<ChatInputProps> = ({
  onSendMessage,
  disabled = false,
  placeholder = 'Paste a job posting, upload a PDF/screenshot, or reply to fill resume gaps...',
  loadingLabel = 'Waiting...',
  controlledText,
  onControlledTextChange,
}) => {
  const [localText, setLocalText] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  let text = localText;
  if (controlledText !== undefined) {
    text = controlledText;
  }

  const updateText = (nextValue: string) => {
    if (onControlledTextChange) {
      onControlledTextChange(nextValue);
    } else {
      setLocalText(nextValue);
    }
  };

  // Auto-resize textarea height up to 200px as the user types or clears content.
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const clampedHeight = Math.min(textareaRef.current.scrollHeight, 200);
      textareaRef.current.style.height = `${clampedHeight}px`;
    }
  }, [text]);

  /**
   * Processes selected, dropped, or pasted files into `attachments` state.
   */
  const appendFiles = async (fileList: FileList | File[]) => {
    setUploadError(null);
    const filesArray = Array.from(fileList);
    const nextAttachments: ChatAttachment[] = [];

    let runningBytes = attachments.reduce((sum, item) => {
      return sum + estimateAttachmentBytes(item);
    }, 0);

    for (const file of filesArray) {
      if (runningBytes + file.size > MAX_TOTAL_ATTACHMENT_BYTES) {
        setUploadError(
          `Adding "${file.name}" exceeds the 35 MB combined attachment limit per message.`
        );
        continue;
      }

      const parsed = await readFileAsAttachment(file);
      if (parsed.attachment) {
        runningBytes += file.size;
        nextAttachments.push(parsed.attachment);
      } else if (parsed.error) {
        setUploadError(parsed.error);
      }
    }

    if (nextAttachments.length > 0) {
      setAttachments((prev) => [...prev, ...nextAttachments]);
    }
  };

  /**
   * Handles file picker selection changes.
   */
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void appendFiles(e.target.files);
      e.target.value = '';
    }
  };

  /**
   * Supports pasting screenshots directly from the clipboard into the prompt box.
   */
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.files;
    if (items && items.length > 0) {
      e.preventDefault();
      void appendFiles(items);
    }
  };

  /**
   * Supports dragging and dropping PDF or screenshot files onto the input container.
   */
  const handleDrop = (e: React.DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      void appendFiles(e.dataTransfer.files);
    }
  };

  /**
   * Removes an attachment chip before sending.
   */
  const handleRemoveAttachment = (index: number) => {
    setAttachments((prev) => {
      return prev.filter((_item, idx) => idx !== index);
    });
  };

  /**
   * Validates trimmed input or attachments, invokes `onSendMessage`, and resets state.
   */
  const handleSubmit = (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
    }

    const trimmed = text.trim();
    if ((!trimmed && attachments.length === 0) || disabled) {
      return;
    }

    onSendMessage(trimmed, attachments);
    updateText('');
    setAttachments([]);
    setUploadError(null);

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
  const isSubmitDisabled = disabled || (!trimmedText && attachments.length === 0);
  const estimatedInputTokens = Math.ceil(text.length / 4);
  let attachCursor = 'pointer';
  if (disabled) {
    attachCursor = 'not-allowed';
  }

  return (
    <form
      onSubmit={handleSubmit}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      className="chat-input-form"
      style={{
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        padding: '0.75rem 1rem',
        borderTop: '1px solid #e5e7eb',
        backgroundColor: '#ffffff',
      }}
    >
      {uploadError && (
        <div style={{ fontSize: '0.75rem', color: '#dc2626' }}>⚠️ {uploadError}</div>
      )}

      {attachments.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {attachments.map((att, idx) => {
            let icon = '🖼️';
            if (att.kind === 'pdf') {
              icon = '📄';
            }
            return (
              <span
                key={`${att.fileName}-${idx}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.76rem',
                  padding: '3px 8px',
                  borderRadius: '9999px',
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  color: '#1e40af',
                }}
              >
                <span>{icon}</span>
                <span>{att.fileName}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveAttachment(idx)}
                  aria-label={`Remove ${att.fileName}`}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#1e40af',
                    cursor: 'pointer',
                    padding: 0,
                    fontWeight: 700,
                  }}
                >
                  ×
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_FILE_TYPES}
          multiple
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
          title="Upload job posting PDF or screenshot (or paste/drop image)"
          style={{
            height: '40px',
            padding: '0 10px',
            borderRadius: '10px',
            border: '1px solid #d1d5db',
            backgroundColor: '#f9fafb',
            color: '#374151',
            fontSize: '0.85rem',
            cursor: attachCursor,
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            whiteSpace: 'nowrap',
          }}
        >
          <span>📎</span>
          <span style={{ fontSize: '0.78rem' }}>PDF / Img</span>
        </button>

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => updateText(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          disabled={disabled}
          placeholder={placeholder}
          rows={1}
          style={{
            flex: 1,
            minWidth: 0,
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
      </div>

      {text.length > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            fontSize: '0.72rem',
            color: '#6b7280',
          }}
        >
          {text.length} chars · ~{estimatedInputTokens} est. tokens
        </div>
      )}
    </form>
  );
};
