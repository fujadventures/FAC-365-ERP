import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, upsert, saveDb } from '@/lib/db';
import { rows, str, newId, today, nowIso, type ReceiptRow } from '@/lib/finance-store';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);

  let receipts = rows<ReceiptRow>(db, 'receipts');

  const customerId = searchParams.get('customerId');
  if (customerId) receipts = receipts.filter(r => str(r.customerId) === customerId);
  const from = searchParams.get('from');
  if (from) receipts = receipts.filter(r => str(r.date) >= from);
  const to = searchParams.get('to');
  if (to) receipts = receipts.filter(r => str(r.date) <= to);

  receipts.sort((a, b) => str(b.date).localeCompare(str(a.date)));

  return NextResponse.json(receipts);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const db = await getDb();
    const now = nowIso();

    const id = newId('RCT');
    const receipt = {
      id,
      receiptNo: id,
      customerId: String(body.customerId || ''),
      date: String(body.date || today()),
      amount: Number(body.amount) || 0,
      currency: String(body.currency || 'AED'),
      paymentMethod: String(body.paymentMethod || 'Bank Transfer'),
      reference: String(body.reference || ''),
      allocatedAmount: 0,
      status: 'Unallocated',
      createdBy: auth.user.username,
      createdAt: now,
    };

    upsert(db, 'receipts', receipt);
    saveDb();

    return NextResponse.json({ success: true, receipt }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
