import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, saveDb } from '@/lib/db';
import { buildEInvoice, prepareEInvoice, eInvoiceLog, type EInvoiceKind } from '@/lib/e-invoice';
import { vatProviderReadiness } from '@/lib/vat-provider';

/*
 * GET ?invoiceId= or ?creditNoteId= — the e-invoice file as it would be prepared now, and its status log.
 * GET with neither — the whole status log and whether a provider is connected.
 * POST { invoiceId | creditNoteId } — prepares the file and logs it. Nothing is sent: no provider is connected.
 */
const target = (p: { get(k: string): string | null } | Record<string, unknown>) => {
  const get = (k: string) => 'get' in p && typeof p.get === 'function' ? (p as { get(k: string): string | null }).get(k) : (p as Record<string, unknown>)[k];
  const credit = String(get('creditNoteId') || ''), invoice = String(get('invoiceId') || '');
  return credit ? { kind: 'credit' as EInvoiceKind, id: credit } : invoice ? { kind: 'invoice' as EInvoiceKind, id: invoice } : null;
};

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const db = await getDb();
  const t = target(new URL(req.url).searchParams);
  if (!t) return NextResponse.json({ provider: vatProviderReadiness(), log: eInvoiceLog(db) });
  try {
    return NextResponse.json({ ...buildEInvoice(db, t.kind, t.id), log: eInvoiceLog(db, t.id), provider: vatProviderReadiness() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'E-invoice failed' }, { status: 409 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }
  const t = target(body);
  if (!t) return NextResponse.json({ error: 'Choose an invoice or credit note.' }, { status: 400 });
  const db = await getDb();
  try {
    const result = prepareEInvoice(db, t.kind, t.id, auth.username);
    saveDb();
    return NextResponse.json({ ...result, provider: vatProviderReadiness() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'E-invoice failed' }, { status: 409 });
  }
}
