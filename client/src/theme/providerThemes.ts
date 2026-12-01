/**
 * @file providerThemes.ts
 * @description Theme styling registry mapping AI provider string IDs to their distinctive
 * brand identities, colors, inline SVG icons, and emoji fallbacks.
 *
 * Purpose:
 * Gives the chat UI consistent per-provider visual identity (colors, badges, and icons)
 * regardless of whether a provider identifier includes a model suffix or alias.
 *
 * How it accomplishes this:
 * 1. Defines `PROVIDER_THEMES` with brand palettes and inline SVG data URIs per canonical provider.
 * 2. Normalizes `<provider>:<model>` strings and aliases via `normalizeProviderId()`.
 * 3. Returns the matching theme or `DEFAULT_THEME` via `getProviderTheme()`.
 */

/**
 * Visual styling and brand icon definition for an AI provider.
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
  svgMarkup: string;
  svgDataUri: string;
}

/**
 * Encodes an inline SVG string as a UTF-8 `data:image/svg+xml` URI for `<img>` rendering.
 */
function toSvgDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const GEMINI_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="#1a73e8"><path d="M12 0C12 6.627 6.627 12 0 12c6.627 0 12 5.627 12 12 0-6.627 5.627-12 12-12-6.627 0-12-5.627-12-12z"/></svg>`;

const OPENAI_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="#10a37f"><path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.677l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.607 1.506-2.602-1.506z"/></svg>`;

const ANTHROPIC_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="#d97757"><path d="M13.827 3.518H10.17L3.455 20.482h3.691l1.455-3.791h6.799l1.455 3.791h3.691L13.827 3.518zm-4.073 10.655 2.246-5.855 2.246 5.855H9.754z"/></svg>`;

const OLLAMA_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none"><circle cx="12" cy="12" r="10" stroke="#475569" stroke-width="2"/><circle cx="9" cy="10" r="1.5" fill="#475569"/><circle cx="15" cy="10" r="1.5" fill="#475569"/><path d="M8 15s1.5 2 4 2 4-2 4-2" stroke="#475569" stroke-width="2" stroke-linecap="round"/></svg>`;

const MOCK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#4f46e5" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="12" x="3" y="6" rx="2"/><line x1="12" x2="12" y1="2" y2="6"/><line x1="8" x2="8" y1="18" y2="22"/><line x1="16" x2="16" y1="18" y2="22"/><circle cx="9" cy="12" r="1" fill="#4f46e5"/><circle cx="15" cy="12" r="1" fill="#4f46e5"/></svg>`;

const DEFAULT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#4b5563" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01M9.5 15a3.5 3.5 0 0 0 5 0"/></svg>`;

/**
 * Canonical themes keyed by normalized provider identifier.
 */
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
    svgMarkup: GEMINI_SVG,
    svgDataUri: toSvgDataUri(GEMINI_SVG),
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
    svgMarkup: OPENAI_SVG,
    svgDataUri: toSvgDataUri(OPENAI_SVG),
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
    svgMarkup: ANTHROPIC_SVG,
    svgDataUri: toSvgDataUri(ANTHROPIC_SVG),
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
    svgMarkup: OLLAMA_SVG,
    svgDataUri: toSvgDataUri(OLLAMA_SVG),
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
    svgMarkup: MOCK_SVG,
    svgDataUri: toSvgDataUri(MOCK_SVG),
  },
};

/**
 * Fallback theme used when a provider ID is absent or unrecognized.
 */
const DEFAULT_THEME: ProviderTheme = {
  id: 'default',
  brandName: 'AI Assistant',
  primaryColor: '#4b5563',
  borderColor: '#9ca3af',
  backgroundColor: 'rgba(107, 114, 128, 0.06)',
  badgeTextColor: '#374151',
  badgeBgColor: 'rgba(107, 114, 128, 0.12)',
  iconSvg: '🤖',
  svgMarkup: DEFAULT_SVG,
  svgDataUri: toSvgDataUri(DEFAULT_SVG),
};

/**
 * Lookup mapping common provider aliases to canonical theme keys.
 */
const PROVIDER_ID_ALIASES: Record<string, string> = {
  gemini: 'gemini',
  google: 'gemini',
  'google-genai': 'gemini',
  googlegemini: 'gemini',
  openai: 'openai',
  chatgpt: 'openai',
  gpt: 'openai',
  anthropic: 'anthropic',
  claude: 'anthropic',
  ollama: 'ollama',
  mock: 'mock',
  local: 'mock',
  'mock-runtime': 'mock',
};

/**
 * Normalizes raw provider IDs (including `provider:model` strings and common aliases)
 * to a canonical theme key.
 */
export function normalizeProviderId(providerId?: string): string {
  if (!providerId) {
    return 'default';
  }

  const segments = providerId.split(':');
  const rawPrefix = segments[0];
  const lowercasePrefix = rawPrefix.toLowerCase();
  const base = lowercasePrefix.trim();

  if (PROVIDER_ID_ALIASES[base]) {
    return PROVIDER_ID_ALIASES[base];
  }
  if (base) {
    return base;
  }
  return 'default';
}

/**
 * Retrieves the theme and icon definition determined by the provider string identifier.
 *
 * @param providerId - e.g., 'gemini', 'gemini:gemini-2.5-flash', 'openai', 'claude', 'ollama', 'mock'
 * @returns ProviderTheme configuration.
 */
export function getProviderTheme(providerId?: string): ProviderTheme {
  const key = normalizeProviderId(providerId);
  if (PROVIDER_THEMES[key]) {
    return PROVIDER_THEMES[key];
  }
  return DEFAULT_THEME;
}
