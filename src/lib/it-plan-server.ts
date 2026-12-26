import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById } from '@/lib/db';
import { isItProject, isItStaff } from '@/lib/it-workflow';
import { dubaiToday, fileResponse, parseData, sqlRows } from '@/lib/marketing-server';
import { checkedFiles, clean, dateField, isManager, projectCommand, projectRead, putRow, refuse, type CommandResult, type ProjectCommand, type Row } from '@/lib/project-records';
import { caseKey, daysOf, formOf, FREQUENCIES, isMonth, KINDS, markOf, measure, MONTH_REPORT, NOTHING, OUTAGE, periodFor, planScore, REASON, type Case, type Frequency, type PlanKpi, type PlanRecord, type Result } from '@/lib/it-plan-rules';

/* The IT operational plan on the server: what each result is made of, and every change to it. */

const text = (value: unknown) => value === null || value === undefined ? '' : String(value).trim();
const day = (value: unknown) => { const at = text(value).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(at) ? at : ''; };
const MODULE = 'it-plan';

/* ── Reading ───────────────────────────────────────────────────────────── */

export const planKpis = (db: SqlJsDatabase, year?: number): PlanKpi[] => sqlRows(db, 'SELECT id, year, no, data FROM it_plan_kpis ORDER BY year, no')
  .map(row => ({ ...parseData(row.data), id: text(row.id), year: Number(row.year), no: Number(row.no) }) as unknown as PlanKpi & { retired?: boolean })
  .filter(kpi => !kpi.retired && (!year || kpi.year === year));

export const planRecords = (db: SqlJsDatabase): PlanRecord[] => sqlRows(db, `SELECT r.id, r.ref, r.kpiId, r.kind, r.period, r.data, r.createdBy, r.createdAt, r.proofId,
    (SELECT COUNT(*) FROM it_plan_files f WHERE f.recordId = COALESCE(r.proofId, r.id)) AS files FROM it_plan_records r WHERE r.voidedAt IS NULL ORDER BY r.createdAt, r.rowid`)
  .map(row => ({ id: text(row.id), ref: text(row.ref), kpiId: text(row.kpiId), kind: text(row.kind), period: text(row.period), data: parseData(row.data), by: text(row.createdBy), at: text(row.createdAt), files: Number(row.files), proofId: text(row.proofId) || text(row.id) }) as PlanRecord);

/* Tickets that ask for a service are counted with the requests, not with the faults. */
const SERVICE_TICKETS = ['Password Reset', 'System Access', 'Email Setup', 'Software Installation'];
const STARTER = /starter|new user account/i;
const FOLDER = /folder|file access|access permission/i;

/** What the ERP's own registers say, by kind of work. `undated` counts work without a due date: it cannot be judged. */
export function erpCases(db: SqlJsDatabase, today: string): { cases: Record<string, Case[]>; undated: Record<string, number> } {
  const cases: Record<string, Case[]> = {};
  const undated: Record<string, number> = {};
  const add = (kind: string, item: Omit<Case, 'source' | 'state' | 'proof'> & { state?: string }) => {
    if (!item.due) { undated[kind] = (undated[kind] || 0) + 1; return; }
    const state = item.state || (item.done ? item.ok ? 'Done on time' : 'Done late' : item.due >= today ? 'Not due yet' : 'Late, still open');
    (cases[kind] ||= []).push({ ...item, state, source: 'ERP', proof: item.ref });
  };
  const tickets = queryAll(db, 'tickets');
  const requests = queryAll(db, 'it_requests');
  const linked = new Set(requests.map(row => text(row.fulfilmentRef)).filter(Boolean));
  const ticketDone = (row?: Row) => row && ['Resolved', 'Closed'].includes(text(row.status)) ? day(row.resolvedDate) || day(row.closedDate) : '';
  const ticketDue = (row?: Row) => day(row?.resolutionDue) || day(row?.dueDate);
  for (const row of tickets) {
    if (row.status === 'Cancelled' || linked.has(text(row.id))) continue;
    const [due, done] = [ticketDue(row), ticketDone(row)];
    add(SERVICE_TICKETS.includes(text(row.category)) ? 'requests' : 'tickets', { ref: text(row.id), title: text(row.title), from: day(row.createdDate), due, done, ok: !!done && done <= due && row.slaStatus !== 'Breached' });
  }
  for (const row of requests) {
    if (['Rejected', 'Cancelled'].includes(text(row.status))) continue;
    const ticket = tickets.find(item => item.id === row.fulfilmentRef);
    const due = day(row.dueDate) || day(row.requiredDate) || ticketDue(ticket);
    const done = ['Fulfilled', 'Closed'].includes(text(row.status)) ? ticketDone(ticket) || day(row.updatedDate) : '';
    const kind = STARTER.test(text(row.type)) ? 'starters' : FOLDER.test(text(row.type)) ? 'folders' : 'requests';
    let steps: Row[] = [];
    try { const list = JSON.parse(text(row.checklist) || '[]'); if (Array.isArray(list)) steps = list; } catch { /* an old row without a checklist */ }
    const open = kind === 'starters' ? steps.filter(step => !step?.done).length : 0;
    add(kind, { ref: text(row.requestNo) || text(row.id), title: text(row.requiredItem) || text(row.type), from: day(row.submittedDate) || day(row.createdDate), due, done, ok: !!done && done <= due && !open, ...(done && open ? { state: `Checklist not finished: ${open} left` } : {}) });
  }
  for (const row of queryAll(db, 'projects')) {
    if (row.isDeleted || !isItProject(row) || row.status === 'Cancelled') continue;
    const complete = row.status === 'Completed';
    add('projects', { ref: text(row.projectNumber) || text(row.code) || text(row.id), title: text(row.name), due: day(row.endDate), done: complete ? day(row.actualEndDate) || day(row.closureApprovedAt) : '', ok: complete, ...(complete ? { state: 'Completed' } : {}) });
  }
  for (const row of queryAll(db, 'it_licences')) add('licences', { ref: text(row.contractRef) || 'Register', title: text(row.name), due: day(row.renewalDate), done: '', ok: false });
  for (const row of queryAll(db, 'it_security_incidents')) {
    if (row.severity !== 'Critical') continue;
    add('incidents', { ref: text(row.incidentNo) || text(row.id), title: text(row.title) || text(row.type), due: day(row.detectionTime) || day(row.createdDate), done: '', ok: false, state: `Critical · ${text(row.status)}` });
  }
  return { cases, undated };
}

export interface PlanRow { kpi: PlanKpi; result: Result }
/** Every KPI of a plan, measured for the period that holds this month. */
export function planMonth(db: SqlJsDatabase, year: number, months: string[], today: string): Record<string, PlanRow[]> {
  const kpis = planKpis(db, year);
  const records = planRecords(db);
  const { cases, undated } = erpCases(db, today);
  const byKpi = Map.groupBy(records, record => record.kpiId);
  const runs = kpis.filter(kpi => kpi.kind === 'backup').flatMap(kpi => (byKpi.get(kpi.id) || []).filter(record => record.kind === 'backup'));
  return Object.fromEntries(months.map(month => [month, kpis.map((kpi): PlanRow => {
    const result = measure({ kpi, month, today, records: byKpi.get(kpi.id) || [], erp: cases[kpi.kind], runs });
    const without = undated[kpi.kind];
    if (without) result.notes.push(`${without} ${without === 1 ? 'record has' : 'records have'} no due date in ${KINDS[kpi.kind].register}, so the result does not count ${without === 1 ? 'it' : 'them'}.`);
    return { kpi, result };
  })]));
}

export interface ItPlanGlance {
  /** The last finished month of this year's plan; in January, the running one. */
  month: string; count: number; score: number | null; /** The score of each finished month up to that one, oldest first, this year only. */ history: { month: string; score: number | null }[]; marks: { name: string; nameAr: string; mark: number; ok: boolean }[];
  down: { what: string; from: string }[];
  backups: { system: string; date: string; ok: boolean }[];
  links: { zabbix?: { read: string; error: string }; backup?: { read: string; error: string } };
}
/** What the IT dashboard shows of the plan. The token of a connection is never read here. */
export function planGlance(db: SqlJsDatabase, today: string, until = today): ItPlanGlance {
  // `until` is the last day of the period on screen. A finished one speaks for its last month, a running one for the month before today.
  const year = Number(until.slice(0, 4));
  const last = until < today ? Number(until.slice(5, 7)) : Math.max(1, Number(today.slice(5, 7)) - 1);
  const months = Array.from({ length: Math.min(6, last) }, (_, i) => `${year}-${String(last - Math.min(6, last) + 1 + i).padStart(2, '0')}`);
  const month = months[months.length - 1];
  const measured = planKpis(db, year).length ? planMonth(db, year, months, today) : {};
  const rows = measured[month] || [];
  const marks = rows.flatMap(row => { const mark = markOf(row); return mark === null ? [] : [{ name: row.kpi.name, nameAr: row.kpi.nameAr || row.kpi.name, mark, ok: row.result.status === 'On target' }]; });
  const live = new Set(planKpis(db).map(kpi => kpi.id));
  const records = planRecords(db).filter(record => live.has(record.kpiId));
  const lastRun = new Map<string, { system: string; date: string; start: string; ok: boolean }>();
  for (const { kind, data } of records) {
    if (kind !== 'backup' || !data.date) continue;
    const item = { system: text(data.system), date: text(data.until) || text(data.date), start: text(data.start), ok: data.result === 'Success' };
    const key = caseKey(item.system, '');
    const old = lastRun.get(key);
    if (!old || `${old.date}${old.start}` <= `${item.date}${item.start}`) lastRun.set(key, item);
  }
  const links = Object.fromEntries(sqlRows(db, 'SELECT id, state FROM it_plan_links').map(row => { const state = parseData(row.state); return [text(row.id), { read: text(state.read), error: text(state.error) }]; }));
  return {
    month, count: rows.length, score: planScore(rows), history: months.map(m => ({ month: m, score: planScore(measured[m] || []) })), marks: marks.sort((a, b) => a.mark - b.mark),
    down: records.filter(({ data }) => data.entry === OUTAGE && !data.to).map(({ data }) => ({ what: text(data.what), from: text(data.from) })),
    backups: [...lastRun.values()].sort((a, b) => Number(a.ok) - Number(b.ok) || a.date.localeCompare(b.date)),
    links,
  };
}

/* ── Closed months ─────────────────────────────────────────────────────── */

/** What a report keeps of one KPI: its result, and the entries and proofs behind it. */
export interface KeptRecord { id: string; ref: string; kind: string; data: Row; by: string; at: string; proofId: string }
export interface KeptRow extends PlanRow { records: KeptRecord[]; parts?: { key: string; status: string; actual: number | null; part: number; whole: number }[] }
export interface Closed { ref: string; version: number; status: string; at: string; rows: KeptRow[] | null }

export const reportRef = (period: string) => `IT-OP-${period}`;
/** Every report but the frozen copy and the file; the newest version of each period last. */
export const reportRows = (db: SqlJsDatabase) => sqlRows(db, `SELECT id, period, version, status, words, preparedBy, preparedName, createdAt, sentAt, approver, approverName, decidedBy, decidedAt, note, updatedAt FROM it_plan_reports ORDER BY createdAt, rowid`);
/** The months of a period key: 2027-01, 2027-Q1, 2027-H1 or 2027. */
export function monthsOf(period: string): string[] {
  const year = period.slice(0, 4);
  const part = period.slice(5);
  const [from, count] = !part ? [1, 12] : part[0] === 'Q' ? [Number(part[1]) * 3 - 2, 3] : part[0] === 'H' ? [Number(part[1]) * 6 - 5, 6] : [Number(part), 1];
  return Array.from({ length: count }, (_, i) => `${year}-${String(from + i).padStart(2, '0')}`);
}
const HELD = ['Waiting approval', 'Approved'];
/** Months whose report waits for approval or is approved. A month's own report speaks for it before a longer one does. */
export function closedMonths(db: SqlJsDatabase): Map<string, Closed> {
  const latest = new Map<string, Row>();
  for (const row of reportRows(db)) if (!['Cancelled', 'Replaced'].includes(text(row.status))) latest.set(text(row.period), row);
  const out = new Map<string, Closed>();
  const own = new Set([...latest.keys()].filter(isMonth));
  for (const [period, row] of latest) {
    if (!HELD.includes(text(row.status))) continue;
    const single = isMonth(period);
    const closed: Closed = { ref: reportRef(period), version: Number(row.version), status: text(row.status), at: text(row.decidedAt) || text(row.sentAt), rows: single ? (parseData(queryById(db, 'it_plan_reports', text(row.id))?.data).rows as KeptRow[] || null) : null };
    for (const month of monthsOf(period)) if (single || !own.has(month)) out.set(month, closed);
  }
  return out;
}
/** The figures of a month: the ones in its report once that is sent, otherwise the figures of now. */
export function monthRows(live: PlanRow[], closed?: Closed): PlanRow[] {
  if (!closed?.rows) return live;
  const kept = new Map(closed.rows.map(row => [row.kpi.id, row]));
  return live.map(row => { const old = kept.get(row.kpi.id); return old && old.result.status !== 'Not due' ? { kpi: old.kpi, result: old.result } : row; });
}

export async function planRead(req: NextRequest) {
  return projectRead(req, (db, { user }) => {
    if (!isItStaff(user)) return NextResponse.json({ error: 'IT access required.' }, { status: 403 });
    const fileId = req.nextUrl.searchParams.get('file');
    if (fileId) {
      const file = queryById(db, 'it_plan_files', fileId);
      return file?.content instanceof Uint8Array ? fileResponse(file, false) : NextResponse.json({ error: 'File not found.' }, { status: 404 });
    }
    const today = dubaiToday();
    const years = [...new Set(planKpis(db).map(kpi => kpi.year))];
    const thisYear = Number(today.slice(0, 4));
    const asked = Number(req.nextUrl.searchParams.get('year'));
    const year = years.includes(asked) ? asked : years.includes(thisYear) ? thisYear : years.at(-1) || thisYear;
    const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
    const want = text(req.nextUrl.searchParams.get('month'));
    const month = isMonth(want) && months.includes(want) ? want : months.includes(today.slice(0, 7)) ? today.slice(0, 7) : months[year < thisYear ? 11 : 0];
    const closed = closedMonths(db);
    const all = years.length ? Object.fromEntries(Object.entries(planMonth(db, year, months, today)).map(([key, rows]) => [key, monthRows(rows, closed.get(key))])) : {};
    const shut = closed.get(month);
    const ids = new Set((all[month] || []).map(row => row.kpi.id));
    const records = planRecords(db).filter(record => ids.has(record.kpiId)) as (PlanRecord & { proofId: string })[];
    const proofs = new Set(records.map(record => record.proofId));
    return {
      today, year, years, month, manager: isManager(user), rows: all[month] || [], records,
      closed: shut ? { ref: shut.ref, version: shut.version, status: shut.status, at: shut.at } : null,
      months: Object.entries(all).map(([key, rows]) => {
        const count = (status: string) => rows.filter(row => row.result.status === status).length;
        return { month: key, due: rows.length - count('Not due') - count('Nothing due'), ready: count('On target') + count('Below target'), missing: count('Missing'), open: count('Open'), score: planScore(rows) };
      }),
      files: sqlRows(db, 'SELECT id, recordId, name, size, uploadedBy, uploadedAt FROM it_plan_files ORDER BY uploadedAt').filter(file => proofs.has(text(file.recordId))),
      licences: queryAll(db, 'it_licences').map(row => ({ name: text(row.name), due: day(row.renewalDate), supplier: text(row.vendor) })).filter(row => row.name),
      systems: [...new Set([...queryAll(db, 'it_backup_records').map(row => text(row.system)), ...records.filter(record => record.kind === 'backup').map(record => text(record.data.system))])].filter(Boolean).sort(),
    };
  });
}

/* ── Changing ──────────────────────────────────────────────────────────── */

const MAIL = /\.(eml|msg)$/i;
/** PDF and pictures as everywhere else; a saved email as well. */
function saveProof(cmd: ProjectCommand, value: unknown, recordId: string): number {
  let list: Row[] = [];
  try { const parsed = JSON.parse(text(value) || '[]'); if (Array.isArray(parsed)) list = parsed.filter(item => item && typeof item === 'object'); } catch { refuse('The files could not be read. Choose them again.'); }
  if (list.length > 10) refuse('Attach up to 10 files at a time.');
  const mails = list.filter(item => MAIL.test(text(item.name))).map(item => {
    const name = clean(item.name, 240).replace(/[\r\n]/g, '');
    const bytes = Buffer.from(text(item.data).split(',')[1] || '', 'base64');
    if (!bytes.length || bytes.length > 10 * 1024 * 1024) refuse('Each file must be up to 10 MB.', 413);
    const real = /\.msg$/i.test(name) ? bytes.subarray(0, 4).toString('hex') === 'd0cf11e0' : /^(from|to|subject|date|received|return-path|message-id|mime-version|delivered-to|x-[\w-]+)\s*:/im.test(bytes.subarray(0, 4096).toString('latin1'));
    return real ? { name, bytes: new Uint8Array(bytes) } : refuse(`${name} is not a real saved email.`, 415);
  });
  const all = [...mails, ...checkedFiles(JSON.stringify(list.filter(item => !MAIL.test(text(item.name)))))];
  for (const { name, bytes } of all) cmd.db.run('INSERT INTO it_plan_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)', [randomUUID(), recordId, name, bytes.length, cmd.actorName, cmd.now, bytes]);
  return all.length;
}

const done = (target: string, details: string, body: Row = {}): CommandResult => ({ target, details, stamps: ['it_plan_records', 'it_audit_log'], body: { id: target, ...body } });
const kpiOf = (cmd: ProjectCommand) => planKpis(cmd.db).find(kpi => kpi.id === clean(cmd.body.kpiId, 60)) || refuse('This KPI is not in the plan any more. Refresh the page.', 404);
const mustManage = (cmd: ProjectCommand) => { if (!isManager(cmd.user)) refuse('Only the IT manager can change the plan.', 403); };
const monthOf = (cmd: ProjectCommand, kpi: PlanKpi) => { const month = clean(cmd.body.month, 7); return isMonth(month) && Number(month.slice(0, 4)) === kpi.year ? month : refuse('Choose a month of this plan.'); };

/** The answers of a kind's form, checked one by one. */
function answers(cmd: ProjectCommand, kpi: PlanKpi, today: string): Row {
  const given = (cmd.body.values && typeof cmd.body.values === 'object' ? cmd.body.values : {}) as Row;
  const out: Row = {};
  for (const field of formOf(kpi.kind)) {
    if (field.kind === 'file') continue;
    const value = clean(given[field.name], 4000);
    if (!value) { if (field.required) refuse(`Fill in "${field.label}".`); continue; }
    if (field.kind === 'date') {
      const at = dateField(value, `date for "${field.label}"`);
      if (field.past && at > today) refuse(`"${field.label}" cannot be in the future.`);
      out[field.name] = at;
    } else if (field.kind === 'stamp') {
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) refuse(`Enter a valid time for "${field.label}".`);
      if (Date.parse(`${value}:00+04:00`) > Date.now() + 60000) refuse(`"${field.label}" cannot be in the future.`);
      out[field.name] = value;
    } else if (field.kind === 'time') out[field.name] = /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : refuse(`Enter a valid time for "${field.label}".`);
    else if (field.kind === 'number') { const n = Number(value); out[field.name] = Number.isFinite(n) && n >= 0 && n <= 1e9 ? n : refuse(`Enter a valid number for "${field.label}".`); }
    else if (field.kind === 'select') out[field.name] = field.options?.includes(value) ? value : refuse(`Choose "${field.label}" from the list.`);
    else if (field.kind === 'checks') {
      const marks = parseData(value);
      out[field.name] = Object.fromEntries((field.options || []).map(item => [item, ['OK', 'Problem', 'Not used'].includes(text(marks[item])) ? marks[item] : '']));
    } else out[field.name] = value;
  }
  return out;
}

/** Hands out the next numbers of a KPI's entries. Cancelled entries keep theirs, so it never comes back for other work. */
export function refsOf(db: SqlJsDatabase, kpi: PlanKpi) {
  const head = `E${String(kpi.no).padStart(2, '0')}-`;
  let next = Math.max(0, ...sqlRows(db, 'SELECT kpiId, ref FROM it_plan_records').filter(row => row.kpiId === kpi.id).map(row => Number(text(row.ref).slice(head.length)) || 0));
  return () => head + String(++next).padStart(3, '0');
}

function saveRecord(cmd: ProjectCommand, today: string): CommandResult {
  const kpi = kpiOf(cmd);
  const kind = KINDS[kpi.kind];
  if (!formOf(kpi.kind).length) refuse(`This result comes from ${kind.register}. Change it there.`);
  const month = monthOf(cmd, kpi);
  const period = periodFor(month, kpi.frequency);
  const all = planRecords(cmd.db).filter(record => record.kpiId === kpi.id && !record.kind.startsWith('_')) as (PlanRecord & { proofId: string })[];
  const id = clean(cmd.body.id, 60);
  const old = id ? all.find(record => record.id === id) || refuse('This entry was cancelled or removed. Refresh the page.', 404) : null;
  const others = all.filter(record => record !== old);
  const data = answers(cmd, kpi, today);
  // An entry that Zabbix or an email made stays tied to it, so it is not added a second time.
  for (const key of ['auto', 'mails']) if (old?.data[key]) data[key] = old.data[key];
  const files = typeof cmd.body.files === 'string' && cmd.body.files ? cmd.body.files : '[]';
  const proven = text(data.proofRef) || text(files).length > 4 || !!old?.files;
  let fixed = '';
  let days = [text(data.date)];

  if (kind.mode === 'hours') {
    if (data.entry === OUTAGE) {
      if (!data.what) refuse(`Fill in "${kind.fields[1].label}".`);
      if (!data.from) refuse('Enter when it stopped.');
      if (Number(text(data.from).slice(0, 4)) !== kpi.year) refuse(`This plan is for ${kpi.year}.`);
      if (data.to && text(data.to) <= text(data.from)) refuse('It must work again after it stopped.');
      if (data.to && !data.cause) refuse('Enter the cause.');
    } else {
      if (today < period.to) refuse('The monitoring report is for the whole period. Add it when the period ends.');
      if (!proven) refuse('Attach the monitoring report, or write its reference.');
      if (others.some(record => record.data.entry === MONTH_REPORT && record.period === period.key)) refuse('This period already has a monitoring report. Change that one.', 409);
      fixed = period.key;
    }
  }
  if (kind.mode === 'count') fixed = period.key;
  if (kind.mode === 'count' && today < period.to) refuse('The alert log is for the whole period. Add it when the period ends.');
  if (kind.mode === 'daily') {
    if (others.some(record => record.data.date === data.date)) refuse('This day already has a check. Change that one.', 409);
    if (data.day === 'Working day') {
      const marks = (data.checks || {}) as Row;
      if (!data.time) refuse('Enter the time of the check.');
      if (Object.values(marks).length === 0 || Object.values(marks).some(mark => !mark)) refuse('Mark every item of the checklist.');
      if (Object.values(marks).includes('Problem') && !data.found) refuse('Write what was wrong.');
    } else delete data.checks;
  }
  if (kind.mode === 'backup') {
    if (data.result === 'Failed' && !data.found) refuse('Write why it failed and what was done.');
    const until = text(data.until);
    delete data.until;
    if (until) {
      if (old) refuse('Change one day at a time.');
      if (until < text(data.date)) refuse('The last day is before the first day.');
      days = daysOf(text(data.date), until);
      if (days.length > 31) refuse('Add up to 31 days at a time.');
    }
    const taken = days.find(at => others.some(record => record.data.date === at && caseKey(text(record.data.system), '') === caseKey(text(data.system), '')));
    if (taken) refuse(`${data.system} already has a result for ${taken}. Change that one.`, 409);
  }
  if (kind.mode === 'verify') {
    const runs = planRecords(cmd.db).filter(record => record.kind === 'backup' && planKpis(cmd.db, kpi.year).some(item => item.id === record.kpiId));
    const refs = [...new Set(text(data.runs).split(',').map(ref => ref.trim().split(' ')[0]).filter(Boolean))];
    const checked = new Set(others.flatMap(record => text(record.data.runs).split(',').map(ref => ref.trim())));
    for (const ref of refs) {
      const run = runs.find(record => record.ref === ref) || refuse(`${ref} is not a backup result.`);
      if (checked.has(ref)) refuse(`${ref} is already checked.`, 409);
      if (text(run.data.date) > text(data.date)) refuse(`${ref} ran after the day of this check.`);
    }
    if (data.result === 'Problem' && !data.found) refuse('Write what was done about the problem.');
    data.runs = refs.join(', ');
  }
  if (kind.ratio) {
    const [part, whole] = kind.ratio(data);
    if (whole <= 0) refuse('The total must be more than zero.');
    if (part > whole) refuse('The part cannot be larger than the total.');
  }
  if (kpi.kind === 'solutions' && Number(data.good) > Number(data.all)) refuse('More tests passed than were made.');
  if (data.done && data.asked && text(data.done) < text(data.asked)) refuse('It cannot be finished before it was asked for.');
  if (kpi.kind === 'licences' && data.done && !data.until) refuse('Enter the new expiry date.');
  if (data.until && data.due && text(data.until) <= text(data.due)) refuse('The new expiry date must be later than the old one.');
  const at = text(data[kind.date || 'date']);
  if (!fixed && at && Number(at.slice(0, 4)) !== kpi.year) refuse(`This plan is for ${kpi.year}. Choose a date in that year.`);

  if (old) {
    cmd.db.run('UPDATE it_plan_records SET data = ? WHERE id = ?', [JSON.stringify(data.auto ? { ...data, edited: true } : data), old.id]);
    const added = saveProof(cmd, files, old.proofId);
    const changed = [...new Set([...Object.keys(data), ...Object.keys(old.data)])].filter(key => key !== 'edited' && JSON.stringify(data[key] ?? '') !== JSON.stringify(old.data[key] ?? ''));
    if (!changed.length && !added) refuse('Nothing was changed.');
    return done(old.id, `${old.ref} changed: ${changed.map(key => `${key} ${text(typeof old.data[key] === 'object' ? 'list' : old.data[key]) || 'empty'} → ${text(typeof data[key] === 'object' ? 'list' : data[key]) || 'empty'}`).join('; ') || 'proof added'}${added ? ` · ${added} new files` : ''}`, { message: `${old.ref} saved` });
  }
  const newRef = refsOf(cmd.db, kpi);
  const first = randomUUID();
  const refs = days.map((date, i) => {
    const ref = newRef();
    cmd.db.run('INSERT INTO it_plan_records (id, ref, kpiId, kind, period, data, proofId, createdBy, createdAt) VALUES (?,?,?,?,?,?,?,?,?)',
      [i ? randomUUID() : first, ref, kpi.id, kpi.kind, fixed, JSON.stringify(date ? { ...data, date } : data), first, cmd.actorName, cmd.now]);
    return ref;
  });
  const count = saveProof(cmd, files, first);
  const name = refs.length > 1 ? `${refs[0]} to ${refs.at(-1)}` : refs[0];
  return done(first, `${name} added to KPI ${kpi.no}${count ? ` with ${count} files` : ''}`, { ref: refs[0], message: `${name} saved${proven || kind.self ? '' : '. It does not count until you add a proof'}` });
}

function addNote(cmd: ProjectCommand, kind: string, data: Row, words: string): CommandResult {
  const kpi = kpiOf(cmd);
  const period = periodFor(monthOf(cmd, kpi), kpi.frequency);
  const id = randomUUID();
  // The newest note is the one that shows; the older ones stay in the table.
  cmd.db.run('INSERT INTO it_plan_records (id, kpiId, kind, period, data, createdBy, createdAt) VALUES (?,?,?,?,?,?,?)', [id, kpi.id, kind, period.key, JSON.stringify(data), cmd.actorName, cmd.now]);
  return done(id, `KPI ${kpi.no}, ${period.key}: ${words}`);
}

const share = (value: unknown, label: string) => { const n = Number(value); return Number.isFinite(n) && n >= 0 && n <= 1 && text(value) !== '' ? n : refuse(`${label} must be between 0% and 100%.`); };

function importPlan(cmd: ProjectCommand): CommandResult {
  mustManage(cmd);
  const year = Number(cmd.body.year);
  const lines = Array.isArray(cmd.body.lines) ? cmd.body.lines as Row[] : [];
  if (!Number.isInteger(year) || year < 2020 || year > 2100) refuse('Choose the year of the plan.');
  if (!lines.length || lines.length > 200) refuse('Choose the plan workbook.');
  const nos = new Set<number>();
  const kpis = lines.map(line => {
    const no = Number(line?.no);
    if (!Number.isInteger(no) || no < 1 || nos.has(no)) refuse('Every line needs its own number.');
    nos.add(no);
    const lower = line.lower === true;
    const kind = text(line.kind);
    if (!Object.hasOwn(KINDS, kind)) refuse(`Number ${no}: choose what kind of work it is.`);
    if (!FREQUENCIES.includes(line.frequency as Frequency)) refuse(`Number ${no}: choose how often it is measured.`);
    const target = Number(line.target);
    if (!Number.isFinite(target) || target < 0 || (KINDS[kind].mode !== 'count' && target > 1)) refuse(`Number ${no}: the target is not valid.`);
    const words = Object.fromEntries(['name', 'nameAr', 'process', 'processAr', 'kpi', 'kpiAr', 'formula', 'formulaAr', 'evidence', 'evidenceAr', 'owner'].map(key => [key, clean(line[key], 1500)]));
    if (!words.name || !words.kpi || !words.process) refuse(`Number ${no}: the name, the main process or the KPI is empty.`);
    return { no, data: { ...words, lower, target, kind, frequency: line.frequency } as Row };
  });
  const stored = sqlRows(cmd.db, `SELECT id, no, data FROM it_plan_kpis WHERE year = ${year}`);
  const records = planRecords(cmd.db);
  let updated = 0;
  for (const { no, data } of kpis) {
    const old = stored.find(row => Number(row.no) === no);
    if (old) {
      updated++;
      const was = parseData(old.data);
      if (was.kind !== data.kind && records.some(record => record.kpiId === old.id && !record.kind.startsWith('_'))) refuse(`Number ${no} already has entries as "${KINDS[text(was.kind)]?.label}". Keep that kind of work.`, 409);
    }
    putRow(cmd.db, 'it_plan_kpis', { id: old?.id || `PLAN-${year}-${String(no).padStart(2, '0')}`, year, no, data: JSON.stringify(data), updatedAt: cmd.now });
  }
  // A line that left the plan is hidden with its entries, never deleted.
  const gone = stored.filter(row => !nos.has(Number(row.no)) && !parseData(row.data).retired);
  for (const row of gone) cmd.db.run('UPDATE it_plan_kpis SET data = ? WHERE id = ?', [JSON.stringify({ ...parseData(row.data), retired: true }), text(row.id)]);
  return done(`PLAN-${year}`, `Plan ${year} imported: ${kpis.length} KPIs, ${updated} updated, ${gone.length} hidden`, { message: `Plan ${year}: ${kpis.length} KPIs saved` });
}

function changeKpi(cmd: ProjectCommand): CommandResult {
  mustManage(cmd);
  const kpi = kpiOf(cmd);
  const reason = clean(cmd.body.reason, 1000) || refuse('Enter the reason, for example who approved it.');
  const count = KINDS[kpi.kind].mode === 'count';
  const target = count ? Number(cmd.body.target) : share(cmd.body.target, 'The target');
  if (count && (!Number.isInteger(target) || target < 0 || text(cmd.body.target) === '')) refuse('The target must be a whole number.');
  if (target === kpi.target) refuse('Nothing was changed.');
  cmd.db.run('UPDATE it_plan_kpis SET data = ?, updatedAt = ? WHERE id = ?', [JSON.stringify({ ...parseData(queryById(cmd.db, 'it_plan_kpis', kpi.id)?.data), target }), cmd.now, kpi.id]);
  return done(kpi.id, `KPI ${kpi.no} ${kpi.year}: target ${kpi.target} → ${target} · ${reason}`);
}

function cancelRecord(cmd: ProjectCommand): CommandResult {
  const reason = clean(cmd.body.reason, 1000) || refuse('Enter the reason.');
  const record = planRecords(cmd.db).find(item => item.id === clean(cmd.body.id, 60) && !item.kind.startsWith('_')) || refuse('This entry was already cancelled.', 404);
  if (record.kind === 'backup') {
    const check = planRecords(cmd.db).find(item => item.kind === 'verify' && text(item.data.runs).split(', ').includes(record.ref));
    if (check) refuse(`${check.ref} says this backup was checked. Cancel that check first.`, 409);
  }
  cmd.db.run('UPDATE it_plan_records SET voidedAt = ?, voidReason = ? WHERE id = ?', [cmd.now, `${cmd.actorName}: ${reason}`, record.id]);
  return done(record.id, `${record.ref} cancelled: ${reason}`, { message: `${record.ref} cancelled` });
}

/** One change to the plan: one transaction, one audit line and one line in the IT history. */
export async function planCommand(req: NextRequest) {
  return projectCommand(req, MODULE, cmd => {
    if (!isItStaff(cmd.user)) refuse('IT access required.', 403);
    const today = dubaiToday();
    const run = (): CommandResult => {
      switch (cmd.action) {
        case 'import': return importPlan(cmd);
        case 'save': return saveRecord(cmd, today);
        case 'cancel': return cancelRecord(cmd);
        case 'change': return changeKpi(cmd);
        case 'reason': return addNote(cmd, REASON, { reason: clean(cmd.body.reason, 2000) || refuse('Enter the reason.'), action: clean(cmd.body.fix, 2000) || refuse('Enter what will be done.'), due: dateField(cmd.body.due, 'date it will be done', true), who: clean(cmd.body.who, 180) || refuse('Enter who will do it.') }, 'reason and corrective action written');
        case 'nothing': {
          const kpi = kpiOf(cmd);
          const rows = planMonth(cmd.db, kpi.year, [monthOf(cmd, kpi)], today);
          const now = Object.values(rows)[0].find(row => row.kpi.id === kpi.id)!.result;
          if (now.cases.length) refuse('This period already has work recorded.', 409);
          if (!now.ended) refuse('Say this after the period ends.');
          if (['daily', 'backup', 'hours', 'count'].includes(KINDS[kpi.kind].mode)) refuse('This work happens in every period, so it needs its entries.');
          return addNote(cmd, NOTHING, { reason: clean(cmd.body.reason, 1000) || refuse('Enter the reason.') }, 'nothing was due');
        }
        default: return refuse('Unknown action.');
      }
    };
    // A month in a sent or approved report stays as it was. Anything that would change its result is refused.
    const closed = ['save', 'cancel', 'reason', 'nothing'].includes(cmd.action) ? closedMonths(cmd.db) : new Map<string, Closed>();
    const look = () => {
      const byYear = Map.groupBy(closed.keys(), month => month.slice(0, 4));
      return Object.fromEntries([...byYear].flatMap(([year, months]) => Object.entries(planMonth(cmd.db, Number(year), months, today)).map(([month, rows]) => [month, JSON.stringify(rows.filter(row => row.result.status !== 'Not due').map(row => row.result))])));
    };
    const before = look();
    const result = run();
    const after = closed.size ? look() : before;
    const touched = Object.keys(before).find(month => before[month] !== after[month]);
    if (touched) { const { ref, status } = closed.get(touched)!; refuse(`${ref} is ${status === 'Approved' ? 'approved' : 'waiting for approval'}, so ${touched} is locked. The IT manager can ${status === 'Approved' ? 'open a correction' : 'take the report back'} in Word reports.`, 409); }
    putRow(cmd.db, 'it_audit_log', { id: `ITAUD-${randomUUID()}`, action: `Plan ${cmd.action}`, entity: 'it_plan', entityId: result.target, user: cmd.actorName, date: cmd.now.slice(0, 16).replace('T', ' '), details: result.details.slice(0, 500) });
    return result;
  });
}
