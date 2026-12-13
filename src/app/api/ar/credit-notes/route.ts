import { issueDocumentNumber } from '@/lib/document-number';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import { rows, str, newId, today, nowIso, type CreditNoteRow } from '@/lib/finance-store';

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

  try {
    const body = await req.json();
    const db = await getDb();
    const now = nowIso();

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
