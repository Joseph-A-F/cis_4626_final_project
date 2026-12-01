/**
 * @file providerThemes.test.ts
 * @description Unit tests validating provider branding themes, string ID normalization, and inline SVG icons.
 *
 * Purpose:
 * Ensures that `normalizeProviderId()` and `getProviderTheme()` consistently map canonical IDs,
 * `<provider>:<model>` strings, aliases, and unknown values to the expected visual themes.
 *
 * How it accomplishes this:
 * Exercises `getProviderTheme()` and `normalizeProviderId()` across all supported providers,
 * common aliases, and fallback cases, asserting colors, brand names, and SVG data URIs.
 */

import { describe, it, expect } from 'vitest';
import { getProviderTheme, normalizeProviderId } from '../src/theme/providerThemes';

describe('Provider Branding Themes Unit Tests', () => {
  it('should return Google Gemini theme with blue/purple styling and inline SVG', () => {
    const theme = getProviderTheme('gemini');
    expect(theme.brandName).toBe('Google Gemini');
    expect(theme.primaryColor).toBe('#1a73e8');
    expect(theme.borderColor).toBe('#4285f4');
    expect(theme.iconSvg).toBe('✨');
    expect(theme.svgMarkup).toContain('<svg');
    expect(theme.svgDataUri).toMatch(/^data:image\/svg\+xml;utf8,/);
  });

  it('should return OpenAI theme with emerald styling and inline SVG', () => {
    const theme = getProviderTheme('openai');
    expect(theme.brandName).toBe('OpenAI (ChatGPT)');
    expect(theme.primaryColor).toBe('#10a37f');
    expect(theme.borderColor).toBe('#10a37f');
    expect(theme.iconSvg).toBe('⚡');
    expect(theme.svgMarkup).toContain('<svg');
  });

  it('should return Anthropic theme with coral/terracotta styling and inline SVG', () => {
    const theme = getProviderTheme('anthropic');
    expect(theme.brandName).toBe('Anthropic Claude');
    expect(theme.primaryColor).toBe('#d97757');
    expect(theme.borderColor).toBe('#d97757');
    expect(theme.iconSvg).toBe('🧠');
    expect(theme.svgMarkup).toContain('<svg');
  });

  it('should return Ollama theme with slate styling and inline SVG', () => {
    const theme = getProviderTheme('ollama');
    expect(theme.brandName).toBe('Ollama (Local)');
    expect(theme.primaryColor).toBe('#475569');
    expect(theme.iconSvg).toBe('🦙');
    expect(theme.svgMarkup).toContain('<svg');
  });

  it('should return Mock provider theme with indigo styling and inline SVG', () => {
    const theme = getProviderTheme('mock');
    expect(theme.brandName).toBe('Local Mock Provider');
    expect(theme.primaryColor).toBe('#4f46e5');
    expect(theme.svgMarkup).toContain('<svg');
  });

  it('should normalize provider:model strings and aliases when determining icons', () => {
    expect(normalizeProviderId('gemini:gemini-2.5-flash')).toBe('gemini');
    expect(normalizeProviderId('google')).toBe('gemini');
    expect(normalizeProviderId('claude:claude-3-7-sonnet-latest')).toBe('anthropic');
    expect(normalizeProviderId('local')).toBe('mock');

    const geminiTheme = getProviderTheme('gemini:gemini-2.5-flash');
    expect(geminiTheme.id).toBe('gemini');

    const anthropicTheme = getProviderTheme('claude:claude-sonnet-4-5');
    expect(anthropicTheme.id).toBe('anthropic');
  });

  it('should fall back to default theme for unknown or empty provider ID', () => {
    const fallbackEmpty = getProviderTheme();
    expect(fallbackEmpty.brandName).toBe('AI Assistant');
    expect(fallbackEmpty.svgMarkup).toContain('<svg');

    const fallbackUnknown = getProviderTheme('unknown-provider');
    expect(fallbackUnknown.brandName).toBe('AI Assistant');
  });
});
