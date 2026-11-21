/**
 * @file chat.ts
 * @description Type definitions for client-side chat messages, provider branding, and failover notifications.
 */

export interface ProviderMetadata {
  id: string;
  brandName: string;
  brandColor: string;
  model: string;
  iconUrl?: string;
}

export interface FailoverNotice {
  failedProvider: string;
  error: string;
  timestamp: string;
  nextProvider?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  provider?: ProviderMetadata;
  isStreaming?: boolean;
}
