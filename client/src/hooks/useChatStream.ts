/**
 * @file useChatStream.ts
 * @description Custom React hook managing chat conversation state, SSE streaming, attachments,
 * resume tool events, failover alerts, and backend model diagnostic polling.
 *
 * Purpose:
 * Separates stateful streaming orchestration and side effects from presentational JSX in `ChatWindow`,
 * while allowing optional synchronization with a parent `ResumeReviewWorkspace`.
 *
 * How it accomplishes this:
 * 1. Loads available backend models asynchronously on mount with an unmount cancellation guard.
 * 2. Sends user prompts (plus optional PDF/screenshot attachments and `resumeContext`) via `ChatService.streamMessage()`.
 * 3. Dispatches `suggestion` and `gap_report` events to workspace callbacks and persists conversation turns.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChatService, ChatServiceCallbacks, OutboundChatMessage } from '../services/ChatService';
import { TokenUsageStore } from '../services/storage/StorageRepository';
import { getProviderTheme } from '../theme/providerThemes';
import {
  ChatAttachment,
  ChatMessage,
  FailoverNotice,
  LlmContextSnapshot,
  ModelConfigStatus,
  ProviderMetadata,
  TokenUsageSummary,
} from '../types/chat';
import {
  GapReportSummary,
  ResumeContextPayload,
  ResumeEditSuggestion,
} from '../types/resume';
import { EvaluationSessionMetadata } from '../types/evaluation';

/**
 * Formats the current wall-clock time as a short `HH:MM` display string.
 */
function formatCurrentTime(): string {
  const now = new Date();
  return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Extracts a safe error string from an unknown thrown value.
 */
function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    return err.message;
  }
  return fallback;
}

/**
 * Returns a new message array with the matching message transformed by `updater`.
 */
function updateMessageById(
  messages: ChatMessage[],
  targetId: string,
  updater: (message: ChatMessage) => ChatMessage
): ChatMessage[] {
  return messages.map((message) => {
    if (message.id === targetId) {
      return updater(message);
    }
    return message;
  });
}

/**
 * Derives a contextual loading label for the submit button from the currently streaming message.
 */
function computeInputLoadingLabel(isStreaming: boolean, messages: ChatMessage[]): string {
  if (!isStreaming) {
    return 'Streaming...';
  }

  const activeMessage = messages.find((message) => {
    return Boolean(message.isStreaming);
  });

  if (activeMessage && activeMessage.statusMessage) {
    if (activeMessage.provider && activeMessage.provider.model) {
      return `Waiting (${activeMessage.provider.model})...`;
    }
    return 'Waiting...';
  }

  return 'Streaming...';
}

/**
 * Auto-triggered prompt payload dispatched when switching into a fresh evaluation persona.
 */
export interface AutoPromptTrigger {
  /** Unique key ensuring each auto-prompt only triggers once. */
  key: string;
  /** Initial resume-review prompt text displayed as the initial turn. */
  text: string;
  /** When set, calls the server-initiated persona review endpoint (`/api/evaluation/personas/:id/review`). */
  personaId?: string;
}

/**
 * Optional workspace synchronization hooks passed to `useChatStream`.
 */
export interface UseChatStreamOptions {
  /** Key identifying the active workspace/job so switching jobs reloads `initialMessages`. */
  sessionKey?: string;
  /** Initial messages restored from `localStorage` for the active job. */
  initialMessages?: ChatMessage[];
  /** Current Master + tailored resume snapshot passed to the backend for tool calls. */
  resumeContext?: ResumeContextPayload;
  /** Optional evaluation profile/session metadata forwarded on each chat request. */
  evaluationMeta?: EvaluationSessionMetadata;
  /** Optional initial prompt dispatched automatically for fresh persona evaluations. */
  autoPrompt?: AutoPromptTrigger;
  /** Notifies parent workspace whenever finalized message history updates. */
  onMessagesChange?: (messages: ChatMessage[]) => void;
  /** Notifies parent workspace when a confirmable AI suggestion arrives over SSE. */
  onSuggestionReceived?: (suggestion: ResumeEditSuggestion) => void;
  /** Notifies parent workspace when a job gap report arrives over SSE. */
  onGapReportReceived?: (report: GapReportSummary) => void;
  /** Notifies parent shell whenever the active or pending LLM provider changes. */
  onActiveProviderChange?: (provider: ProviderMetadata | null) => void;
}

/**
 * State and callbacks returned by `useChatStream`.
 */
export interface UseChatStreamResult {
  messages: ChatMessage[];
  isStreaming: boolean;
  currentProvider: ProviderMetadata | null;
  failoverNotices: FailoverNotice[];
  streamError: string | null;
  tempDirStatus: string | null;
  models: ModelConfigStatus[];
  modelsLoading: boolean;
  modelsError: string | null;
  tokenUsage: TokenUsageSummary[];
  contextSnapshot: LlmContextSnapshot;
  inputLoadingLabel: string;
  handleSendMessage: (userText: string, attachments?: ChatAttachment[]) => Promise<void>;
  handleRefreshModels: () => Promise<void>;
  handleResetTokenUsage: () => void;
  handleDismissNotice: (index: number) => void;
  handleDismissStreamError: () => void;
  handleClearNotices: () => void;
  handleClearChat: () => void;
  handleDeleteMockTemp: () => Promise<void>;
}

function buildContextSnapshot(
  messages: ChatMessage[],
  resumeContext?: ResumeContextPayload
): LlmContextSnapshot {
  if (!resumeContext) {
    return {
      promptMode: 'general_chat',
      sectionCount: 0,
      openGapCount: 0,
      jobPostingChars: 0,
      messageCount: messages.length,
    };
  }

  let openGapCount = 0;
  if (Array.isArray(resumeContext.tailoredResume.gaps)) {
    openGapCount = resumeContext.tailoredResume.gaps.filter((gap) => {
      return gap.status === 'open';
    }).length;
  }

  let sectionCount = 0;
  if (Array.isArray(resumeContext.tailoredResume.sections)) {
    sectionCount = resumeContext.tailoredResume.sections.length;
  }

  return {
    promptMode: 'resume_review',
    company: resumeContext.company,
    roleTitle: resumeContext.roleTitle,
    sectionCount,
    openGapCount,
    jobPostingChars: resumeContext.jobPostingText.length,
    messageCount: messages.length,
  };
}

/**
 * React hook orchestrating chat streaming, model readiness diagnostics, and workspace tool sync.
 */
export function useChatStream(
  chatService: ChatService,
  options: UseChatStreamOptions = {}
): UseChatStreamResult {
  const {
    initialMessages,
    resumeContext,
    evaluationMeta,
    autoPrompt,
    onMessagesChange,
    onSuggestionReceived,
    onGapReportReceived,
    onActiveProviderChange,
  } = options;

  const tokenUsageStore = useMemo(() => new TokenUsageStore(), []);

  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages || []);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [currentProvider, setCurrentProvider] = useState<ProviderMetadata | null>(null);
  const [failoverNotices, setFailoverNotices] = useState<FailoverNotice[]>([]);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [tempDirStatus, setTempDirStatus] = useState<string | null>(null);
  const [models, setModels] = useState<ModelConfigStatus[]>([]);
  const [modelsLoading, setModelsLoading] = useState<boolean>(true);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [tokenUsage, setTokenUsage] = useState<TokenUsageSummary[]>(() => {
    return tokenUsageStore.load();
  });

  const onMessagesChangeRef = useRef(onMessagesChange);
  const onSuggestionReceivedRef = useRef(onSuggestionReceived);
  const onGapReportReceivedRef = useRef(onGapReportReceived);
  const onActiveProviderChangeRef = useRef(onActiveProviderChange);
  const shouldPersistMessagesRef = useRef<boolean>(false);
  const triggeredAutoPromptKeyRef = useRef<string | null>(null);

  useEffect(() => {
    onMessagesChangeRef.current = onMessagesChange;
    onSuggestionReceivedRef.current = onSuggestionReceived;
    onGapReportReceivedRef.current = onGapReportReceived;
    onActiveProviderChangeRef.current = onActiveProviderChange;
  }, [onMessagesChange, onSuggestionReceived, onGapReportReceived, onActiveProviderChange]);

  useEffect(() => {
    if (!isStreaming && shouldPersistMessagesRef.current) {
      shouldPersistMessagesRef.current = false;
      if (onMessagesChangeRef.current) {
        onMessagesChangeRef.current(messages);
      }
    }
  }, [messages, isStreaming]);

  // Fetch model diagnostics on initial mount while guarding against unmounted state updates.
  useEffect(() => {
    let isCancelled = false;

    async function loadInitialModels() {
      try {
        const list = await chatService.getAvailableModels();
        if (!isCancelled) {
          setModels(list);
          setModelsError(null);
        }
      } catch (err) {
        if (!isCancelled) {
          setModelsError(extractErrorMessage(err, 'Failed to load model statuses'));
        }
      } finally {
        if (!isCancelled) {
          setModelsLoading(false);
        }
      }
    }

    void loadInitialModels();
    return () => {
      isCancelled = true;
    };
  }, [chatService]);

  /**
   * Manually reloads model configuration diagnostics from the backend.
   */
  const handleRefreshModels = useCallback(async () => {
    setModelsLoading(true);
    setModelsError(null);
    try {
      const list = await chatService.getAvailableModels();
      setModels(list);
    } catch (err) {
      setModelsError(extractErrorMessage(err, 'Failed to load model statuses'));
    } finally {
      setModelsLoading(false);
    }
  }, [chatService]);

  /**
   * Executes a streaming SSE lifecycle (either regular chat or server-initiated persona review).
   */
  const runStreamLifecycle = async (
    displayContent: string,
    attachments: ChatAttachment[],
    invokeStream: (
      callbacks: ChatServiceCallbacks,
      updatedMessages: ChatMessage[]
    ) => Promise<void>
  ) => {
    const timestamp = formatCurrentTime();
    const attachmentSummaries = attachments.map((att) => {
      return {
        kind: att.kind,
        fileName: att.fileName,
        mimeType: att.mimeType,
      };
    });

    let messageAttachments:
      | Array<{ kind: 'pdf' | 'image'; fileName: string; mimeType: string }>
      | undefined;
    if (attachmentSummaries.length > 0) {
      messageAttachments = attachmentSummaries;
    }

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: displayContent,
      timestamp,
      attachments: messageAttachments,
    };

    let initialProvider: ProviderMetadata | undefined;
    if (currentProvider) {
      initialProvider = currentProvider;
    }

    const assistantPlaceholderId = `assistant-${Date.now()}`;
    const assistantMessage: ChatMessage = {
      id: assistantPlaceholderId,
      role: 'assistant',
      content: '',
      timestamp,
      isStreaming: true,
      provider: initialProvider,
      statusMessage: 'Connecting to AI backend...',
    };

    const updatedMessages = [...messages, userMessage];
    setMessages([...updatedMessages, assistantMessage]);
    setStreamError(null);
    setIsStreaming(true);

    let accumulatedContent = '';
    let streamClosedCleanly = false;
    let suggestionsInTurn = 0;
    let gapsInTurn = 0;
    let latestGapReport: GapReportSummary | null = null;

    const markShouldPersist = () => {
      shouldPersistMessagesRef.current = true;
    };

    const sseCallbacks: ChatServiceCallbacks = {
      onStatus: (status) => {
        const theme = getProviderTheme(status.providerId);
        const pendingProvider: ProviderMetadata = {
          id: status.providerId,
          brandName: status.brandName,
          brandColor: theme.primaryColor,
          model: status.model,
        };
        if (onActiveProviderChangeRef.current) {
          onActiveProviderChangeRef.current(pendingProvider);
        }
        setMessages((prev) => {
          return updateMessageById(prev, assistantPlaceholderId, (msg) => {
            return {
              ...msg,
              provider: pendingProvider,
              statusMessage: status.message,
            };
          });
        });
      },
      onFailover: (notice) => {
        accumulatedContent = '';
        setFailoverNotices((prev) => [...prev, notice]);

        let failoverStatus = `${notice.failedProvider} failed.`;
        if (notice.nextProvider) {
          failoverStatus = `${notice.failedProvider} failed — switching to ${notice.nextProvider}...`;
        }

        setMessages((prev) => {
          return updateMessageById(prev, assistantPlaceholderId, (msg) => {
            return {
              ...msg,
              content: '',
              statusMessage: failoverStatus,
            };
          });
        });
      },
      onMeta: (meta) => {
        setCurrentProvider(meta);
        if (onActiveProviderChangeRef.current) {
          onActiveProviderChangeRef.current(meta);
        }
        setMessages((prev) => {
          return updateMessageById(prev, assistantPlaceholderId, (msg) => {
            return { ...msg, provider: meta };
          });
        });
      },
      onToken: (token) => {
        accumulatedContent += token;
        setMessages((prev) => {
          return updateMessageById(prev, assistantPlaceholderId, (msg) => {
            return { ...msg, content: accumulatedContent, statusMessage: undefined };
          });
        });
      },
      onGapReport: (report) => {
        latestGapReport = report;
        gapsInTurn += report.gaps.length;
        if (onGapReportReceivedRef.current) {
          onGapReportReceivedRef.current(report);
        }
        setMessages((prev) => {
          return updateMessageById(prev, assistantPlaceholderId, (msg) => {
            return { ...msg, gapCount: gapsInTurn };
          });
        });
      },
      onSuggestion: (suggestion) => {
        suggestionsInTurn += 1;
        if (onSuggestionReceivedRef.current) {
          onSuggestionReceivedRef.current(suggestion);
        }
        setMessages((prev) => {
          return updateMessageById(prev, assistantPlaceholderId, (msg) => {
            return { ...msg, suggestionCount: suggestionsInTurn };
          });
        });
      },
      onUsage: (usage) => {
        const updatedUsage = tokenUsageStore.recordTurn(usage);
        setTokenUsage(updatedUsage);
        setMessages((prev) => {
          return updateMessageById(prev, assistantPlaceholderId, (msg) => {
            return { ...msg, tokenUsage: usage };
          });
        });
      },
      onDone: () => {
        streamClosedCleanly = true;
        markShouldPersist();
        setMessages((prev) => {
          return updateMessageById(prev, assistantPlaceholderId, (msg) => {
            let finalBody = msg.content;
            if (!finalBody) {
              if (suggestionsInTurn > 0 || gapsInTurn > 0) {
                finalBody =
                  'I have updated your Resume Review pane with suggested edits and gaps to confirm.';
              } else if (latestGapReport && latestGapReport.missingSkills.length > 0) {
                const bulletLines = latestGapReport.missingSkills.map((skill) => `- ${skill}`);
                const joinedSkills = bulletLines.join('\n');
                finalBody =
                  'I analyzed the job posting and identified these missing skills/requirements:\n' +
                  `${joinedSkills}\n\n` +
                  'Do you have experience with any of these from coursework, projects, or work?';
              } else {
                finalBody =
                  '⚠️ The model completed without returning text or resume edits. Please try again or inspect the Models panel.';
              }
            }
            return {
              ...msg,
              content: finalBody,
              isStreaming: false,
              statusMessage: undefined,
            };
          });
        });
        setIsStreaming(false);
      },
      onError: (err) => {
        streamClosedCleanly = true;
        setStreamError(err);
        let fallbackText = `⚠️ Error: ${err}. Please check your server console.`;
        if (accumulatedContent) {
          fallbackText = accumulatedContent;
        }
        markShouldPersist();
        setMessages((prev) => {
          return updateMessageById(prev, assistantPlaceholderId, (msg) => {
            return {
              ...msg,
              content: fallbackText,
              isStreaming: false,
              statusMessage: undefined,
            };
          });
        });
        setIsStreaming(false);
      },
    };

    try {
      await invokeStream(sseCallbacks, updatedMessages);
    } catch (err: unknown) {
      streamClosedCleanly = true;
      const errorMsg = extractErrorMessage(err, 'Failed to connect to chat API');
      setStreamError(errorMsg);

      let displayError = `⚠️ Network error: ${errorMsg}. Is the backend running?`;
      if (errorMsg.startsWith('HTTP ')) {
        displayError = `⚠️ Error: ${errorMsg}`;
      }

      markShouldPersist();
      setMessages((prev) => {
        return updateMessageById(prev, assistantPlaceholderId, (msg) => {
          return {
            ...msg,
            content: displayError,
            isStreaming: false,
            statusMessage: undefined,
          };
        });
      });
      setIsStreaming(false);
    } finally {
      if (!streamClosedCleanly) {
        const unexpectedCloseMsg = 'Stream closed unexpectedly before a response was received.';
        setStreamError(unexpectedCloseMsg);
        let finalContent = `⚠️ ${unexpectedCloseMsg}`;
        if (accumulatedContent) {
          finalContent = accumulatedContent;
        }
        markShouldPersist();
        setMessages((prev) => {
          return updateMessageById(prev, assistantPlaceholderId, (msg) => {
            return {
              ...msg,
              content: finalContent,
              isStreaming: false,
              statusMessage: undefined,
            };
          });
        });
        setIsStreaming(false);
      }
    }
  };

  /**
   * Appends the user's message (plus attachments), opens a streaming assistant placeholder, and handles SSE callbacks.
   */
  const handleSendMessage = async (userText: string, attachments: ChatAttachment[] = []) => {
    const trimmedText = userText.trim();
    if ((!trimmedText && attachments.length === 0) || isStreaming) {
      return;
    }

    let displayContent = userText;
    if (!trimmedText && attachments.length > 0) {
      displayContent = `Please transcribe and analyze the attached job posting (${attachments.length} file(s)).`;
    }

    await runStreamLifecycle(displayContent, attachments, async (callbacks, updatedMessages) => {
      const apiMessages: OutboundChatMessage[] = updatedMessages.map((msg, idx) => {
        const isNewestUserTurn = idx === updatedMessages.length - 1;
        if (isNewestUserTurn && attachments.length > 0) {
          return {
            role: msg.role,
            content: msg.content,
            attachments,
          };
        }
        return {
          role: msg.role,
          content: msg.content,
        };
      });

      let streamOptions:
        | { resumeContext?: ResumeContextPayload; evaluationMeta?: EvaluationSessionMetadata }
        | undefined;
      if (resumeContext || evaluationMeta) {
        const userTurnCount = updatedMessages.filter((msg) => msg.role === 'user').length;
        let resolvedMeta: EvaluationSessionMetadata | undefined;
        if (evaluationMeta) {
          resolvedMeta = {
            ...evaluationMeta,
            turnIndex: userTurnCount,
          };
        }
        streamOptions = {
          resumeContext,
          evaluationMeta: resolvedMeta,
        };
      }

      await chatService.streamMessage(apiMessages, callbacks, streamOptions);
    });
  };

  /**
   * Triggers a server-initiated resume review SSE stream when switching to a fresh persona.
   */
  const handleStartPersonaReview = async (personaId: string, initialPromptText: string) => {
    if (isStreaming) {
      return;
    }

    await runStreamLifecycle(initialPromptText, [], async (callbacks) => {
      await chatService.streamPersonaReview(
        personaId,
        {
          sessionId: evaluationMeta?.sessionId,
          applicationId: evaluationMeta?.applicationId,
          tailoredResume: resumeContext?.tailoredResume,
        },
        callbacks
      );
    });
  };

  const handleSendMessageRef = useRef(handleSendMessage);
  const handleStartPersonaReviewRef = useRef(handleStartPersonaReview);
  useEffect(() => {
    handleSendMessageRef.current = handleSendMessage;
    handleStartPersonaReviewRef.current = handleStartPersonaReview;
  });

  // Auto-trigger server-initiated resume review once when switching into a fresh persona.
  useEffect(() => {
    if (!autoPrompt || !autoPrompt.text.trim()) {
      return;
    }
    if (isStreaming || messages.length > 0) {
      return;
    }
    if (triggeredAutoPromptKeyRef.current === autoPrompt.key) {
      return;
    }
    triggeredAutoPromptKeyRef.current = autoPrompt.key;
    if (autoPrompt.personaId) {
      void handleStartPersonaReviewRef.current(autoPrompt.personaId, autoPrompt.text);
      return;
    }
    void handleSendMessageRef.current(autoPrompt.text);
  }, [autoPrompt, isStreaming, messages.length]);

  /**
   * Dismisses a single failover alert banner by its array index.
   */
  const handleDismissNotice = (index: number) => {
    setFailoverNotices((prev) => {
      return prev.filter((_notice, idx) => {
        return idx !== index;
      });
    });
  };

  /**
   * Dismisses the active stream/network error notice.
   */
  const handleDismissStreamError = () => {
    setStreamError(null);
  };

  /**
   * Clears all currently displayed failover alert banners and stream errors.
   */
  const handleClearNotices = () => {
    setFailoverNotices([]);
    setStreamError(null);
  };

  /**
   * Resets conversation messages, active provider indicator, and transient notices.
   */
  const handleClearChat = () => {
    setMessages([]);
    setCurrentProvider(null);
    setFailoverNotices([]);
    setStreamError(null);
    setTempDirStatus(null);
    if (onMessagesChangeRef.current) {
      onMessagesChangeRef.current([]);
    }
  };

  /**
   * Requests deletion of the backend mock runtime directory and shows a temporary banner.
   */
  const handleDeleteMockTemp = async () => {
    try {
      setTempDirStatus('Deleting temporary mock directory...');
      const res = await chatService.deleteMockRuntime();
      let statusMsg = 'Mock directory deleted.';
      if (res.message) {
        statusMsg = res.message;
      }
      setTempDirStatus(statusMsg);
      setTimeout(() => setTempDirStatus(null), 4000);
    } catch (err) {
      setTempDirStatus(extractErrorMessage(err, 'Failed to delete'));
      setTimeout(() => setTempDirStatus(null), 4000);
    }
  };

  const handleResetTokenUsage = useCallback(() => {
    tokenUsageStore.clear();
    setTokenUsage([]);
  }, [tokenUsageStore]);

  const inputLoadingLabel = computeInputLoadingLabel(isStreaming, messages);
  const contextSnapshot = useMemo(() => {
    return buildContextSnapshot(messages, resumeContext);
  }, [messages, resumeContext]);

  return {
    messages,
    isStreaming,
    currentProvider,
    failoverNotices,
    streamError,
    tempDirStatus,
    models,
    modelsLoading,
    modelsError,
    tokenUsage,
    contextSnapshot,
    inputLoadingLabel,
    handleSendMessage,
    handleRefreshModels,
    handleResetTokenUsage,
    handleDismissNotice,
    handleDismissStreamError,
    handleClearNotices,
    handleClearChat,
    handleDeleteMockTemp,
  };
}
