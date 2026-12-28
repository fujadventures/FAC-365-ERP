import type { Database as SqlJsDatabase } from 'sql.js';
import { issueDocumentNumber } from '@/lib/document-number';
import { dubaiToday, parseData } from '@/lib/marketing-server';
import { text, type OfficeKind, type OfficeRow } from '@/lib/office-rules';

/* Reading and writing the one table behind the Administration registers. */

type Row = Record<string, unknown>;
export const officeRecords = (db: SqlJsDatabase, kind: OfficeKind): OfficeRow[] =>
  (db.exec('SELECT id, code, data, createdAt FROM office_records WHERE kind = ? ORDER BY createdAt DESC, rowid DESC', [kind])[0]?.values || [])
    .map(([id, code, data, createdAt]) => ({ ...parseData(data), id: String(id), code: text(code), createdAt: text(createdAt) }));

/** Saves a record; a new one in a series gets its code here, once and for ever. */
export function saveOffice(db: SqlJsDatabase, kind: OfficeKind, id: string, patch: Row, now: string, series = ''): string {
  const held = db.exec('SELECT code, data FROM office_records WHERE id = ? AND kind = ?', [id, kind])[0]?.values[0];
  const code = held ? text(held[0]) : series ? issueDocumentNumber(db, series, dubaiToday(), `office:${id}`) : '';
  db.run('INSERT INTO office_records (id, kind, code, data, createdAt) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
    [id, kind, code, JSON.stringify({ ...parseData(held?.[1]), ...patch }), now]);
  return code;
}
/** Counts what the ERP did by itself today, for the line on the pages. */
export function countAuto(db: SqlJsDatabase, rule: string, n: number, today: string, now: string) {
  if (!n) return;
  const id = `auto:${today}:${rule}`;
  const before = officeRecords(db, 'auto').find(row => row.id === id);
  saveOffice(db, 'auto', id, { rule, day: today, n: (Number(before?.n) || 0) + n }, now);
}
