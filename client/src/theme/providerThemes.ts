/**
 * @file providerThemes.ts
 * @description Theme styling registry mapping AI providers to their distinctive brand identities,
 * colors, gradients, and icon badges.
 */

export interface ProviderTheme {
  id: string;
  brandName: string;
  primaryColor: string;
  borderColor: string;
  backgroundColor: string;
  badgeTextColor: string;
  badgeBgColor: string;
  iconSvg: string;
}

export const PROVIDER_THEMES: Record<string, ProviderTheme> = {
  gemini: {
    id: 'gemini',
    brandName: 'Google Gemini',
    primaryColor: '#1a73e8',
    borderColor: '#4285f4',
    backgroundColor: 'linear-gradient(135deg, rgba(26, 115, 232, 0.08) 0%, rgba(147, 51, 234, 0.08) 100%)',
    badgeTextColor: '#1a73e8',
    badgeBgColor: 'rgba(26, 115, 232, 0.12)',
    iconSvg: '✨',
  },
  openai: {
    id: 'openai',
    brandName: 'OpenAI (ChatGPT)',
    primaryColor: '#10a37f',
    borderColor: '#10a37f',
    backgroundColor: 'rgba(16, 163, 127, 0.07)',
    badgeTextColor: '#0e7e62',
    badgeBgColor: 'rgba(16, 163, 127, 0.12)',
    iconSvg: '⚡',
  },
  anthropic: {
    id: 'anthropic',
    brandName: 'Anthropic Claude',
    primaryColor: '#d97757',
    borderColor: '#d97757',
    backgroundColor: 'rgba(217, 119, 87, 0.07)',
    badgeTextColor: '#c05634',
    badgeBgColor: 'rgba(217, 119, 87, 0.12)',
    iconSvg: '🧠',
  },
  ollama: {
    id: 'ollama',
    brandName: 'Ollama (Local)',
    primaryColor: '#475569',
    borderColor: '#64748b',
    backgroundColor: 'rgba(71, 85, 105, 0.07)',
    badgeTextColor: '#334155',
    badgeBgColor: 'rgba(71, 85, 105, 0.12)',
    iconSvg: '🦙',
  },
  mock: {
    id: 'mock',
    brandName: 'Local Mock Provider',
    primaryColor: '#4f46e5',
    borderColor: '#6366f1',
    backgroundColor: 'rgba(79, 70, 229, 0.07)',
    badgeTextColor: '#4338ca',
    badgeBgColor: 'rgba(79, 70, 229, 0.12)',
    iconSvg: '⚙️',
  },
};

const DEFAULT_THEME: ProviderTheme = {
  id: 'default',
  brandName: 'AI Assistant',
  primaryColor: '#4b5563',
  borderColor: '#9ca3af',
  backgroundColor: 'rgba(107, 114, 128, 0.06)',
  badgeTextColor: '#374151',
  badgeBgColor: 'rgba(107, 114, 128, 0.12)',
  iconSvg: '🤖',
};

/**
 * Retrieves the theme definition for a given provider identifier.
 *
 * @param providerId - e.g., 'gemini', 'openai', 'anthropic', 'ollama', 'mock'
 * @returns ProviderTheme configuration.
 */
export function getProviderTheme(providerId?: string): ProviderTheme {
  if (!providerId) {
    return DEFAULT_THEME;
  }
  const key = providerId.toLowerCase().trim();
  return PROVIDER_THEMES[key] || DEFAULT_THEME;
}
