'use client';

import React from 'react';
import { DashboardMetric } from "@/components/ui/DashboardPrimitives";


export interface StatTileProps {
  icon: React.ReactNode;
  /** Tinted icon-box background, e.g. "#E4F2EA". Defaults to primary tint. */
  iconBg?: string;
  /** Icon glyph color. Defaults to primary. */
  iconColor?: string;
  value: React.ReactNode;
  label: string;
  /** Optional top-right chip, e.g. "24 active". */
  chip?: React.ReactNode;
  /** Chip colors; keep subtle. */
  chipColor?: string;
  /** Bottom caption, e.g. "All clear", "0% utilized". */
  caption?: React.ReactNode;
  captionColor?: string;
  onClick?: () => void;
}

/**
 * Canonical V1 stat tile: icon-box left, 20/800 value in --text-main,
 * 11px label. Values are never colored except currency/delta semantics.
 */
export function StatTile({
  icon,
  iconBg = 'var(--fac-primary-tint, #E0EFF5)',
  iconColor = 'var(--fac-primary, #005172)',
  value,
  label,
  chip,
  chipColor,
  caption,
  captionColor,
  onClick,
}: StatTileProps) {
  return (
    <DashboardMetric
      className="stat-tile"
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); } : undefined}
      style={onClick ? { cursor: 'pointer' } : undefined}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
        <div data-metric-icon className="stat-icon-wrap" style={{ background: iconBg, margin: 0 }}>
          <span className="stat-icon" style={{ color: iconColor, display: 'flex' }}>{icon}</span>
        </div>
        {chip != null && (
          <span className="stat-chip" style={chipColor ? { color: chipColor } : undefined}>{chip}</span>
        )}
      </div>
      <div data-metric-value className="stat-val" style={{ marginTop: 8 }}>{value}</div>
      <div data-metric-label className="stat-lbl">{label}</div>
      {caption != null && (
        <div className="stat-trend" style={captionColor ? { color: captionColor } : undefined}>{caption}</div>
      )}
    </DashboardMetric>
  );
}

export default StatTile;
