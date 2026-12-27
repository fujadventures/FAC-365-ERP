'use client';
/* FAC360 — Unified Action Centre.
   Aggregates everything waiting on the current user into one prioritized list:
   cross-department approvals (existing /api/approvals/inbox) plus the user's
   actionable notifications. Reuses existing endpoints and navigation — it never
   duplicates a workflow and never exposes another department's records (the
   inbox API already enforces the server-side permission checks). */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ClipboardCheck, Bell, RefreshCw } from 'lucide-react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { navigateTo } from '@/lib/erp-routes';
import type { InboxItem } from '@/app/api/approvals/inbox/route';
import styles from './ActionCentre.module.css';

type Priority = 'critical' | 'approval' | 'reminder' | 'info';

interface ActionRow {
  key: string;
  priority: Priority;
  module: string;
  title: string;
  meta?: string;
  href?: string;
  onOpen?: () => void;
}

const PRIORITY_ORDER: Record<Priority, number> = { critical: 0, approval: 1, reminder: 2, info: 3 };

function priorityOf(item: InboxItem): Priority {
  const text = `${item.kind} ${item.status}`.toLowerCase();
  if (/overdue|critical|reject|escalat|breach|failed/.test(text)) return 'critical';
  return 'approval';
}

export default function ActionCentre({ className = '', only = 'all' }: { departments?: string[]; className?: string; only?: 'all' | 'notifications' }) {
  const { notifications, currentUser, markNotifRead, lang } = useERP();
  const [items, setItems] = useState<InboxItem[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [filter, setFilter] = useState<string>('all');

  const load = useCallback(async () => {
    if (only === 'notifications') { setItems([]); setState('ready'); return; }
    setState('loading');
    try {
      const data = await apiJson<{ items: InboxItem[] }>('/api/approvals/inbox');
      setItems(Array.isArray(data?.items) ? data.items : []);
      setState('ready');
    } catch {
      setItems([]);
      setState('error');
    }
  }, [only]);

  useEffect(() => { void load(); }, [load]);

  const rows = useMemo<ActionRow[]>(() => {
    const approvalRows: ActionRow[] = items.map(it => ({
      key: `inbox-${it.module}-${it.id}-${it.kind}`,
      priority: priorityOf(it),
      module: it.module,
      title: it.title,
      meta: [it.kind, it.submittedBy, it.submittedAt].filter(Boolean).join(' · '),
      href: it.href,
    }));

    const notifRows: ActionRow[] = notifications
      .filter(n => n.user === currentUser?.username && !n.read)
      .map(n => ({
        key: `notif-${n.id}`,
        priority: /critical|urgent|overdue|reject/.test(`${n.type} ${n.message}`.toLowerCase()) ? 'critical' : 'reminder',
        module: n.type || 'system',
        title: lang === 'ar' && n.messageAr || n.message,
        meta: n.date,
        onOpen: () => markNotifRead(n.id),
      }));

    return [...approvalRows, ...notifRows].sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  }, [items, notifications, currentUser?.username, markNotifRead, lang]);

  // Cross-department intelligence: how many open actions sit in each module.
  const byModule = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.module, (counts.get(r.module) ?? 0) + 1);
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const shown = filter === 'all' ? rows : rows.filter(r => r.module === filter);
  const criticalCount = rows.filter(r => r.priority === 'critical').length;

  const open = (row: ActionRow) => {
    if (row.onOpen) row.onOpen();
    if (row.href) navigateTo(row.href);
  };

  return (
    <section className={`${styles.root} ${className}`} aria-label="Action centre">
      <header className={styles.head}>
        <div>
          <h3 className={styles.title}>Action centre</h3>
          <p className={styles.summary}>
            {state === 'loading' ? 'Loading actions…' : state === 'error'
              ? 'Could not load approvals — showing notifications only.'
              : `${rows.length} open action${rows.length === 1 ? '' : 's'}${criticalCount ? ` · ${criticalCount} critical` : ''}`}
          </p>
        </div>
        <div className={styles.headActions}>
          <button type="button" className={styles.refresh} onClick={() => void load()} aria-label="Refresh actions">
            <RefreshCw size={14} />
          </button>
        </div>
      </header>

      {state !== 'loading' && byModule.length > 1 && (
        <div className={styles.byModule} aria-label="Open actions by department">
          {byModule.map(([mod, count]) => (
            <button
              type="button"
              key={mod}
              className={styles.moduleChip}
              data-active={filter === mod || undefined}
              onClick={() => setFilter(filter === mod ? 'all' : mod)}
              aria-pressed={filter === mod}
            >
              <span>{mod}</span>
              <strong>{count}</strong>
            </button>
          ))}
        </div>
      )}

      {state === 'loading' && (
        <div className={styles.skeletonList} aria-hidden="true">
          {[0, 1, 2].map(i => <div key={i} className={styles.skeletonRow} />)}
        </div>
      )}

      {state !== 'loading' && shown.length === 0 && (
        <p className={styles.empty}>Nothing is waiting on you right now.</p>
      )}

      {state !== 'loading' && shown.length > 0 && (
        <ul className={styles.list}>
          {shown.map(row => {
            const Icon = row.priority === 'critical' ? AlertTriangle : row.priority === 'approval' ? ClipboardCheck : Bell;
            return (
              <li key={row.key}>
                <button type="button" className={styles.row} data-priority={row.priority} onClick={() => open(row)}>
                  <span className={styles.rowIcon} data-priority={row.priority}><Icon size={16} aria-hidden="true" /></span>
                  <span className={styles.rowMain}>
                    <strong>{row.title}</strong>
                    {row.meta && <small>{row.meta}</small>}
                  </span>
                  <span className={styles.rowModule}>{row.module}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
