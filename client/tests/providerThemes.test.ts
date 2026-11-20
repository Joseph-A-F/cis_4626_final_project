/**
 * @file providerThemes.test.ts
 * @description Unit tests validating provider branding themes, brand colors, and fallbacks.
 */

import { describe, it, expect } from 'vitest';
import { getProviderTheme, PROVIDER_THEMES } from '../src/theme/providerThemes';

describe('Provider Branding Themes Unit Tests', () => {
  it('should return Google Gemini theme with blue/purple styling', () => {
    const theme = getProviderTheme('gemini');
    expect(theme.brandName).toBe('Google Gemini');
    expect(theme.primaryColor).toBe('#1a73e8');
    expect(theme.borderColor).toBe('#4285f4');
    expect(theme.iconSvg).toBe('✨');
  });

  it('should return OpenAI theme with emerald styling', () => {
    const theme = getProviderTheme('openai');
    expect(theme.brandName).toBe('OpenAI (ChatGPT)');
    expect(theme.primaryColor).toBe('#10a37f');
    expect(theme.borderColor).toBe('#10a37f');
    expect(theme.iconSvg).toBe('⚡');
  });

  it('should return Anthropic theme with coral/terracotta styling', () => {
    const theme = getProviderTheme('anthropic');
    expect(theme.brandName).toBe('Anthropic Claude');
    expect(theme.primaryColor).toBe('#d97757');
    expect(theme.borderColor).toBe('#d97757');
    expect(theme.iconSvg).toBe('🧠');
  });

  it('should return Ollama theme with slate styling', () => {
    const theme = getProviderTheme('ollama');
    expect(theme.brandName).toBe('Ollama (Local)');
    expect(theme.primaryColor).toBe('#475569');
    expect(theme.iconSvg).toBe('🦙');
  });

  it('should return Mock provider theme with indigo styling', () => {
    const theme = getProviderTheme('mock');
    expect(theme.brandName).toBe('Local Mock Provider');
    expect(theme.primaryColor).toBe('#4f46e5');
  });

  it('should fall back to default theme for unknown or empty provider ID', () => {
    const fallbackEmpty = getProviderTheme();
    expect(fallbackEmpty.brandName).toBe('AI Assistant');

    const fallbackUnknown = getProviderTheme('unknown-provider');
    expect(fallbackUnknown.brandName).toBe('AI Assistant');
  });
});
