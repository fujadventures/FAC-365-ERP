'use client';

import type { ReactNode } from 'react';
import type { FormField } from '@/components/proto-v2/types';

/* What the vehicle log, the spare parts and the damage windows draw the same way. */

export const idAfter = (option = '') => option.split(' · ').pop() || '';
export const timeField = (name: string, label: string, required = false): FormField => ({ name, label, required, render: ({ id, value, onChange }) => <input id={id} type="time" value={value} onChange={e => onChange(e.target.value)} /> });

const CELL = { textAlign: 'start', padding: '8px 10px 8px 0', borderBottom: '1px solid var(--line)', verticalAlign: 'top' } as const;
/** A small table that becomes a list of cards on a phone. */
export function LogTable({ head, rows, empty }: { head: string[]; rows: { key: string; cells: ReactNode[] }[]; empty: string }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return (
    <div style={{ overflowX: 'auto' }}>
      <style>{'@media(max-width:600px){.log-t thead{display:none}.log-t tr{display:block;padding:8px 0;border-bottom:1px solid var(--line)}.log-t td{display:block;border:0!important;padding:3px 0!important}.log-t td[data-l]:not(:first-child)::before{content:attr(data-l) ": ";color:var(--mute)}}'}</style>
      <table className="log-t" style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
        <thead><tr>{head.map((label, i) => <th key={label || i} style={CELL}>{label || <span style={{ position: 'absolute', clipPath: 'inset(50%)' }}>Actions</span>}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.key}>{row.cells.map((cell, i) => <td key={i} data-l={head[i] || undefined} style={CELL}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
export const Small = ({ children }: { children: ReactNode }) => <small style={{ display: 'block', fontSize: 12, color: 'var(--mute)' }}>{children}</small>;
export function RowButtons({ items }: { items: (false | null | undefined | '' | { label: string; run: () => void })[] }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{items.map(item => item ? <button key={item.label} type="button" className="btn btn-secondary btn-xs" onClick={item.run}>{item.label}</button> : null)}</div>;
}
export function Switch({ options, value, onChange, label }: { options: { key: string; label: string }[]; value: string; onChange: (key: string) => void; label: string }) {
  return <span className="seg2" role="group" aria-label={label} style={{ flexWrap: 'wrap' }}>{options.map(option => <button key={option.key} type="button" className={value === option.key ? 'on' : ''} aria-pressed={value === option.key} onClick={() => onChange(option.key)}>{option.label}</button>)}</span>;
}
/** The search box and the "Show more" cut every one of these windows has. */
export const Find = ({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) => <div className="ff" style={{ margin: '12px 0' }}><label htmlFor={id}>{label}</label><input id={id} autoComplete="off" value={value} onChange={e => onChange(e.target.value)} /></div>;
