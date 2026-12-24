import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import { generateCustomerCode } from '@/lib/ar-draft';
import { rows } from '@/lib/finance-store';

interface Customer {
  id: string;
  code: string;
  name: string;
  nameAr?: string;
  email?: string;
  phone?: string;
  address?: string;
  trn?: string;
  creditLimit: number;
  paymentTerms?: string;
  currency: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  
  const db = await getDb();
  const customers = rows<Customer>(db, 'customers');
  return NextResponse.json(customers);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  
  try {
    const body = await req.json();
    const db = await getDb();
    
    const code = body.code || generateCustomerCode(db);
    
    // Check for duplicate code
    const existing = db.exec(`SELECT id FROM customers WHERE code = ?`, [code]);
    if (existing[0]?.values?.length) {
      return NextResponse.json({ error: 'Customer code already exists' }, { status: 409 });
    }
    
    const now = new Date().toISOString();
    const customer = {
      id: `CUST-${Date.now().toString(36).toUpperCase()}`,
      code,
      name: body.name,
      nameAr: body.nameAr || '',
      email: body.email || '',
      phone: body.phone || '',
      address: body.address || '',
      trn: body.trn || '',
      creditLimit: Number(body.creditLimit) || 0,
      paymentTerms: body.paymentTerms || '',
      currency: body.currency || 'AED',
      status: body.status || 'Active',
      createdAt: now,
      updatedAt: now,
    };
    
    upsert(db, 'customers', customer);
    saveDb();
    
    return NextResponse.json({ success: true, customer }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}