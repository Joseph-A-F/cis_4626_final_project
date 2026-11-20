/**
 * @file ProviderBadge.tsx
 * @description Renders a pill badge reflecting the current AI provider's brand identity and icon.
 */

import React from 'react';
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
      <span>{theme.iconSvg}</span>
      <span>{displayName}</span>
      {model && (
        <span style={{ opacity: 0.75, fontWeight: 400, marginLeft: '2px' }}>
          ({model})
        </span>
      )}
    </div>
  );
};
