'use client';
import type { ReactNode } from 'react';

export interface QuickItem {
  id: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  badge?: number | null;
  active?: boolean;
  /** Spoken name when it differs from the label, for example with a count. */
  ariaLabel?: string;
}

/** One row of quick buttons the owner asked for: assistant, approvals, tasks, requests, letters, tools. */
export function QuickBar({ items }: { items: QuickItem[] }) {
  if (!items.length) return null;
  return (
    <nav className={'g-quick' + (items.length < 5 ? ' few' : '')} aria-label="Quick access">
      {items.map(item => (
        <button key={item.id} type="button" className={'g-quick-btn' + (item.active ? ' active' : '') + (item.id === 'ai' ? ' ai' : '')}
          aria-label={item.ariaLabel || item.label} title={item.label} onClick={item.onClick}>
          <span className="g-quick-ic" aria-hidden="true">
            {item.icon}
            {item.badge && item.badge > 0 ? <b className="g-quick-badge">{item.badge > 99 ? '99+' : item.badge}</b> : null}
          </span>
          <span className="g-quick-lb">{item.label}</span>
        </button>
      ))}
    </nav>
  );
}

export type PageSegment = 'work' | 'requests' | 'manage';

const REQUEST_WORDS = /request|approval|grievance|self-service|my job|inbox|complaint|ticket/i;
const MANAGE_WORDS = /setting|report|budget|executive|announcement|analytic|official kpi|users &|audit|statement/i;

/** Which of the three switch tabs a menu page belongs to, read from its name. */
/** Pages placed by address where the name alone would crowd Daily work.
    Strategy: planning and reference pages go to Manage, so the list fits without scrolling. */
const SEGMENT_BY_HREF: Record<string, PageSegment> = {
  '/strategy/strategic': 'manage', '/strategy/goals': 'manage', '/strategy/unit-goals': 'manage',
  '/strategy/linkage': 'manage', '/strategy/processes': 'manage', '/strategy/services': 'manage',
  '/strategy/evaluation': 'manage', '/strategy/templates': 'manage',
  '/it/settings': 'manage', '/it/responsibilities': 'manage', '/it/notifications': 'manage',
  '/destination/assets': 'manage', '/destination/finance': 'manage', '/destination/documents': 'manage',
  '/destination/contractors': 'manage', '/destination/inventory': 'manage',
  '/training/trainers': 'manage', '/training/competencies': 'manage', '/training/materials': 'manage', '/training/finance': 'manage',
};

export function pageSegment(label: string, href?: string): PageSegment {
  if (href && SEGMENT_BY_HREF[href]) return SEGMENT_BY_HREF[href];
  if (REQUEST_WORDS.test(label)) return 'requests';
  if (MANAGE_WORDS.test(label)) return 'manage';
  return 'work';
}

export const SEGMENT_LABELS: Record<PageSegment, string> = { work: 'Daily work', requests: 'Requests', manage: 'Manage' };

/** The Daily work / Requests / Manage switch. Only tabs that hold pages are shown. */
export function SegmentSwitch({ segments, value, counts, onChange }: {
  segments: PageSegment[];
  value: PageSegment;
  counts: Partial<Record<PageSegment, number>>;
  onChange: (s: PageSegment) => void;
}) {
  if (segments.length < 2) return null;
  return (
    <div className="g-seg" role="tablist" aria-label="Page groups">
      {segments.map(s => (
        <button key={s} type="button" role="tab" aria-selected={value === s} className={'g-seg-tab' + (value === s ? ' on' : '')}
          onClick={() => onChange(s)}>
          {SEGMENT_LABELS[s]}<small>{counts[s] ?? 0}</small>
        </button>
      ))}
    </div>
  );
}
