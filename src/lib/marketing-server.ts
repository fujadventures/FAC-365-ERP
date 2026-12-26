import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById, tableColumns } from '@/lib/db';
import { hasOrganizationAccess, inDepartment, isMarketingManager, isSystemAdministrator, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { pickApprover } from '@/lib/approval-engine';
import { isFinanceManager } from '@/lib/event-finance';
import { budgetCodec } from '@/lib/finance-datasets';
import { financePurchaseInvoicePrefix } from '@/lib/finance-purchase-posting';
import { expenseStage, lineMoney, num, SETTINGS, type MarketingSettings } from '@/lib/marketing-rules';
import { checkedFiles, clean, isActor, nextRef, projectCommand, projectRead, putRow, refuse, type CommandResult, type ProjectCommand, type Row } from '@/lib/project-records';
import { listResolvedUsernames, resolveSystemUser } from '@/lib/user-auth';

/*
 * What every Marketing register shares: who may read and decide, how a row and
 * its extra fields are stored, and the one snapshot the pages load. Marketing
 * rows live in their existing tables; fields those tables have no column for sit
 * in the row's `data` JSON, and the newer registers sit in marketing_records.
 */

export const isMarketingStaff = (user: AccessActor) => hasOrganizationAccess(user) || inDepartment(user, 'Marketing', 'Marketing Management');
export const managerSeat = (user: AccessActor) => isMarketingManager(user) || hasOrganizationAccess(user);
export const financeSeat = (user: AccessActor) => isFinanceManager(user) || isSystemAdministrator(user);
export const dubaiToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });

/* ── Rows ──────────────────────────────────────────────────────────────── */

export const parseData = (value: unknown): Row => {
  try { const data = JSON.parse(String(value || '{}')); return data && typeof data === 'object' && !Array.isArray(data) ? data : {}; } catch { return {}; }
};
/** A stored row with its extra fields; empty columns do not hide them. */
export function unpack(row: Row): Row {
  const out = parseData(row.data);
  for (const [key, value] of Object.entries(row)) if (key !== 'data' && value !== null && value !== '') out[key] = value;
  return out;
}
export const tableRows = (db: SqlJsDatabase, table: string) => queryAll(db, table).filter(row => !row.isDeleted).map(unpack);

/** Writes the changed fields: columns to columns, the rest to `data`. */
export function saveRow(db: SqlJsDatabase, table: string, id: string, patch: Row) {
  const columns = tableColumns(db, table);
  const own: Row = { id };
  const extra = parseData(queryById(db, table, id)?.data);
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'data') continue;
    if (columns.includes(key)) { own[key] = value ?? null; delete extra[key]; }
    else extra[key] = value;
  }
  putRow(db, table, { ...own, data: JSON.stringify(extra) });
}

export const records = (db: SqlJsDatabase, kind: string): Row[] =>
  (db.exec('SELECT id, data, createdAt FROM marketing_records WHERE kind = ? ORDER BY createdAt, rowid', [kind])[0]?.values || [])
    .map(([id, data, createdAt]) => ({ createdAt, ...parseData(data), id }));

export function saveRecord(db: SqlJsDatabase, kind: string, id: string, patch: Row, now: string) {
  const stored = db.exec('SELECT data FROM marketing_records WHERE id = ? AND kind = ?', [id, kind])[0]?.values[0]?.[0];
  db.run('INSERT INTO marketing_records (id, kind, data, createdAt) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
    [id, kind, JSON.stringify({ ...parseData(stored), ...patch }), now]);
}

/** The next number of a series. The activity log is read too, so a deleted draft's number does not come back with its history. */
export const nextNumber = (db: SqlJsDatabase, refs: unknown[], prefix: string) =>
  nextRef([...refs, ...(db.exec('SELECT DISTINCT refId FROM marketing_activity WHERE refId LIKE ?', [prefix + '%'])[0]?.values.flat() || [])], prefix);

export function saveMarketingFiles(cmd: ProjectCommand, files: unknown, recordId: string, video = false) {
  const list = checkedFiles(files, video);
  for (const { name, bytes } of list) {
    cmd.db.run('INSERT INTO marketing_files (id, recordId, name, size, uploadedBy, uploadedAt, content) VALUES (?,?,?,?,?,?,?)',
      [randomUUID(), recordId, name, bytes.length, cmd.actorName, cmd.now, bytes]);
  }
  return list.length;
}
export const hasFiles = (db: SqlJsDatabase, recordId: string) => db.exec('SELECT 1 FROM marketing_files WHERE recordId = ? LIMIT 1', [recordId]).length > 0;

export function marketingSettings(db: SqlJsDatabase): MarketingSettings {
  const saved = parseData(queryById(db, 'marketing_settings', 'default')?.data);
  const known = Object.keys(SETTINGS).filter(key => saved[key] !== undefined && saved[key] !== null);
  return { ...SETTINGS, ...Object.fromEntries(known.map(key => [key, saved[key]])) } as MarketingSettings;
}

/** Expenses with their budget line and the stage Finance has taken them to. */
export function expenseRows(db: SqlJsDatabase): Row[] {
  const purchases = new Map(queryAll(db, 'purchase_requests').map(row => [String(row.id), row]));
  const paid = new Map(queryAll(db, 'supplier_invoices').filter(row => row.status === 'Paid' && String(row.reference || '').startsWith(financePurchaseInvoicePrefix))
    .map(row => [String(row.reference).slice(financePurchaseInvoicePrefix.length), row]));
  return tableRows(db, 'marketing_expenses').map(row => {
    const invoice = row.purchaseId ? paid.get(String(row.purchaseId)) : undefined;
    return {
      ...row, line: row.category, stage: expenseStage(row, purchases.get(String(row.purchaseId || '')), !!invoice),
      ...(invoice ? { paidAmount: num(invoice.totalAmount) || num(row.amount) } : {}),
    };
  });
}

/** What Finance has given Marketing for the year (active budgets). */
export const financeBudget = (db: SqlJsDatabase, year: string) => queryAll(db, 'finance_budgets')
  .filter(row => !row.isDeleted && budgetCodec.owns?.(row)).map(budgetCodec.fromRow)
  .filter(budget => budget.department === 'Marketing' && budget.status === 'Active' && String(budget.fiscalYear) === year)
  .reduce((sum, budget) => sum + num(budget.totalAllocated), 0);

export const linesNow = (db: SqlJsDatabase, year: string, today: string) =>
  lineMoney(tableRows(db, 'marketing_budgets'), tableRows(db, 'campaigns'), expenseRows(db), year, today);

/* ── Requests ──────────────────────────────────────────────────────────── */

const DENIED = 'Marketing workspace access is required.';
export const sqlRows = (db: SqlJsDatabase, sql: string) => db.exec(sql).flatMap(result => result.values.map((values): Row =>
  Object.fromEntries(result.columns.map((column, index) => [column, values[index]]))));

export function fileResponse(file: Row, show: boolean) {
  const type = String(file.name).split('.').pop()?.toLowerCase() || '';
  const mime = ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' } as Record<string, string>)[type];
  const inline = show && !!mime;
  return new NextResponse(new Uint8Array(file.content as Uint8Array), { headers: {
    'Content-Type': inline ? mime : 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''` + encodeURIComponent(String(file.name).toWellFormed()).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16)),
  } });
}

/** Everything the Marketing pages show, or one stored file with `?file=` (`&show` opens a picture instead of saving it). */
export async function marketingRead(req: NextRequest) {
  return projectRead(req, async (db, { user }) => {
    const staff = isMarketingStaff(user);
    // Finance decides large campaigns and new money on the Approvals page, so it reads those registers only.
    if (!staff && !financeSeat(user)) return NextResponse.json({ error: DENIED }, { status: 403 });
    const fileId = req.nextUrl.searchParams.get('file');
    if (fileId) {
      const file = queryById(db, 'marketing_files', fileId);
      if (!(file?.content instanceof Uint8Array)) return NextResponse.json({ error: 'File not found.' }, { status: 404 });
      if (!staff && !queryById(db, 'campaigns', String(file.recordId))) return NextResponse.json({ error: DENIED }, { status: 403 });
      return fileResponse(file, req.nextUrl.searchParams.has('show'));
    }
    const today = dubaiToday();
    const year = today.slice(0, 4);
    const users = await Promise.all((await listResolvedUsernames()).map(resolveSystemUser));
    const campaigns = tableRows(db, 'campaigns').filter(row => !Number(row.archived || 0));
    const transfers = records(db, 'transfer');
    const open = new Set([...campaigns, ...transfers].map(row => String(row.id)));
    const visible = (rows: Row[], key: string) => staff ? rows : rows.filter(row => open.has(String(row[key])));
    const shared = {
      today, settings: marketingSettings(db), campaigns, transfers,
      names: Object.fromEntries(users.flatMap(person => person?.name ? [[person.username, person.name]] : [])),
      lines: linesNow(db, year, today), financeBudget: financeBudget(db, year),
      approvals: visible(tableRows(db, 'marketing_approvals'), 'refId'),
      files: visible(sqlRows(db, 'SELECT id, recordId, name, size, uploadedBy, uploadedAt FROM marketing_files ORDER BY uploadedAt DESC'), 'recordId'),
      comments: visible(records(db, 'comment'), 'recordId'),
      history: visible(sqlRows(db, 'SELECT refId AS recordId, refType, action, user AS actor, details, date FROM marketing_activity ORDER BY date DESC LIMIT 3000'), 'recordId'),
    };
    if (!staff) return shared;
    return {
      ...shared,
      expenses: expenseRows(db), posts: tableRows(db, 'social_posts'),
      messages: records(db, 'message'), replies: records(db, 'saved-reply'), figures: records(db, 'figure'), reviewAsks: records(db, 'review-ask'),
      audiences: records(db, 'audience'), contacts: records(db, 'contact'), consents: records(db, 'consent'),
      leads: tableRows(db, 'crm_leads'), quotes: tableRows(db, 'crm_quotes'), bookings: records(db, 'booking'),
      requests: tableRows(db, 'marketing_requests'),
      media: tableRows(db, 'marketing_media').map(({ fileData: _content, ...row }) => row), downloads: records(db, 'download'),
      partners: tableRows(db, 'marketing_vendors'), jobs: records(db, 'job'), reports: records(db, 'report'),
      nps: queryAll(db, 'survey_responses').filter(row => row.nps !== null && row.nps !== '').map((row): Row => ({ nps: row.nps, date: row.submittedAt || row.date })),
      events: queryAll(db, 'events').filter(row => !Number(row.softDeleted || 0)).map((row): Row => ({
        id: row.id, title: row.title, startDate: row.startDate, budget: row.budget, createdBy: row.eventManager || row.createdBy,
        approvalStatus: row.approvalStatus, approvalStage: row.approvalStage, submittedAt: row.updatedDate || row.createdDate,
      })),
    };
  });
}

export interface MarketingCommand extends ProjectCommand {
  settings: MarketingSettings;
  today: string;
  /** Holds the seat, in person or out of office for someone who does. */
  manager: boolean;
  finance: boolean;
  /** People this account decides for right now; their own records stay closed to it. */
  covering: string[];
  /** Runs once the change is saved, for example to tell another department. */
  later: (() => Promise<void>)[];
}

const DECISIONS = ['approve', 'return', 'reject'];

/** One change to a Marketing register: one transaction, one audit line and one activity line. */
export async function marketingCommand(req: NextRequest, area: string, run: (cmd: MarketingCommand) => CommandResult) {
  const seats = { manager: false, finance: false, covering: [] as string[] };
  const later: MarketingCommand['later'] = [];
  const response = await projectCommand(req, 'marketing-' + area, base => {
    const cmd: MarketingCommand = { ...base, ...seats, later, settings: marketingSettings(base.db), today: dubaiToday() };
    if (!isMarketingStaff(cmd.user) && !(DECISIONS.includes(cmd.action) && (cmd.finance || cmd.manager))) refuse(DENIED, 403);
    const result = run(cmd);
    cmd.db.run('INSERT INTO marketing_activity (id, refType, refId, user, action, details, date) VALUES (?,?,?,?,?,?,?)',
      [randomUUID(), area, result.target, cmd.username, cmd.action, result.details.slice(0, 500), cmd.now]);
    return { ...result, stamps: [...result.stamps, 'marketing_activity'] };
  }, async cmd => {
    const me = { ...cmd.user, username: cmd.username, name: cmd.user.name || undefined };
    seats.manager = managerSeat(me);
    seats.finance = financeSeat(me);
    if (!DECISIONS.includes(cmd.action)) return;
    // Out of office: someone covering for the absent approver decides in that seat.
    for (const [key, holds] of [['manager', managerSeat], ['finance', financeSeat]] as const) {
      if (seats[key]) continue;
      const pick = await pickApprover(me, holds, [], { module: 'Marketing', id: cmd.body.id });
      if (!pick?.onBehalfOf) continue;
      seats[key] = true;
      seats.covering.push(pick.onBehalfOf, String(pick.profile.name || ''));
    }
  });
  if (response.ok) for (const run1 of later) await run1();
  return response;
}

/** Refuses a decision by the person who asked for it, or by someone covering for that person. */
export function refuseOwnDecision(cmd: ProjectCommand & { covering: string[] }, owners: unknown[]) {
  if (isSystemAdministrator(cmd.user)) return;
  if (owners.some(owner => isActor(cmd, owner))) refuse('You cannot decide your own request. Another manager must do it.', 403);
  const covered = cmd.covering.map(normalizeAccess).filter(Boolean);
  if (owners.some(owner => covered.includes(normalizeAccess(owner)))) refuse('This belongs to the person you are covering for. Another approver must decide it.', 403);
}

/* ── Reading a form ────────────────────────────────────────────────────── */

export type FieldRule = { label: string; options?: string[]; optional?: boolean; limit?: number };
/** The text fields of a form. A draft may leave required ones empty. */
export function textFields<K extends string>(body: Row, rules: Record<K, FieldRule>, draft = false): Record<K, string> {
  return Object.fromEntries(Object.entries<FieldRule>(rules).map(([key, rule]) => {
    const value = clean(body[key], rule.limit || 300);
    if (!value && !rule.optional && !draft) refuse(`${rule.options ? 'Choose' : 'Enter'} the ${rule.label}.`);
    if (value && rule.options && !rule.options.includes(value)) refuse(`Choose a valid ${rule.label}.`);
    return [key, value];
  })) as Record<K, string>;
}
export function amountField(value: unknown, label: string, { optional = false, max = 1e9 } = {}): number {
  const text = String(value ?? '').trim();
  if (!text) return optional ? 0 : refuse(`Enter the ${label}.`);
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : refuse(`Enter a valid ${label}.`);
}
