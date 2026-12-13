import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, saveDb } from '@/lib/db';

/*
 * Finance settings: approval limits, TRN/VAT defaults and the period lock.
 * One key/value table, so a new setting is additive and nothing is renamed.
 */

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const db = await getDb();
  const out: Record<string, string> = {};
  try {
    const r = db.exec('SELECT key, value FROM finance_settings');
    for (const row of r[0]?.values ?? []) out[String(row[0])] = String(row[1] ?? '');
  } catch { /* table not created yet */ }
  return NextResponse.json(out);
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    db.run('CREATE TABLE IF NOT EXISTS finance_settings (key TEXT PRIMARY KEY, value TEXT)');
    for (const [key, value] of Object.entries(body)) {
      db.run('INSERT OR REPLACE INTO finance_settings (key, value) VALUES (?, ?)', [key, String(value ?? '')]);
    }
    saveDb();
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
