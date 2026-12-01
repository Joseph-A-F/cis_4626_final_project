/**
 * @file ProviderBadge.tsx
 * @description Renders a pill badge reflecting the current AI provider's brand identity and icon,
 * determined directly from the provider string identifier with inline SVG rendering.
 *
 * Purpose:
 * Displays which AI provider and model produced or is currently generating a chat response.
 *
 * How it accomplishes this:
 * 1. Resolves brand styling and SVG data URI from `getProviderTheme(providerId)`.
 * 2. Renders the provider's SVG icon with an explicit `if/else` fallback to an emoji icon on load error.
 * 3. Displays the provider's brand name and optional model identifier in a styled pill.
 */

import React, { useState } from 'react';
import { getProviderTheme } from '../../theme/providerThemes';

/**
 * Props for `ProviderBadge`.
 */
interface ProviderBadgeProps {
  providerId?: string;
  brandName?: string;
  model?: string;
}

/**
 * Pill badge identifying an AI provider and optional model name with branded colors and icon.
 */
export const ProviderBadge: React.FC<ProviderBadgeProps> = ({
  providerId,
  brandName,
  model,
}) => {
  const theme = getProviderTheme(providerId);
  const [svgError, setSvgError] = useState(false);

  let displayName = theme.brandName;
  if (brandName) {
    displayName = brandName;
  }

  let badgeModelLabel = theme.id;
  if (model) {
    badgeModelLabel = model;
  }

  /**
   * Renders the provider's inline SVG icon, falling back to an emoji glyph if image loading fails.
   */
  function renderProviderIcon() {
    if (svgError) {
      return <span>{theme.iconSvg}</span>;
    }

    return (
      <img
        src={theme.svgDataUri}
        alt=""
        aria-hidden="true"
        onError={() => setSvgError(true)}
        style={{
          width: '14px',
          height: '14px',
          objectFit: 'contain',
          verticalAlign: 'middle',
        }}
      />
    );
  }

  return (
    <div
      className="provider-badge"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '3px 10px',
        borderRadius: '9999px',
        backgroundColor: theme.badgeBgColor,
        color: theme.badgeTextColor,
        fontSize: '0.75rem',
        fontWeight: 600,
        border: `1px solid ${theme.borderColor}`,
        letterSpacing: '0.01em',
      }}
      title={`Active Model: ${badgeModelLabel}`}
    >
      {renderProviderIcon()}
      <span>{displayName}</span>
      {model && (
        <span style={{ opacity: 0.75, fontWeight: 400, marginLeft: '2px' }}>
          ({model})
        </span>
      )}
    </div>
  );
};
