import type { Database } from 'sql.js';
import { operationalNumbers, operationalSeries, operationalDocumentDate } from './operational-numbering';

const dubaiYear = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Dubai' });

const FAC_REFERENCE = /^FAC-[A-Z]+(?:-[A-Z]+)*-\d{4}-\d{5,}$/;

/** True when the value already carries a proper ERP document reference. */
export const isDocumentReference = (value: unknown) => FAC_REFERENCE.test(String(value || ''));

/**
 * One-time repair pass. Rows written before the document-numbering engine was
 * introduced keep their legacy keys in the reference column; re-issue proper
 * FAC-<SERIES>-<YEAR>-<NNNNN> numbers so every register shows a real reference.
 * Existing (already proper) references are never touched.
 */
export function backfillDocumentNumbers(db: Database) {
  // Journal entries stored their id in entryNo before numbering existed.
  try {
    const rows = db.exec('SELECT id, entryNo, date FROM journal_entries')[0]?.values || [];
    for (const [id, entryNo, date] of rows) {
      if (isDocumentReference(entryNo)) continue;
      const reference = issueDocumentNumber(db, 'JV', date || undefined, 'journal:' + String(id));
      db.run('UPDATE journal_entries SET entryNo = ? WHERE id = ?', [reference, String(id)]);
    }
  } catch { /* journal_entries not present yet */ }

  // Fill registered operational reference columns that are still blank.
  for (const [table, [series, column = 'facRef']] of Object.entries(operationalNumbers)) {
    try {
      const info = db.exec(`PRAGMA table_info("${table}")`)[0];
      const columns = info ? info.values.map(row => String(row[1])) : [];
      if (!columns.includes(column) || !columns.includes('id')) continue;
      const result = db.exec(`SELECT * FROM "${table}"`)[0];
      if (!result) continue;
      for (const values of result.values) {
        const row = Object.fromEntries(result.columns.map((key, index) => [key, values[index]]));
        if (String(row[column] ?? '').trim()) continue;
        const id = String(row.id ?? '');
        if (!id) continue;
        const reference = issueDocumentNumber(db, operationalSeries(table, series, row),
          operationalDocumentDate(row), table + ':' + id);
        db.run(`UPDATE "${table}" SET "${column}" = ? WHERE id = ?`, [reference, id]);
      }
    } catch { /* table not present yet */ }
  }

  // Event journals used internal keys (`EVENT:<event>:<kind>:<uuid>`) as their
  // external reference. Point them at the source document reference instead.
  try {
    const rows = db.exec("SELECT reference FROM journal_entries WHERE reference LIKE 'EVENT:%'")[0]?.values || [];
    for (const [reference] of rows) {
      const match = /^EVENT:([^:]+):(issue|bill|return):([0-9a-f-]{36})$/i.exec(String(reference));
      if (!match) continue;
      const [, eventId, kind, recordId] = match;
      let label = '';
      if (kind === 'issue') {
        label = String(db.exec('SELECT facRef FROM event_finance_advances WHERE id = ?', [recordId])[0]?.values[0]?.[0] || '');
      } else if (kind === 'bill') {
        label = String(db.exec('SELECT facRef FROM event_finance_bills WHERE id = ?', [recordId])[0]?.values[0]?.[0] || '');
      }
      if (!label) {
        const title = String(db.exec('SELECT title FROM events WHERE id = ?', [eventId])[0]?.values[0]?.[0] || 'Event');
        label = 'Event · ' + title + ' · ' + (kind === 'issue' ? 'Advance issue' : kind === 'bill' ? 'Bill approved' : 'Cash return');
      }
      db.run('UPDATE journal_entries SET reference = ? WHERE reference = ?', [label, String(reference)]);
    }
  } catch { /* optional tables */ }
}


export function issueDocumentNumber(db: Database, type: string, date: unknown, recordKey: string): string {
  if (!/^[A-Z]+(?:-[A-Z]+)*$/.test(type) || !recordKey) throw new Error('Invalid document series.');
  const match = /^(\d{4})-\d{2}-\d{2}(?:$|[T ])/.exec(String(date || ''));
  const year = match?.[1] || dubaiYear.format();
  db.run(`CREATE TABLE IF NOT EXISTS fac_document_sequences (series TEXT PRIMARY KEY, value INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS fac_document_numbers (
      recordKey TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE
    );`);
  const prior = db.exec('SELECT reference FROM fac_document_numbers WHERE recordKey = ?', [recordKey])[0]?.values[0]?.[0];
  if (prior) return String(prior);

  const series = type + '-' + year;
  db.run('SAVEPOINT fac_number');
  try {
    db.run(`INSERT INTO fac_document_sequences (series, value) VALUES (?, 1)
      ON CONFLICT(series) DO UPDATE SET value = value + 1`, [series]);
    const next = Number(db.exec('SELECT value FROM fac_document_sequences WHERE series = ?', [series])[0].values[0][0]);
    const reference = 'FAC-' + series + '-' + String(next).padStart(5, '0');
    db.run('INSERT INTO fac_document_numbers (recordKey, reference) VALUES (?, ?)', [recordKey, reference]);
    db.run('RELEASE fac_number');
    return reference;
  } catch (error) {
    db.run('ROLLBACK TO fac_number; RELEASE fac_number');
    throw error;
  }
}

export const isFacDocumentNumber = (value: unknown) => /^FAC-[A-Z]+(?:-[A-Z]+)*-\d{4}-\d{5,}$/.test(String(value || ''));

export const VOUCHER_CODES = {
  receipts: 'RV', payments: 'PV', 'purchase-invoice': 'PI', 'sales-invoice': 'SI', journal: 'JV', contra: 'CV',
} as const;
export type FacVoucherKind = keyof typeof VOUCHER_CODES;

export function voucherKindFromReference(value: unknown): FacVoucherKind | undefined {
  const ref = String(value || '').toUpperCase().replace(/^REV[-_ ]?/, '');
  const official = /^FAC-(RV|PV|PI|SI|JV|CV)-/.exec(ref)?.[1];
  if (official) return (Object.keys(VOUCHER_CODES) as FacVoucherKind[]).find(kind => VOUCHER_CODES[kind] === official);
  if (ref.startsWith('PINV')) return 'purchase-invoice';
  if (ref.startsWith('SINV')) return 'sales-invoice';
  if (ref.startsWith('REC')) return 'receipts';
  if (ref.startsWith('PAY')) return 'payments';
  if (ref.startsWith('CTR')) return 'contra';
  return undefined;
}

