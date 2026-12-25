/*
 * IT operational plan: the kinds of work, the form each kind asks for, and how
 * its result is counted. The plan itself (names, targets) is imported
 * from Excel into the database and is never written here.
 *
 * Counting rules:
 * - a figure always comes from single pieces of work, never from a typed total;
 * - typed work without a file or a written reference stays in the total but is not counted as done;
 * - nothing recorded means "Missing", never a good result.
 */

export type Rec = Record<string, unknown>;
const text = (value: unknown) => value === null || value === undefined ? '' : String(value).trim();
const num = (value: unknown) => { const n = Number(text(value)); return Number.isFinite(n) ? n : 0; };

/* ── Periods ───────────────────────────────────────────────────────────── */

export const FREQUENCIES = ['Monthly', 'Quarterly', 'Semi-annual', 'Annual', 'On delivery'] as const;
export type Frequency = typeof FREQUENCIES[number];
const SPAN: Record<Frequency, number> = { Monthly: 1, Quarterly: 3, 'Semi-annual': 6, Annual: 12, 'On delivery': 1 };
export interface Period { key: string; from: string; to: string; /** The month shown is the one this result is due in. */ dueNow: boolean }

const lastDay = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const pad = (n: number) => String(n).padStart(2, '0');
export const isMonth = (value: unknown) => /^\d{4}-(0[1-9]|1[0-2])$/.test(text(value));

/** The measuring period that holds a month ("2027-02"). */
export function periodFor(month: string, frequency: Frequency): Period {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const span = SPAN[frequency];
  const part = Math.ceil(m / span);
  const end = part * span;
  const key = span === 1 ? month : span === 12 ? String(year) : `${year}-${span === 3 ? 'Q' : 'H'}${part}`;
  return { key, from: `${year}-${pad(end - span + 1)}-01`, to: `${year}-${pad(end)}-${pad(lastDay(year, end))}`, dueNow: m === end };
}
export const DAY = 86400000;
export const daysOf = (from: string, to: string) => {
  const out: string[] = [];
  for (let at = Date.parse(from); at <= Date.parse(to); at += DAY) out.push(new Date(at).toISOString().slice(0, 10));
  return out;
};
/** Monday to Friday. A public holiday is recorded on the daily check itself. */
export const isWorkday = (day: string) => ![0, 6].includes(new Date(day).getUTCDay());

/* ── Kinds of work ─────────────────────────────────────────────────────── */

export interface Fld {
  name: string; label: string;
  kind?: 'text' | 'number' | 'date' | 'stamp' | 'time' | 'textarea' | 'select' | 'many' | 'checks' | 'file';
  options?: string[]; required?: boolean;
  /** Dates of finished work cannot be in the future. */
  past?: boolean;
}
export interface Case { ref: string; title: string; /** When it was asked for, if the register says so. */ from?: string; due: string; done: string; ok: boolean; state: string; source: 'ERP' | 'Typed'; recordId?: string; proof: string }
export interface PlanRecord { id: string; ref: string; kpiId: string; kind: string; period: string; data: Rec; by: string; at: string; files: number }

type Mode = 'cases' | 'hours' | 'ratio' | 'count' | 'daily' | 'backup' | 'verify';
export interface Kind {
  label: string; mode: Mode;
  /** The ERP register that fills it, with its page. */
  register?: string; href?: string;
  /** The button that opens its form. */
  button: string;
  fields: Fld[];
  proof: string; counts: string;
  /** The record is its own proof (a dated checklist with a name). */
  self?: boolean;
  /** The field that says which period a piece of work belongs to. */
  date?: string;
  title?: (d: Rec) => string;
  due?: string; done?: string;
  /** More that must be true before finished work counts. */
  good?: (d: Rec) => boolean;
  ratio?: (d: Rec) => [number, number];
}

const T = (name: string, label: string, required = true): Fld => ({ name, label, required });
const D = (name: string, label: string, required = true, past = false): Fld => ({ name, label, kind: 'date', required, past });
const N = (name: string, label: string): Fld => ({ name, label, kind: 'number', required: true });
const S = (name: string, label: string, options: string[], required = true): Fld => ({ name, label, kind: 'select', options, required });
const YES = ['Yes', 'No'];

/** What the person on duty looks at every morning. */
export const DAILY_ITEMS = ['Internet and Wi-Fi', 'Servers', 'ERP system', 'Backup message', 'Cameras', 'Attendance devices', 'Printers', 'Phones', 'Points of sale', 'Backup power'];

export const OUTAGE = 'Outage';
export const MONTH_REPORT = 'Monitoring report';
const outage = (label: string, button: string, what: Fld, extra: Fld[], proof: string): Kind => ({
  label, mode: 'hours', button,
  fields: [
    S('entry', 'What are you adding?', [OUTAGE, MONTH_REPORT]), { ...what, required: false },
    { name: 'from', label: 'Stopped at', kind: 'stamp', past: true }, { name: 'to', label: 'Working again at', kind: 'stamp', past: true },
    T('cause', 'Cause', false), ...extra,
    { name: 'systems', label: 'Monitoring report: how many were watched', kind: 'number' }, { name: 'hours', label: 'Monitoring report: hours each one had to work (empty = the whole period)', kind: 'number' },
  ],
  proof, counts: 'Hours required minus hours of outage. The result shows once the monitoring report is added.',
  title: d => [text(d.what), text(d.cause)].filter(Boolean).join(' · ') || text(d.entry),
});

export const KINDS: Record<string, Kind> = {
  tickets: { label: 'Faults', mode: 'cases', register: 'IT tickets', href: '/it/tickets', button: '', fields: [], proof: 'The ticket with its times', counts: 'Faults fixed by their due time. A fault still open after its due time counts as late.' },
  requests: { label: 'Service requests', mode: 'cases', register: 'IT requests', href: '/it/requests', button: '', fields: [], proof: 'The request, its approvals and its ticket', counts: 'Requests finished by their due date' },
  starters: { label: 'New employees', mode: 'cases', register: 'IT requests', href: '/it/requests', button: '', fields: [], proof: 'The request with every checklist step done', counts: 'New starters whose whole checklist was done by the due date' },
  folders: { label: 'Folder access', mode: 'cases', register: 'IT requests', href: '/it/requests', button: '', fields: [], proof: 'The request and its approvals', counts: 'Folder and access requests finished by their due date' },
  projects: { label: 'Digital projects', mode: 'cases', register: 'IT projects', href: '/it/projects', button: '', fields: [], proof: 'The project record', counts: 'Projects due in the period that are completed' },
  incidents: {
    label: 'Critical security incidents', mode: 'count', register: 'Security incidents', href: '/it/security', button: 'Add alert log',
    fields: [D('date', 'Log checked on', true, true), N('alerts', 'Alerts looked at'), { name: 'summary', label: 'What was found', kind: 'textarea', required: true }],
    proof: 'The alert log of the period, also when nothing happened', counts: 'Critical incidents. Zero counts only after the alert log is added.', title: d => `${num(d.alerts)} alerts looked at`,
  },
  licences: {
    label: 'Licence renewals', mode: 'cases', register: 'Licence register', href: '/it/assets?tab=licences', button: 'Add renewal',
    fields: [T('what', 'Licence or subscription'), T('supplier', 'Supplier', false), D('due', 'Expired or expires on'), D('done', 'Renewed on', false, true), D('until', 'New expiry date', false)],
    proof: 'Renewal invoice or order, and the new expiry date', counts: 'Licences renewed on or before the day they expire', date: 'due', due: 'due', done: 'done', title: d => text(d.what), good: d => !!text(d.until),
  },
  daily: {
    label: 'Daily check', mode: 'daily', button: 'Add daily check', self: true, date: 'date',
    fields: [D('date', 'Day', true, true), S('day', 'Type of day', ['Working day', 'Public holiday']), { name: 'time', label: 'Time of the check', kind: 'time' }, { name: 'checks', label: 'Checks', kind: 'checks', options: DAILY_ITEMS }, { name: 'found', label: 'What was wrong, and the ticket number', kind: 'textarea' }],
    proof: 'The finished checklist with the time and the name', counts: 'Working days with a finished checklist. A day without one counts as not done.', title: d => text(d.day) === 'Public holiday' ? 'Public holiday' : text(d.found) || 'All items working',
  },
  network: outage('Network uptime', 'Add outage or report', T('what', 'Place affected'), [T('provider', 'Provider ticket number', false)], 'The monitoring report, and the provider message for each outage'),
  servers: outage('Server uptime', 'Add outage or report', T('what', 'Server'), [S('planned', 'Was it planned?', YES, false), T('change', 'Change number if it was planned', false)], 'The monitoring report, and the change approval when it was planned'),
  website: outage('Website uptime', 'Add outage or report', T('what', 'Page or service affected'), [T('update', 'Website update made', false)], 'The website monitoring report'),
  field: outage('Field systems uptime', 'Add outage or report', T('what', 'System'), [T('confirmed', 'Who in the field confirmed it works again', false)], 'The monitoring report, and the field team confirming the return'),
  maintenance: {
    label: 'Maintenance', mode: 'cases', button: 'Add maintenance', date: 'due', due: 'due', done: 'done', title: d => text(d.what),
    fields: [T('what', 'Maintenance task'), T('order', 'Work order number', false), T('where', 'Place or device'), D('due', 'Planned for'), D('done', 'Done on', false, true), T('who', 'Done by', false), { name: 'found', label: 'What was found and fixed', kind: 'textarea' }],
    proof: 'The work order or the service report', counts: 'Tasks done on or before the planned day',
  },
  backup: {
    label: 'Backup runs', mode: 'backup', button: 'Add backup result', date: 'date', title: d => text(d.system),
    fields: [T('system', 'System'), D('date', 'Day', true, true), { name: 'until', label: 'Same result each day until (optional)', kind: 'date', past: true }, { name: 'start', label: 'Started at', kind: 'time' }, { name: 'end', label: 'Ended at', kind: 'time' }, S('result', 'Result', ['Success', 'Failed']), { name: 'found', label: 'If it failed: why, and what was done', kind: 'textarea' }],
    proof: 'The backup email or the report of the backup program', counts: 'Backups that succeeded. A day with no entry counts as not done.', good: d => d.result === 'Success',
  },
  verify: {
    label: 'Backup checks', mode: 'verify', button: 'Check backups', date: 'date', title: d => text(d.how),
    fields: [{ name: 'runs', label: 'Backups checked', kind: 'many', required: true }, D('date', 'Checked on', true, true), S('how', 'How it was checked', ['Opened a file from the copy', 'Compared the size and number of files', 'Restored it to a test place']), S('result', 'What was found', ['Good', 'Problem']), { name: 'found', label: 'If there was a problem: what was done', kind: 'textarea' }],
    proof: 'The check with the name of the checker and the date', counts: 'Backup runs that somebody checked and recorded', self: true,
  },
  restore: {
    label: 'Data recovery', mode: 'cases', button: 'Add recovery', date: 'asked', done: 'done', title: d => text(d.what), good: d => d.confirmed === 'Yes',
    fields: [T('what', 'File or data asked for'), T('person', 'Asked by'), D('asked', 'Asked on', true, true), D('done', 'Recovered on', false, true), S('confirmed', 'Did the person confirm it is complete?', YES, false)],
    proof: 'The request, and the person confirming the file is complete', counts: 'Recoveries the person confirmed',
  },
  count: {
    label: 'Asset count', mode: 'ratio', button: 'Add asset count', date: 'date', title: d => text(d.what), ratio: d => [num(d.good), num(d.all)],
    fields: [T('what', 'Place counted'), D('date', 'Counted on', true, true), N('all', 'Assets counted'), N('good', 'Assets that match the register'), { name: 'found', label: 'Assets that do not match, and what was done', kind: 'textarea' }],
    proof: 'The count sheet', counts: 'Assets that match the register, from all assets counted',
  },
  purchases: {
    label: 'IT purchases', mode: 'cases', button: 'Add purchase request', date: 'due', due: 'due', done: 'done', title: d => text(d.what),
    fields: [T('what', 'Item'), T('order', 'Purchase request number'), D('asked', 'Sent to IT on', true, true), D('due', 'IT answer due on'), D('done', 'IT part finished on', false, true)],
    proof: 'The technical specification or the receiving note', counts: 'Requests where the IT part was finished by its due date',
  },
  survey: {
    label: 'User satisfaction', mode: 'ratio', button: 'Add survey', date: 'date', title: d => text(d.what), ratio: d => [num(d.good), num(d.answers) * num(d.top)],
    fields: [T('what', 'Survey'), D('date', 'Closed on', true, true), N('answers', 'Complete answers'), N('top', 'Highest score one answer can give'), N('good', 'All scores added together')],
    proof: 'The file of answers without names, and the questions', counts: 'Scores given, from the highest possible score. Only complete answers count.',
  },
  solutions: {
    label: 'Solution tests', mode: 'cases', button: 'Add solution test', date: 'date', done: 'date', title: d => text(d.what), good: d => d.decision === 'Accepted',
    fields: [T('what', 'Solution'), D('date', 'Tested on', true, true), N('all', 'Test cases'), N('good', 'Test cases passed'), S('decision', 'Decision', ['Accepted', 'Not accepted']), T('person', 'Decided by (the unit that uses it)')],
    proof: 'The acceptance test report', counts: 'Solutions the user unit accepted after the test',
  },
  adoption: {
    label: 'Use of AI services', mode: 'ratio', button: 'Add usage', date: 'date', title: d => text(d.what), ratio: d => [num(d.good), num(d.all)],
    fields: [T('what', 'Service'), D('date', 'Counted on', true, true), N('all', 'People who should use it'), N('good', 'People who used it (each person once)')],
    proof: 'The usage report of the service, and the list of people who should use it', counts: 'Each person counts once',
  },
  coordination: {
    label: 'Coordination', mode: 'cases', button: 'Add follow-up', date: 'due', due: 'due', done: 'done', title: d => [text(d.party), text(d.what)].filter(Boolean).join(' · '),
    fields: [T('party', 'Entity or supplier'), T('what', 'Subject'), T('order', 'Letter or ticket number', false), D('due', 'Follow-up due on'), D('done', 'Followed up on', false, true), { name: 'found', label: 'Answer received', kind: 'textarea' }],
    proof: 'The message sent, and the answer or the reminder', counts: 'Follow-ups made on or before their due day',
  },
  needs: {
    label: 'Yearly needs', mode: 'cases', button: 'Add unit needs', date: 'asked', done: 'done', title: d => text(d.what),
    fields: [T('what', 'Unit'), D('asked', 'Asked on', true, true), D('done', 'Received on', false, true), { name: 'all', label: 'Number of needs', kind: 'number' }, { name: 'found', label: 'Most important needs', kind: 'textarea' }],
    proof: 'The needs form of the unit', counts: 'Units whose needs were received',
  },
  general: {
    label: 'Other work', mode: 'cases', button: 'Add work', date: 'due', due: 'due', done: 'done', title: d => text(d.what),
    fields: [T('what', 'Work'), D('due', 'Due on'), D('done', 'Done on', false, true), { name: 'found', label: 'Details', kind: 'textarea' }],
    proof: 'A report, message or reference', counts: 'Work done on or before its due day',
  },
};

const PROOF_FIELDS: Fld[] = [
  { name: 'proofRef', label: 'Proof: email subject, report or reference number', kind: 'text' },
  { name: 'files', label: 'Proof: PDF, saved email or photo (photos are optional)', kind: 'file' },
];
/** Every question of a kind's form, the proof included. */
export const formOf = (kind: string): Fld[] => KINDS[kind]?.fields.length ? [...KINDS[kind].fields, ...PROOF_FIELDS] : [];

/* The words of a KPI say what kind of work it is. The importer shows the guess and it can be changed. */
const GUESS: [string, RegExp][] = [
  ['licences', /licen[cs]e|subscription|تراخيص|ترخيص|اشتراك/i], ['verify', /backup.*verif|النسخ.*التحقق/i], ['backup', /backup|النسخ الاحتياطي/i],
  ['incidents', /security incident|الحوادث الأمنية/i], ['restore', /recover|restor|استرجاع/i], ['folders', /folder|المجلد/i], ['starters', /new.employee|starter|الموظفين الجدد/i],
  ['daily', /daily|اليومي/i], ['tickets', /fault|ticket|الأعطال/i], ['requests', /service request|طلبات الخدمات/i], ['purchases', /procurement|purchas|المشتريات/i], ['survey', /satisf|رضا/i],
  ['website', /website|الموقع الإلكتروني/i], ['servers', /server|الخوادم/i], ['network', /network|الشبكة/i], ['field', /availability|uptime|توافر/i], ['maintenance', /maintenance|الصيانة/i],
  ['adoption', /adoption|تبن/i], ['solutions', /solution|الحلول/i], ['count', /asset|الأصول/i], ['coordination', /coordinat|التنسيق/i], ['projects', /project|المشاريع/i], ['needs', /needs|احتياجات/i],
];
export const guessKind = (words: string) => GUESS.find(([, shape]) => shape.test(words))?.[0] || 'general';

/* ── Results ───────────────────────────────────────────────────────────── */

export interface PlanKpi {
  id: string; year: number; no: number; name: string; nameAr: string; process: string; processAr: string; kpi: string; kpiAr: string; formula: string; formulaAr: string;
  lower: boolean; target: number; frequency: Frequency; evidence: string; evidenceAr: string; owner: string; kind: string;
}
export type Status = 'On target' | 'Below target' | 'Missing' | 'Open' | 'Nothing due' | 'Not due';
export interface Result {
  status: Status; period: Period; ended: boolean; part: number; whole: number; /** null = not measured. */ actual: number | null;
  cases: Case[]; notes: string[]; reason?: Rec; nothing?: string;
}
export const REASON = '_reason';
export const NOTHING = '_nothing';

const hasProof = (record: PlanRecord, kind: Kind) => !!kind.self || record.files > 0 || !!text(record.data.proofRef);
const proofText = (record: PlanRecord, kind: Kind) => record.files ? `${record.files} ${record.files === 1 ? 'file' : 'files'}` : text(record.data.proofRef) || (kind.self ? 'Dated record' : '');
/** Dubai has no summer time: 4 hours ahead all year. */
const stampMs = (stamp: unknown) => Date.parse(`${text(stamp).slice(0, 16)}:00+04:00`);
const dayStart = (day: string) => Date.parse(`${day}T00:00:00+04:00`);
const NO_PROOF = 'No proof';

/** One piece of typed work, judged. */
function typedCase(record: PlanRecord, kind: Kind, today: string): Case {
  const d = record.data;
  const due = text(kind.due ? d[kind.due] : '');
  const done = text(kind.done ? d[kind.done] : kind.date ? d[kind.date] : '');
  const late = !!due && !!done && done > due;
  const good = !kind.good || kind.good(d);
  const proof = proofText(record, kind);
  const state = !done ? (due && due >= today ? 'Not due yet' : due ? 'Late, still open' : 'Still open') : late ? 'Done late' : !good ? text(d.decision || d.result) || 'Not confirmed' : !hasProof(record, kind) ? NO_PROOF : due ? 'Done on time' : 'Done';
  return { ref: record.ref, title: kind.title?.(d) || record.ref, due, done, ok: !!done && !late && good && hasProof(record, kind), state, source: 'Typed', recordId: record.id, proof };
}

/** Same licence, same expiry day: the typed renewal answers for the register's line. */
export const caseKey = (title: string, due: string) => `${title.toLowerCase().replace(/\s+/g, ' ').trim()}|${due}`;

export interface MeasureInput { kpi: PlanKpi; month: string; today: string; /** This KPI's records, notes included. */ records: PlanRecord[]; /** The ERP's own cases for this kind, any date. */ erp?: Case[]; /** Backup runs, for the KPI that checks them. */ runs?: PlanRecord[] }

export function measure({ kpi, month, today, records, erp = [], runs = [] }: MeasureInput): Result {
  const kind = KINDS[kpi.kind] || KINDS.general;
  const period = periodFor(month, kpi.frequency);
  const { from, to } = period;
  const ended = today > to;
  const within = (day: string) => day >= from && day <= to;
  const mine = records.filter(record => !record.kind.startsWith('_') && (record.period ? record.period === period.key : within(text(record.data[kind.date || 'date']))));
  const note = (name: string) => records.filter(record => record.kind === name && record.period === period.key).at(-1)?.data;
  const nothing = text(note(NOTHING)?.reason);
  const base = { period, ended, part: 0, whole: 0, actual: null as number | null, cases: [] as Case[], notes: [] as string[], reason: note(REASON), nothing };
  const finish = (part: number, whole: number, cases: Case[], more: Partial<Result> = {}): Result => {
    const actual = whole > 0 ? part / whole : null;
    const status: Status = actual === null ? 'Missing' : actual + 1e-9 >= kpi.target ? 'On target' : 'Below target';
    return { ...base, part, whole, actual, cases, status, ...more };
  };
  /** Nothing to measure yet: still open, not due this month, or really missing. */
  const empty = (cases: Case[] = [], notes: string[] = []): Result => ({ ...base, cases, notes, status: nothing ? 'Nothing due' : !period.dueNow || today < from ? 'Not due' : ended ? 'Missing' : 'Open' });
  const settle = (result: Result): Result => result.actual === null && result.status === 'Missing' ? empty(result.cases, result.notes) : !period.dueNow ? { ...result, status: 'Not due' } : result;

  if (today < from) return empty();

  if (kind.mode === 'count') {
    const found = erp.filter(item => within(item.due));
    const logs = mine.map(record => ({ ...typedCase(record, { ...kind, date: 'date' }, today) }));
    const cases = [...found, ...logs.map(item => ({ ...item, state: item.proof ? 'Alert log' : NO_PROOF }))];
    if (!found.length && !logs.some(item => item.ok)) return empty(cases, ['Add the alert log: zero incidents also needs proof.']);
    const actual = found.length;
    return settle({ ...base, cases, part: actual, whole: 0, actual, status: (kpi.lower ? actual <= kpi.target : actual >= kpi.target) ? 'On target' : 'Below target' });
  }

  if (kind.mode === 'hours') {
    const [start, end] = [dayStart(from), dayStart(to) + DAY];
    // An outage that runs over the end of a month counts in both, each with its own hours.
    const outages = records.filter(record => record.data.entry === OUTAGE && stampMs(record.data.from) < end && (stampMs(record.data.to) || Date.now()) > start);
    const reports = mine.filter(record => record.data.entry === MONTH_REPORT);
    const notes: string[] = [];
    const lost = outages.reduce((sum, { data }) => sum + Math.max(0, Math.min(end, stampMs(data.to) || Date.now()) - Math.max(start, stampMs(data.from))) / 3600000, 0);
    const cases = [
      ...outages.map((record): Case => { const hours = ((stampMs(record.data.to) || Date.now()) - stampMs(record.data.from)) / 3600000; return { ref: record.ref, title: kind.title!(record.data), due: text(record.data.from).replace('T', ' '), done: text(record.data.to).replace('T', ' '), ok: false, state: text(record.data.to) ? `Stopped ${hoursText(hours)}` : 'Still stopped', source: 'Typed', recordId: record.id, proof: proofText(record, kind) }; }),
      ...reports.map((record): Case => ({ ref: record.ref, title: MONTH_REPORT, due: '', done: to, ok: hasProof(record, kind), state: hasProof(record, kind) ? 'Report added' : NO_PROOF, source: 'Typed', recordId: record.id, proof: proofText(record, kind) })),
    ];
    const report = reports.filter(record => hasProof(record, kind)).at(-1);
    const unexplained = outages.filter(record => record.data.to && !text(record.data.cause)).length;
    if (unexplained) notes.push(`Outages without a cause: ${unexplained}. Write the cause of each one.`);
    if (!report) return empty(cases, [...notes, ended ? 'Add the monitoring report of the period to show the result.' : 'The result shows after the period ends and the monitoring report is added.']);
    const whole = Math.max(1, num(report.data.systems)) * (num(report.data.hours) || (end - start) / 3600000);
    return settle(finish(Math.max(0, whole - lost), whole, cases, { notes }));
  }

  if (kind.mode === 'ratio') {
    const cases = mine.map(record => { const item = typedCase(record, kind, today); const [part, whole] = kind.ratio!(record.data); return { ...item, state: item.ok ? `${part} of ${whole}` : NO_PROOF }; });
    const proven = mine.filter(record => hasProof(record, kind)).map(record => kind.ratio!(record.data));
    return settle(finish(proven.reduce((sum, [part]) => sum + part, 0), proven.reduce((sum, [, whole]) => sum + whole, 0), cases));
  }

  const past = (day: string) => day < today;
  const missingDay = (day: string): Case => ({ ref: '—', title: day, due: day, done: '', ok: false, state: 'No entry', source: 'Typed', proof: '' });

  if (kind.mode === 'daily') {
    if (!mine.length) return empty();
    const holidays = new Set(mine.filter(record => record.data.day === 'Public holiday').map(record => text(record.data.date)));
    const checks = mine.filter(record => record.data.day !== 'Public holiday');
    const have = new Set(checks.map(record => text(record.data.date)));
    const gaps = daysOf(from, to).filter(day => isWorkday(day) && past(day) && !holidays.has(day) && !have.has(day)).map(missingDay);
    const cases = [...checks.map(record => ({ ...typedCase(record, kind, today), state: 'Checked' })), ...gaps].sort((a, b) => (a.done || a.due).localeCompare(b.done || b.due));
    return settle(finish(checks.length, cases.length, cases, { notes: holidays.size ? [`Public holidays not counted: ${holidays.size}`] : [] }));
  }

  if (kind.mode === 'backup') {
    if (!mine.length) return empty();
    const have = new Set(mine.map(record => text(record.data.date)));
    const gaps = daysOf(from, to).filter(day => past(day) && !have.has(day)).map(missingDay);
    const cases = [...mine.map(record => { const item = typedCase(record, kind, today); return { ...item, state: item.ok ? 'Success' : record.data.result === 'Failed' ? 'Failed' : NO_PROOF }; }), ...gaps].sort((a, b) => (a.done || a.due).localeCompare(b.done || b.due));
    return settle(finish(cases.filter(item => item.ok).length, cases.length, cases));
  }

  if (kind.mode === 'verify') {
    const due = runs.filter(run => within(text(run.data.date)));
    const checked = new Map(records.filter(record => !record.kind.startsWith('_')).flatMap(record => text(record.data.runs).split(',').map(ref => [ref.trim(), record] as const)));
    const cases = due.map((run): Case => { const check = checked.get(run.ref); return { ref: run.ref, title: `${text(run.data.system)} · ${text(run.data.date)}`, due: text(run.data.date), done: text(check?.data.date), ok: !!check, state: check ? `Checked: ${text(check.data.result)}` : 'Not checked', source: 'Typed', recordId: check?.id, proof: check ? `${check.ref} · ${check.by}` : '' }; });
    return settle(finish(cases.filter(item => item.ok).length, cases.length, cases, due.length ? {} : { notes: ['Add the backup results first, then check them here.'] }));
  }

  const typed = mine.map(record => typedCase(record, kind, today));
  const answered = new Set(typed.map(item => caseKey(item.title, item.due)));
  const own = erp.filter(item => within(item.due) && !answered.has(caseKey(item.title, item.due)));
  const all = [...own, ...typed].sort((a, b) => a.due.localeCompare(b.due) || a.ref.localeCompare(b.ref));
  // Work that is not due yet waits, unless it is already finished.
  const counted = all.filter(item => item.state !== 'Not due yet');
  if (!counted.length) {
    // The register is complete by itself; a typed list needs somebody to say there was nothing.
    const quiet = kind.register || kpi.frequency === 'On delivery';
    const result = empty(all);
    return quiet && ['Missing', 'Open'].includes(result.status) ? { ...result, status: 'Nothing due' } : result;
  }
  return settle(finish(counted.filter(item => item.ok).length, counted.length, all));
}

/** One result for a longer report: the same KPI over several periods, counted from its single pieces of work. */
export function combine(list: { kpi: PlanKpi; result: Result }[]): { kpi: PlanKpi; result: Result } {
  const { kpi } = list.at(-1)!;
  const due = list.map(row => row.result).filter(result => result.status !== 'Not due');
  if (due.length < 2) return { kpi, result: due[0] || list.at(-1)!.result };
  const measured = due.filter(result => result.actual !== null);
  const count = KINDS[kpi.kind]?.mode === 'count';
  const add = (of: (result: Result) => number) => measured.reduce((sum, result) => sum + of(result), 0);
  const [part, whole] = [add(result => result.part), add(result => result.whole)];
  const actual = !measured.length ? null : count ? add(result => result.actual!) : whole > 0 ? part / whole : null;
  const status: Status = actual === null ? (due.find(result => ['Missing', 'Open'].includes(result.status)) || due[0]).status
    : count ? (measured.some(result => result.status === 'Below target') ? 'Below target' : 'On target') : actual + 1e-9 >= kpi.target ? 'On target' : 'Below target';
  return { kpi, result: { status, part, whole, actual, period: { ...due.at(-1)!.period, from: due[0].period.from }, ended: due.every(result => result.ended), cases: due.flatMap(result => result.cases), notes: [...new Set(due.flatMap(result => result.notes))], reason: due.findLast(result => result.reason)?.reason } };
}

export const hoursText = (hours: number) => `${Math.round(hours * 100) / 100} h`;

/** The mark of one KPI out of 100, as 0 to 1: how much of its own target was reached, never above 100. Counts are all or nothing. */
export function markOf({ kpi, result }: { kpi: PlanKpi; result: Result }): number | null {
  if (result.actual === null || !['On target', 'Below target'].includes(result.status)) return null;
  if (kpi.lower || KINDS[kpi.kind]?.mode === 'count') return result.status === 'On target' ? 1 : 0;
  return kpi.target ? Math.min(1, result.actual / kpi.target) : 1;
}
/** A mark as text. Rounded down, so a KPI below its target never reads 100. */
export const markText = (mark: number | null) => mark === null ? '—' : String(Math.floor(mark * 10000 + 1e-6) / 100);

/** The plan score: the average mark, every measured KPI counting the same. KPIs not measured are left out and shown as missing. */
export function planScore(list: { kpi: PlanKpi; result: Result }[]): number | null {
  const marks = list.map(markOf).filter(mark => mark !== null);
  return marks.length ? marks.reduce((sum, mark) => sum + mark, 0) / marks.length : null;
}
