import { postedCreditsByInvoice } from '@/lib/credit-note-posting';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import {
  rows, num, str, newId, today, nowIso, type DunningLetterRow,
  type CustomerRow, type InvoiceRow, type ReceiptAllocationRow,
} from '@/lib/finance-store';

const LEVELS = [
  { maxDays: 30, level: 1, label: 'First Reminder' },
  { maxDays: 60, level: 2, label: 'Second Reminder' },
  { maxDays: 90, level: 3, label: 'Final Notice' },
  { maxDays: Infinity, level: 4, label: 'Collections' },
];

/** GET — overdue invoices eligible for dunning, plus existing letters. */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const asOf = searchParams.get('asOf') || today();
  const asOfDate = new Date(asOf);

  const customers = rows<CustomerRow>(db, 'customers');
  const custMap = new Map(customers.map(c => [str(c.id), c]));
  const allocations = rows<ReceiptAllocationRow>(db, 'receipt_allocations');
  const allocMap = new Map<string, number>();
  for (const a of allocations) {
    const k = str(a.invoiceId);
    allocMap.set(k, (allocMap.get(k) || 0) + num(a.amount));
  }
  for (const [k, credit] of postedCreditsByInvoice(db)) allocMap.set(k, (allocMap.get(k) || 0) + credit);
  const letters = rows<DunningLetterRow>(db, 'dunning_letters');
  const letterCount = new Map<string, number>();
  for (const l of letters) {
    const k = str(l.invoiceId);
    letterCount.set(k, (letterCount.get(k) || 0) + 1);
  }

  const overdue = rows<InvoiceRow>(db, 'customer_invoices')
    .filter(i => ['Sent', 'Partial', 'Overdue'].includes(str(i.status)))
    .map(inv => {
      const id = str(inv.id);
      const paid = allocMap.get(id) || 0;
      const total = num(inv.totalAmount);
      const balance = Math.round((total - paid) * 100) / 100;
      const dueDate = new Date(str(inv.dueDate));
      const daysOverdue = asOfDate > dueDate
        ? Math.floor((asOfDate.getTime() - dueDate.getTime()) / 86400000) : 0;
      return { inv, id, balance, daysOverdue };
    })
    .filter(x => x.daysOverdue > 0 && x.balance > 0.009)
    .map(x => {
      const lvl = LEVELS.find(l => x.daysOverdue <= l.maxDays) || LEVELS[LEVELS.length - 1];
      const customer = custMap.get(str(x.inv.customerId));
      return {
        invoiceId: x.id,
        invoiceNo: str(x.inv.invoiceNo),
        customerId: str(x.inv.customerId),
        customerName: str(customer?.name) || 'Unknown',
        customerEmail: str(customer?.email),
        dueDate: str(x.inv.dueDate),
        balance: x.balance,
        currency: str(x.inv.currency),
        daysOverdue: x.daysOverdue,
        suggestedLevel: lvl.level,
        levelLabel: lvl.label,
        lettersSent: letterCount.get(x.id) || 0,
      };
    })
    .sort((a, b) => b.daysOverdue - a.daysOverdue);

  const customerId = searchParams.get('customerId');
  const filtered = customerId ? overdue.filter(o => o.customerId === customerId) : overdue;

  return NextResponse.json({
    asOf,
    overdue: filtered,
    letters: customerId ? letters.filter(l => str(l.customerId) === customerId) : letters,
    summary: {
      totalOverdue: filtered.length,
      totalBalance: Math.round(filtered.reduce((s, o) => s + o.balance, 0) * 100) / 100,
    },
  });
}

/** POST — create a dunning letter for an overdue invoice. */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const invoiceId = String(body.invoiceId || '');
    if (!invoiceId) return NextResponse.json({ error: 'invoiceId is required' }, { status: 400 });

    const db = await getDb();
    const invoice = rows<InvoiceRow>(db, 'customer_invoices').find(i => str(i.id) === invoiceId);
    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });

    const seq = rows<DunningLetterRow>(db, 'dunning_letters').length + 1;
    const now = nowIso();
    const letter: DunningLetterRow = {
      id: newId('DUN'),
      letterNo: `DUN-${String(seq).padStart(4, '0')}`,
      customerId: str(invoice.customerId),
      invoiceId,
      level: num(body.level) || 1,
      sentDate: String(body.sentDate || today()),
      status: String(body.status || 'Sent'),
      notes: String(body.notes || ''),
      createdBy: auth.user.username,
      createdAt: now,
    };
    upsert(db, 'dunning_letters', { ...letter });

    // Escalate the invoice to Overdue once a letter is sent.
    if (str(invoice.status) !== 'Overdue') {
      db.run(`UPDATE customer_invoices SET status = 'Overdue', updatedAt = ? WHERE id = ?`, [now, invoiceId]);
    }

    saveDb();
    return NextResponse.json({ success: true, letter }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
