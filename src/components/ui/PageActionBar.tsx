'use client';

import { LayoutGrid } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { ReportDownloads } from '@/components/reports/FinanceReportDownloads';
import ViewExport from '@/components/ui/ViewExport';
import { pageLine, type PageLineSlot } from '@/components/ui/pageToolsStore';

interface PageActionBarProps {
  /** Omit it on tabbed screens — the tab strip already names the view, and a
     second copy of the same words is the empty space users complain about. */
  title?: string;
  /** Shown as "Title (n)" so the count never needs its own row. */
  count?: number;
  compact?: boolean;
  /** Decorative glyph in the title's icon square; defaults to a grid. */
  icon?: ReactNode;
  /** Page actions, in the order they should read: tabs, then search/filters,
     then create, then secondary. */
  children?: ReactNode;
}

/** The right-hand cluster of an action line. It owns the two slots a screen's
   navigation chips and its register hand over, so neither paints a control
   row of its own under the line. */
export function PageLineGroup({ title, children }: { title?: string; children?: ReactNode }) {
  const key = useId();
  const titled = Boolean(title);
  const navRef = useRef<HTMLSpanElement | null>(null);
  const toolsRef = useRef<HTMLSpanElement | null>(null);
  const barRef = useRef<HTMLElement | null>(null);

  const publish = (nav: HTMLSpanElement | null, tools: HTMLSpanElement | null) => {
    barRef.current = (nav ?? tools)?.parentElement?.closest('.page-action-bar') ?? null;
    pageLine.setBar(key, { nav, tools, titled });
  };

  const attachNav = useCallback((node: HTMLSpanElement | null) => {
    navRef.current = node;
    publish(node, toolsRef.current);
  }, [key, titled]);

  const attachTools = useCallback((node: HTMLSpanElement | null) => {
    toolsRef.current = node;
    publish(navRef.current, node);
  }, [key, titled]);

  return (
    <div className="page-action-group">
      <span className="pa-subnav" ref={attachNav} />
      {children}
      {/* A register whose controls live here: the search box, the column menu
          and the row density sit on the line instead of forming a toolbar. */}
      <span className="pa-tools" ref={attachTools} />
      <ReportDownloads />
      {/* Screens that register no report of their own still get their rows out
          of the door, from whatever the page is showing. */}
      <ViewExport where="bar" barRef={barRef as RefObject<HTMLElement | null>}
        title={title ?? ''} section={title} />
    </div>
  );
}

/** Every screen gets exactly one of these, directly under the module header:
   the tabs, the search, the filters, the actions and the download pair all
   live on this line. Below the content width it breaks at control
   boundaries, the tab strip taking the first row. */
export default function PageActionBar({ title, count, compact, icon, children }: PageActionBarProps) {
  return (
    <div className={'page-action-bar' + (title ? '' : ' page-action-bar--bare') + (compact ? ' fac-register-action-bar' : '')}>
      {title && (
        <div className="section-label page-action-title">
          <span className="page-action-icon" aria-hidden="true">{icon ?? <LayoutGrid size={20} />}</span>
          <span className="page-action-text">{count === undefined ? title : `${title} (${count})`}</span>
        </div>
      )}
      <PageLineGroup title={title}>{children}</PageLineGroup>
    </div>
  );
}

/** The slot a screen's chips or register should render into, or null when it
   keeps a row of its own — a second claimant, or a screen with no line. */
export function usePageLineSlot(slot: PageLineSlot, enabled = true): { mount: HTMLElement; titled: boolean } | null {
  const id = useId();
  const snapshot = useSyncExternalStore(pageLine.subscribe, pageLine.getSnapshot, pageLine.getServerSnapshot);
  useEffect(() => {
    if (!enabled) return;
    pageLine.claim(slot, id);
    return () => pageLine.release(slot, id);
  }, [enabled, slot, id]);
  const mount = slot === 'nav' ? snapshot.nav : snapshot.tools;
  const holder = slot === 'nav' ? snapshot.navHolder : snapshot.toolsHolder;
  if (!enabled || holder !== id || !mount) return null;
  return { mount, titled: snapshot.titled };
}

/** The line this register should put its controls on, or null when it keeps a
   toolbar of its own — a second table, or a screen without an action line. */
export function useTableToolsLine(enabled: boolean) {
  return usePageLineSlot('tools', enabled);
}

/** True when the screen has an action line at all; a register then leaves the
   download pair to that line instead of carrying a second one. */
export function useHasPageActionBar(): boolean {
  const snapshot = useSyncExternalStore(pageLine.subscribe, pageLine.getSnapshot, pageLine.getServerSnapshot);
  return Boolean(snapshot.nav || snapshot.tools);
}

interface ActionSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}

/** Type-to-filter box on the action line; Enter never submits anything. */
export function ActionSearch({ value, onChange, placeholder }: ActionSearchProps) {
  return (
    <input type="search" className="form-input pa-search" aria-label={placeholder}
      placeholder={placeholder} value={value}
      onChange={event => onChange(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
  );
}
