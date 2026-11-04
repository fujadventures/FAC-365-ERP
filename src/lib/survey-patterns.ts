import type { CSSProperties } from 'react';

// ── Survey background patterns (Uilib / MagicPattern style, CSS-generated) ──
export type SurveyPatternKey = 'none' | 'topography' | 'graph-paper' | 'hideout' | 'overcast';

export interface SurveyPatternDef {
  key: SurveyPatternKey;
  label: string;
  icon: string;
  description: string;
}

export const SURVEY_PATTERN_OPTIONS: SurveyPatternDef[] = [
  { key: 'none', label: 'None', icon: '▫️', description: 'Solid, clean background without texture.' },
  { key: 'topography', label: 'Topography', icon: '🗺️', description: 'Organic contour-line map — fits outdoor & adventure themes.' },
  { key: 'graph-paper', label: 'Graph Paper', icon: '📐', description: 'Subtle grid structure for technical or dashboard layouts.' },
  { key: 'hideout', label: 'Hideout', icon: '🔷', description: 'Geometric maze texture, lightweight on the eyes.' },
  { key: 'overcast', label: 'Overcast', icon: '🌦️', description: 'Soft diagonal lines for gentle visual depth.' },
];

// Hex (#rrggbb or #rgb) → rgba() string
export function hexToRgba(hex: string, alpha: number): string {
  let h = (hex || '#005172').replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  if (isNaN(n)) return `rgba(0,81,114,${alpha})`;
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

// Build the CSS background for a given pattern key. `mark` is the line/dot color.
export function patternBackground(key: SurveyPatternKey, mark: string): CSSProperties {
  switch (key) {
    case 'topography':
      return {
        backgroundImage: [
          `radial-gradient(${mark} 2px, transparent 2px)`,
          `radial-gradient(${mark} 1px, transparent 1px)`,
          `radial-gradient(${mark} 2px, transparent 2px)`,
          `radial-gradient(${mark} 1px, transparent 1px)`,
        ].join(','),
        backgroundSize: '140px 140px, 96px 96px, 220px 220px, 260px 260px',
        backgroundPosition: '0 0, 42px 42px, 96px 26px, 14px 92px',
      };
    case 'graph-paper':
      return {
        backgroundImage: [
          `linear-gradient(${mark} 1px, transparent 1px)`,
          `linear-gradient(90deg, ${mark} 1px, transparent 1px)`,
          `linear-gradient(${mark} 1px, transparent 1px)`,
          `linear-gradient(90deg, ${mark} 1px, transparent 1px)`,
        ].join(','),
        backgroundSize: '24px 24px, 24px 24px, 6px 6px, 6px 6px',
        backgroundPosition: '-1px -1px, -1px -1px, 0 0, 0 0',
      };
    case 'hideout':
      return {
        backgroundImage: [
          `repeating-linear-gradient(45deg, ${mark} 0, ${mark} 2px, transparent 2px, transparent 13px)`,
          `repeating-linear-gradient(-45deg, ${mark} 0, ${mark} 2px, transparent 2px, transparent 13px)`,
        ].join(','),
        backgroundSize: '26px 26px',
        backgroundPosition: '0 0, 0 0',
      };
    case 'overcast':
      return {
        backgroundImage: [
          `repeating-linear-gradient(45deg, ${mark} 0, ${mark} 2px, transparent 2px, transparent 8px)`,
          `repeating-linear-gradient(135deg, ${mark} 0, ${mark} 2px, transparent 2px, transparent 8px)`,
        ].join(','),
        backgroundSize: '11px 11px',
        backgroundPosition: '0 0, 0 0',
      };
    case 'none':
    default:
      return {};
  }
}

// A premium pattern swatch preview used inside the builder picker.
export function patternSwatchStyle(key: SurveyPatternKey, themeColor: string): CSSProperties {
  if (key === 'none') return { background: '#FFFFFF' };
  return {
    background: '#FFFFFF',
    ...patternBackground(key, hexToRgba(themeColor, 0.16)),
  };
}