'use client';
import { useState } from 'react';
import { CalendarClock, ChartNoAxesColumn } from 'lucide-react';
import { dubaiDate, projectKpiRecord, type KpiRow, type KpiSources } from '@/lib/department-kpis';
import styles from './DepartmentWorkCharts.module.css';

const colors = ['var(--wk-1)', 'var(--wk-2)', 'var(--wk-3)', 'var(--wk-4)', 'var(--wk-5)', 'var(--wk-6)', 'var(--wk-7)', 'var(--wk-8)'];
const deadlineColors = ['var(--wk-overdue)', 'var(--wk-due)', 'var(--wk-later)', 'var(--wk-none)'];
const title = (key: string) => key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
const today = () => dubaiDate();
const dateOf = (value: unknown) => {
  const text = String(value ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
};
const daysFrom = (date: string) => Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(today() + 'T00:00:00Z')) / 86400000);
const clean = (rows: KpiRow[]) => rows.filter(r => !!r && typeof r === 'object' && !Array.isArray(r)).filter(r => !['true', '1'].includes(String(r.softDeleted)) && !['true', '1'].includes(String(r.archived)));
const valueOf = (row: KpiRow, fields: string[]) => {
  const found = fields.map(field => row[field]).find(v => typeof v === 'string' && v.trim());
  return typeof found === 'string' ? found.trim() : '';
};

export function groupRecords(rows: KpiRow[], fields: string[]) {
  const groups = new Map<string, KpiRow[]>();
  for (const row of rows) {
    const label = valueOf(row, fields) || 'Not recorded';
    groups.set(label, [...(groups.get(label) || []), row]);
  }
  return [...groups].map(([label, records]) => ({ label, records })).sort((a, b) => b.records.length - a.records.length || a.label.localeCompare(b.label));
}

const STATUS_FIELDS = ['status', 'workflowStage', 'registrationStatus', 'provisioningStatus', 'result'];
// Creation/submission dates describe when a record was raised, never when it is due.
const DEADLINE_FIELDS = ['dueDate', 'endDate', 'requiredDate', 'scheduledEnd', 'scheduledDate', 'plannedStart', 'scheduledStart', 'targetDate', 'deliveryDate', 'renewalDate', 'returnDate', 'expiryDate', 'safetyExpiry', 'nextMaint', 'nextInspection', 'nextInspectionDate'];
const CLOSED_STATUS = /^(closed|completed?|done|resolved|cancell?ed|rejected|declined|withdrawn|retired|lost)$/i;

const isClosed = (row: KpiRow) => STATUS_FIELDS.some(field => {
  const value = String(row[field] ?? '').trim();
  return !!value && CLOSED_STATUS.test(value);
});

const deadlineFieldFor = (rows: KpiRow[]) => {
  let best = '';
  let bestCount = 0;
  for (const field of DEADLINE_FIELDS) {
    const count = rows.filter(row => dateOf(row[field])).length;
    if (count > bestCount) { best = field; bestCount = count; }
  }
  return best;
};

const rowDeadline = (row: KpiRow) => DEADLINE_FIELDS.map(field => dateOf(row[field])).find(Boolean) || '';

type Field = 'status' | 'deadline';
type Selection = { source: string; field: Field; label: string } | null;

export default function DepartmentWorkCharts({ department, sources }: { department: string; sources: KpiSources }) {
  const keys = Object.keys(sources);
  const [choice, setChoice] = useState('');
  const [selection, setSelection] = useState<Selection>(null);
  const [page, setPage] = useState(0);

  const defined = keys.filter(key => Array.isArray(sources[key]));
  const rowsFor = (key: string) => clean((sources[key] || []) as KpiRow[]);
  const populated = defined.filter(key => rowsFor(key).length > 0);
  const preferred = populated.length
    ? populated.reduce((best, key) => (rowsFor(key).length > rowsFor(best).length ? key : best), populated[0])
    : defined[0];
  const source = keys.includes(choice) && choice ? choice : (preferred || '');
  const available = source ? Array.isArray(sources[source]) : false;
  const rows = source ? rowsFor(source) : [];

  const statuses = groupRecords(rows, STATUS_FIELDS);
  const openRows = rows.filter(row => !isClosed(row));
  const deadlineField = deadlineFieldFor(openRows);
  const buckets = deadlineField ? [
    { label: 'Overdue', records: openRows.filter(row => { const date = dateOf(row[deadlineField]); return !!date && daysFrom(date) < 0; }) },
    { label: 'Due in 7 days', records: openRows.filter(row => { const date = dateOf(row[deadlineField]); const days = date ? daysFrom(date) : -1; return days >= 0 && days <= 7; }) },
    { label: 'Later', records: openRows.filter(row => { const date = dateOf(row[deadlineField]); return !!date && daysFrom(date) > 7; }) },
    { label: 'No deadline', records: openRows.filter(row => !dateOf(row[deadlineField])) },
  ] : [];
  const showDeadline = !!deadlineField && openRows.length > 0;
  const selected = selection && selection.source === source
    ? (selection.field === 'status' ? statuses : buckets).find(group => group.label === selection.label)
    : undefined;
  const open = (label: string, field: Field) => { setSelection({ source, field, label }); setPage(0); };
  let offset = 0;
  const stops = statuses.map((group, index) => { const start = offset; offset += (group.records.length / Math.max(1, rows.length)) * 100; return `${colors[index % colors.length]} ${start}% ${offset}%`; });
  const currentPage = Math.min(page, Math.max(0, Math.ceil((selected?.records.length || 0) / 10) - 1));

  if (!populated.length) return null;

  return <section className={styles.root} aria-label={`${department} work analytics`}>
    <div className={styles.toolbar}>
      <div><span className={styles.eyebrow}>WORK ANALYTICS</span><h3>Work status &amp; deadlines</h3><p>One source at a time · archived records excluded.</p></div>
      {defined.length > 1 && <label className={styles.source}>Record source
        <select value={source} onChange={e => { setChoice(e.target.value); setSelection(null); }} aria-label={`${department} chart record source`}>
          {keys.map(key => <option key={key} value={key}>{title(key)}{Array.isArray(sources[key]) ? ` (${(sources[key] as unknown[]).length})` : ' — unavailable'}</option>)}
        </select>
      </label>}
    </div>

    {!available ? <p className={styles.note}>This record source is unavailable for your access.</p> : !rows.length ? <p className={styles.note}>No records in the current module view.</p> : <>
      <div className={`${styles.grid} ${showDeadline ? '' : styles.single}`}>
        <article className={styles.panel}>
          <header><div><h4><ChartNoAxesColumn size={15} aria-hidden="true"/> Work status</h4><span>{rows.length} records</span></div></header>
          <div className={styles.statusBody}>
            <div className={styles.donut} style={{ background: `conic-gradient(${stops.join(',')})` }} role="img" aria-label={statuses.map(group => `${group.label}: ${group.records.length}`).join(', ')}>
              <div><strong>{rows.length}</strong><span>Records</span></div>
            </div>
            <div className={styles.legend}>{statuses.slice(0, 6).map((group, index) => <button type="button" key={group.label} onClick={() => open(group.label, 'status')}><i style={{ background: colors[index % colors.length] }}/><span>{group.label}</span><strong>{group.records.length}</strong><small>{Math.round((group.records.length / rows.length) * 100)}%</small></button>)}</div>
          </div>
        </article>

        {showDeadline && <article className={styles.panel}>
          <header><div><h4><CalendarClock size={15} aria-hidden="true"/> Deadline health</h4><span>{title(deadlineField)}</span></div></header>
          <div className={styles.deadlines}>
            <div className={styles.deadlineBar} aria-hidden="true">
              {buckets.map((bucket, index) => bucket.records.length ? <i key={bucket.label} style={{ width: `${(bucket.records.length / openRows.length) * 100}%`, background: deadlineColors[index] }}/> : null)}
            </div>
            <div className={styles.deadlineLegend}>{buckets.map((bucket, index) => <button type="button" key={bucket.label} onClick={() => open(bucket.label, 'deadline')}><i style={{ background: deadlineColors[index] }}/><span>{bucket.label}</span><strong>{bucket.records.length}</strong></button>)}</div>
            <p className={styles.deadlineNote}>{buckets[0].records.length ? `${buckets[0].records.length} overdue record${buckets[0].records.length === 1 ? '' : 's'} ${buckets[0].records.length === 1 ? 'needs' : 'need'} attention.` : 'Nothing is overdue in this source.'}</p>
          </div>
          <footer>Open records only · closed and cancelled records are excluded</footer>
        </article>}
      </div>
      <p className={styles.caption}>{rows.length} records in this view · {openRows.length} open · deadline field: {deadlineField ? title(deadlineField) : 'none recorded'}</p>
    </>}

    {selected && <section className={styles.details} aria-label="Chart record details"><header><div><h4>{selected.label}</h4><p>{selected.records.length} matching records · {title(source)}</p></div><button type="button" onClick={() => setSelection(null)}>Close details</button></header><div className={styles.table}><table><thead><tr><th>Reference / work item</th><th>Status</th><th>Owner</th><th>Date / deadline</th></tr></thead><tbody>{selected.records.slice(currentPage * 10, currentPage * 10 + 10).map((row, i) => { const r = projectKpiRecord(row); return <tr key={`${r.id || 'row'}-${i}`}><td><strong>{r.title || r.subject || r.name || r.eventName || r.reference || r.id || 'Record'}</strong><small>{r.id}</small></td><td>{r.status || r.workflowStage || r.result || 'Not recorded'}</td><td>{r.assignee || r.assignedTo || r.assignedOfficer || r.owner || r.empName || 'Not recorded'}</td><td>{rowDeadline(row) || 'Not recorded'}</td></tr>; })}</tbody></table></div><footer><span>Page {currentPage + 1} of {Math.max(1, Math.ceil(selected.records.length / 10))}</span><button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button><button disabled={(currentPage + 1) * 10 >= selected.records.length} onClick={() => setPage(currentPage + 1)}>Next</button></footer></section>}
  </section>;
}
