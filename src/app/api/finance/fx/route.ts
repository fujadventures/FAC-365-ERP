import { NextRequest, NextResponse } from 'next/server';
import {authenticateFinance as authenticate,authenticateFinanceCsrf as authenticateCsrf} from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import { rows, num, str, newId, nowIso, type ExchangeRateRow } from '@/lib/finance-store';

/** GET — list rates, or latest for a pair via ?base=&quote= */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  let rates = rows<ExchangeRateRow>(db, 'exchange_rates');

  const base = searchParams.get('base');
  const quote = searchParams.get('quote');
  if (base && quote) {
    rates = rates.filter(r => str(r.baseCurrency) === base && str(r.quoteCurrency) === quote);
    rates.sort((a, b) => str(b.rateDate).localeCompare(str(a.rateDate)));
    const latest = rates[0] || null;
    // Invert if the direct pair is missing.
    if (!latest && base && quote) {
      const inv = rows<ExchangeRateRow>(db, 'exchange_rates')
        .filter(r => str(r.baseCurrency) === quote && str(r.quoteCurrency) === base)
        .sort((a, b) => str(b.rateDate).localeCompare(str(a.rateDate)))[0];
      if (inv && num(inv.rate) > 0) {
        return NextResponse.json({ latest: { ...inv, rate: Math.round(1 / num(inv.rate) * 1000000) / 1000000 } });
      }
    }
    return NextResponse.json({ latest });
  }

  rates.sort((a, b) => str(b.rateDate).localeCompare(str(a.rateDate)));
  return NextResponse.json(rates);
}

/** POST — add an FX rate. */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const base = String(body.baseCurrency || '').toUpperCase();
    const quote = String(body.quoteCurrency || '').toUpperCase();
    const rate = num(body.rate);
    if (!base || !quote || rate <= 0) {
      return NextResponse.json({ error: 'baseCurrency, quoteCurrency and a positive rate are required' }, { status: 400 });
    }
    const db = await getDb();
    const row: ExchangeRateRow = {
      id: newId('FX'),
      baseCurrency: base,
      quoteCurrency: quote,
      rate,
      rateDate: String(body.rateDate || nowIso().slice(0, 10)),
      source: String(body.source || 'Manual'),
      createdAt: nowIso(),
    };
    upsert(db, 'exchange_rates', { ...row });
    saveDb();
    return NextResponse.json({ success: true, rate: row }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

/** DELETE — remove an FX rate by ?id= */
export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
  const db = await getDb();
  db.run(`DELETE FROM exchange_rates WHERE id = ?`, [id]);
  saveDb();
  return NextResponse.json({ success: true });
}
