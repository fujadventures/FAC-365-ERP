import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf, authenticate } from '@/lib/auth';
import { getAll, createOrUpdate, deleteById, bumpDataStamp } from '@/app/api/sync/store';
import {
  computeVATReturn, makeVATTransaction, computeVATAmount, computeTotalWithVAT,
  formatVATSummary, round2, DEFAULT_VAT_RATE,
} from '@/lib/vat';
import type { VATTransaction, VATReturn } from '@/types';

const VAT_TABLES = ['vat_transactions', 'vat_returns'];

async function requireAuth(req: NextRequest, roles?: string[]) {
  const auth = await authenticateCsrf(req, roles);
  if (auth instanceof NextResponse) return auth;
  return null;
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action') || 'list';
  const table = searchParams.get('table');

  if (action === 'list' && table && VAT_TABLES.includes(table)) {
    const data = await getAll(table);
    return NextResponse.json(data);
  }

  // Compute VAT return for a period from transactions
  if (action === 'compute-return') {
    const periodStart = searchParams.get('from') || '';
    const periodEnd = searchParams.get('to') || '';
    const trn = searchParams.get('trn') || undefined;
    const transactions = (await getAll('vat_transactions')) as unknown as VATTransaction[];
    const filtered = transactions.filter(t =>
      (!periodStart || t.date >= periodStart) && (!periodEnd || t.date <= periodEnd)
    );
    const vat = computeVATReturn(filtered, periodStart, periodEnd, trn);
    return NextResponse.json({ ...vat, summary: formatVATSummary(vat) });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}

export async function POST(req: NextRequest) {
  const err = await requireAuth(req, ['Super Admin', 'Manager', 'admin']);
  if (err) return err;
  try {
    const body = await req.json();
    const { action, table, data } = body;

    if (action === 'create-transaction' && table === 'vat_transactions' && data) {
      const tx = makeVATTransaction({
        id: data.id || `VAT-${Date.now().toString(36).toUpperCase()}`,
        date: data.date || new Date().toISOString().slice(0, 10),
        type: data.type,
        reference: data.reference || '',
        customerSupplier: data.customerSupplier || '',
        taxableAmount: data.taxableAmount || 0,
        vatRate: data.vatRate ?? DEFAULT_VAT_RATE,
        journalEntryId: data.journalEntryId,
      });
      const ok = await createOrUpdate(table, tx as unknown as Record<string, unknown>);
      if (!ok) return NextResponse.json({ error: 'Failed to save transaction' }, { status: 500 });
      bumpDataStamp(table);
      return NextResponse.json({ success: true, ...tx });
    }

    if (action === 'save-return' && table === 'vat_returns' && data) {
      const ret = data as unknown as VATReturn;
      if (!ret.id) ret.id = `VATRET-${Date.now().toString(36).toUpperCase()}`;
      ret.updatedAt = new Date().toISOString();
      const ok = await createOrUpdate(table, ret as unknown as Record<string, unknown>);
      if (!ok) return NextResponse.json({ error: 'Failed to save VAT return' }, { status: 500 });
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id: ret.id });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const err = await requireAuth(req, ['Super Admin']);
  if (err) return err;
  const { searchParams } = new URL(req.url);
  const table = searchParams.get('table');
  const id = searchParams.get('id');
  if (!table || !VAT_TABLES.includes(table) || !id) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const result = await deleteById(table, id);
  bumpDataStamp(table);
  return NextResponse.json({ success: result });
}
