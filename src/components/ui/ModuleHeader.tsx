'use client';

import { useEffect, useRef, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { findNavItem } from '@/data/constants';
import { modulePath } from '@/lib/erp-routes';
import { navigateTo } from '@/lib/erp-routes';
import ViewExport from '@/components/ui/ViewExport';
import Breadcrumbs, { type Crumb } from '@/components/ui/Breadcrumbs';
import type { ModuleId } from '@/types';

interface ModuleHeaderProps {
  moduleId: ModuleId;
  title?: string;
  /** Replaces the date · user · role line. */
  subtitle?: React.ReactNode;
  /** Explicit breadcrumb trail. When omitted and `title` is a sub-page, a
     default trail of [department, title] is rendered. */
  breadcrumbs?: Crumb[];
  children?: React.ReactNode;
  /** Show the title visibly with an icon tile and subtitle (prototype dashboard header). */
  display?: boolean;
  displayIcon?: React.ReactNode;
}

export default function ModuleHeader({ moduleId, title, subtitle, breadcrumbs, children, display, displayIcon }: ModuleHeaderProps) {
  const { adminModules } = useERP();
  const shell = useRef<HTMLDivElement>(null);
  const [screenHasOwn, setScreenHasOwn] = useState(false);
  const [hostHasTitle, setHostHasTitle] = useState(false);
  const configured = adminModules?.find(m => m.id === moduleId);
  const nav = findNavItem(moduleId);
  const color = configured?.color || nav?.color || '#005172';
  const deptLabel = title ? (configured?.label || nav?.label || moduleId) : (configured?.label || nav?.label || moduleId);
  // When a sub-page title is supplied, the department name becomes a crumb
  // rather than the main heading.
  const label = title || deptLabel;
  const icon = configured?.icon || nav?.icon || '';

  const crumbs: Crumb[] | undefined = breadcrumbs
    ? breadcrumbs
    : (title && title !== deptLabel
        ? [
            { label: deptLabel, onClick: () => navigateTo(modulePath(moduleId)) },
            { label: title },
          ]
        : undefined);

  // A screen that already offers its own Excel/PDF must not be handed a second
  // pair by the header — two download clusters on one page reads as a bug.
  useEffect(() => {
    const host = shell.current?.parentElement;
    if (!host) return;
    const own = Array.from(host.querySelectorAll('button'))
      .some(el => !shell.current?.contains(el) && /^(Excel|PDF)$/.test((el.textContent || '').trim()));
    setScreenHasOwn(own);
    // A screen that already prints its own visible title (the action line) must
    // not get a second one from the header.
    setHostHasTitle(!!host.querySelector('.page-action-title'));
  });

  /* A module home (no `title`) gets the prototype's display head unless the
     screen already shows its own title or explicitly opts out with display={false}. */
  const showHead = display ?? (!title && !hostHasTitle);
  const headIcon = displayIcon ?? (icon ? <span dangerouslySetInnerHTML={{ __html: icon }} /> : undefined);

  return (
    <div className={showHead ? 'fac-module-heading fac-module-heading--display' : 'fac-module-heading'} ref={shell} style={{ '--fac-module-color': color } as React.CSSProperties}>
      {crumbs && crumbs.length > 0 && (
        <div className="module-crumbs">
          <Breadcrumbs items={crumbs} />
        </div>
      )}
      {showHead ? (
        <div className="fac-module-heading__left">
          {headIcon && <span className="fac-module-display-icon" aria-hidden="true">{headIcon}</span>}
          <div className="fac-module-heading__text">
            <h1>{label}</h1>
            {subtitle && <p className="fac-module-heading__subtitle">{subtitle}</p>}
          </div>
        </div>
      ) : <h1 className="sr-only">{label}</h1>}
      <div className="module-head-actions">
        {children}
        {!screenHasOwn && <ViewExport getRoot={() => shell.current?.parentElement ?? null} title={label} section={label} />}
      </div>
    </div>
  );
}
