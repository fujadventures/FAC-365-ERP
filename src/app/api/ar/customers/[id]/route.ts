import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, queryAll, upsert, remove, saveDb } from '@/lib/db';
import type { SqlJsDatabase } from '@/lib/finance-store';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  
  const { id } = await params;
  const db = await getDb();
  
  try {
    const stmt = db.prepare(`SELECT * FROM customers WHERE id = ?`);
    stmt.bind([id]);
    if (!stmt.step()) { stmt.free(); return NextResponse.json({ error: 'Customer not found' }, { status: 404 }); }
    const vals = stmt.get();
    stmt.free();
    
    const cols = ['id', 'code', 'name', 'nameAr', 'email', 'phone', 'address', 'trn', 'creditLimit', 'paymentTerms', 'currency', 'status', 'createdAt', 'updatedAt'];
    const customer: Record<string, any> = {};
    cols.forEach((c, i) => { customer[c] = vals[i]; });
    
    return NextResponse.json(customer);
  } catch {
    return NextResponse.json({ error: 'Failed to fetch customer' }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  
  const { id } = await params;
  const db = await getDb();
  
  try {
    const body = await req.json();
    const now = new Date().toISOString();
    
    const updateData: Record<string, any> = { updatedAt: now };
    const allowedFields = ['name', 'nameAr', 'email', 'phone', 'address', 'trn', 'creditLimit', 'paymentTerms', 'currency', 'status'];
    for (const f of allowedFields) {
      if (f in body) updateData[f] = body[f];
    }
    
    const stmt = db.prepare(`SELECT * FROM customers WHERE id = ?`);
    stmt.bind([id]);
    if (!stmt.step()) { stmt.free(); return NextResponse.json({ error: 'Customer not found' }, { status: 404 }); }
    stmt.free();
    
    const setClause = Object.keys(updateData).map(k => `"${k}" = ?`).join(', ');
    const values = Object.values(updateData);
    values.push(id);
    
    db.run(`UPDATE customers SET ${setClause} WHERE id = ?`, values);
    saveDb();
    
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  
  const { id } = await params;
  const db = await getDb();
  
  const stmt = db.prepare(`SELECT id FROM customers WHERE id = ?`);
  stmt.bind([id]);
  if (!stmt.step()) { stmt.free(); return NextResponse.json({ error: 'Customer not found' }, { status: 404 }); }
  stmt.free();
  
  remove(db, 'customers', id);
  saveDb();
  
  return NextResponse.json({ success: true });
}