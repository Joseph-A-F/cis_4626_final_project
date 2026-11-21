/**
 * @file ILlmProviderStrategy.ts
 * @description Contract interface for AI model provider strategies in the failover architecture.
 */

export interface ChatInputMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ProviderMetadata {
  id: string;
  brandName: string;
  brandColor: string;
  model: string;
  iconPath?: string;
  iconUrl?: string;
}

export interface FailoverEvent {
  failedProvider: string;
  error: string;
  timestamp: string;
  nextProvider?: string;
}

export interface ILlmProviderStrategy {
  readonly id: string;
  readonly brandName: string;
  readonly brandColor: string;
  readonly model: string;
  readonly iconUrl?: string;

  /**
   * Fetches the provider's SVG icon from the internet and writes it into a temporary directory.
   * Gracefully falls back to an embedded SVG asset if the network request fails.
   *
   * @param targetDir - Directory where the SVG file is written (defaults to provider's temp or shared temp dir).
   * @returns Path to the written SVG file on disk.
   */
  fetchAndSaveIcon(targetDir?: string): Promise<string>;

  /**
   * Retrieves the raw SVG icon content (from disk cache, network, or fallback).
   */
  getSvgIcon(targetDir?: string): Promise<string>;

  /**
   * Checks whether the provider is configured and eligible to be attempted
   * (e.g. has API key present or local service reachable).
   */
  isConfigured(): boolean;

  /**
   * Generates a streaming response for the given messages.
   * Invokes `onChunk` for every token chunk emitted.
   *
   * @param messages - Array of chat messages.
   * @param onChunk - Callback for incremental text chunks.
   * @returns Complete accumulated response text.
   * @throws Error if provider fails (triggering failover).
   */
  generateStream(
    messages: ChatInputMessage[],
    onChunk: (chunk: string) => void
  ): Promise<string>;
}
