'use client';

import React from 'react';

export interface ModuleTab {
  id: string;
  label: string;
  icon?: React.ReactNode;
  count?: number;
}

export interface ModuleTabsProps {
  tabs: ModuleTab[];
  active: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
  style?: React.CSSProperties;
  /** Rendered at the end of the pill bar (e.g. notifications). */
  trailing?: React.ReactNode;
  /** Sit on the page's action line instead of opening a row of its own. */
  inline?: boolean;
}

/**
 * The one sanctioned horizontal tab bar. Teal active tint, optional
 * Lucide icons — never emoji, never per-tab colors.
 */
export function ModuleTabs({ tabs, active, onChange, ariaLabel = 'Module sections', style, trailing, inline }: ModuleTabsProps) {
  return (
    <div className={inline ? 'tab-bar tab-bar--inline' : 'tab-bar'} role="group" aria-label={ariaLabel} style={style}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-current={active === t.id ? 'page' : undefined}
          className={`tab-item${active === t.id ? ' active' : ''}`}
          onClick={() => onChange(t.id)}
        >
          {t.icon}
          {t.label}
          {t.count != null && <span className="mn-count">{t.count}</span>}
        </button>
      ))}
      {trailing && <div className="tab-trailing">{trailing}</div>}
    </div>
  );
}

export default ModuleTabs;
