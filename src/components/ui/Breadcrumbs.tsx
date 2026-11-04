'use client';

import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface Crumb {
  label: string;
  onClick?: () => void;
}

export interface BreadcrumbsProps {
  items: Crumb[];
  ariaLabel?: string;
}

/**
 * Breadcrumb trail for nested views (module › section › record).
 * Items with onClick render as buttons; the last item is current page.
 * RTL-aware via CSS (separator flips under [dir="rtl"]).
 */
export function Breadcrumbs({ items, ariaLabel = 'Breadcrumb' }: BreadcrumbsProps) {
  if (!items.length) return null;
  return (
    <nav className="crumbs" aria-label={ariaLabel}>
      <ol>
        {items.map((c, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i} className="crumb">
              {i > 0 && (
                <span className="crumb-sep" aria-hidden="true">
                  <ChevronRight size={13} />
                </span>
              )}
              {last || !c.onClick ? (
                <span aria-current={last ? 'page' : undefined} className={last ? 'crumb-current' : undefined}>
                  {c.label}
                </span>
              ) : (
                <button type="button" className="crumb-link" onClick={c.onClick}>
                  {c.label}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export interface BackButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label?: string;
}

/** Standard back navigation for nested views. Handler preserved by caller. */
export function BackButton({ label = 'Back', children, ...rest }: BackButtonProps) {
  return (
    <button type="button" className="btn-sm btn-ghost back-btn" {...rest}>
      <ChevronLeft size={14} aria-hidden="true" />
      {children ?? label}
    </button>
  );
}

export default Breadcrumbs;
