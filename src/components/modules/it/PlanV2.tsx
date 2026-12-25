'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { FormField, PageConfig, RowAction, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { navigateTo } from '@/lib/erp-routes';
import { readPlan, type PlanLine } from '@/lib/it-plan-import';
import { formOf, hoursText, isWorkday, KINDS, planScore, type Fld, type PlanKpi, type PlanRecord, type Rec, type Result, type Status } from '@/lib/it-plan-rules';
import { dayText, post, stampText, type Saved } from '../projects/shared';

/*
 * IT · Reports: the operational plan. Each row is one KPI of the plan for the
 * chosen month. ERP registers fill some of them; the rest have their own form,
 * a different one for each kind of work, with its proof.
 */

type Row = { kpi: PlanKpi; result: Result };
type Entry = PlanRecord & { proofId: string };
interface Data {
  today: string; year: number; years: number[]; month: string; closed: { ref: string; version: number; status: string; at: string } | null; manager: boolean; rows: Row[]; records: Entry[];
  months: { month: string; due: number; ready: number; missing: number; open: number; score: number | null }[];
  files: { id: string; recordId: string; name: string; size: number; uploadedBy: string; uploadedAt: string }[];
  licences: { name: string; due: string; supplier: string }[]; systems: string[];
}
const EMPTY: Data = { today: '', year: 0, years: [], month: '', closed: null, manager: false, rows: [], records: [], months: [], files: [], licences: [], systems: [] };
const PATH = '/api/it/plan';
const TONE: Record<Status, Tone> = { 'On target': 'ok', 'Below target': 'cr', Missing: 'at', Open: 'in', 'Nothing due': 'nu', 'Not due': 'nu' };
const ORDER: Status[] = ['Below target', 'Missing', 'Open', 'On target', 'Nothing due', 'Not due'];
const NEW = 'New entry';
const LIST = { display: 'grid', gap: 6, maxHeight: 260, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 10, padding: '8px 10px' } as const;

const text = (value: unknown) => value === null || value === undefined ? '' : String(value);
const pct = (n: number) => `${Math.round(n * 10000) / 100}%`;
const isCount = (kpi: PlanKpi) => KINDS[kpi.kind]?.mode === 'count';
const targetText = (kpi: PlanKpi) => isCount(kpi) ? String(kpi.target) : pct(kpi.target);
const actualText = ({ kpi, result }: Row) => result.actual === null ? '—' : isCount(kpi) ? String(result.actual) : pct(result.actual);
const countedText = ({ kpi, result }: Row) => result.actual === null || isCount(kpi) ? '' : KINDS[kpi.kind].mode === 'hours' ? `${hoursText(result.part)} of ${hoursText(result.whole)}` : `${result.part} of ${result.whole}`;
const entryLabel = (entry: Entry) => `${entry.ref} · ${KINDS[entry.kind]?.title?.(entry.data) || entry.kind}`.slice(0, 90);

/** The items of the daily check, each with its own answer. */
function Checks({ items, value, onChange }: { items: string[]; value: string; onChange: (value: string) => void }) {
  const marks: Record<string, string> = useMemo(() => { try { return JSON.parse(value || '{}'); } catch { return {}; } }, [value]);
  const left = items.filter(item => !marks[item]).length;
  return (
    <div style={LIST}>
      {items.map(item => (
        <label key={item} style={{ display: 'grid', gridTemplateColumns: '1fr 130px', alignItems: 'center', gap: 8 }}>{item}
          <select value={marks[item] || ''} onChange={e => onChange(JSON.stringify({ ...marks, [item]: e.target.value }))}>
            <option value="">Select…</option>{['OK', 'Problem', 'Not used'].map(mark => <option key={mark} value={mark}>{mark}</option>)}
          </select>
        </label>
      ))}
      {left ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => onChange(JSON.stringify(Object.fromEntries(items.map(item => [item, marks[item] || 'OK']))))}><Icon name="check" size={15} />I looked at the rest: all OK</button> : null}
    </div>
  );
}

/** Backup runs nobody has checked yet. */
function Runs({ options, value, onChange }: { options: string[]; value: string; onChange: (value: string) => void }) {
  const chosen = value.split(',').map(ref => ref.trim()).filter(Boolean);
  const refOf = (option: string) => option.split(' ')[0];
  if (!options.length) return <p className="fnote"><Icon name="info" size={15} />Every backup result of this month is checked, or none is recorded yet.</p>;
  return (
    <div style={LIST}>
      <button type="button" className="btn btn-secondary btn-xs" onClick={() => onChange(chosen.length === options.length ? '' : options.map(refOf).join(', '))}>{chosen.length === options.length ? 'Clear selection' : 'Choose all'}</button>
      {options.map(option => (
        <label key={option} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input type="checkbox" checked={chosen.includes(refOf(option))} onChange={e => onChange((e.target.checked ? [...chosen, refOf(option)] : chosen.filter(ref => ref !== refOf(option))).join(', '))} style={{ width: 18, height: 18 }} />{option}
        </label>
      ))}
    </div>
  );
}

/** Reads the workbook in the browser and shows what will be saved. The value is JSON { lines, problems }. */
function PlanFile({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const [name, setName] = useState('');
  const plan = useMemo<{ lines: PlanLine[]; problems: string[] } | null>(() => { try { return value ? JSON.parse(value) : null; } catch { return null; } }, [value]);
  const pick = async (file?: File) => {
    if (!file) return;
    setName(file.name);
    try {
      const { read, utils } = await import('xlsx');
      const book = read(await file.arrayBuffer());
      onChange(JSON.stringify(readPlan(book.SheetNames.map(sheet => ({ name: sheet, rows: utils.sheet_to_json<unknown[]>(book.Sheets[sheet], { header: 1, raw: true }) })))));
    } catch { onChange(JSON.stringify({ lines: [], problems: ['This file could not be read. Choose an Excel workbook.'] })); }
  };
  const cell = { padding: '6px 8px', borderTop: '1px solid var(--line)', textAlign: 'start', verticalAlign: 'top' } as const;
  return (
    <>
      <label className="drop" htmlFor={id}>
        <Icon name="upload" size={18} /><span>{name || 'Choose the plan workbook'}</span><small>Excel (.xlsx)</small>
        <input id={id} type="file" hidden accept=".xlsx,.xls" onChange={e => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      {plan?.problems.map(problem => <p key={problem} className="rnote cr" role="alert"><Icon name="alert" /><span>{problem}</span></p>)}
      {plan?.lines.length ? (
        <div style={{ overflow: 'auto', maxHeight: 340, border: '1px solid var(--line)', borderRadius: 10, marginTop: 8 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead><tr>{['No.', 'Process', 'Measured', 'Target', 'Weight', 'Kind of work'].map(head => <th key={head} style={{ ...cell, borderTop: 0 }}>{head}</th>)}</tr></thead>
            <tbody>{plan.lines.map((line, i) => (
              <tr key={i}>
                <td style={cell}>{line.no}</td><td style={cell}>{line.name}</td><td style={cell}>{line.frequency}</td><td style={cell}>{KINDS[line.kind].mode === 'count' ? line.target : pct(line.target)}</td><td style={cell}>{pct(line.weight * line.sub)}</td>
                <td style={cell}><select aria-label={`Kind of work, number ${line.no}`} value={line.kind} onChange={e => onChange(JSON.stringify({ ...plan, lines: plan.lines.map((item, at) => at === i ? { ...item, kind: e.target.value } : item) }))}>{Object.entries(KINDS).map(([key, kind]) => <option key={key} value={key}>{kind.label}</option>)}</select></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

export default function PlanV2({ onReports, onWord }: { onReports: () => void; onWord: () => void }) {
  const { lang } = useERP();
  const [data, setData] = useState<Data>(EMPTY);
  const [want, setWant] = useState<{ year?: number; month?: string }>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await apiJson<Data>(`${PATH}?${new URLSearchParams({ ...(want.year ? { year: String(want.year) } : {}), ...(want.month ? { month: want.month } : {}) })}`);
      if (mine !== turn.current) return;
      setData({ ...EMPTY, ...next });
      setError('');
    } catch (cause) {
      if (mine === turn.current) setError(cause instanceof Error ? cause.message : 'Could not load the plan.');
    } finally { if (mine === turn.current) setLoading(false); }
  }, [want]);
  useEffect(() => { void reload(); }, [reload]);

  const rows = useMemo(() => [...data.rows].sort((a, b) => ORDER.indexOf(a.result.status) - ORDER.indexOf(b.result.status) || a.kpi.no - b.kpi.no), [data.rows]);

  const config = useMemo<PageConfig<Row>>(() => {
    const ar = lang === 'ar';
    const own = (kpi: PlanKpi, key: 'name' | 'process' | 'kpi' | 'formula' | 'evidence') => (ar && kpi[`${key}Ar`]) || kpi[key];
    const monthName = (month: string, year = true) => month ? new Date(`${month}-01T00:00:00Z`).toLocaleDateString(ar ? 'ar-AE-u-nu-latn' : 'en-GB', { month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }) : '';
    const { month, today, manager } = data;
    const save = async (body: Rec): Promise<Saved> => {
      const result = await post(PATH, { month, ...body });
      if (!result.error) await reload().catch(() => undefined);
      return result.error ? result : { message: text(result.data?.message) || 'Saved' };
    };
    const kindOf = (row: Row) => KINDS[row.kpi.kind];
    const entriesOf = (row: Row) => { const shown = new Set(row.result.cases.map(item => item.recordId).filter(Boolean)); return data.records.filter(entry => entry.kpiId === row.kpi.id && shown.has(entry.id)); };
    const freeRuns = () => { const taken = new Set(data.records.filter(entry => entry.kind === 'verify').flatMap(entry => text(entry.data.runs).split(',').map(ref => ref.trim()))); return data.records.filter(entry => entry.kind === 'backup' && text(entry.data.date).startsWith(month) && !taken.has(entry.ref)).map(entry => `${entry.ref} · ${text(entry.data.system)} · ${dayText(entry.data.date)} · ${text(entry.data.result)}`); };

    const input = (type: string) => function Field({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) { return <input id={id} type={type} value={value} onChange={e => onChange(e.target.value)} />; };
    const field = (fld: Fld, row: Row): FormField => {
      const { name, label, required, options } = fld;
      if (name === 'what' && row.kpi.kind === 'licences' && data.licences.length) return { name, label, required, kind: 'select', options: data.licences.map(item => item.name) };
      if (name === 'system' && data.systems.length) return { name, label, required, render: ({ id, value, onChange }) => <><input id={id} list={`${id}-list`} value={value} onChange={e => onChange(e.target.value)} /><datalist id={`${id}-list`}>{data.systems.map(system => <option key={system} value={system} />)}</datalist></> };
      switch (fld.kind) {
        case 'stamp': return { name, label, required, render: input('datetime-local') };
        case 'time': return { name, label, required, render: input('time') };
        case 'checks': return { name, label, render: ({ value, onChange, values }) => values.day === 'Public holiday' ? <p className="fnote">No check on a public holiday.</p> : <Checks items={options || []} value={value} onChange={onChange} /> };
        case 'many': return { name, label, required, render: ({ value, onChange, values }) => <Runs options={[...text(values._id) && values._id !== NEW ? data.records.filter(entry => values._id.startsWith(`${entry.ref} `)).flatMap(entry => text(entry.data.runs).split(', ').filter(Boolean)) : [], ...freeRuns()]} value={value} onChange={onChange} /> };
        case 'file': return { name, label, kind: 'file', mail: true };
        default: return { name, label, required, options, kind: fld.kind as FormField['kind'] };
      }
    };
    const valuesOf = (entry: Entry): Record<string, string> => Object.fromEntries(formOf(entry.kind).filter(fld => fld.kind !== 'file').map(fld => { const value = entry.data[fld.name]; return [fld.name, value && typeof value === 'object' ? JSON.stringify(value) : text(value)]; }));

    // One button for each kind of work, each with its own form.
    const entryActions = Object.entries(KINDS).filter(([, kind]) => kind.fields.length).map(([key, kind]): RowAction<Row> => ({
      label: kind.button, tone: 'primary', show: row => row.kpi.kind === key && open(row) && !!today && row.result.period.from <= today,
      ask: {
        title: kind.button, submit: 'Save', note: `Counts: ${kind.counts}`,
        fields: row => [
          ...(entriesOf(row).length ? [{ name: '_id', label: 'New entry, or change one', kind: 'select' as const, options: [NEW, ...entriesOf(row).map(entryLabel)], required: true }] : []),
          ...formOf(key).map(fld => field(fld, row)),
        ],
        initial: () => ({ _id: NEW, ...(key === 'daily' ? { date: today, day: 'Working day', time: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }) } : key === 'verify' ? { date: today } : {}) }),
        onValue: (name, values): Record<string, string> => {
          if (name === '_id') { const entry = data.records.find(item => values._id === entryLabel(item)); return entry ? valuesOf(entry) : Object.fromEntries(formOf(key).map(fld => [fld.name, ''])); }
          if (key === 'licences' && name === 'what') { const found = data.licences.find(item => item.name === values.what); return found ? { due: found.due, supplier: found.supplier } : {}; }
          return {};
        },
      },
      run: (row, values = {}) => {
        const entry = data.records.find(item => values._id === entryLabel(item));
        const { _id, files, ...answers } = values;
        return save({ action: 'save', kpiId: row.kpi.id, values: answers, files: files || '', ...(entry ? { id: entry.id } : {}) });
      },
    }));

    const files = (row: Row) => { const proofs = new Set(entriesOf(row).map(entry => entry.proofId)); return data.files.filter(file => proofs.has(file.recordId)); };
    const download = async (row: Row) => {
      const { utils, writeFile } = await import('xlsx');
      const book = utils.book_new();
      utils.book_append_sheet(book, utils.aoa_to_sheet([
        [own(row.kpi, 'name')], [own(row.kpi, 'kpi')], [`${row.result.period.from} to ${row.result.period.to}`], ['Target', targetText(row.kpi), 'Actual', actualText(row), 'Counted', countedText(row)], [],
        ['No.', 'Work', 'Due', 'Done', 'Result', 'Counted as done', 'Comes from', 'Proof'], ...row.result.cases.map(item => [item.ref, item.title, item.due, item.done, item.state, item.ok ? 'Yes' : 'No', item.source === 'ERP' ? kindOf(row).register : 'Typed', item.proof]),
      ]), 'Evidence');
      writeFile(book, `kpi-${String(row.kpi.no).padStart(2, '0')}-${row.result.period.key}.xlsx`);
      return { message: 'Evidence list downloaded' };
    };

    const missing = rows.filter(row => ['Missing', 'Open'].includes(row.result.status));
    const weights = [...new Map(rows.map(row => [row.kpi.process, row.kpi.weight])).values()].reduce((sum, n) => sum + n, 0);
    // A month in a sent or approved report is locked; work of a longer period that is not due yet can still be added.
    const open = (row: Row) => !data.closed || row.result.status === 'Not due';
    const running = !!today && month === today.slice(0, 7);
    return {
      title: `Operational plan${data.year ? ` ${data.year}` : ''}`, purpose: 'IT · every KPI of the plan, its result and the proof behind it', titleFirst: true, crumb: 'Reports', home: { label: 'IT', href: '/it' }, icon: 'chart', onRefresh: reload,
      idOf: row => row.kpi.id, detailRef: row => `KPI ${row.kpi.no}`, detailTitle: row => own(row.kpi, 'name'), statusOf: row => row.result.status, statusTone: TONE, dateOf: () => undefined,
      searchText: row => [row.kpi.no, row.kpi.name, row.kpi.nameAr, row.kpi.kpi, row.kpi.kpiAr, row.kpi.process, row.kpi.processAr].join(' '),
      listTitle: monthName(month) || 'Plan', listSub: running ? 'This month is still running: the results are up to today' : 'Click a KPI to see its evidence', emptyText: loading ? 'Loading…' : 'No plan yet. Use Import plan to bring it from Excel.',
      notes: [
        ...(data.closed ? [{ tone: 'in' as Tone, text: `${data.closed.ref} version ${data.closed.version} is ${data.closed.status === 'Approved' ? 'approved' : 'waiting for approval'}. This month is locked and shows the figures of the report.` }] : []),
        ...(rows.length && Math.abs(weights - 1) > 0.0001 ? [{ tone: 'at' as Tone, text: `The main process weights in the plan add up to ${pct(weights)}, not 100%. The score is worked out from the weights that are there. The IT manager can correct them with Change target or weight.` }] : []),
      ],
      columns: [
        { key: 'name', label: 'Process', clamp: true, value: row => own(row.kpi, 'name') }, { key: 'no', label: 'No.', kind: 'ref', value: row => String(row.kpi.no) }, { key: 'frequency', label: 'Measured', value: row => row.kpi.frequency },
        { key: 'target', label: 'Target', kind: 'num', value: row => targetText(row.kpi) }, { key: 'actual', label: 'Actual', kind: 'num', value: actualText }, { key: 'counted', label: 'Counted', value: row => countedText(row) || '—' },
        { key: 'from', label: 'Comes from', value: row => kindOf(row).register || 'Typed with proof' }, { key: 'status', label: 'Status', kind: 'status', value: row => row.result.status },
      ],
      kpis: list => {
        const count = (...status: Status[]) => list.filter(row => status.includes(row.result.status)).length;
        const measured = count('On target', 'Below target');
        const score = planScore(list);
        const cases = list.filter(row => row.result.status !== 'Not due').flatMap(row => row.result.cases).filter(item => item.done);
        const proven = cases.filter(item => item.proof).length;
        const auto = list.filter(row => kindOf(row).register).length;
        return [
          { label: 'Plan score', value: score === null ? '—' : pct(score), note: measured ? `From ${measured} measured ${measured === 1 ? 'KPI' : 'KPIs'}` : 'Nothing measured yet', tone: score === null ? 'nu' : 'in', icon: 'chart' },
          { label: 'On target', value: String(count('On target')), note: `Of ${list.length - count('Not due', 'Nothing due')} due this month`, tone: 'ok', icon: 'check', tab: 'On target' },
          { label: 'Below target', value: String(count('Below target')), note: count('Below target') ? 'Write the reason and the action' : 'None', tone: count('Below target') ? 'cr' : 'ok', icon: 'alert', tab: 'Below target' },
          { label: 'Missing', value: String(count('Missing', 'Open')), note: count('Open') ? 'This month is still open' : count('Missing') ? 'Not in the score until entered' : 'Everything is in', tone: count('Missing', 'Open') ? 'at' : 'ok', icon: 'clock', tab: 'To enter' },
          { label: 'Filled by ERP', value: String(auto), note: `The other ${list.length - auto} are typed with proof`, tone: 'in', icon: 'db' },
          { label: 'With proof', value: cases.length ? `${proven} of ${cases.length}` : '—', note: cases.length ? proven < cases.length ? 'Work without proof does not count' : 'Every finished work has proof' : 'No finished work yet', tone: proven < cases.length ? 'at' : 'ok', icon: 'file' },
        ];
      },
      panels: list => {
        const groups = [...Map.groupBy(list, row => row.kpi.process).values()].map(group => ({ name: own(group[0].kpi, 'process'), score: planScore(group), low: group.some(row => row.result.status === 'Below target') }));
        return (
          <>
            <article className="pn">
              <header className="ph"><span className="pic"><Icon name="chart" size={19} /></span><div><h3>Score by main process</h3><p>{`${monthName(month)} · by weight, 100% at most`}</p></div></header>
              {groups.length ? groups.map(group => <div className="hbar" key={group.name} style={{ gridTemplateColumns: 'minmax(0, 1.7fr) minmax(0, 1fr) 64px' }}><span title={group.name}>{group.name}</span><div>{group.score === null ? null : <i className={group.low ? 'at' : 'ok'} style={{ width: `${Math.round(group.score * 100)}%` }} />}</div><b>{group.score === null ? '—' : pct(group.score)}</b></div>) : <p className="muted">Import the plan to see its processes.</p>}
            </article>
            <article className="pn">
              <header className="ph"><span className="pic"><Icon name="cal" size={19} /></span><div><h3>Months</h3><p>Choose the month to show</p></div>
                {data.years.length > 1 ? <select aria-label="Plan year" value={data.year} onChange={e => setWant({ year: Number(e.target.value) })} style={{ marginInlineStart: 'auto' }}>{data.years.map(year => <option key={year}>{year}</option>)}</select> : null}
              </header>
              {data.months.length ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '10px 14px' }}>{data.months.map(item => (
                  <div key={item.month} style={{ display: 'grid', gridTemplateColumns: '92px 1fr', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <button type="button" className={`btn btn-xs ${item.month === month ? 'btn-primary' : 'btn-secondary'}`} style={{ justifyContent: 'center' }} aria-pressed={item.month === month} onClick={() => setWant({ year: data.year, month: item.month })}>{monthName(item.month, false)}</button>
                    <span>{item.month > today.slice(0, 7) ? 'Not started' : `${item.ready} of ${item.due} in${item.score === null ? '' : ` · ${pct(item.score)}`}`}</span>
                  </div>
                ))}</div>
              ) : <p className="muted">No plan yet. Use Import plan to bring it from Excel.</p>}
            </article>
          </>
        );
      },
      tabs: [
        { label: 'Below target', match: row => row.result.status === 'Below target' }, { label: 'To enter', match: row => ['Missing', 'Open'].includes(row.result.status) },
        { label: 'On target', match: row => row.result.status === 'On target' }, { label: 'Not due', match: row => ['Not due', 'Nothing due'].includes(row.result.status) },
      ],
      filters: [{ key: 'process', label: 'Main process', value: row => own(row.kpi, 'process') }, { key: 'frequency', label: 'Measured', value: row => row.kpi.frequency }, { key: 'from', label: 'Comes from', value: row => kindOf(row).register || 'Typed with proof' }],
      extraButtons: [
        { label: 'All IT reports', icon: 'chart', run: onReports },
        { label: 'Word reports', icon: 'file', run: onWord },
        manager ? { label: 'Import plan', icon: 'upload', form: {
          title: 'Import the operational plan', submit: 'Save plan', flowNote: 'A plan that is already here is updated by its numbers. Its entries and proofs stay.',
          sections: [{ legend: 'Plan', fields: [
            { name: 'year', label: 'Year of the plan', kind: 'select', required: true, options: [0, 1, -1].map(step => String(Number(today.slice(0, 4)) + step)) },
            { name: 'plan', label: 'Workbook', required: true, wide: true, render: props => <PlanFile {...props} /> },
          ] }],
          onSubmit: async values => {
            const plan = JSON.parse(values.plan || '{}') as { lines?: PlanLine[]; problems?: string[] };
            if (plan.problems?.length) return { error: plan.problems.join(' ') };
            const result = await save({ action: 'import', year: Number(values.year), lines: plan.lines || [] });
            if (!result.error) setWant({ year: Number(values.year) });
            return result;
          },
        } } : { label: 'Import plan', icon: 'upload', disabledReason: 'Only the IT manager can import the plan.' },
      ],
      actions: [
        ...entryActions,
        { label: 'Open the register', show: row => !!kindOf(row).href, run: row => navigateTo(kindOf(row).href!) },
        { label: 'Evidence list', show: row => row.result.cases.length > 0, run: download },
        { label: 'Reason and action', show: row => row.result.status === 'Below target' && open(row),
          ask: { title: 'Why it is below target', submit: 'Save', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }, { name: 'fix', label: 'What will be done', kind: 'textarea', required: true }, { name: 'who', label: 'Who will do it', required: true }, { name: 'due', label: 'Finish by', kind: 'date', required: true }],
            initial: row => ({ reason: text(row.result.reason?.reason), fix: text(row.result.reason?.action), who: text(row.result.reason?.who), due: text(row.result.reason?.due) }) },
          run: (row, values) => save({ action: 'reason', kpiId: row.kpi.id, ...values }) },
        { label: 'Nothing was due', show: row => open(row) && row.result.status === 'Missing' && !row.result.cases.length && ['cases', 'ratio'].includes(kindOf(row).mode),
          ask: { title: 'Nothing was due in this period', submit: 'Save', note: 'Use this only when there really was no work of this kind.', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
          run: (row, values) => save({ action: 'nothing', kpiId: row.kpi.id, ...values }) },
        { label: 'Cancel an entry', show: row => open(row) && entriesOf(row).length > 0,
          ask: { title: 'Cancel an entry', submit: 'Cancel the entry', note: 'The entry stops counting. It stays in the records with your name and reason.', fields: row => [{ name: 'entry', label: 'Entry', kind: 'select', required: true, options: entriesOf(row).map(entryLabel) }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
          run: (_row, values = {}) => save({ action: 'cancel', id: data.records.find(entry => entryLabel(entry) === values.entry)?.id || '', reason: values.reason }) },
        { label: 'Change target or weight', show: () => manager,
          ask: { title: 'Change target or weight', submit: 'Save', note: 'The main process weight changes for every KPI of that process.', fields: row => [{ name: 'target', label: isCount(row.kpi) ? 'Target (number)' : 'Target (%)', kind: 'number', required: true }, { name: 'weight', label: 'Main process weight (%)', kind: 'number', required: true }, { name: 'sub', label: 'Weight inside the process (%)', kind: 'number', required: true }, { name: 'reason', label: 'Reason, and who approved it', kind: 'textarea', required: true }],
            initial: ({ kpi }) => ({ target: isCount(kpi) ? String(kpi.target) : pct(kpi.target).slice(0, -1), weight: pct(kpi.weight).slice(0, -1), sub: pct(kpi.sub).slice(0, -1) }) },
          run: ({ kpi }, values = {}) => { const part = (value: string) => Math.round(Number(value) * 100) / 10000; return save({ action: 'change', kpiId: kpi.id, target: isCount(kpi) ? Number(values.target) : part(values.target), weight: part(values.weight), sub: part(values.sub), reason: values.reason }); } },
      ],
      canEdit: () => false, canDelete: () => false,
      documents: row => files(row).map(file => { const entry = data.records.find(item => item.proofId === file.recordId); return { name: file.name, meta: [entry?.ref, file.uploadedBy, stampText(file.uploadedAt)].filter(Boolean).join(' · '), href: `${PATH}?file=${encodeURIComponent(file.id)}` }; }),
      history: row => entriesOf(row).map(entry => ({ title: entryLabel(entry), meta: `${entry.by} · ${stampText(entry.at)}` })).reverse(),
      more: row => {
        const { kpi, result } = row;
        const kind = kindOf(row);
        const facts: [string, string][] = [
          ['Main process', own(kpi, 'process')], ['KPI', own(kpi, 'kpi')], ['Formula in the plan', own(kpi, 'formula')], ['What counts', kind.counts], ['Proof needed', kind.proof], ['Proof named in the plan', own(kpi, 'evidence')],
          ['Weight in the plan', `${pct(kpi.weight * kpi.sub)} (${pct(kpi.weight)} × ${pct(kpi.sub)})`], ['Period', `${dayText(result.period.from)} – ${dayText(result.period.to)}`],
          ...result.notes.map((note): [string, string] => ['Note', note]), ['Nothing due', result.nothing || ''],
          ['Reason', text(result.reason?.reason)], ['Corrective action', [result.reason?.action, result.reason?.who, result.reason?.due ? dayText(result.reason.due) : ''].map(text).filter(Boolean).join(' · ')],
        ];
        const when = (stamp: string) => stamp.length > 10 ? `${dayText(stamp.slice(0, 10), false)} ${stamp.slice(11, 16)}` : dayText(stamp, false);
        const work = result.cases.slice(0, 60).map((item): [string, string] => [item.ref, [/^\d{4}-/.test(item.title) ? dayText(item.title) : item.title, item.state, item.done ? when(item.done) : item.due ? `due ${when(item.due)}` : '', item.source === 'Typed' && item.proof ? `proof: ${item.proof}` : ''].filter(Boolean).join(' · ')]);
        return [...facts, ...work, ...(result.cases.length > 60 ? [['More', `${result.cases.length - 60} more in the Evidence list`] as [string, string]] : [])].filter(([, value]) => value);
      },
    };
  }, [data, rows, lang, loading, reload, onReports, onWord]);

  return <ProtoV2 label="IT operational plan"><PageV2 config={config} rows={rows} loading={loading} error={error || undefined} /></ProtoV2>;
}
