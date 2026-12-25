import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { accountList, lineManager, sendAlerts, type Account, type Alert } from '@/lib/asset-server';
import { queryAll, queryById } from '@/lib/db';
import { budgetCodec } from '@/lib/finance-datasets';
import { APPROVER_TITLE, endedPeriods, periodName, PREPARER_TITLE, typeOf, type ReportCard, type ReportStatus } from '@/lib/it-plan-report';
import { buildReport, refRange, type Budget, type ReportFile } from '@/lib/it-plan-report-doc';
import { dayOf, hasSwot, slaOf, swotOf, swotWords, SWOT_FIELDS, type Sla } from '@/lib/it-plan-report-sla';
import { combine, planScore, type Status } from '@/lib/it-plan-rules';
import { closedMonths, monthRows, monthsOf, planKpis, planMonth, planRecords, reportRef, reportRows, type KeptRecord, type KeptRow } from '@/lib/it-plan-server';
import { isItStaff } from '@/lib/it-workflow';
import { dubaiToday, fileResponse, parseData, sqlRows } from '@/lib/marketing-server';
import { clean, isManager, projectCommand, projectRead, putRow, refuse, type CommandResult, type ProjectCommand, type Row } from '@/lib/project-records';

/*
 * The reports of the IT operational plan. A draft always shows the figures of
 * now. Sending it freezes a copy; approval stores the Word file. A correction
 * is a new version, and the approved one stays.
 */

const text = (value: unknown) => value === null || value === undefined ? '' : String(value).trim();
const same = (a: unknown, b: unknown) => !!text(a) && normalizeAccess(a) === normalizeAccess(b);
const MODULE = 'it-plan';
const DRAFTS = ['Draft', 'Returned'];
interface Kept { rows: KeptRow[]; budget: Budget | null; sources: string[]; proof?: { done: number; proven: number }; sla?: Sla }

function budgetOf(db: SqlJsDatabase, year: string): Budget | null {
  const rows = queryAll(db, 'finance_budgets').filter(row => !row.isDeleted && budgetCodec.owns?.(row)).map(budgetCodec.fromRow)
    .filter(row => ['IT', 'Information Technology'].includes(text(row.department)) && row.status === 'Active' && String(row.fiscalYear) === year);
  const sum = (key: 'totalAllocated' | 'usedAmount' | 'pendingAmount') => rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  return rows.length ? { allocated: sum('totalAllocated'), used: sum('usedAmount'), pending: sum('pendingAmount') } : null;
}

/** The figures of a period. A longer one takes the months already reported from their reports. */
function figures(db: SqlJsDatabase, period: string, today: string): Kept {
  const months = monthsOf(period);
  const live = planMonth(db, Number(period.slice(0, 4)), months, today);
  const byId = new Map(planRecords(db).map(record => [record.id, record as unknown as KeptRecord]));
  const keep = (row: { kpi: KeptRow['kpi']; result: KeptRow['result'] }, parts?: KeptRow['parts']): KeptRow => ({
    ...row, ...(parts ? { parts } : {}),
    records: [...new Set(row.result.cases.flatMap(item => item.recordId || []))].flatMap(id => { const record = byId.get(id); return record ? [{ id, ref: record.ref, kind: record.kind, data: record.data, by: record.by, at: record.at, proofId: record.proofId }] : []; }),
  });
  const budget = budgetOf(db, period.slice(0, 4));
  // Counted from every month, also where a monthly report already holds the evidence.
  const facts = (rows: { kpi: KeptRow['kpi']; result: KeptRow['result'] }[]) => {
    const due = rows.filter(row => row.result.status !== 'Not due');
    const finished = due.flatMap(row => row.result.cases).filter(item => item.done);
    return { proof: { done: finished.length, proven: finished.filter(item => item.proof).length }, sla: slaOf(due.filter(row => ['tickets', 'requests'].includes(row.kpi.kind)).flatMap(row => row.result.cases), queryAll(db, 'tickets'), queryAll(db, 'it_requests'), queryAll(db, 'it_sla_policies')) };
  };
  if (months.length === 1) return { rows: live[period].map(row => keep(row)), budget, sources: [], ...facts(live[period]) };
  const closed = closedMonths(db);
  const kept = months.filter(month => closed.get(month)?.rows);
  const all = months.map(month => ({ month, rows: monthRows(live[month], closed.get(month)) }));
  return {
    budget, sources: kept.map(reportRef), ...facts(all.flatMap(({ rows }) => rows)),
    rows: all[0].rows.map(({ kpi }) => {
      const list = all.map(({ month, rows }) => ({ month, row: rows.find(row => row.kpi.id === kpi.id)! }));
      const parts = list.filter(({ row }) => row.result.status !== 'Not due').map(({ month, row: { result } }) => ({ key: month, status: result.status, actual: result.actual, part: result.part, whole: result.whole }));
      // The monthly reports already hold the evidence of their own month.
      const repeated = (month: string) => kept.includes(month) && ['Monthly', 'On delivery'].includes(kpi.frequency);
      return keep(combine(list.map(({ month, row }) => ({ ...row, result: { ...row.result, cases: repeated(month) ? [] : row.result.cases } }))), parts);
    }),
  };
}
const keptOf = (db: SqlJsDatabase, row: Row, today: string): Kept => DRAFTS.includes(text(row.status)) ? figures(db, text(row.period), today) : parseData(queryById(db, 'it_plan_reports', text(row.id))?.data) as unknown as Kept;

/* ── Proofs ────────────────────────────────────────────────────────────── */

/** The readable form of a mail header: folded lines joined and encoded words opened. */
export function mailHead(bytes: Uint8Array): { subject: string; from: string; date: string } {
  const head = Buffer.from(bytes.subarray(0, 65536)).toString('utf8').split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, ' ');
  const open = (value: string) => value.replace(/\?=\s+=\?/g, '?==?').replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (all, charset: string, how: string, body: string) => {
    try { return new TextDecoder(charset).decode(/b/i.test(how) ? Buffer.from(body, 'base64') : Buffer.from(body.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))), 'latin1')); } catch { return all; }
  });
  const field = (name: string) => open(new RegExp(`^${name}:\\s*(.*)$`, 'im').exec(head)?.[1] || '').trim().slice(0, 300);
  const at = Date.parse(field('date'));
  return { subject: field('subject'), from: field('from'), date: Number.isNaN(at) ? '' : new Date(at).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '') };
}

function filesOf(db: SqlJsDatabase, rows: KeptRow[]): ReportFile[] {
  const proofs = new Set(rows.flatMap(row => row.records.map(record => record.proofId)));
  return sqlRows(db, 'SELECT id, recordId, name, size, uploadedBy, uploadedAt FROM it_plan_files ORDER BY uploadedAt, rowid').filter(file => proofs.has(text(file.recordId))).map((file): ReportFile => {
    const name = text(file.name);
    const content = /\.eml$/i.test(name) ? queryById(db, 'it_plan_files', text(file.id))?.content : null;
    return { id: text(file.id), proofId: text(file.recordId), name, size: Number(file.size), by: text(file.uploadedBy), at: text(file.uploadedAt), ...(content instanceof Uint8Array ? { mail: mailHead(content) } : {}) };
  });
}
const PICTURED = /\.(pdf|png|jpe?g)$/i;
/** Proofs whose pages are not yet stored as pictures. The browser draws them. */
function undrawn(db: SqlJsDatabase, files: ReportFile[]) {
  const have = new Set(sqlRows(db, 'SELECT DISTINCT fileId FROM it_plan_pages').map(row => text(row.fileId)));
  return files.filter(file => PICTURED.test(file.name) && !have.has(file.id)).map(({ id, name }) => ({ id, name }));
}

async function wordFile(db: SqlJsDatabase, row: Row, kept: Kept, approved?: { by: string; at: string }): Promise<Uint8Array> {
  const open = async (name: string) => new Uint8Array(await readFile(path.join(process.cwd(), 'public', name)));
  const [state, centre, regular, bold] = await Promise.all(['fujaira.png', 'brand/fac-logo-arabic.png', 'fonts/pdf/almarai-400.ttf', 'fonts/pdf/almarai-700.ttf'].map(open));
  const icons = Object.fromEntries(await Promise.all((await readdir(path.join(process.cwd(), 'public/brand/report'))).filter(name => name.endsWith('.png')).map(async name => [name.slice(0, -4), await open(`brand/report/${name}`)] as const)));
  const files = filesOf(db, kept.rows);
  const wanted = new Set(files.map(file => file.id));
  const pictures = sqlRows(db, 'SELECT fileId, page, width, height FROM it_plan_pages ORDER BY fileId, page').filter(page => wanted.has(text(page.fileId))).map(page => ({
    fileId: text(page.fileId), page: Number(page.page), width: Number(page.width), height: Number(page.height), bytes: db.exec('SELECT content FROM it_plan_pages WHERE fileId = ? AND page = ?', [text(page.fileId), Number(page.page)])[0].values[0][0] as Uint8Array,
  }));
  return buildReport({
    ref: reportRef(text(row.period)), period: text(row.period), version: Number(row.version), status: approved ? 'Approved' : text(row.status), words: parseData(row.words), ...kept,
    files, pictures, logos: { state, centre }, icons, fonts: { regular, bold }, preparedName: text(row.preparedName), sentAt: DRAFTS.includes(text(row.status)) ? '' : text(row.sentAt), approverName: approved?.by || text(row.approverName), decidedAt: approved?.at || text(row.decidedAt),
  });
}

const fileName = (row: Row) => `${reportRef(text(row.period))} v${Number(row.version)}`;
const download = (name: string, content: Uint8Array) => fileResponse({ name, content }, false);

/** The Word file and every original proof, one folder for each KPI. */
function evidenceZip(db: SqlJsDatabase, row: Row, kept: Kept, docx: Uint8Array) {
  const files = filesOf(db, kept.rows);
  if (files.reduce((sum, file) => sum + file.size, 0) > 400 * 1024 * 1024) return NextResponse.json({ error: 'The proofs are larger than 400 MB. Download them month by month.' }, { status: 413 });
  const out: Zippable = { [`${fileName(row)}.docx`]: docx };
  for (const { kpi, records } of kept.rows) {
    const refs = Map.groupBy(records, record => record.proofId);
    for (const file of files.filter(item => refs.has(item.proofId))) {
      const content = queryById(db, 'it_plan_files', file.id)?.content;
      if (!(content instanceof Uint8Array)) continue;
      const base = `KPI ${String(kpi.no).padStart(2, '0')}/${refRange(refs.get(file.proofId)!.map(record => record.ref)).replace(' – ', ' to ').replace('، ', ', ')} - ${file.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')}`;
      let name = base;
      for (let n = 2; out[name]; n++) name = base.replace(/(\.[^.]+)$/, ` (${n})$1`);
      out[name] = content;
    }
  }
  const list = Object.keys(out);
  out['Contents.txt'] = strToU8('\ufeff' + list.join('\r\n'));
  // Proofs are already compressed, so they are only packed.
  return download(`${fileName(row)} evidence.zip`, zipSync(out, { level: 0 }));
}

/* ── Reading ───────────────────────────────────────────────────────────── */

const mayApprove = (user: Account) => normalizeAccess(user.role) === 'manager' && !isSystemAdministrator(user);
const label = (user: Account) => `${user.name} · ${user.dept || user.username}`;

function cardOf(db: SqlJsDatabase, row: Row, all: Row[], today: string): ReportCard {
  const { rows } = keptOf(db, row, today);
  const period = text(row.period);
  const counts: Partial<Record<Status, number>> = {};
  for (const item of rows) counts[item.result.status] = (counts[item.result.status] || 0) + 1;
  const inside = new Set(monthsOf(period));
  return {
    id: text(row.id), ref: reportRef(period), period, type: typeOf(period), version: Number(row.version), status: text(row.status) as ReportStatus, words: parseData(row.words),
    swot: swotOf(rows), score: planScore(rows), due: rows.length - (counts['Not due'] || 0) - (counts['Nothing due'] || 0), counts,
    unexplained: rows.filter(item => item.result.status === 'Below target' && !item.result.reason).map(item => `${item.kpi.no}. ${item.kpi.name}`),
    missing: rows.filter(item => ['Missing', 'Open'].includes(item.result.status)).map(item => `${item.kpi.no}. ${item.kpi.name}`),
    ...Object.fromEntries(['preparedBy', 'preparedName', 'createdAt', 'sentAt', 'approver', 'approverName', 'decidedAt', 'note', 'updatedAt'].map(key => [key, text(row[key])])),
    outdated: row.status === 'Approved' && inside.size > 1 && all.some(other => inside.has(text(other.period)) && Number(other.version) > 1 && other.status === 'Approved' && text(other.decidedAt) > text(row.decidedAt)),
    history: sqlRows(db, "SELECT action, user, date, details, entityId FROM it_audit_log WHERE entity = 'it_plan_report' ORDER BY rowid DESC").filter(line => line.entityId === row.id && line.action !== 'Report pages').map(line => ({ title: text(line.details), meta: `${text(line.user)} · ${text(line.date)}` })),
  } as ReportCard;
}

export async function reportsRead(req: NextRequest) {
  return projectRead(req, async (db, { user, username }) => {
    const staff = isItStaff(user);
    const today = dubaiToday();
    const all = reportRows(db);
    // Everybody else sees only what was sent to them.
    const mine = all.filter(row => staff || (same(row.approver, username) && !DRAFTS.includes(text(row.status))));
    if (!staff && !mine.length && !req.nextUrl.searchParams.has('mine')) return NextResponse.json({ error: 'IT access required.' }, { status: 403 });
    const ask = (key: string) => req.nextUrl.searchParams.get(key);
    const id = ask('docx') || ask('evidence') || ask('pages');
    if (id) {
      const row = mine.find(item => item.id === id);
      if (!row) return NextResponse.json({ error: 'Report not found.' }, { status: 404 });
      const kept = keptOf(db, row, today);
      if (ask('pages')) return { files: undrawn(db, filesOf(db, kept.rows)) };
      const stored = queryById(db, 'it_plan_reports', id)?.docx;
      const docx = stored instanceof Uint8Array ? stored : await wordFile(db, row, kept);
      return ask('evidence') ? evidenceZip(db, row, kept, docx) : download(`${fileName(row)}${DRAFTS.includes(text(row.status)) ? ' draft' : ''}.docx`, docx);
    }
    const accounts = staff && isManager(user) ? await accountList() : [];
    const people = accounts.filter(person => mayApprove(person) && !same(person.username, username));
    const boss = accounts.length ? lineManager(db, accounts, username) : undefined;
    const last = all.findLast(row => row.approver);
    const lastWords = parseData(all.at(-1)?.words);
    const busy = new Set(all.filter(row => !['Cancelled', 'Replaced'].includes(text(row.status))).map(row => text(row.period)));
    const years = [...new Set(planKpis(db).map(kpi => kpi.year))].sort((a, b) => b - a);
    const names = new Map(people.map(person => [person.username, label(person)]));
    return {
      today, me: username, staff, manager: staff && isManager(user), reports: mine.map(row => cardOf(db, row, all, today)).reverse(),
      free: staff ? years.flatMap(year => endedPeriods(year, today)).filter(period => !busy.has(period)) : [],
      approvers: people.map(person => ({ id: person.username, label: label(person) })), approver: names.get(text(last?.approver)) || names.get(boss?.username || '') || '',
      titles: { preparerTitle: text(lastWords.preparerTitle) || PREPARER_TITLE, approverTitle: text(lastWords.approverTitle) || APPROVER_TITLE },
    };
  });
}

/* ── Changing ──────────────────────────────────────────────────────────── */

const wordsOf = (body: Row, old: Row = {}): Row => ({ ...old, ...Object.fromEntries(['summary', 'work', 'risks', 'next'].map(key => [key, clean(body[key], 6000)])), preparerTitle: clean(body.preparerTitle, 200) || PREPARER_TITLE });

export async function reportsCommand(req: NextRequest) {
  const ready: { accounts: Account[]; docx: Uint8Array | null } = { accounts: [], docx: null };
  const alerts: Alert[] = [];
  let by = '';
  const response = await projectCommand(req, MODULE, cmd => {
    by = cmd.username;
    const { db } = cmd;
    const today = dubaiToday();
    const staff = isItStaff(cmd.user);
    const all = reportRows(db);
    const id = clean(cmd.body.id, 60);
    const report = (...status: string[]) => {
      const row = all.find(item => item.id === id && (staff || same(item.approver, cmd.username))) || refuse('Report not found.', 404);
      return status.includes(text(row.status)) ? row : refuse(`This report is now "${row.status}". Refresh the page.`, 409);
    };
    const onlyStaff = () => { if (!staff) refuse('IT access required.', 403); };
    const onlyManager = () => { if (!staff || !isManager(cmd.user)) refuse('Only the IT manager can do this.', 403); };
    const set = (row: Row, values: Row) => { const keys = Object.keys(values); db.run(`UPDATE it_plan_reports SET ${keys.map(key => `${key} = ?`).join(', ')}, updatedAt = ? WHERE id = ?`, [...keys.map(key => values[key] as string), cmd.now, text(row.id)]); };
    const done = (row: Row, details: string, message: string, action = cmd.action): CommandResult => {
      putRow(db, 'it_audit_log', { id: `ITAUD-${randomUUID()}`, action: `Report ${action}`, entity: 'it_plan_report', entityId: text(row.id), user: cmd.actorName, date: new Date(Date.parse(cmd.now) + 4 * 3600000).toISOString().slice(0, 16).replace('T', ' '), details: details.slice(0, 500) });
      return { target: `${reportRef(text(row.period))} v${row.version}`, details, stamps: ['it_plan_reports', 'it_audit_log'], body: { id: text(row.id), message } };
    };
    const add = (period: string, words: Row): Row => {
      const version = all.filter(row => row.period === period && ['Approved', 'Replaced'].includes(text(row.status))).length + 1;
      const row = { id: randomUUID(), period, version, status: 'Draft', words: JSON.stringify(words), preparedBy: cmd.username, preparedName: cmd.actorName, createdAt: cmd.now, updatedAt: cmd.now };
      putRow(db, 'it_plan_reports', row);
      return row;
    };
    const nameOf = (row: Row) => `${reportRef(text(row.period))} version ${row.version}`;

    switch (cmd.action) {
      case 'make': {
        onlyStaff();
        const period = clean(cmd.body.period, 7);
        const year = Number(period.slice(0, 4));
        if (!endedPeriods(year, today).includes(period) || !planKpis(db, year).length) refuse('Choose a period of the plan that has ended.');
        if (all.some(row => row.period === period && !['Cancelled', 'Replaced'].includes(text(row.status)))) refuse('This period already has a report. Open that one.', 409);
        const row = add(period, wordsOf(cmd.body));
        return done(row, 'Draft made', `${reportRef(period)} is ready to check`);
      }
      case 'edit': {
        onlyStaff();
        const row = report(...DRAFTS);
        set(row, { words: JSON.stringify(wordsOf(cmd.body, parseData(row.words))) });
        return done(row, 'Text changed', 'Saved');
      }
      case 'swot': {
        onlyStaff();
        const row = report(...DRAFTS);
        const own = swotOf(figures(db, text(row.period), today).rows);
        const words = Object.fromEntries(SWOT_FIELDS.map(key => [key, clean(cmd.body[key], 6000)]));
        // An untouched suggestion is not stored, so it keeps following the results.
        for (const key of ['strengths', 'weaknesses'] as const) if (words[key].replace(/\s+/g, ' ') === own[key].join(' ')) words[key] = '';
        const monthly = typeOf(text(row.period)) === 'Monthly';
        for (const { action, who, due } of swotWords(words, []).actions) if (!action || !who || !dayOf(due)) refuse(`Write each action as: action | who | date, for example 31/12/${today.slice(0, 4)}. Check: ${[action, who, due].filter(Boolean).join(' | ').slice(0, 80)}`);
        set(row, { words: JSON.stringify({ ...parseData(row.words), ...words, ...(monthly ? { swot: cmd.body.swot === 'Yes' ? 'Yes' : 'No' } : {}) }) });
        return done(row, 'SWOT changed', 'Saved');
      }
      case 'pages': {
        // Pictures of proof pages, drawn by the browser. The original file stays the proof.
        const row = report('Draft', 'Returned', 'Waiting approval');
        onlyStaff();
        const wanted = new Set(undrawn(db, filesOf(db, keptOf(db, row, today).rows)).map(file => file.id));
        const list = (Array.isArray(cmd.body.pages) ? cmd.body.pages : []) as Row[];
        if (!list.length || list.length > 40) refuse('Send up to 40 pages at a time.');
        for (const item of list) {
          if (!wanted.has(text(item?.fileId))) continue;
          const bytes = Buffer.from(text(item.data).split(',')[1] || '', 'base64');
          const [page, width, height] = [item.page, item.width, item.height].map(Number);
          if (bytes.subarray(0, 3).toString('hex') !== 'ffd8ff' || bytes.length > 3 * 1024 * 1024 || ![page, width, height].every(n => Number.isInteger(n) && n > 0 && n <= 5000)) refuse('A page picture is not valid.');
          db.run('INSERT OR IGNORE INTO it_plan_pages (fileId, page, width, height, content) VALUES (?,?,?,?,?)', [text(item.fileId), page, width, height, new Uint8Array(bytes)]);
        }
        return done(row, `${list.length} proof pages drawn for the Word file`, 'Saved');
      }
      case 'send': {
        onlyManager();
        const row = report(...DRAFTS);
        const wanted = clean(cmd.body.approver, 200);
        const person = ready.accounts.find(user => (same(user.username, wanted) || label(user) === wanted) && mayApprove(user)) || refuse('Choose who approves the report.');
        if (same(person.username, cmd.username)) refuse('You cannot approve your own report. Choose another manager.', 403);
        const kept = figures(db, text(row.period), today);
        const silent = kept.rows.filter(item => item.result.status === 'Below target' && !item.result.reason).map(item => item.kpi.no);
        if (silent.length) refuse(`Write the reason and the action first for KPI ${silent.join(', ')}. They are below target.`);
        const words = parseData(row.words);
        if (hasSwot(typeOf(text(row.period)) === 'Monthly', words)) {
          const swot = swotWords(words, kept.rows);
          if (!swot.opportunities.length || !swot.threats.length || !swot.actions.length) refuse('Complete the SWOT first: opportunities, threats and at least one action.');
        }
        const missing = kept.rows.filter(item => ['Missing', 'Open'].includes(item.result.status)).map(item => item.kpi.no);
        if (missing.length && cmd.body.missingOk !== 'Yes') refuse(`KPI ${missing.join(', ')} has no result. Enter it, or say that the report goes without it.`);
        set(row, { status: 'Waiting approval', data: JSON.stringify(kept), words: JSON.stringify({ ...parseData(row.words), approverTitle: clean(cmd.body.approverTitle, 200) || APPROVER_TITLE }), preparedBy: cmd.username, preparedName: cmd.actorName, sentAt: cmd.now, approver: person.username, approverName: person.name, decidedBy: null, decidedAt: null, note: '' });
        alerts.push({ users: [person.username], title: 'IT plan report to approve', message: `${nameOf(row)} (${periodName(text(row.period))}) from ${cmd.actorName}. Open IT · Reports.` });
        return done(row, `Sent to ${person.name} for approval${missing.length ? `, without KPI ${missing.join(', ')}` : ''}`, `Sent to ${person.name}`);
      }
      case 'withdraw': {
        onlyManager();
        const row = report('Waiting approval');
        set(row, { status: 'Draft', data: null, sentAt: null });
        alerts.push({ users: [text(row.approver)], title: 'IT plan report taken back', message: `${nameOf(row)} was taken back by ${cmd.actorName}. Nothing to do for now.` });
        return done(row, 'Taken back before approval', 'The report is a draft again');
      }
      case 'approve': case 'return': {
        const row = report('Waiting approval');
        if (!same(row.approver, cmd.username)) refuse(`Only ${row.approverName} can decide this report.`, 403);
        if (same(row.preparedBy, cmd.username)) refuse('You cannot approve your own report.', 403);
        if (cmd.action === 'return') {
          const note = clean(cmd.body.note, 2000) || refuse('Write what must be changed.');
          set(row, { status: 'Returned', data: null, note, decidedBy: cmd.username, decidedAt: cmd.now });
          alerts.push({ users: [text(row.preparedBy)], title: 'IT plan report returned', message: `${nameOf(row)}: ${note}` });
          return done(row, `Returned: ${note}`, 'Returned to IT');
        }
        const docx = ready.docx || refuse('The Word file could not be made. Try again.', 500);
        for (const old of all.filter(item => item.period === row.period && item.status === 'Approved')) set(old, { status: 'Replaced' });
        set(row, { status: 'Approved', decidedBy: cmd.username, decidedAt: cmd.now, docx });
        alerts.push({ users: [text(row.preparedBy)], title: 'IT plan report approved', message: `${nameOf(row)} is approved by ${cmd.actorName} and locked.` });
        return done(row, 'Approved and locked', `${reportRef(text(row.period))} is approved`);
      }
      case 'correct': {
        onlyManager();
        const row = report('Approved');
        const reason = clean(cmd.body.reason, 1000) || refuse('Enter the reason for the correction.');
        if (all.some(item => item.period === row.period && [...DRAFTS, 'Waiting approval'].includes(text(item.status)))) refuse('A correction of this report is already open.', 409);
        const next = add(text(row.period), { ...parseData(row.words), correction: reason });
        return done(next, `Correction opened: ${reason}`, `Version ${next.version} is open. Version ${row.version} stays as it is.`);
      }
      case 'cancel': {
        onlyManager();
        const row = report(...DRAFTS);
        const reason = clean(cmd.body.reason, 1000) || refuse('Enter the reason.');
        set(row, { status: 'Cancelled', note: reason });
        return done(row, `Draft cancelled: ${reason}`, 'The draft is cancelled');
      }
      default: return refuse('Unknown action.');
    }
  }, async cmd => {
    if (cmd.action === 'send') ready.accounts = await accountList();
    if (cmd.action !== 'approve') return;
    const row = reportRows(cmd.db).find(item => item.id === clean(cmd.body.id, 60) && item.status === 'Waiting approval' && same(item.approver, cmd.username));
    if (row) ready.docx = await wordFile(cmd.db, row, keptOf(cmd.db, row, dubaiToday()), { by: cmd.actorName, at: cmd.now }).catch(cause => { console.error('[it-plan report]', cause); return null; });
  });
  if (response.ok) await sendAlerts(alerts, by);
  return response;
}

/** Opens the reports page for a person outside IT once a report was sent to them. */
export const planReportDoors = (db: SqlJsDatabase, username: string) => reportRows(db).some(row => same(row.approver, username) && !DRAFTS.includes(text(row.status))) ? ['it-plan-reports'] : [];

/** Reports waiting for somebody, for the reminder job. */
export const waitingReports = (db: SqlJsDatabase) => reportRows(db).filter(row => row.status === 'Waiting approval');
