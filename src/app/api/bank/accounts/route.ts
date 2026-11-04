import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, queryAll, upsert, remove, saveDb } from '@/lib/db';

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