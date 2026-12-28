'use client';
import { useMemo, useState, type ReactNode } from 'react';
import Icon from '@/components/proto-v2/icons';
import type { IconName } from '@/components/proto-v2/icons';
import type { Tone } from '@/components/proto-v2/types';
import { exportPdf, exportXlsx } from './attendance/widgets';

export interface TabColumn<T> {
  label: string;
  value: (row: T) => string | number;
  /** Right-aligned figures. */
  num?: boolean;
  /** Shown as a status pill in this tone. */
  tone?: (row: T) => Tone;
}

/** The table inside an HR tab that draws its own content: search, department, Excel and PDF, in the design's classes. */
export interface TabAction<T> { label: string; icon?: IconName; show?: (row: T) => boolean; run: (row: T) => void }

export default function TabTable<T extends { id: string; name: string; dept: string }>({ title, sub, rows, columns, empty, file, tools, actions = [], who = 'Employee' }: {
  title: string; sub: string; rows: T[]; columns: TabColumn<T>[]; empty: string; file: string;
  /** Period or date controls, before the search box. */
  tools?: ReactNode;
  actions?: TabAction<T>[];
  /** Heading of the name column. */
  who?: string;
}) {
  const [query, setQuery] = useState('');
  const [dept, setDept] = useState('');
  const depts = useMemo(() => [...new Set(rows.map(r => r.dept).filter(Boolean))].sort(), [rows]);
  const shown = rows.filter(r => (!dept || r.dept === dept) && [r.name, r.id, ...columns.map(c => c.value(r))].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const sheet = () => shown.map(r => Object.fromEntries([[who, r.name], ...columns.map(c => [c.label, c.value(r)])]) as Record<string, string | number>);
  const why = shown.length ? undefined : 'There are no rows to export';
  return (
    <>
      <div className="tb">
        {tools}
        <label className="ts">
          <Icon name="search" size={15} />
          <input type="search" placeholder="Search…" aria-label={`Search ${title}`} value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        {depts.length > 1 ? (
          <label className={`fchip${dept ? ' on' : ''}`}>
            <select aria-label={`${title} department`} value={dept} onChange={e => setDept(e.target.value)}>
              <option value="">Department</option>
              {depts.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
            <Icon name="down" size={14} />
          </label>
        ) : null}
        <span className="sp" />
        <button type="button" className="btn btn-secondary btn-xs" disabled={!shown.length} title={why} onClick={() => void exportXlsx(sheet(), file)}><Icon name="download" size={15} />Excel</button>
        <button type="button" className="btn btn-secondary btn-xs" disabled={!shown.length} title={why}
          onClick={() => void exportPdf([who, ...columns.map(c => c.label)].map(k => ({ header: k, key: k })), sheet(), title, sub, file)}><Icon name="file" size={15} />PDF</button>
      </div>
      <p className="muted" style={{ margin: '0 0 10px' }}>{sub}</p>
      <div className="tw">
        <table className="t" aria-label={title}>
          <thead><tr>
            <th>{who}</th>
            {columns.map(c => <th key={c.label} className={c.num ? 'r' : undefined}>{c.label}</th>)}
            {actions.length ? <th className="ra"><span className="sr">Actions</span></th> : null}
          </tr></thead>
          <tbody>
            {shown.map(r => (
              <tr key={r.id} style={{ cursor: 'default' }}>
                <td className="b">{r.name}</td>
                {columns.map(c => <td key={c.label} className={c.num ? 'r' : undefined}>{c.tone ? <span className={`pill ${c.tone(r)}`}>{c.value(r)}</span> : c.value(r)}</td>)}
                {actions.length ? <td className="ra acts" style={{ position: 'sticky', insetInlineEnd: 0, background: 'var(--white, white)', whiteSpace: 'nowrap' }}>{actions.filter(a => a.show?.(r) ?? true).map(a => (
                  <button key={a.label} type="button" className="rbtn" title={a.label} aria-label={`${a.label}: ${r.name}`} onClick={() => a.run(r)}><Icon name={a.icon || 'edit'} size={16} /></button>))}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length ? null : <div className="empty"><b>{rows.length ? 'No records match' : 'Nothing to show'}</b><span>{rows.length ? 'Change the search or the department.' : empty}</span></div>}
    </>
  );
}
