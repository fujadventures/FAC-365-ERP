import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, queryAll, upsert, saveDb } from '@/lib/db';
import { rows, postingLedgers, type BankAccountRow } from '@/lib/finance-store';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';

function ledgerAccount(db: Awaited<ReturnType<typeof getDb>>, id: unknown) {
  return postingLedgers(db)
    .find(a => (a.id === id || a.code === id) && a.type === 'Asset' && Number(a.isActive) === 1);
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  
  const db = await getDb();
  const accounts = queryAll(db, 'bank_accounts');
  return NextResponse.json(accounts);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  
  try {
    const body = await req.json();
    const db = await getDb();
    const now = new Date().toISOString();
    if (body.glAccountId && !ledgerAccount(db, body.glAccountId)) {
      return NextResponse.json({ error: 'Select an active asset ledger account.' }, { status: 400 });
    }
    
    const code = body.code || `BANK-${Date.now().toString(36).toUpperCase()}`;
    
    // Check duplicate
    const existing = db.exec(`SELECT id FROM bank_accounts WHERE code = ?`, [code]);
    if (existing[0]?.values?.length) {
      return NextResponse.json({ error: 'Bank account code already exists' }, { status: 409 });
    }
    
    const account = {
      id: `BANK-${Date.now().toString(36).toUpperCase()}`,
      code,
      name: body.name,
      bankName: body.bankName || '',
      accountNumber: body.accountNumber || '',
      iban: body.iban || '',
      currency: body.currency || 'AED',
      glAccountId: body.glAccountId || '',
      openingBalance: Number(body.openingBalance) || 0,
      currentBalance: Number(body.openingBalance) || 0,
      isActive: 1,
      createdAt: now,
    };
    
    upsert(db, 'bank_accounts', account);
    saveDb();
    
    return NextResponse.json({ success: true, account }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

/** Link an existing account created before the Banking form exposed the ledger link. */
export async function PATCH(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!canProcessPurchase(auth.user) && auth.user.dept !== 'Finance') {
    return NextResponse.json({ error: 'Finance access required.' }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  const db = await getDb();
  const bank = rows<BankAccountRow>(db, 'bank_accounts').find(a => a.id === body.id);
  if (!bank) return NextResponse.json({ error: 'Bank account not found.' }, { status: 404 });
  const account = ledgerAccount(db, body.glAccountId);
  if (!account) return NextResponse.json({ error: 'Select an active asset ledger account.' }, { status: 400 });
  if (bank.glAccountId === account.id || bank.glAccountId === account.code) {
    return NextResponse.json({ success: true });
  }
  if (bank.glAccountId) return NextResponse.json({ error: 'This bank account already has a ledger link.' }, { status: 409 });
  db.run('UPDATE bank_accounts SET glAccountId = ? WHERE id = ?', [account.id, bank.id]);
  saveDb();
  return NextResponse.json({ success: true });
}
