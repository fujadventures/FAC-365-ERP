import { randomUUID } from 'node:crypto';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryById } from '@/lib/db';
import { SUPERVISOR } from '@/lib/destination-rules';
import { destinationSettings, saveDestFiles, saveDestRecord, seatHolders, type Account } from '@/lib/destination-server';
import { saveRow, tableRows } from '@/lib/marketing-server';
import { refuse, type ProjectCommand, type Row } from '@/lib/project-records';

/*
 * A fine is kept once, in the Destinations register, whoever writes it. When
 * Services has asked Finance to invoice it, the money comes in through that
 * invoice only, so the same fine is never paid twice.
 */

export interface FineInput { site: { destId: string; destName: string }; offence: string; offender: string; idNo: string; phone: string; note: string; amount: number; files: unknown; more?: Row }
/** Writes the fine with its photo. Answers its id and who confirms it (nobody when the settings confirm it). */
export function writeFine(cmd: ProjectCommand & { today: string; accounts: Account[] }, input: FineInput): { id: string; confirmers: string[] } {
  const { db } = cmd;
  const id = `DFIN-${randomUUID()}`;
  const direct = !destinationSettings(db).supervisorConfirms;
  saveRow(db, 'fines', id, {
    ...input.site, incidentId: '', ...input.more, violationCategory: input.offence, offender: input.offender, resolutionDetails: input.note, amount: input.amount, dateTime: cmd.now, issuingOfficer: cmd.actorName,
    status: direct ? 'Confirmed' : 'Issued', paymentStatus: 'Unpaid', ...(direct ? { confirmedAt: cmd.today, confirmedBy: 'Settings' } : {}), createdBy: cmd.username, createdDate: cmd.now, updatedDate: cmd.now,
  });
  // Kept apart from the fine: the shared data route can read the fines table, but not these records.
  saveDestRecord(db, 'offender', id, { idNo: input.idNo, phone: input.phone }, cmd.now);
  if (!saveDestFiles(cmd, input.files, id)) refuse('Add at least one photo of the offence.');
  return { id, confirmers: direct ? [] : seatHolders(cmd.accounts, SUPERVISOR, [cmd.username]).map(user => user.username) };
}

/** The Finance invoice that collects this fine now, if there is one. A cancelled invoice leaves the fine open again. */
export function fineInvoice(db: SqlJsDatabase, fine: Row): Row | null {
  const invoice = fine.invoiceId ? queryById(db, 'customer_invoices', String(fine.invoiceId)) : null;
  return invoice && invoice.status !== 'Cancelled' ? invoice : null;
}
/** Marks the confirmed fines whose invoice Finance has received in full. Answers how many changed. */
export function settleFines(db: SqlJsDatabase, invoiceId = ''): number {
  if (!db.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='fines'").length) return 0;
  let count = 0;
  for (const fine of tableRows(db, 'fines')) {
    if (fine.status !== 'Confirmed' || !fine.invoiceId || (invoiceId && fine.invoiceId !== invoiceId)) continue;
    const invoice = fineInvoice(db, fine);
    if (invoice?.status !== 'Paid') continue;
    const receipt = db.exec('SELECT r.receiptNo, r.date FROM receipt_allocations a JOIN receipts r ON r.id = a.receiptId WHERE a.invoiceId = ? ORDER BY r.date DESC LIMIT 1', [String(invoice.id)])[0]?.values[0];
    saveRow(db, 'fines', String(fine.id), { status: 'Paid', paymentStatus: 'Paid', paidAmount: Number(fine.amount) || 0, paymentDate: String(receipt?.[1] || '').slice(0, 10), receiptNo: String(receipt?.[0] || invoice.invoiceNo || ''), updatedDate: new Date().toISOString() });
    count++;
  }
  return count;
}
