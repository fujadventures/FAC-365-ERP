import { NextRequest, NextResponse } from 'next/server';
import {authenticateFinance as authenticate,authenticateFinanceCsrf as authenticateCsrf} from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import { rows, str, newId, nowIso, type CostCenterRow } from '@/lib/finance-store';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  let list = rows<CostCenterRow>(db, 'cost_centers');
  const status = searchParams.get('status');
  if (status) list = list.filter(c => str(c.status) === status);
  return NextResponse.json(list);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    if (!body.name) return NextResponse.json({ error: 'name is required' }, { status: 400 });
    const db = await getDb();
    const code = String(body.code || '');
    if (code && rows<CostCenterRow>(db, 'cost_centers').some(c => str(c.code) === code)) {
      return NextResponse.json({ error: 'Cost center code already exists' }, { status: 409 });
    }
    const seq = rows<CostCenterRow>(db, 'cost_centers').length + 1;
    const now = nowIso();
    const cc = {
      id: newId('CC'),
      code: code || `CC-${String(seq).padStart(3, '0')}`,
      name: String(body.name),
      department: String(body.department || ''),
      manager: String(body.manager || ''),
      status: 'Active',
      createdAt: now,
      updatedAt: now,
    };
    upsert(db, 'cost_centers', cc);
    saveDb();
    return NextResponse.json({ success: true, costCenter: cc }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  const db = await getDb();
  db.run(`DELETE FROM cost_centers WHERE id = ?`, [id]);
  saveDb();
  return NextResponse.json({ success: true });
}
