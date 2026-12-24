import type { Database as SqlJsDatabase } from 'sql.js';
import { normalizeAccess } from '@/lib/access-policy';
import { queryAll } from '@/lib/db';

/** The approved HR leave of one employee that touches the days from `from` to `to`. Only the days are given, never the kind of leave. */
export const approvedLeave = (db: SqlJsDatabase, person: Record<string, unknown>, from: string, to: string): { from: string; to: string }[] =>
  queryAll(db, 'leave_requests').flatMap(row => {
    if (row.status !== 'Approved' || !(row.empId === person.id || (!!normalizeAccess(person.name) && normalizeAccess(row.empName) === normalizeAccess(person.name)))) return [];
    const start = String(row.from || row.startDate || '').slice(0, 10);
    const end = String(row.to || row.endDate || '').slice(0, 10) || start;
    return start && start <= to && end >= from ? [{ from: start, to: end }] : [];
  });
