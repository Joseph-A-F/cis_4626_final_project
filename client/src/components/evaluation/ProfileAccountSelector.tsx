/**
 * @file ProfileAccountSelector.tsx
 * @description Top-right account/persona switcher component for loading evaluation templates without overwriting user data.
 *
 * Purpose:
 * Implements the top-right account-style selector described in `spec/05_evaluation.md` so users and
 * evaluators can switch seamlessly between `"My Profile"` and server-defined User Personas.
 *
 * How it accomplishes this:
 * 1. Renders a compact selector dropdown listing `"My Profile"` and each available `EvaluationPersonaPreset`.
 * 2. Displays an `"Eval Persona"` badge and `"Reset Preset"` button when a persona profile is active.
 */

import React from 'react';
import { EvaluationPersonaPreset } from '../../types/evaluation';

/**
 * Props for `ProfileAccountSelector`.
 */
export interface ProfileAccountSelectorProps {
  /** Currently active profile ID (`'user'` for the user's own profile, or a persona ID). */
  activeProfileId: string;
  /** Server-defined user persona presets available to switch into. */
  personas: EvaluationPersonaPreset[];
  /** True while persona presets are still loading from the server. */
  isLoading?: boolean;
  /** Callback invoked when the user chooses a different profile or persona. */
  onSelectProfile: (profileId: string) => void;
  /** Callback invoked when the user clicks `"Reset Preset"` while viewing an active persona. */
  onResetPersona?: (personaId: string) => void;
}

/**
 * Top-right account-style profile & evaluation persona switcher.
 */
export const ProfileAccountSelector: React.FC<ProfileAccountSelectorProps> = ({
  activeProfileId,
  personas,
  isLoading = false,
  onSelectProfile,
  onResetPersona,
}) => {
  const isPersonaActive = activeProfileId !== 'user';
  const activePersona = personas.find((preset) => preset.id === activeProfileId);

  let selectBackground = '#f8fafc';
  let selectBorder = '#cbd5e1';
  let selectColor = '#1e293b';
  if (isPersonaActive) {
    selectBackground = '#eef2ff';
    selectBorder = '#818cf8';
    selectColor = '#312e81';
  }

  let badgeIcon = '👤';
  if (isPersonaActive) {
    badgeIcon = '🧪';
  }

  let titleHint = 'Switch between your personal profile and evaluation personas';
  if (activePersona) {
    titleHint = activePersona.summary;
  }

  return (
    <div
      className="profile-account-selector"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        flexWrap: 'wrap',
      }}
      title={titleHint}
    >
      {isPersonaActive && (
        <span
          style={{
            fontSize: '0.7rem',
            fontWeight: 700,
            padding: '2px 7px',
            borderRadius: '9999px',
            backgroundColor: '#e0e7ff',
            color: '#3730a3',
          }}
        >
          Eval Mode
        </span>
      )}

      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '5px',
          padding: '3px 8px',
          borderRadius: '9999px',
          border: `1px solid ${selectBorder}`,
          backgroundColor: selectBackground,
        }}
      >
        <span aria-hidden="true" style={{ fontSize: '0.8rem' }}>
          {badgeIcon}
        </span>
        <select
          aria-label="Active profile or evaluation persona"
          value={activeProfileId}
          disabled={isLoading && personas.length === 0}
          onChange={(e) => onSelectProfile(e.target.value)}
          style={{
            border: 'none',
            background: 'transparent',
            color: selectColor,
            fontSize: '0.78rem',
            fontWeight: 600,
            cursor: 'pointer',
            outline: 'none',
          }}
        >
          <option value="user">My Profile</option>
          {personas.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.shortTag}: {preset.label}
            </option>
          ))}
        </select>
      </div>

      {isPersonaActive && onResetPersona && (
        <button
          type="button"
          onClick={() => onResetPersona(activeProfileId)}
          title="Reset this persona preset and re-run the initial resume review"
          style={{
            fontSize: '0.73rem',
            padding: '3px 8px',
            borderRadius: '6px',
            border: '1px solid #c7d2fe',
            backgroundColor: '#ffffff',
            color: '#3730a3',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          ↺ Reset Preset
        </button>
      )}
    </div>
  );
};
