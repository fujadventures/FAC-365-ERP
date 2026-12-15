import { issueDocumentNumber } from '@/lib/document-number';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import { rows, str, num, newId, today, nowIso, type CreditNoteRow } from '@/lib/finance-store';
import { postCreditNote, cancelDraftCreditNote, creditedFor } from '@/lib/credit-note-posting';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);

  let notes = rows<CreditNoteRow>(db, 'credit_notes');

  const customerId = searchParams.get('customerId');
  if (customerId) notes = notes.filter(n => str(n.customerId) === customerId);
  const status = searchParams.get('status');
  if (status) notes = notes.filter(n => str(n.status) === status);

  notes.sort((a, b) => str(b.date).localeCompare(str(a.date)));
  return NextResponse.json(notes);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }
  const action = String(body.action || '');
  if (action === 'post' || action === 'cancel') {
    const db = await getDb();
    let transaction = false;
    try {
      db.run('BEGIN'); transaction = true;
      const result = action === 'post'
        ? postCreditNote(db, String(body.id || ''), auth.user)
        : (cancelDraftCreditNote(db, String(body.id || ''), auth.user), null);
      db.run('COMMIT'); transaction = false; saveDb();
      return NextResponse.json({ success: true, status: action === 'post' ? 'Posted' : 'Cancelled', ...(result || {}) });
    } catch (e) {
      if (transaction) db.run('ROLLBACK');
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Credit note action failed' }, { status: 409 });
    }
  }

  try {
    const db = await getDb();
    const now = nowIso();
    const invoice = rows<Record<string, unknown>>(db, 'customer_invoices').find(i => str(i.id) === String(body.invoiceId || ''));
    if (invoice) {
      if (String(body.customerId || '') && str(invoice.customerId) !== String(body.customerId)) return NextResponse.json({ error: 'The invoice belongs to a different customer.' }, { status: 400 });
      const open = num(invoice.totalAmount)
        - rows<Record<string, unknown>>(db, 'receipt_allocations').filter(a => str(a.invoiceId) === str(invoice.id)).reduce((s, a) => s + num(a.amount), 0)
        - creditedFor(db, str(invoice.id));
      if (Number(body.amount) > open + 0.001) return NextResponse.json({ error: 'The credit is more than the invoice balance still open (' + open.toFixed(2) + ').' }, { status: 400 });
      if (!body.customerId) body.customerId = invoice.customerId;
    }

    const id = newId('CN');
    const note = {
      id,
      creditNo: issueDocumentNumber(db, 'CN', body.date || today(), 'credit-note:' + id),
      customerId: String(body.customerId || ''),
      invoiceId: String(body.invoiceId || ''),
      date: String(body.date || today()),
      amount: Number(body.amount) || 0,
      reason: String(body.reason || ''),
      status: 'Draft',
      createdBy: auth.user.username,
      createdAt: now,
    };

    upsert(db, 'credit_notes', note);
    saveDb();

    return NextResponse.json({ success: true, creditNote: note }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
