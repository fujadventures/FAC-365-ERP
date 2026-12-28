import type { Database as SqlJsDatabase } from 'sql.js';
import { normalizeAccess } from '@/lib/access-policy';
import { queryAll } from '@/lib/db';
import { leaveOf } from '@/lib/leave-days';
import { auditRows, outcome } from '@/lib/org-ledger';
import { orgRecords, same } from '@/lib/org-records';
import type { Account } from '@/lib/exploration-server';
import { belongs } from './decisions';
import { str } from './core';
import { inUnit, weekOf } from './work';

/* What a manager sees about today: who of the unit is on leave, and what they decided this week. */
export interface Away { id: string; name: string; to: string }
export interface Decided { week: number; back: number; last: number }

/** People of the unit on approved leave today. The kind of leave is never given. */
export function awayToday(db: SqlJsDatabase, dept: string, today: string): Away[] {
  return queryAll(db, 'employees').filter(person => person.name && normalizeAccess(person.status || 'active') === 'active' && inUnit(person.dept, dept)).flatMap(person => {
    const leave = leaveOf(db, person, today, today).sort((a, b) => b.to.localeCompare(a.to))[0];
    return leave ? [{ id: leave.id, name: str(person.name), to: leave.to }] : [];
  }).sort((a, b) => a.to.localeCompare(b.to) || a.name.localeCompare(b.name));
}

const dubai = (value: unknown) => { const at = Date.parse(str(value)); return Number.isFinite(at) ? new Date(at + 4 * 36e5).toISOString().slice(0, 10) : ''; };
/**
 * The approvals of this department one person decided, from the approval ledger. The ledger is written by a job,
 * so a line it still holds open counts as well once it left the person's inbox and the audit trail names them.
 */
export function decidedBy(db: SqlJsDatabase, dept: string, username: string, waiting: Set<string>, accounts: Account[], today: string): Decided {
  const { monday, before } = weekOf(today);
  const audit = auditRows(db);
  const count: Decided = { week: 0, back: 0, last: 0 };
  for (const row of orgRecords(db, 'waiting')) {
    if (!belongs({ module: str(row.module), dept: str(row.dept) }, dept)) continue;
    const mine = !row.endedAt && !waiting.has(str(row.key)) && Array.isArray(row.holders) && row.holders.some(holder => same(holder, username));
    const end = row.endedAt ? { result: str(row.result), decidedBy: str(row.decidedBy), decidedAt: str(row.endedAt) } : mine ? outcome(row, audit, accounts) : null;
    if (!end || !same(end.decidedBy, username) || !['Approved', 'Rejected', 'Returned'].includes(end.result)) continue;
    const on = dubai(end.decidedAt);
    if (on >= monday && on <= today) { count.week++; if (end.result === 'Returned') count.back++; }
    else if (on >= before && on < monday) count.last++;
  }
  return count;
}
