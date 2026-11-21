/**
 * @file ProviderBadge.tsx
 * @description Renders a pill badge reflecting the current AI provider's brand identity and icon.
 * Dynamically loads the provider's SVG icon from the server's cached temporary directory endpoint,
 * gracefully falling back to the brand emoji/icon if offline or unavailable.
 */

import React, { useState } from 'react';
import { getProviderTheme } from '../../theme/providerThemes';

interface ProviderBadgeProps {
  providerId?: string;
  brandName?: string;
  model?: string;
}

export const ProviderBadge: React.FC<ProviderBadgeProps> = ({
  providerId,
  brandName,
  model,
}) => {
  const theme = getProviderTheme(providerId);
  const displayName = brandName || theme.brandName;
  const [svgError, setSvgError] = useState(false);

  const iconEndpoint = providerId
    ? `http://localhost:3001/api/chat/icons/${providerId.toLowerCase().trim()}`
    : null;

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
      title={`Active Model: ${model || theme.id}`}
    >
      {iconEndpoint && !svgError ? (
        <img
          src={iconEndpoint}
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
      ) : (
        <span>{theme.iconSvg}</span>
      )}
      <span>{displayName}</span>
      {model && (
        <span style={{ opacity: 0.75, fontWeight: 400, marginLeft: '2px' }}>
          ({model})
        </span>
      )}
    </div>
  );
};
