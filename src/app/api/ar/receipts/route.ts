import { issueDocumentNumber } from '@/lib/document-number';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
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
    if (!String(body.customerId || '').trim() || !Number.isFinite(Number(body.amount)) || Number(body.amount) <= 0) {
      return NextResponse.json({ error: 'A customer and positive receipt amount are required.' }, { status: 400 });
    }
    const db = await getDb();
    if (!rows<{ id: string }>(db, 'customers').some(customer => customer.id === body.customerId)) return NextResponse.json({ error: 'Customer not found.' }, { status: 404 });
    const date=String(body.date||today());
    const parsed=new Date(date+'T00:00:00Z');
    if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)return NextResponse.json({error:'Valid receipt date required.'},{status:400});
    if((body.paymentMethod || 'Cash') !== 'Cash' && !body.bankAccountId)return NextResponse.json({error:'Select the receiving bank account.'},{status:400});
    if(body.bankAccountId && !rows<{id:string;glAccountId:string;isActive:number}>(db,'bank_accounts').some(b=>b.id===body.bankAccountId&&b.glAccountId&&Number(b.isActive)===1))return NextResponse.json({error:'Select an active bank account linked to the ledger.'},{status:400});
    const now = nowIso();

    const id = newId('RCT');
    const receipt = {
      id,
      receiptNo: issueDocumentNumber(db, 'RV', date, 'receipt:' + id),
      customerId: String(body.customerId || ''),
      date: String(body.date || today()),
      amount: Number(body.amount) || 0,
      currency: String(body.currency || 'AED'),
      paymentMethod: String(body.paymentMethod || 'Cash'),
      bankAccountId: String(body.bankAccountId || ''),
      reference: String(body.reference || ''),
      allocatedAmount: 0,
      status: 'Unallocated',
      createdBy: auth.user.username,
      createdAt: now,
    };

    if (!upsert(db, 'receipts', receipt)) return NextResponse.json({error:'Receipt could not be saved.'},{status:409});
    saveDb();

    return NextResponse.json({ success: true, receipt }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
