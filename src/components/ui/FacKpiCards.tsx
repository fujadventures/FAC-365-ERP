'use client';
/* Faithful React port of the updated KpiCards.jsx — compact workflow KPI cards.
   Any number of cards (4, 5, 7, 10 ...) is laid out in exactly TWO rows with no
   empty space: the top row gets ceil(n/2) cards, the bottom row the rest, and
   each row stretches to the full width. Status colors are used only on hover. */
import React, { useEffect, useState } from 'react';
import styles from './FacKpiCards.module.css';

export type FacKpiData = {
  lettersAwaitingApproval: number;
  urgentCorrespondence: number;
  returnedCorrespondence: number;
  openActionItems: number;
  overdueActionItems: number;
  meetingsNeedingMinutes: number;
  meetingsAwaitingApproval: number;
};

const PENDING = [1, 5];   // 0 = all clear, 1-4 = attention, 5+ = critical
const CRITICAL = [null, 1]; // 0 = all clear, 1+ = critical

const ICONS: Record<string, React.ReactNode> = {
  check: (<><path d="M9 4h6v3H9zM7 5.5H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1h-1" /><path d="m9 14 2 2 4-4" /></>),
  warn: (<><path d="M10.3 4 2.7 17.5A2 2 0 0 0 4.4 20.5h15.2a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z" /><path d="M12 9.5v4M12 17h.01" /></>),
  pulse: <path d="M3 12h4l2.5-6 4 12 2.5-6h5" />,
  cal: (<><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M8 3v4M16 3v4M3.5 10h17" /></>),
  mail: (<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6 8.5-6" /></>),
  undo: (<><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>),
};

const LAYOUT: { title: string; items: { key: keyof FacKpiData; label: string; icon: string; rule: (number | null)[] }[] }[] = [
  { title: 'Correspondence', items: [
    { key: 'lettersAwaitingApproval', label: 'Letters awaiting approval', icon: 'check', rule: PENDING },
    { key: 'urgentCorrespondence', label: 'Urgent correspondence', icon: 'mail', rule: CRITICAL },
    { key: 'returnedCorrespondence', label: 'Returned correspondence', icon: 'undo', rule: CRITICAL },
  ]},
  { title: 'Action items', items: [
    { key: 'openActionItems', label: 'Open action items', icon: 'pulse', rule: PENDING },
    { key: 'overdueActionItems', label: 'Overdue action items', icon: 'warn', rule: CRITICAL },
  ]},
  { title: 'Meetings', items: [
    { key: 'meetingsNeedingMinutes', label: 'Meetings needing minutes', icon: 'cal', rule: PENDING },
    { key: 'meetingsAwaitingApproval', label: 'Meetings awaiting approval', icon: 'check', rule: PENDING },
  ]},
];

const status = (v: number, r: (number | null)[]) =>
  v <= 0 ? 'ok' : v >= (r[1] as number) ? 'bad' : r[0] !== null && v >= (r[0] as number) ? 'warn' : 'ok';

function useCountUp(target: number, ms = 700) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let raf: number;
    let t0: number | null = null;
    const step = (t: number) => {
      t0 = t0 ?? t;
      const p = Math.min((t - t0) / ms, 1);
      setN(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return n;
}

function Card({ item, value, onClick }: {
  item: { key: keyof FacKpiData; label: string; icon: string; rule: (number | null)[] };
  value: number;
  onClick?: (key: string) => void;
}) {
  const n = useCountUp(value);
  return (
    <button type="button" className={`${styles.card} ${styles[status(value, item.rule)]}`} data-key={item.key} onClick={() => onClick && onClick(item.key)}>
      <span className={styles.ic}>
        <svg viewBox="0 0 24 24">{ICONS[item.icon]}</svg>
      </span>
      <span className={styles.text}>
        <span className={styles.num}>{n}</span>
        <span className={styles.lbl}>{item.label}</span>
      </span>
    </button>
  );
}

/**
 * Any number of cards (4, 5, 7, 10 ...) is laid out in exactly TWO rows with no
 * empty space: the top row gets ceil(n/2) cards, the bottom row the rest, and
 * each row stretches to the full width. Pass a different `layout` per department.
 */
export default function FacKpiCards({ data = {}, layout = LAYOUT, onClick, className = '' }: {
  data?: Partial<FacKpiData>;
  layout?: { title: string; items: { key: keyof FacKpiData; label: string; icon: string; rule: (number | null)[] }[] }[];
  onClick?: (key: string) => void;
  className?: string;
}) {
  const items = layout.flatMap((g) => g.items);
  const split = Math.ceil(items.length / 2);
  const rows = [items.slice(0, split), items.slice(split)].filter((r) => r.length);
  return (
    <div className={`${styles.root} ${className}`} data-fac-kpi>
      <div className={styles.cards}>
        {rows.map((row, i) => (
          <div className={styles.line} key={i}>
            {row.map((it) => (
              <Card key={it.key} item={it} value={Number(data[it.key]) || 0} onClick={onClick} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
