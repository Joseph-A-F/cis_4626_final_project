/**
 * @file BaseLlmProvider.ts
 * @description Abstract base class for LangChain-backed AI model providers with SVG icon fetching and caching.
 */

import fs from 'fs';
import path from 'path';
import { BaseMessage, HumanMessage, AIMessage, SystemMessage } from '@langchain/core/messages';
import {
  ChatInputMessage,
  ILlmProviderStrategy,
} from './ILlmProviderStrategy.js';

export abstract class BaseLlmProvider implements ILlmProviderStrategy {
  public abstract readonly id: string;
  public abstract readonly brandName: string;
  public abstract readonly brandColor: string;
  public abstract readonly model: string;

  /**
   * Remote URL on the internet where the provider's official SVG icon is located.
   */
  public abstract readonly iconUrl: string;

  /**
   * Embedded fallback SVG content utilized when internet connectivity is unavailable or offline.
   */
  protected abstract readonly fallbackSvg: string;

  public abstract isConfigured(): boolean;

  public abstract generateStream(
    messages: ChatInputMessage[],
    onChunk: (chunk: string) => void
  ): Promise<string>;

  /**
   * Fetches the SVG icon for the provider from the internet and writes it into a temporary directory.
   * If the network is unavailable or blocked, safely falls back to the embedded SVG asset.
   *
   * @param targetDir - Directory to store the SVG file (defaults to temp/icons).
   * @returns Path to the saved SVG file.
   */
  public async fetchAndSaveIcon(targetDir?: string): Promise<string> {
    const dir = targetDir || this.getDefaultIconsDir();
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const filePath = path.join(dir, `${this.id}.svg`);

    try {
      if (this.iconUrl) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);

        const response = await fetch(this.iconUrl, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Node.js/CIS-4626-Resume-Builder)',
            Accept: 'image/svg+xml,text/xml,*/*',
          },
        });
        clearTimeout(timeoutId);

        if (response.ok) {
          const text = await response.text();
          if (text.includes('<svg')) {
            fs.writeFileSync(filePath, text, 'utf-8');
            console.log(
              `[${this.brandName}] Successfully fetched SVG icon from ${this.iconUrl} and saved to ${filePath}`
            );
            return filePath;
          }
        }
        console.warn(
          `[${this.brandName}] Remote SVG fetch returned status ${response.status} or non-SVG content. Using fallback SVG.`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[${this.brandName}] Network error fetching SVG from ${this.iconUrl} (${msg}). Writing fallback SVG to ${filePath}.`
      );
    }

    // Write fallback SVG if network fetch did not succeed
    fs.writeFileSync(filePath, this.fallbackSvg, 'utf-8');
    return filePath;
  }

  /**
   * Retrieves the raw SVG icon content (from disk cache, network, or embedded fallback).
   */
  public async getSvgIcon(targetDir?: string): Promise<string> {
    const dir = targetDir || this.getDefaultIconsDir();
    const filePath = path.join(dir, `${this.id}.svg`);
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf-8');
    }
    await this.fetchAndSaveIcon(dir);
    return fs.readFileSync(filePath, 'utf-8');
  }

  /**
   * Returns default temporary directory for storing icons.
   */
  protected getDefaultIconsDir(): string {
    return path.resolve(process.cwd(), 'temp/icons');
  }

  /**
   * Helper utility to convert application ChatInputMessage objects into LangChain BaseMessage instances.
   */
  protected toLangChainMessages(messages: ChatInputMessage[]): BaseMessage[] {
    return messages.map((m) => {
      switch (m.role) {
        case 'user':
          return new HumanMessage(m.content);
        case 'assistant':
          return new AIMessage(m.content);
        case 'system':
          return new SystemMessage(m.content);
        default:
          return new HumanMessage(m.content);
      }
    });
  }
}
