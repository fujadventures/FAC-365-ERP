'use client';

import React from 'react';

export interface SectionHeaderProps {
  icon?: React.ReactNode;
  /** Module color for the icon box; defaults to primary. */
  color?: string;
  title: string;
  sub?: string;
  action?: React.ReactNode;
}

/** Standard in-content section header (replaces ad-hoc h2 + subtitle). */
export function SectionHeader({ icon, color = '#005172', title, sub, action }: SectionHeaderProps) {
  return (
    <div className="section-header">
      <div className="section-header-left">
        {icon && (
          <div className="section-header-icon" style={{ background: `${color}18`, color }}>
            {icon}
          </div>
        )}
        <div>
          <div className="section-header-title">{title}</div>
          {sub && <div className="section-header-sub">{sub}</div>}
        </div>
      </div>
      {action && <div className="section-header-action">{action}</div>}
    </div>
  );
}

export default SectionHeader;
