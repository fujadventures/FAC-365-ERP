'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { deltaText } from '@/lib/dept-dash/report';
import type { DeptKpi, L } from '@/lib/dept-dash/core';

/* The small parts every view of a department dashboard shares. */
export const ICONS = {
  search: 'M10.5 17.5a7 7 0 100-14 7 7 0 000 14M15.6 15.6l5 5',
  plus: 'M12 5v14M5 12h14',
  inbox: 'M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6l2-8z',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  swap: 'M7 7h13l-4-4M17 17H4l4 4',
  chart: 'M5 20V10M12 20V4M19 20v-7',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  cal: 'M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  box: 'M21 8 12 3 3 8v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8',
  wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M18 14a6 6 0 0 1 4 7',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  check: 'M5 12l5 5 9-10',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  book: 'M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2V5zM4 19a2 2 0 0 1 2-2h14',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z',
  cash: 'M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 10v4M18 10v4',
  ticket: 'M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4V7z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5 5-2z',
  layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6',
  file: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5zM14 3v5h5',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  x: 'M6 6l12 12M18 6 6 18',
  down: 'M6 9l6 6 6-6',
  download: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14',
  info: 'M12 8v4M12 16h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
} as const;
export type IconName = keyof typeof ICONS;
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;
}

/** One figure: a button to its page when there is one, with the change, a small trend and a bar when the records allow them. */
export function KpiCard({ k, ar, open }: { k: DeptKpi; ar: boolean; open?: () => void }) {
  const tl = (x: L) => (ar ? x.ar : x.en);
  const t = (en: string, a: string) => (ar ? a : en);
  const max = k.trend ? Math.max(1, ...k.trend.map(x => x.value)) : 1;
  const inside = (<>
    <span className="h-kl"><i style={{ background: k.color }} />{tl(k.label)}</span>
    <b className={`h-kv ${k.tone === 'red' ? 'h-red' : k.tone === 'grn' ? 'h-grn' : ''}`}>{k.unit && k.value !== null && <small>{k.unit}</small>}{k.unit && k.value !== null ? ' ' : ''}{k.value === null ? '—' : k.value}{k.now && <em className="h-pill h-gry">{t('Today', 'اليوم')}</em>}</b>
    <span className="h-km">{tl(k.meta)}</span>
    {k.delta && <span className={`h-kd ${k.delta.good === true ? 'h-kgood' : k.delta.good === false ? 'h-kbad' : ''}`}>
      {k.delta.dir === 'same' ? <b>{t('No change', 'بلا تغيير')}</b> : <b><svg width="9" height="8" viewBox="0 0 9 8" role="img" aria-label={k.delta.dir === 'up' ? t('Up', 'زيادة') : t('Down', 'انخفاض')}><path d={k.delta.dir === 'up' ? 'M4.5 0 9 8H0z' : 'M4.5 8 0 0h9z'} fill="currentColor" /></svg>{k.delta.text}</b>} <em>{tl(k.delta.vs)}</em></span>}
    {k.trend ? <span className="h-ktr" role="img" aria-label={k.trend.map(x => `${tl(x.label)} ${x.value.toLocaleString('en-US')}`).join(', ')}>{k.trend.map((x, i) => <i key={i} title={`${tl(x.label)}: ${x.value.toLocaleString('en-US')}`} style={{ height: `${Math.max(8, (x.value / max) * 100)}%` }} />)}</span>
      : k.bar ? <span className="h-kbar" role="img" aria-label={`${Math.round(k.bar.pct)}%`}><i className={k.bar.over ? 'h-kover' : ''} style={{ width: `${Math.min(100, k.bar.pct)}%` }} /></span> : null}
  </>);
  return open ? <button type="button" className="h-kpi h-kgo" data-kpi={k.key} onClick={open}>{inside}</button> : <div className="h-kpi" data-kpi={k.key}>{inside}</div>;
}

/** Days from today in words; below zero is late. */
export const daysText = (n: number, ar: boolean) => n === 0 ? (ar ? 'اليوم' : 'Today') : n < 0 ? (ar ? `متأخر ${-n} يوم` : `${-n} ${n === -1 ? 'day' : 'days'} late`) : ar ? `${n} يوم` : `${n} ${n === 1 ? 'day' : 'days'}`;

/** The two lines of a list row. They open the record when the reader may see its page. */
export function RowText({ title, meta, open }: { title: string; meta: string; open?: () => void }) {
  const lines = <><b>{title}</b><em>{meta}</em></>;
  return <div>{open ? <button type="button" className="h-row" onClick={open}>{lines}</button> : lines}</div>;
}

/** A button that opens a small panel under it. Escape and a click elsewhere close it. */
export function HeadMenu({ icon, text, label, disabled, children }: { icon: IconName; text: string; label?: string; disabled?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', key); document.addEventListener('mousedown', away); document.addEventListener('focusin', away);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('mousedown', away); document.removeEventListener('focusin', away); };
  }, [open]);
  return <div className="h-menu" ref={box}>
    <button type="button" className="h-btn" ref={button} aria-label={label} aria-expanded={open} disabled={disabled} onClick={() => setOpen(x => !x)}><Icon name={icon} />{text}<Icon name="down" size={16} /></button>
    {open && <div className="h-pop">{children(() => { setOpen(false); button.current?.focus(); })}</div>}
  </div>;
}
