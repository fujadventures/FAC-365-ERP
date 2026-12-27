'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/proto-v2/icons';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { Tone } from '@/components/proto-v2/types';
import { apiFetch, apiJson } from '@/lib/api-client';
import { navigateTo } from '@/lib/erp-routes';
import { EMP_DOC_CATEGORIES } from '@/lib/employee-docs';
import { bySoonest, LETTERS, listOf, masked, needsAction, serviceLength, text, type DetailChange, type Paper, type PaperState, type Rec } from '@/lib/hr-profile-rules';
import type { ProfileAccess } from '@/lib/hr-profile';
import type { Scorecard } from '@/lib/kpi-scorecard';
import type { RagTone } from '@/lib/strategy-kpi-rules';
import type { Employee } from '@/types';
import { esc, htmlTable, printPage, useAsk, Window, type Ask } from '../events/useEvents';
import { dayText, money, plural, post, stampText, type Saved } from '../projects/shared';
import EmployeeFormV2, { readPhoto } from './EmployeeFormV2';

/* One employee's profile, opened from Employees. All data and every change go through /api/hr/employee-profile. */

const API = '/api/hr/employee-profile';
interface Person { id: string; name: string; role: string }
interface Profile {
  today: string; can: ProfileAccess; employee: Rec; profile: Rec; manager: Person | null; team: Person[]; card: { code: string; title: string; unit: string; reportsTo: string } | null;
  complete: { percent: number; missing: string[] } | null; papers: Paper[]; changes: DetailChange[]; scorecards: Scorecard[]; reviews: Rec[]; attendance: Rec[]; leaves: Rec[]; balance: Rec | null; payroll: Rec[]; bank: Rec | null;
  documents: Rec[]; assets: Rec[]; assetRequests: Rec[]; requests: Rec[]; courses: Rec[]; history: Rec[]; activity: Rec[]; notes: Rec[];
}
export type ProfileForm = 'leave' | 'entitlement' | 'performance' | 'attendance';
interface Props {
  id: string;
  /** The people of the list, in its order, for Previous and Next. */
  people: { id: string; name: string }[];
  /** Goes up when one of HR's own forms saved something. */
  reloadKey?: number;
  onOpen: (id: string) => void;
  onBack: () => void;
  onSaved: (employee: Employee) => void;
  /** Opens HR's existing form with this person already chosen. */
  onForm: (form: ProfileForm, id: string) => void;
}

const TABS = ['Overview', 'Personal', 'Job & contract', 'Attendance & leave', 'Performance', 'Training', 'Payroll', 'Documents', 'Assets', 'Requests', 'History', 'Notes'] as const;
type Tab = typeof TABS[number];
/** Keeps an Arabic name or title from reordering the English around it. */
const isolate = (value: string) => `\u2068${value}\u2069`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NONE = 'Not added yet';

const num = (value: unknown) => Number(value) || 0;
const monthOf = (value: unknown) => MONTHS[Number(value) - 1] ?? text(value);
const monthLabel = (month: string) => `${monthOf(month.slice(5, 7))} ${month.slice(0, 4)}`;
const initials = (name: unknown) => text(name).split(/\s+/).slice(0, 2).map(word => word[0] ?? '').join('').toUpperCase();
const date = (value: unknown) => text(value) ? dayText(value) : '';
const inDays = (days: number) => days < 0 ? `${plural(-days, 'day')} ago` : days ? `in ${plural(days, 'day')}` : 'today';
const quarter = (period: string) => `${period.slice(5)} ${period.slice(0, 4)}`;

const PAPER_TONE: Record<PaperState, Tone> = { Expired: 'cr', Expiring: 'cr', Valid: 'ok', 'No date': 'at', Missing: 'at' };
const toneOf = (status: unknown): Tone => {
  const s = text(status).toLowerCase();
  if (/reject|expired|absent|damaged|inactive|expiring/.test(s)) return 'cr';
  if (/approved|complete|active|paid|valid|present|excellent|good|no expiry/.test(s)) return 'ok';
  if (/draft|closed|cancel/.test(s)) return 'nu';
  return /pending|late|submitted|return|leave|average|need/.test(s) ? 'at' : 'in';
};
const barTone = (rag: RagTone) => rag === 'at' || rag === 'cr' ? rag : '';
const CLOSED = ['completed', 'closed', 'rejected', 'cancelled', 'returned'];
const isOpen = (row: Rec) => !CLOSED.includes(text(row.status).toLowerCase());
const bucket = (value: unknown) => {
  let b: Rec = {};
  try { b = (typeof value === 'string' ? JSON.parse(value || '{}') : value ?? {}) as Rec; } catch { /* nothing recorded */ }
  const total = num(b.total);
  return { total, used: num(b.used), pending: num(b.pending), left: Math.max(0, total - num(b.used) - num(b.pending)) };
};

/* ── Small pieces of the design ────────────────────────────────────────── */

const Pill = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;
const Status = ({ value }: { value: unknown }) => <Pill tone={toneOf(value)}>{text(value) || '—'}</Pill>;
function Card({ icon, title, sub, span, actions, empty, children }: { icon: IconName; title: string; sub: string; span?: 2 | 3; actions?: ReactNode; empty?: string | false; children?: ReactNode }) {
  return (
    <article className={`pn${span ? ` s${span}` : ''}`}>
      <header className="ph"><span className="pic"><Icon name={icon} size={19} /></span><div><h3>{title}</h3><p>{sub}</p></div>{actions ? <span className="ep-pa">{actions}</span> : null}</header>
      {empty ? <p className="muted">{empty}</p> : children}
    </article>
  );
}
const Add = ({ label, run, icon = 'plus' }: { label: string; run: () => void; icon?: IconName }) => <button type="button" className="btn btn-secondary btn-xs" onClick={run}><Icon name={icon} size={14} />{label}</button>;
const More = ({ label, run }: { label: string; run: () => void }) => <button type="button" className="ep-lk" onClick={run}>{label}</button>;
function Pairs({ items }: { items: [string, ReactNode][] }) {
  return <dl className="ep-pd">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd className={value ? undefined : 'no'}>{value || NONE}</dd></div>)}</dl>;
}
function Table({ heads, numeric = [], rows }: { heads: string[]; numeric?: number[]; rows: { key: string; cells: ReactNode[] }[] }) {
  const cls = (i: number) => numeric.includes(i) ? 'n' : undefined;
  return (
    <div className="ep-tw"><table className="ep-t">
      <thead><tr>{heads.map((head, i) => <th key={head || i} className={cls(i)} scope="col">{head || <span role="img" aria-label="Actions" />}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.key}>{row.cells.map((cell, i) => <td key={i} className={cls(i)}>{cell === '' || cell == null ? '—' : cell}</td>)}</tr>)}</tbody>
    </table></div>
  );
}
function List({ items, wide }: { items: { key: string; title: ReactNode; sub: ReactNode; end?: ReactNode }[]; wide?: boolean }) {
  return <ul className={`ep-l${wide ? ' w' : ''}`}>{items.map(item => <li key={item.key}><div><b>{item.title}</b><small>{item.sub}</small></div>{item.end}</li>)}</ul>;
}
const Bar = ({ label, share, value, tone = '' }: { label: string; share: number; value: string; tone?: string }) => (
  <div className="ep-bar"><div><span>{label}</span><b>{value}</b></div><i><u className={tone} style={{ width: `${Math.max(0, Math.min(100, share * 100))}%` }} /></i></div>
);

/* ── Page ──────────────────────────────────────────────────────────────── */

export default function EmployeeProfileV2(props: Props) {
  const { id, reloadKey, onBack } = props;
  const [data, setData] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const latest = useRef('');

  const load = useCallback(async () => {
    latest.current = id;
    try {
      const next = await apiJson<Profile>(`${API}?id=${encodeURIComponent(id)}`);
      if (latest.current === id) { setData(next); setError(''); }
    } catch (cause) {
      if (latest.current === id) { setData(null); setError(cause instanceof Error ? cause.message : 'This profile could not be loaded.'); }
    }
  }, [id]);
  useEffect(() => { void load(); return () => { latest.current = ''; }; }, [load, reloadKey]);

  const ready = data && text(data.employee.id) === id ? data : null;
  return (
    <ProtoV2 label="Employee profile">
      {ready ? <Page key={id} {...props} data={ready} reload={load} /> : (
        <article className="pn" aria-busy={!error}>
          <p className={error ? 'rnote cr' : 'muted'} role={error ? 'alert' : 'status'}>{error ? <><Icon name="lock" /><span>{error}</span></> : 'Loading the profile…'}</p>
          {error ? <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn btn-secondary" onClick={onBack}><Icon name="left" />Back to employees</button><button type="button" className="btn btn-secondary" onClick={() => void load()}><Icon name="refresh" />Try again</button></div> : null}
        </article>
      )}
    </ProtoV2>
  );
}

function Page({ data, id, people, reload, onOpen, onBack, onSaved, onForm }: Props & { data: Profile; reload: () => Promise<void> }) {
  const { can, employee: e, profile: p, today, papers, documents, assets, requests, reviews, attendance, courses } = data;
  const [tab, setTab] = useState<Tab>(can.work ? 'Overview' : 'Payroll');
  const [editing, setEditing] = useState(false);
  const [giving, setGiving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showNumbers, setShowNumbers] = useState(false);
  const { ask, say, node } = useAsk();
  const name = text(e.name);

  const send = async (body: Rec, message: string): Promise<Saved> => {
    const result = await post(API, { id, ...body }, message);
    if (!result.error) await reload();
    return result;
  };

  const allowed: Record<Tab, boolean> = {
    Overview: can.work, Personal: can.private, 'Job & contract': can.work, 'Attendance & leave': can.work, Performance: can.work, Training: can.work,
    Payroll: can.pay, Documents: can.work || can.pay, Assets: can.work, Requests: can.work, History: can.work, Notes: can.notes,
  };
  const tabs = TABS.filter(item => allowed[item]);
  const at = people.findIndex(person => person.id === id);
  const near = (step: number) => at < 0 ? undefined : people[at + step];

  /* What the cards, the overview and the tabs share. */
  const score = data.scorecards[0];
  const measured = !!score?.lines.length;
  const sortedPapers = [...papers].sort(bySoonest);
  const docsDue = documents.filter(doc => /^Expir/.test(text(doc.status)));
  const due = papers.filter(needsAction).length + docsDue.length;
  const months = useMemo(() => [...new Set(attendance.map(row => text(row.date).slice(0, 7)))], [attendance]);
  const [picked, setPicked] = useState('');
  const month = picked || months[0] || today.slice(0, 7);
  const summaryOf = (key: string) => {
    const rows = attendance.filter(row => text(row.date).startsWith(key));
    const late = rows.filter(row => row.status === 'Late' || row.late === true || row.late === 1).length;
    const absent = rows.filter(row => row.status === 'Absent').length;
    const off = rows.filter(row => /leave|holiday|weekend/i.test(text(row.status))).length;
    const worked = rows.length - off;
    return { rows, late, absent, present: worked - absent, overtime: rows.reduce((sum, row) => sum + num(row.overtime), 0), share: worked ? (worked - absent) / worked : null };
  };
  const newest = summaryOf(months[0] ?? '-');
  const annual = data.balance ? bucket(data.balance.annual) : null;
  const openAssets = data.assetRequests.filter(isOpen);
  const openRequests = requests.filter(isOpen);
  const pay = useMemo(() => [...data.payroll].sort((a, b) => num(b.year) - num(a.year) || num(b.month) - num(a.month)), [data.payroll]);
  const paper = (item: Paper) => item.days === null ? (item.state === 'Missing' ? NONE : 'No expiry date') : `${item.days < 0 ? 'Expired' : 'Expires'} ${dayText(item.expiry)}`;
  const paperPill = (item: Paper) => <Pill tone={PAPER_TONE[item.state]}>{needsAction(item) ? inDays(item.days ?? 0) : item.state}</Pill>;
  const soonest = [
    ...[...docsDue.map(doc => ({ by: text(doc.expiryDate), key: text(doc.id), title: text(doc.name), sub: `${text(doc.expiryDate) < today ? 'Expired' : 'Expires'} ${dayText(doc.expiryDate)}`, end: <Status value={doc.status} /> })),
      ...sortedPapers.filter(needsAction).map(item => ({ by: item.expiry, key: item.key, title: item.label, sub: paper(item), end: paperPill(item) }))].sort((a, b) => a.by.localeCompare(b.by)),
    ...sortedPapers.filter(item => !needsAction(item)).map(item => ({ key: item.key, title: item.label, sub: paper(item), end: paperPill(item) })),
  ];
  const number = (value: string) => value ? (showNumbers ? value : masked(value)) : '';

  /* ── Windows ── */
  const letter = (type = '') => ask({
    title: 'Request letter', submit: 'Send request', note: `HR receives this request for ${name}.`, initial: { type },
    fields: [{ name: 'type', label: 'What is needed', kind: 'select', options: LETTERS, required: true }, { name: 'details', label: 'Details', kind: 'textarea', required: true }],
    onSave: values => send({ action: 'letter', ...values }, 'Request sent to HR'),
  });
  const decide = (change: DetailChange, yes: boolean) => ask({
    title: yes ? 'Approve this change' : 'Refuse this change', submit: yes ? 'Approve and save' : 'Refuse', note: yes ? 'The new details are written on the employee record.' : `${name} sees your reason.`,
    fields: !yes ? [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] : change.fields.some(field => field.key === 'iban') ? [{ name: 'checked', label: 'Checked against the bank letter', kind: 'select', options: ['Yes'], required: true }] : [],
    onSave: values => send({ action: 'decide-change', changeId: change.id, decision: yes ? 'approve' : 'refuse', ...values }, yes ? 'Change saved on the record' : 'Change refused'),
  });
  const course = () => ask({
    title: 'Add training', submit: 'Add training',
    fields: [{ name: 'name', label: 'Course', required: true }, { name: 'provider', label: 'Provider' }, { name: 'completedOn', label: 'Completed on', kind: 'date', required: true }, { name: 'expiresOn', label: 'Valid until', kind: 'date' }, { name: 'hours', label: 'Hours', kind: 'number' }, { name: 'certificateNo', label: 'Certificate number' }],
    onSave: values => send({ action: 'course', ...values }, 'Training added'),
  });
  const bank = () => ask({
    title: data.bank ? 'Change bank details' : 'Add bank details', submit: 'Save bank details', note: 'New payslips use these details. Payslips already approved keep theirs.',
    initial: { bankName: text(data.bank?.bankName), iban: text(data.bank?.iban) },
    fields: [{ name: 'bankName', label: 'Bank name', required: true }, { name: 'iban', label: 'UAE IBAN', required: true }, { name: 'checked', label: 'Checked against the bank letter', kind: 'select', options: ['Yes'], required: true }],
    onSave: async values => {
      try {
        await apiJson('/api/payroll', { method: 'POST', body: JSON.stringify({ action: 'save-bank-profile', data: { empId: id, iban: values.iban, bankName: values.bankName, version: num(data.bank?.version), reviewConfirmed: values.checked === 'Yes' } }) });
      } catch (cause) { return { error: cause instanceof Error ? cause.message : 'The bank details could not be saved.' }; }
      await reload();
      return { message: 'Bank details saved' };
    },
  });
  const requestAsset = () => ask({
    title: 'Request asset', submit: 'Send request', note: `The Assets team receives this request for ${name}.`,
    fields: [{ name: 'what', label: 'Asset needed', required: true }, { name: 'purpose', label: 'Purpose', kind: 'textarea', required: true }, { name: 'neededBy', label: 'Needed by', kind: 'date' }],
    onSave: values => send({ action: 'ask-asset', ...values }, 'Request sent to the Assets team'),
  });
  const takeBack = (asset: Rec) => ask({
    title: 'Take asset back', submit: 'Take back', note: `${text(asset.name)} · ${text(asset.assetTag) || text(asset.id)}`,
    fields: [{ name: 'condition', label: 'Condition', kind: 'select', options: ['Good', 'Fair', 'Damaged'], required: true }],
    onSave: values => send({ action: 'return-asset', assetId: asset.id, ...values }, 'Asset taken back'),
  });
  const dropCourse = (row: Rec): Ask => ({ title: 'Remove training', submit: 'Remove', note: `${text(row.name)} leaves this profile. The audit log keeps the change.`, fields: [], onSave: () => send({ action: 'remove-course', recordId: row.id }, 'Training removed') });

  async function changePhoto(file?: File) {
    if (!file) return;
    try {
      const avatar = await readPhoto(file);
      const result = await send({ action: 'photo', avatar, employeeVersion: e._version }, 'Photo changed');
      if (!result.error) onSaved({ id, avatar } as Employee);
      say(result.error || 'Photo changed');
    } catch (cause) { say(cause instanceof Error ? cause.message : 'This photo could not be read.'); }
  }
  async function openDocument(doc: Rec) {
    try {
      const res = await apiFetch(`/api/hr/documents/${encodeURIComponent(text(doc.id))}`);
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'This document could not be opened.');
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(res.headers.get('Content-Disposition') || '')?.[1] ?? encodeURIComponent(text(doc.name)));
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (cause) { say(cause instanceof Error ? cause.message : 'This document could not be opened.'); }
  }

  /** The printed page leaves out salary, bank details, paper numbers and HR notes. */
  function print() {
    const block = (title: string, heads: string[], rows: unknown[][]) => rows.length ? `<h2>${esc(title)}</h2>${htmlTable(heads, rows)}` : '';
    printPage(`Employee profile - ${name}`, `<h1>${esc(name)}</h1><p>${esc([e.role, e.dept, id, e.status].filter(Boolean).join(' · '))}</p>`
      + block('Job', ['Detail', 'Value'], ([['Work email', e.email], ['Phone', e.phone], ['Joined', date(e.join)], ['Service', serviceLength(e.join, today)], ['Reports to', data.manager?.name], ['Job card', data.card?.title], ['Contract', p.contractType], ['Contract end', date(p.contractEnd)], ['Work location', p.workLocation]] as [string, unknown][]).filter(([, value]) => value))
      + block('Papers', ['Paper', 'Expiry', 'Status'], sortedPapers.map(item => [item.label, date(item.expiry) || '—', item.state]))
      + block(`KPI scorecard · ${score ? quarter(score.period) : ''}`, ['KPI', 'Target', 'Actual', 'Achieved'], (score?.lines ?? []).map(line => [line.text, line.target ?? '—', line.actual ?? '—', line.achievement === null ? '—' : `${Math.round(line.achievement)}%`]))
      + block('Training', ['Course', 'Provider', 'Completed', 'Valid until'], courses.map(row => [row.name, row.provider || '—', date(row.completedOn), date(row.expiresOn) || '—']))
      + block('Assets held', ['Asset', 'Tag', 'Condition'], assets.map(row => [row.name, row.assetTag || row.id, row.condition || '—'])));
  }

  /* ── Panels used on more than one tab ── */
  const kpiTable = (card: Scorecard) => <Table heads={['KPI', 'Target', 'Actual', 'Achieved', 'Status']} numeric={[1, 2]} rows={card.lines.map(line => ({ key: line.id, cells: [
    <bdi key="t">{line.text}</bdi>, line.target ?? 'Not set', line.actual ?? '—',
    line.achievement === null ? '—' : <span className="ep-ach"><i><u className={barTone(line.rag)} style={{ width: `${Math.max(0, Math.min(100, line.achievement))}%` }} /></i><b>{Math.round(line.achievement)}%</b></span>,
    line.actual === null ? <Pill tone="nu">No result</Pill> : <Status value={line.status === 'open' ? 'Draft' : line.status[0].toUpperCase() + line.status.slice(1)} />,
  ] }))} />;
  const scorecard = (card: Scorecard | undefined, span: 1 | 2 | 3) => (
    <Card icon="target" title="KPI scorecard" span={span === 1 ? undefined : span} sub={card?.card ? `From the ${isolate(card.card.title)} job card · ${quarter(card.period)}` : 'From the job card'}
      actions={card?.summary.score != null ? <Pill tone={card.summary.rag}>{Math.round(card.summary.score)}%</Pill> : !data.card && can.manage ? <Add icon="brief" label="Link job card" run={() => setEditing(true)} /> : null}
      empty={!card?.lines.length && 'No job card is linked yet, so there are no KPIs to measure.'}>{card ? kpiTable(card) : null}
    </Card>
  );
  const balances = data.balance ? (['annual', 'sick', 'emergency'] as const).map(key => { const b = bucket(data.balance?.[key]); return <Bar key={key} label={key[0].toUpperCase() + key.slice(1)} share={b.total ? b.left / b.total : 0} value={`${b.left} of ${b.total} left`} />; })
    : <p className="muted">HR has not recorded the {today.slice(0, 4)} leave entitlement yet.</p>;
  const mini = (s: ReturnType<typeof summaryOf>) => <div className="ep-mini">{([[s.present, 'Present'], [s.late, 'Late'], [s.absent, 'Absent'], [`${Math.round(s.overtime * 10) / 10}h`, 'Overtime']] as const).map(([value, label]) => <div key={label}><b>{value}</b>{label}</div>)}</div>;
  const face = (person: Person, sub: string, cls = '') => <div key={person.id} className={cls}>{person.id === id ? <><span className="avs">{initials(person.name)}</span><div><b>{person.name}</b><small>{sub}</small></div></>
    : <button type="button" onClick={() => onOpen(person.id)} aria-label={`Open ${person.name}`}><span className="avs">{initials(person.name)}</span><span><b>{person.name}</b><small>{sub}</small></span></button>}</div>;
  const line = (limit: number) => (
    <Card icon="org" title="Reporting line" sub="Manager and team">
      <div className="ep-org">
        {data.manager ? face(data.manager, data.manager.role || 'Manager') : <p className="muted">No manager is set yet.</p>}
        {face({ id, name, role: '' }, text(e.role), 'me')}
        {data.team.slice(0, limit).map(person => face(person, person.role, 'sub'))}
        {data.team.length > limit ? <p className="muted sub">and {data.team.length - limit} more</p> : null}
      </div>
    </Card>
  );
  const historyRows = [
    ...data.history.map(row => ({ key: text(row.id), title: text(row.title), sub: [text(row.details).replace(/\d{4}-\d\d-\d\d/g, day => dayText(day)), text(row.createdBy)].filter(Boolean).join(' · '), when: text(row.createdAt) })),
    ...data.activity.map(row => ({ key: text(row.id), title: text(row.description), sub: text(row.user), when: text(row.date) })),
  ].sort((a, b) => b.when.localeCompare(a.when));
  const whenText = (value: string) => value.length > 10 && value.includes('T') ? stampText(value) : dayText(value);
  const edit = can.manage ? <Add icon="edit" label="Edit" run={() => setEditing(true)} /> : null;

  const view: Record<Tab, () => ReactNode> = {
    /* Without KPIs the scorecard is one column wide, and the cards after it move up so no row has a gap. */
    Overview: () => <section className="ep-g">
      {can.private ? <Card icon="user" title="Personal details" sub="Seen by HR and the employee"><Pairs items={[['Date of birth', date(p.birthDate)], ['Gender', text(p.gender)], ['Emirates ID', number(text(p.emiratesId))], ['Phone', text(e.phone)], ['Work location', text(p.workLocation)], ['Emergency contact', [text(p.emergencyName), text(p.emergencyRelation)].filter(Boolean).join(' · ')]]} /></Card>
        : <Card icon="user" title="Work details" sub="Private details are open to HR only"><Pairs items={[['Work email', text(e.email)], ['Phone', text(e.phone)], ['Work location', text(p.workLocation)], ['Working hours', text(p.schedule)]]} /></Card>}
      {measured ? scorecard({ ...score, lines: score.lines.slice(0, 5) }, 2) : <>{scorecard(score, 1)}{line(3)}</>}
      <Card icon="cal" title="Attendance & leave" sub={months[0] ? monthLabel(months[0]) : 'No attendance recorded yet'}>{mini(newest)}{balances}</Card>
      {can.private ? <Card icon="shield" title="Documents & expiry" sub="Soonest first">
        <List items={soonest.slice(0, 4)} />
        <More label={`All papers and ${plural(documents.length, 'document')}`} run={() => setTab('Documents')} />
      </Card> : <Card icon="shield" title="Documents" sub="Files you may open" empty={!documents.length && 'No documents to show.'}><List items={documents.slice(0, 4).map(doc => ({ key: text(doc.id), title: text(doc.name), sub: text(doc.category), end: <Status value={doc.status} /> }))} /></Card>}
      <Card icon="chart" title="Performance trend" sub="Last four quarters" empty={!data.scorecards.some(card => card.summary.score !== null) && 'No KPI results recorded yet.'}>
        <div className="ep-tr">{[...data.scorecards].reverse().map(card => <div key={card.period}><b>{card.summary.score === null ? '—' : `${Math.round(card.summary.score)}%`}</b><i style={{ height: Math.max(3, Math.min(100, card.summary.score ?? 0) * 0.76) }} />{card.period.slice(5)}</div>)}</div>
        <More label="All results and reviews" run={() => setTab('Performance')} />
      </Card>
      {measured ? line(3) : null}
      <Card icon="box" title="Assets & requests" sub="Held now, and still open" empty={!assets.length && !openAssets.length && !openRequests.length && 'No assets held and no open requests.'}>
        <List items={[
          ...assets.slice(0, 3).map(row => ({ key: text(row.id), title: text(row.name), sub: text(row.assetTag) || text(row.id), end: <Pill tone="in">Held</Pill> })),
          ...[...openAssets.map(row => ({ ...row, type: row.assetType || row.assetCat || 'Asset request' }) as Rec), ...openRequests].slice(0, 3).map(row => ({ key: text(row.id), title: text(row.type), sub: `Asked ${dayText(row.submittedDate)}`, end: <Status value={row.status} /> })),
        ]} />
        {assets.length > 3 ? <More label={`All ${assets.length} assets`} run={() => setTab('Assets')} /> : null}
      </Card>
      {can.pay ? <Card icon="wallet" title="Pay summary" sub={can.own ? 'Your payslips' : 'Seen by HR and payroll'}><Pairs items={[['Basic', pay[0] ? money(num(pay[0].basic)) : ''], ['Allowances', pay[0] ? money(num(pay[0].allowances)) : ''], [pay[0] ? `Net, ${monthOf(pay[0].month)} ${pay[0].year}` : 'Net pay', pay[0] ? money(num(pay[0].netPay)) : ''], ['Bank IBAN', masked(data.bank?.iban)]]} /><More label="All pay records" run={() => setTab('Payroll')} /></Card>
        : <Card icon="brief" title="Job card" sub="Linked to this person" empty={!data.card && 'No job card is linked yet.'}><Pairs items={[['Title', data.card?.title], ['Code', data.card?.code], ['Unit', data.card?.unit]]} /></Card>}
      <Card icon="award" title="Skills & certificates" sub="With expiry where it applies" empty={!listOf(p.skills).length && !courses.length && 'No skills or training recorded yet.'}>
        <div className="ep-chips">{[...listOf(p.skills), ...listOf(p.languages)].map(item => <Pill key={item} tone="in">{item}</Pill>)}{courses.slice(0, 4).map(row => <Pill key={text(row.id)} tone={text(row.expiresOn) && text(row.expiresOn) < today ? 'cr' : 'ok'}>{text(row.name)}{text(row.expiresOn) ? ` · ${dayText(row.expiresOn)}` : ''}</Pill>)}</div>
      </Card>
      <Card icon="history" title="Recent activity" sub="From the record history" span={measured ? 2 : 3} empty={!historyRows.length && 'Nothing recorded yet.'}>
        <List wide items={historyRows.slice(0, 6).map(row => ({ key: row.key, title: row.title, sub: whenText(row.when) }))} />
      </Card>
    </section>,
    Personal: () => <section className="ep-g">
      <Card icon="user" title="Identity" sub="Seen by HR and the employee" actions={edit}><Pairs items={[['Name in Arabic', text(p.nameAr) ? <bdi>{text(p.nameAr)}</bdi> : ''], ['Date of birth', date(p.birthDate)], ['Gender', text(p.gender)], ['Marital status', text(p.maritalStatus)], ['Dependants', text(p.dependants)], ['Nationality', text(e.nationality)], ['Residency', text(e.visa)]]} /></Card>
      <Card icon="mail" title="Contact" sub="Work and home" actions={edit}><Pairs items={[['Work email', text(e.email)], ['Work phone', text(e.phone)], ['Personal email', text(p.personalEmail)], ['Personal phone', text(p.personalPhone)], ['Home address', text(p.address)]]} /></Card>
      <Card icon="heart" title="Emergency contact" sub="Who to call first" actions={edit}><Pairs items={[['Name', text(p.emergencyName)], ['Relation', text(p.emergencyRelation)], ['Phone', text(p.emergencyPhone)]]} /></Card>
      {paperCard()}
    </section>,
    'Job & contract': () => <section className="ep-g">
      <Card icon="brief" title="Job" sub="Role and place of work" actions={edit}><Pairs items={[['Job title', text(e.role)], ['Department', text(e.dept)], ['Grade', text(p.grade)], ['Work location', text(p.workLocation)], ['Working hours', text(p.schedule)], ['Job card', data.card ? `${isolate(data.card.title)} · ${data.card.code}` : ''], ['Unit', data.card?.unit]]} /></Card>
      <Card icon="file" title="Contract" sub="Dates and probation" actions={edit}><Pairs items={[['Contract type', text(p.contractType)], ['Joined', date(e.join)], ['Service', serviceLength(e.join, today)], ['Contract end', date(p.contractEnd)], ['Probation', probation()], ['Status', <Status key="s" value={e.status} />]]} /></Card>
      {line(50)}
      <Card icon="award" title="Skills, languages and education" sub="What this person brings" span={3} actions={edit}><Pairs items={[['Education', text(p.education)], ['Skills', listOf(p.skills).length ? <span className="ep-chips">{listOf(p.skills).map(item => <Pill key={item} tone="in">{item}</Pill>)}</span> : ''], ['Languages', listOf(p.languages).length ? <span className="ep-chips">{listOf(p.languages).map(item => <Pill key={item} tone="nu">{item}</Pill>)}</span> : ''], ['Remarks', text(e.description)]]} /></Card>
    </section>,
    'Attendance & leave': () => {
      const shown = summaryOf(month);
      return <section className="ep-g">
        <Card icon="cal" title="Leave balance" sub={`Year ${today.slice(0, 4)}`} actions={<>{can.manage ? <Add icon="edit" label="Set entitlement" run={() => onForm('entitlement', id)} /> : null}<Add label="Request leave" run={() => onForm('leave', id)} /></>}>{balances}</Card>
        <Card icon="inbox" title="Leave requests" sub={plural(data.leaves.length, 'request')} span={2} empty={!data.leaves.length && 'No leave requested yet.'}>
          <Table heads={['Type', 'From', 'To', 'Days', 'Reason', 'Status']} numeric={[3]} rows={data.leaves.map(row => ({ key: text(row.id), cells: [text(row.type), dayText(row.from), dayText(row.to), num(row.days), text(row.reason), <Status key="s" value={row.status} />] }))} />
        </Card>
        <Card icon="clock" title="Attendance" sub={shown.share === null ? 'No attendance recorded for this month' : `${Math.round(shown.share * 100)}% attended · ${plural(shown.rows.length, 'day')} recorded`} span={3}
          actions={<>{months.length ? <span className="ff"><select aria-label="Month" value={month} onChange={event => setPicked(event.target.value)}>{months.map(item => <option key={item} value={item}>{monthLabel(item)}</option>)}</select></span> : null}{can.manage ? <Add icon="edit" label="Correct a day" run={() => onForm('attendance', id)} /> : null}</>}
          empty={!shown.rows.length && 'Days appear here when attendance is recorded.'}>
          {mini(shown)}
          <Table heads={['Date', 'Check in', 'Check out', 'Hours', 'Overtime', 'Status']} numeric={[3, 4]} rows={shown.rows.map(row => ({ key: text(row.id) || text(row.date), cells: [dayText(row.date), text(row.checkIn), text(row.checkOut), num(row.totalHours) || '', num(row.overtime) || '', <Status key="s" value={row.status} />] }))} />
        </Card>
      </section>;
    },
    Performance: () => <section className="ep-g">
      {scorecard(score, 3)}
      <Card icon="chart" title="Quarter results" sub="Approved and submitted KPI results"><List items={data.scorecards.map(card => ({ key: card.period, title: quarter(card.period), sub: `${card.summary.submitted + card.summary.approved} of ${plural(card.summary.kpis, 'KPI')} reported`, end: <Pill tone={card.summary.rag}>{card.summary.score === null ? 'No result' : `${Math.round(card.summary.score)}%`}</Pill> }))} /></Card>
      <Card icon="star" title="Reviews" sub="Written by the manager or HR" span={2} actions={can.manage && !can.own ? <Add label="Add review" run={() => onForm('performance', id)} /> : null} empty={!reviews.length && 'No review recorded yet.'}>
        <Table heads={['Period', 'Score', 'Targets', 'Feedback', 'Reviewed by', 'Rating']} numeric={[1, 2]} rows={reviews.map(row => ({ key: text(row.id), cells: [`${monthOf(row.month)} ${text(row.year)}`, `${num(row.kpiScore)}%`, num(row.targetsTotal) ? `${num(row.targetsAchieved)} of ${num(row.targetsTotal)}` : '', text(row.managerFeedback), text(row.reviewedBy), <Status key="s" value={row.rating} />] }))} />
      </Card>
    </section>,
    Training: () => <section className="ep-g"><Card icon="award" title="Training and certificates" span={3} sub={courses.length ? `${plural(courses.length, 'course')} · ${courses.reduce((sum, row) => sum + num(row.hours), 0)} hours` : 'Courses this person completed'} actions={can.manage ? <Add label="Add training" run={course} /> : null} empty={!courses.length && 'No training recorded yet.'}>
      <Table heads={['Course', 'Provider', 'Completed', 'Hours', 'Certificate', 'Valid until', 'Status', ...(can.manage ? [''] : [])]} numeric={[3]} rows={courses.map(row => {
        const until = text(row.expiresOn);
        const state = !until ? 'Completed' : until < today ? 'Expired' : (Date.parse(until) - Date.parse(today)) / 86400000 <= 60 ? 'Expiring' : 'Valid';
        return { key: text(row.id), cells: [text(row.name), text(row.provider), dayText(row.completedOn), text(row.hours), text(row.certificateNo), date(until), <Status key="s" value={state} />, ...(can.manage ? [row.source === 'Training' ? <span key="x">From Training</span> : <Add key="x" icon="trash" label="Remove" run={() => ask(dropCourse(row))} />] : [])] };
      })} />
    </Card></section>,
    Payroll: () => <section className="ep-g">
      <Card icon="wallet" title="Pay records" sub={can.own ? 'Released and paid months' : 'Seen by HR, payroll and the employee'} span={2} empty={!pay.length && 'No pay record to show yet.'}>
        <Table heads={['Month', 'Basic', 'Allowances', 'Overtime', 'Deductions', 'Net pay', 'Status']} numeric={[1, 2, 3, 4, 5]} rows={pay.map(row => ({ key: text(row.id), cells: [`${monthOf(row.month)} ${text(row.year)}`, ...['basic', 'allowances', 'overtime', 'deductions'].map(key => num(row[key]).toLocaleString('en-US')), <b key="n">{money(num(row.netPay))}</b>, <Status key="s" value={row.status} />] }))} />
      </Card>
      <Card icon="bank" title="Bank account" sub="Where the salary is paid" actions={can.bank ? <Add icon="edit" label={data.bank ? 'Change' : 'Add'} run={bank} /> : null}><Pairs items={[['Bank', text(data.bank?.bankName)], ['IBAN', masked(data.bank?.iban)], ['Checked by', text(data.bank?.reviewedBy)], ['Checked on', date(data.bank?.reviewedAt)]]} /></Card>
    </section>,
    Documents: () => <section className="ep-g">
      {can.private ? paperCard() : null}
      <Card icon="folder" title="Files" sub={plural(documents.length, 'document')} span={3} actions={can.manage ? <Add icon="upload" label="Add document" run={() => setUploading(true)} /> : null} empty={!documents.length && 'No documents added yet.'}>
        <Table heads={['Document', 'Category', 'Number', 'Issued', 'Expires', 'Added by', 'Status', '']} rows={documents.map(doc => ({ key: text(doc.id), cells: [text(doc.name), text(doc.category), can.private ? number(text(doc.docNumber)) : '', date(doc.issueDate), date(doc.expiryDate), text(doc.uploadedBy), <Status key="s" value={doc.status} />, <Add key="d" icon="download" label="Download" run={() => void openDocument(doc)} />] }))} />
      </Card>
    </section>,
    Assets: () => <section className="ep-g">
      <Card icon="box" title="Assets held" sub={plural(assets.length, 'asset')} span={3} actions={<>{can.assets ? <Add label="Give asset" run={() => setGiving(true)} /> : null}<Add icon="send" label="Request asset" run={requestAsset} /></>}
        empty={!assets.length && (can.manage && !text(p.nameAr) ? 'No asset names this person. The asset register writes its holders in Arabic: add the Arabic name in Edit profile to link them.' : 'This person holds no assets.')}>
        <Table heads={['Asset', 'Tag', 'Category', 'Serial number', 'Location', 'Condition', 'Status', ...(can.assets ? [''] : [])]} rows={assets.map(row => ({ key: text(row.id), cells: [text(row.name), text(row.assetTag) || text(row.id), text(row.cat), text(row.serialNumber), text(row.location), text(row.condition), <Status key="s" value={row.status} />, ...(can.assets ? [<Add key="r" icon="undo" label="Take back" run={() => takeBack(row)} />] : [])] }))} />
      </Card>
      <Card icon="inbox" title="Asset requests" sub="Sent to the Assets team" span={3} empty={!data.assetRequests.length && 'No asset requested yet.'}>
        <Table heads={['Asked for', 'Purpose', 'Asked on', 'Needed by', 'Status']} rows={data.assetRequests.map(row => ({ key: text(row.id), cells: [text(row.assetType) || text(row.assetCat), text(row.purpose), date(row.submittedDate), date(row.requiredDate), <Status key="s" value={row.status} />] }))} />
      </Card>
    </section>,
    Requests: () => <section className="ep-g"><Card icon="inbox" title="Requests to HR" sub={`${openRequests.length} open of ${requests.length}`} span={3} actions={<Add label="Request letter" run={() => letter()} />} empty={!requests.length && 'No request sent yet.'}>
      <Table heads={['Reference', 'Request', 'Details', 'Sent by', 'Sent on', 'Completed', 'Status']} rows={requests.map(row => ({ key: text(row.id), cells: [text(row.ref), text(row.type), text(row.details), text(row.submittedBy), date(row.submittedDate), date(row.completedDate), <Status key="s" value={row.status} />] }))} />
    </Card></section>,
    History: () => <section className="ep-g"><Card icon="history" title="History" sub="Job changes and HR activity, newest first" span={3} empty={!historyRows.length && 'Nothing recorded yet. Changes appear here from now on.'}>
      <ul className="hist">{historyRows.map(row => <li key={row.key}><i /><div><b>{row.title}</b><small>{[row.sub, whenText(row.when)].filter(Boolean).join(' · ')}</small></div></li>)}</ul>
    </Card></section>,
    Notes: () => <section className="ep-g"><Card icon="msg" title="HR notes" sub="Only HR can read these. The employee and the manager cannot." span={3}><Notes notes={data.notes} onSave={words => send({ action: 'note', text: words }, 'Note added')} say={say} /></Card></section>,
  };

  function paperCard() {
    return <Card icon="shield" title="Papers" sub="Numbers and expiry dates" span={3} actions={<><Add icon="eye" label={showNumbers ? 'Hide numbers' : 'Show numbers'} run={() => setShowNumbers(on => !on)} />{edit}</>}>
      <Table heads={['Paper', 'Number', 'Expires', 'Time left', 'Status']} rows={sortedPapers.map(item => ({ key: item.key, cells: [item.label, number(item.number), date(item.expiry), item.days === null ? '' : inDays(item.days), <Pill key="s" tone={PAPER_TONE[item.state]}>{item.state}</Pill>] }))} />
    </Card>;
  }
  function probation() {
    const end = text(e.probationEnd);
    return !end ? '' : end < today ? `Completed ${dayText(end)}` : `Until ${dayText(end)}`;
  }

  const kpis: { label: string; value: string; note: string; tone: Tone; icon: IconName; tab: Tab }[] = [
    { label: 'KPI score', value: score?.summary.score == null ? '—' : `${Math.round(score.summary.score)}%`, note: score?.summary.score == null ? (data.card ? 'No results this quarter' : 'No job card linked') : quarter(score.period), tone: score?.summary.rag ?? 'nu', icon: 'target', tab: 'Performance' },
    { label: 'Last review', value: text(reviews[0]?.rating) || '—', note: reviews[0] ? `${monthOf(reviews[0].month)} ${text(reviews[0].year)}` : 'No review yet', tone: reviews[0] ? toneOf(reviews[0].rating) : 'nu', icon: 'star', tab: 'Performance' },
    { label: 'Attendance', value: newest.share === null ? '—' : `${Math.round(newest.share * 100)}%`, note: newest.share === null ? 'Nothing recorded' : `${monthLabel(months[0])} · ${newest.late} late`, tone: newest.share === null ? 'nu' : newest.share < 0.85 ? 'at' : 'in', icon: 'clock', tab: 'Attendance & leave' },
    { label: 'Annual leave left', value: annual ? `${annual.left} d` : '—', note: annual ? `of ${annual.total} days` : 'Entitlement not set', tone: annual ? 'ok' : 'nu', icon: 'cal', tab: 'Attendance & leave' },
    { label: 'Papers expiring', value: can.private ? String(due) : '—', note: can.private ? 'Due within 60 days' : 'Seen by HR only', tone: due ? 'cr' : can.private ? 'ok' : 'nu', icon: 'file', tab: 'Documents' },
    { label: 'Assets held', value: String(assets.length), note: plural(openAssets.length, 'open request'), tone: 'in', icon: 'box', tab: 'Assets' },
  ];
  const facts: [string, string, string?][] = [
    ['Joined', date(e.join) || NONE, serviceLength(e.join, today)], ['Reports to', data.manager?.name ?? 'Not set'],
    ...(can.work ? [['Nationality', [text(e.nationality), text(e.visa)].filter(Boolean).join(' · ') || NONE], ['Contract', text(p.contractType) || NONE, p.contractEnd ? `to ${dayText(p.contractEnd)}` : ''], ['Job card', data.card?.code ?? 'Not linked'], ['Probation', probation() || 'Not set']] as [string, string, string?][]
      : [['Department', text(e.dept)], ['Job title', text(e.role)], ['Employee ID', id], ['Status', text(e.status)]] as [string, string][]),
  ];
  const urgent = sortedPapers.filter(needsAction);
  const missing = data.complete?.missing ?? [];
  const chips = urgent.length + missing.length > 5 ? 4 : 5;
  const picture = /^(data:image\/|\/)/.test(text(e.avatar)) ? text(e.avatar) : '';

  return (
    <>
      <section className="head">
        <div className="ht">
          <span className="ep-av">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {picture ? <img src={picture} alt="" /> : initials(name)}
            {can.manage ? <label title="Change photo"><Icon name="camera" size={16} /><input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Change photo" onChange={event => { void changePhoto(event.target.files?.[0]); event.target.value = ''; }} /></label> : null}
          </span>
          <div>
            <h1>{name} <Status value={e.status} /></h1>
            <p>{[text(e.role), text(e.dept), id].filter(Boolean).join(' · ')}</p>
            <div className="ep-con">{text(e.email) ? <a href={`mailto:${text(e.email)}`}><Icon name="mail" size={15} />{text(e.email)}</a> : null}</div>
          </div>
        </div>
        <div className="hf hact">
          <button type="button" className="btn btn-secondary" aria-label="Previous employee" title={near(-1)?.name ?? 'This is the first employee'} disabled={!near(-1)} onClick={() => onOpen(near(-1)!.id)}><Icon name="left" /></button>
          <button type="button" className="btn btn-secondary" aria-label="Next employee" title={near(1)?.name ?? 'This is the last employee'} disabled={!near(1)} onClick={() => onOpen(near(1)!.id)}><Icon name="right" /></button>
          {can.work ? <button type="button" className="btn btn-secondary" onClick={() => letter()}><Icon name="file" />Request letter</button> : null}
          {can.work ? <button type="button" className="btn btn-secondary" onClick={print}><Icon name="printer" />Print</button> : null}
          {can.manage ? <button type="button" className="btn btn-primary" onClick={() => setEditing(true)}><Icon name="edit" />Edit profile</button>
            : can.own ? <button type="button" className="btn btn-primary" onClick={() => navigateTo('/hr/self-service')}><Icon name="edit" />Ask HR to correct</button> : null}
        </div>
      </section>

      <div className="hbar2">
        <nav className="crumb2" aria-label="Breadcrumb"><Icon name="home" size={14} /><a href="/hr">HR</a><Icon name="right" size={13} /><a href="/hr/employees" onClick={event => { event.preventDefault(); onBack(); }}>Employees</a><Icon name="right" size={13} /><b>{name}</b></nav>
        {at >= 0 ? <small style={{ fontSize: 12, color: 'var(--mute)' }}>Employee {at + 1} of {people.length}</small> : null}
      </div>

      {(data.changes ?? []).map(change => <div key={change.id} style={{ marginBottom: 16 }}><Card icon="edit" title={can.own ? 'HR is checking your change' : `${change.by} asks for a change`} sub={`${change.requestId} · ${stampText(change.at)}`} span={3}
        actions={can.manage && !can.own ? <><Add icon="check" label="Approve change" run={() => decide(change, true)} /><Add icon="x" label="Refuse" run={() => decide(change, false)} /></> : null}>
        <Table heads={['Detail', 'On record', 'Asked for']} rows={change.fields.map(field => ({ key: field.key, cells: [field.label, field.was || 'Not set', field.now || 'Remove it'] }))} />
      </Card></div>)}

      <article className="pn ep-facts">{facts.map(([label, value, more]) => <div key={label}><small>{label}</small><b>{value}{more ? <><br />{more}</> : null}</b></div>)}</article>

      {can.work ? <section className="row k6row" style={{ '--n': 6, '--kc': 6 } as CSSProperties} aria-label="Key indicators">
        {kpis.map(kpi => {
          const open = tabs.includes(kpi.tab) ? () => setTab(kpi.tab) : undefined;
          return (
            <div key={kpi.label} className="pn k6" role="button" tabIndex={0} aria-label={`${kpi.label}: ${kpi.value}`} onClick={open} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open?.(); } }}>
              <div className="k6t"><span className={`li ${kpi.tone}`}><Icon name={kpi.icon} /></span><i className={`k6d ${kpi.tone}`} /></div>
              <div className="k6l">{kpi.label}</div>
              <div className={`k6v${kpi.value.length > 7 ? ' long' : ''}`}>{kpi.value}</div>
              <div className="yoy">{kpi.note}</div>
            </div>
          );
        })}
      </section> : null}

      {data.complete ? <article className="pn ep-todo">
        <Bar label="Profile complete" share={data.complete.percent / 100} value={`${data.complete.percent}%`} />
        <div className="ep-chips">
          {urgent.slice(0, chips).map(item => <Pill key={item.key} tone="cr">{item.label} {(item.days ?? 0) < 0 ? 'expired' : 'expires'} {inDays(item.days ?? 0)}</Pill>)}
          {missing.slice(0, Math.max(0, chips - urgent.length)).map(item => <Pill key={item} tone="at">{item} missing</Pill>)}
          {urgent.length + missing.length > chips ? <Pill tone="nu">{urgent.length + missing.length - chips} more</Pill> : null}
          {!urgent.length && !missing.length ? <Pill tone="ok">Nothing missing</Pill> : null}
        </div>
      </article> : null}

      <div className="tabs2 ep-tabs" role="tablist" aria-label="Profile sections">
        {tabs.map(item => <button key={item} type="button" role="tab" aria-selected={item === tab} className={item === tab ? 'on' : ''} onClick={() => setTab(item)}>{item}</button>)}
      </div>
      <div role="tabpanel" aria-label={tab}>{view[tab]()}</div>

      {editing ? <EmployeeFormV2 employee={e} profile={p} onClose={() => setEditing(false)} onSaved={saved => { setEditing(false); onSaved(saved); void reload(); say('Profile saved'); }} /> : null}
      {giving ? <GiveAsset name={name} onClose={() => setGiving(false)} onGive={async asset => { const result = await send({ action: 'give-asset', assetId: asset.id }, 'Asset handed over'); if (!result.error) { setGiving(false); say('Asset handed over'); } return result; }} /> : null}
      {uploading ? <AddDocument empId={id} onClose={() => setUploading(false)} onDone={() => { setUploading(false); void reload(); say('Document added'); }} /> : null}
      {node}
    </>
  );
}

function Notes({ notes, onSave, say }: { notes: Rec[]; onSave: (words: string) => Promise<Saved>; say: (message: string) => void }) {
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    if (busy || !words.trim()) return;
    setBusy(true);
    const result = await onSave(words);
    setBusy(false);
    if (!result.error) setWords('');
    say(result.error || 'Note added');
  }
  return <>
    {notes.length ? notes.map(note => <div className="cm" key={text(note.id)}><span className="avs">{initials(note.createdBy)}</span><div><b>{text(note.createdBy)}</b><small>{stampText(note.createdAt)}</small><p style={{ whiteSpace: 'pre-wrap' }}>{text(note.text)}</p></div></div>) : <p className="muted">No notes yet.</p>}
    <div className="cmi"><textarea aria-label="New note" placeholder="Write a note…" value={words} onChange={event => setWords(event.target.value)} /><button type="button" className="btn btn-primary" disabled={busy || !words.trim()} onClick={() => void save()}>{busy ? 'Saving…' : 'Add note'}</button></div>
  </>;
}

/** Finds a free asset by name, tag or serial number. */
function GiveAsset({ name, onClose, onGive }: { name: string; onClose: () => void; onGive: (asset: Rec) => Promise<Saved> }) {
  const [assets, setAssets] = useState<Rec[] | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    apiJson<Rec[]>('/api/data?table=assets').then(rows => setAssets(rows.filter(row => !text(row.custodian) && !text(row.assignedTo) && text(row.quarantineStatus) !== 'quarantined' && /^(active|available|in stock)?$/i.test(text(row.status)))))
      .catch(cause => { setAssets([]); setError(cause instanceof Error ? cause.message : 'The asset register could not be loaded.'); });
  }, []);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = (assets ?? []).filter(row => { const line = [row.name, row.assetTag, row.id, row.serialNumber, row.cat].join(' ').toLowerCase(); return words.every(word => line.includes(word)); });
  async function give(asset: Rec) {
    setBusy(text(asset.id)); setError('');
    const result = await onGive(asset);
    if (result.error) { setBusy(''); setError(result.error); }
  }
  return (
    <Window title={`Give asset to ${name}`} wide onClose={onClose}>
      <div className="ff wide"><label htmlFor="ga-q">Find an asset</label><input id="ga-q" type="search" autoFocus placeholder="Name, tag or serial number" value={query} onChange={event => setQuery(event.target.value)} /></div>
      {error ? <p className="rnote cr" role="alert"><Icon name="alert" /><span>{error}</span></p> : null}
      <p className="muted" role="status">{assets ? `${plural(found.length, 'free asset')}${found.length > 30 ? ' · first 30 shown' : ''}` : 'Loading the asset register…'}</p>
      <div className="ep-pick"><List items={found.slice(0, 30).map(row => ({ key: text(row.id), title: text(row.name), sub: [text(row.assetTag) || text(row.id), text(row.cat), text(row.location)].filter(Boolean).join(' · '), end: <button type="button" className="btn btn-secondary btn-xs" disabled={!!busy} onClick={() => void give(row)}>{busy === row.id ? 'Saving…' : 'Give'}</button> }))} /></div>
    </Window>
  );
}

/** Adds a file through the guarded employee document route. */
function AddDocument({ empId, onClose, onDone }: { empId: string; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(form: HTMLFormElement) {
    const body = new FormData(form);
    const file = body.get('file');
    if (!(file instanceof File) || !file.size) { setError('Choose a file.'); return; }
    if (!text(body.get('category'))) { setError('Choose a category.'); return; }
    if (!text(body.get('name'))) body.set('name', file.name);
    body.set('empId', empId);
    setBusy(true); setError('');
    try {
      const res = await apiFetch('/api/hr/documents', { method: 'POST', body });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'The document could not be saved.');
      onDone();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The document could not be saved.'); setBusy(false); }
  }
  return (
    <div className="ov" onClick={event => { if (event.target === event.currentTarget) onClose(); }} onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
      <form className="mdl" role="dialog" aria-modal="true" aria-label="Add document" noValidate onSubmit={event => { event.preventDefault(); if (!busy) void submit(event.currentTarget); }}>
        <header><h2>Add document</h2><button type="button" className="xb" aria-label="Close" onClick={onClose}><Icon name="x" size={18} /></button></header>
        <div className="mb">
          <div className="fg">
            <div className="ff wide"><label htmlFor="ad-file">File<em aria-hidden="true">*</em></label><input id="ad-file" name="file" type="file" autoFocus /></div>
            <div className="ff wide"><label htmlFor="ad-cat">Category<em aria-hidden="true">*</em></label><select id="ad-cat" name="category" defaultValue=""><option value="">Select…</option>{EMP_DOC_CATEGORIES.map(item => <option key={item}>{item}</option>)}</select></div>
            <div className="ff"><label htmlFor="ad-name">Document name</label><input id="ad-name" name="name" /></div>
            <div className="ff"><label htmlFor="ad-no">Document number</label><input id="ad-no" name="docNumber" /></div>
            <div className="ff"><label htmlFor="ad-iss">Issue date</label><input id="ad-iss" name="issueDate" type="date" /></div>
            <div className="ff"><label htmlFor="ad-exp">Expiry date</label><input id="ad-exp" name="expiryDate" type="date" /></div>
          </div>
          {error ? <p className="rnote cr" role="alert"><Icon name="alert" /><span>{error}</span></p> : null}
        </div>
        <footer><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Add document'}</button></footer>
      </form>
    </div>
  );
}
