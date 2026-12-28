import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, upsert } from '@/lib/db';
import { isMonth, monthDays, monthName, nextMonth, isFinancePostingLocked } from '@/lib/finance-close';
import { postingLedgers } from '@/lib/finance-store';

/*
 * Journals that come back every month: rent, insurance, licences. The ERP
 * writes the draft on its day and nothing else. Posting stays with the Finance
 * manager, on the General Ledger like every other journal.
 */

const TABLE = 'finance_repeating_journals';
export interface RepeatLine { accountId: string; accountCode: string; accountName: string; debit: number; credit: number; description: string }
export interface Repeating {
  id: string; name: string; description: string; dayOfMonth: number; lines: RepeatLine[]; startMonth: string; endMonth: string; lastMonth: string; status: string;
  createdBy: string; createdAt: string; updatedBy: string; updatedAt: string;
}
const text = (value: unknown) => String(value ?? '').trim();
const cents = (value: unknown) => Math.round(Number(value) * 100) / 100;
const total = (lines: RepeatLine[]) => cents(lines.reduce((sum, line) => sum + line.debit, 0));

const read = (row: Record<string, unknown>): Repeating => {
  let lines: RepeatLine[] = [];
  try { lines = JSON.parse(text(row.lines) || '[]'); } catch { /* an unreadable list makes no draft */ }
  const word = (key: string) => text(row[key]);
  return { id: word('id'), name: word('name'), description: word('description'), dayOfMonth: Number(row.dayOfMonth), lines, startMonth: word('startMonth'), endMonth: word('endMonth'), lastMonth: word('lastMonth'), status: word('status'), createdBy: word('createdBy'), createdAt: word('createdAt'), updatedBy: word('updatedBy'), updatedAt: word('updatedAt') };
};
const all = (db: SqlJsDatabase) => {
  // Older copies and small test databases have no such table, so they repeat nothing.
  if (!db.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", [TABLE]).length) return [];
  return queryAll(db, TABLE).map(read);
};
const store = (db: SqlJsDatabase, item: Repeating) => upsert(db, TABLE, { ...item, lines: JSON.stringify(item.lines) });

/** The day in this month; a month without a 31st uses its last day. */
const dateIn = (item: Pick<Repeating, 'dayOfMonth'>, month: string) => { const { last } = monthDays(month), date = `${month}-${String(item.dayOfMonth).padStart(2, '0')}`; return date > last ? last : date; };
const nextFor = (item: Repeating) => { const after = item.lastMonth ? nextMonth(item.lastMonth) : item.startMonth; return after > item.startMonth ? after : item.startMonth; };

export const repeatingList = (db: SqlJsDatabase) => all(db).map(item => {
  const month = nextFor(item), over = item.status !== 'Active' || (!!item.endMonth && month > item.endMonth);
  return { ...item, total: total(item.lines), next: over ? '' : dateIn(item, month) };
}).sort((a, b) => a.name.localeCompare(b.name));

/**
 * One draft for each repeating journal and month whose day has come by `upTo`.
 * A month is looked at once: a draft a person removed is not made again, and a
 * closed month gets nothing. The caller saves the database.
 */
export function makeRepeatingDrafts(db: SqlJsDatabase, upTo: string, now = new Date().toISOString()): number {
  let made = 0;
  for (const item of all(db)) {
    if (item.status !== 'Active' || !item.lines.length || !isMonth(item.startMonth)) continue;
    for (let month = nextFor(item); (!item.endMonth || month <= item.endMonth) && dateIn(item, month) <= upTo; month = nextMonth(month)) {
      const date = dateIn(item, month), id = `JE-${item.id}-${month.replace('-', '')}`;
      if (!isFinancePostingLocked(db, date) && !db.exec('SELECT 1 FROM journal_entries WHERE id = ?', [id]).length) {
        const sum = total(item.lines);
        if (!upsert(db, 'journal_entries', {
          id, entryNo: id, voucherKind: 'journal', date, reference: item.name, description: `${item.description || item.name} · ${monthName(month)}`, lines: JSON.stringify(item.lines),
          status: 'Draft', reversalOf: '', createdBy: item.createdBy, createdAt: now, postedAt: '', postedBy: '', totalDebit: sum, totalCredit: sum, attachments: '[]',
        })) break;
        made += 1;
      }
      item.lastMonth = month;
      store(db, item);
    }
  }
  return made;
}

/** The checked lines, or why they cannot be saved. */
function linesOf(db: SqlJsDatabase, value: unknown): RepeatLine[] | string {
  const accounts = postingLedgers(db);
  const lines: RepeatLine[] = [];
  for (const line of Array.isArray(value) ? value as Record<string, unknown>[] : []) {
    const account = accounts.find(item => item.id === line.accountId);
    const [debit, credit] = [cents(line.debit || 0), cents(line.credit || 0)];
    if (!account || Number(account.isActive ?? 1) === 0) return 'Choose an active account on every line.';
    if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0 || !!debit === !!credit) return 'Each line needs either a debit or a credit.';
    lines.push({ accountId: account.id, accountCode: account.code, accountName: account.name, debit, credit, description: text(line.description).slice(0, 200) });
  }
  if (lines.length < 2 || total(lines) !== cents(lines.reduce((sum, line) => sum + line.credit, 0))) return 'Debits and credits must be the same.';
  return lines;
}

type Saved = { error: string; status: number } | { item: Repeating; created: boolean };
export function saveRepeating(db: SqlJsDatabase, body: Record<string, unknown>, actor: string, today: string, now = new Date().toISOString()): Saved {
  const wrong = (error: string, status = 400) => ({ error, status });
  const known = all(db);
  const old = body.id ? known.find(item => item.id === body.id) : undefined;
  if (body.id && !old) return wrong('This repeating journal was not found.', 404);
  // One press of the button makes one record, even when it is sent twice.
  const id = old?.id || `REP-${text(body.operationId).replace(/[^\w-]/g, '').slice(0, 60)}`;
  if (id === 'REP-') return wrong('Try again: this request has no number.');
  const again = old ? undefined : known.find(item => item.id === id);
  if (again) return { item: again, created: false };
  const name = text(body.name).slice(0, 80), day = Number(body.day), startMonth = text(body.startMonth), endMonth = text(body.endMonth);
  if (!name) return wrong('Give it a name.');
  if (!Number.isInteger(day) || day < 1 || day > 31) return wrong('Choose a day from 1 to 31.');
  if (!isMonth(startMonth) || (endMonth && (!isMonth(endMonth) || endMonth < startMonth))) return wrong('Choose a valid first and last month.');
  if (startMonth !== old?.startMonth && startMonth < today.slice(0, 7)) return wrong('The first month cannot be in the past.');
  const lines = linesOf(db, body.lines);
  if (typeof lines === 'string') return wrong(lines);
  // Started again, or changed: the months in between are over, nobody wants their drafts all at once.
  const before = nextMonth(today.slice(0, 7), -1);
  const item: Repeating = {
    id, name, description: text(body.description).slice(0, 200), dayOfMonth: day, lines, startMonth, endMonth, lastMonth: !old ? '' : old.lastMonth > before ? old.lastMonth : before, status: 'Active',
    createdBy: old?.createdBy || actor, createdAt: old?.createdAt || now, updatedBy: old ? actor : '', updatedAt: old ? now : '',
  };
  return store(db, item) ? { item, created: !old } : wrong('Could not save the repeating journal.', 500);
}

/** Stopped, never deleted: the drafts and journals it made stay as they are. */
export function stopRepeating(db: SqlJsDatabase, id: unknown, actor: string, now = new Date().toISOString()): Saved {
  const item = all(db).find(row => row.id === id);
  if (!item) return { error: 'This repeating journal was not found.', status: 404 };
  if (item.status !== 'Active') return { error: 'It is already stopped.', status: 409 };
  Object.assign(item, { status: 'Stopped', updatedBy: actor, updatedAt: now });
  return store(db, item) ? { item, created: false } : { error: 'Could not stop it.', status: 500 };
}
