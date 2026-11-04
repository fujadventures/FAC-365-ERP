'use client';

import React from 'react';

export interface ModuleNavItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  count?: number;
}

export interface ModuleNavSection {
  label?: string;
  items: ModuleNavItem[];
}

export interface ModuleNavProps {
  sections: ModuleNavSection[];
  active: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
  footer?: React.ReactNode;
  /** Full-height sidebar with its own scroll (IT-style screens). */
  docked?: boolean;
}

/** The one sanctioned vertical module nav (236px, pill items). */
export function ModuleNav({ sections, active, onChange, ariaLabel = 'Module sections', footer, docked }: ModuleNavProps) {
  return (
    <nav className={`module-nav${docked ? ' module-nav-docked' : ''}`} aria-label={ariaLabel}>
      {sections.map((section, i) => (
        <React.Fragment key={section.label ?? i}>
          {section.label && <div className={`mn-label${i > 0 ? ' mn-label-stacked' : ''}`}>{section.label}</div>}
          {section.items.map(item => (
            <button
              key={item.id}
              type="button"
              aria-current={active === item.id ? 'page' : undefined}
              className={`mn-item${active === item.id ? ' active' : ''}`}
              onClick={() => onChange(item.id)}
            >
              {item.icon}
              <span style={{ flex: 1, minWidth: 0 }}>{item.label}</span>
              {item.count != null && item.count > 0 && <span className="mn-count">{item.count}</span>}
            </button>
          ))}
        </React.Fragment>
      ))}
      {footer}
    </nav>
  );
}

export default ModuleNav;
