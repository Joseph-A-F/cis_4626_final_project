/**
 * @file useChatStream.ts
 * @description Custom React hook managing chat conversation state, SSE streaming, failover alerts,
 * and backend model diagnostic polling.
 *
 * Purpose:
 * Separates stateful streaming orchestration and side effects from presentational JSX in `ChatWindow`,
 * keeping UI components declarative and easy to read.
 *
 * How it accomplishes this:
 * 1. Loads available backend models asynchronously on mount with an unmount cancellation guard.
 * 2. Sends user prompts through `ChatService.streamMessage()` and updates the active assistant
 *    placeholder via a shared `updateMessageById` helper.
 * 3. Exposes action handlers for dismissing failover banners, clearing chat history, refreshing
 *    model diagnostics, and cleaning up the mock runtime directory.
 */

import { useCallback, useEffect, useState } from 'react';
import { ChatService } from '../services/ChatService';
import { getProviderTheme } from '../theme/providerThemes';
import {
  ChatMessage,
  FailoverNotice,
  ModelConfigStatus,
  ProviderMetadata,
} from '../types/chat';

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
  inputLoadingLabel: string;
  handleSendMessage: (userText: string) => Promise<void>;
  handleRefreshModels: () => Promise<void>;
  handleDismissNotice: (index: number) => void;
  handleDismissStreamError: () => void;
  handleClearNotices: () => void;
  handleClearChat: () => void;
  handleDeleteMockTemp: () => Promise<void>;
}

/**
 * React hook orchestrating chat streaming, model readiness diagnostics, and failover state.
 */
export function useChatStream(chatService: ChatService): UseChatStreamResult {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [currentProvider, setCurrentProvider] = useState<ProviderMetadata | null>(null);
  const [failoverNotices, setFailoverNotices] = useState<FailoverNotice[]>([]);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [tempDirStatus, setTempDirStatus] = useState<string | null>(null);
  const [models, setModels] = useState<ModelConfigStatus[]>([]);
  const [modelsLoading, setModelsLoading] = useState<boolean>(true);
  const [modelsError, setModelsError] = useState<string | null>(null);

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
   * Appends the user's message, opens a streaming assistant placeholder, and handles SSE callbacks.
   */
  const handleSendMessage = async (userText: string) => {
    const trimmedText = userText.trim();
    if (!trimmedText || isStreaming) {
      return;
    }

    const timestamp = formatCurrentTime();
    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: userText,
      timestamp,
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

    const apiMessages = updatedMessages.map((msg) => {
      return {
        role: msg.role,
        content: msg.content,
      };
    });

    let accumulatedContent = '';
    let streamClosedCleanly = false;

    try {
      await chatService.streamMessage(apiMessages, {
        onStatus: (status) => {
          const theme = getProviderTheme(status.providerId);
          const pendingProvider: ProviderMetadata = {
            id: status.providerId,
            brandName: status.brandName,
            brandColor: theme.primaryColor,
            model: status.model,
          };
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
        onDone: () => {
          streamClosedCleanly = true;
          setMessages((prev) => {
            return updateMessageById(prev, assistantPlaceholderId, (msg) => {
              return { ...msg, isStreaming: false, statusMessage: undefined };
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
      });
    } catch (err: unknown) {
      streamClosedCleanly = true;
      const errorMsg = extractErrorMessage(err, 'Failed to connect to chat API');
      setStreamError(errorMsg);
      setMessages((prev) => {
        return updateMessageById(prev, assistantPlaceholderId, (msg) => {
          return {
            ...msg,
            content: `⚠️ Network error: ${errorMsg}. Is the backend running?`,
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

  const inputLoadingLabel = computeInputLoadingLabel(isStreaming, messages);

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
    inputLoadingLabel,
    handleSendMessage,
    handleRefreshModels,
    handleDismissNotice,
    handleDismissStreamError,
    handleClearNotices,
    handleClearChat,
    handleDeleteMockTemp,
  };
}
