import { NextRequest, NextResponse } from 'next/server';
import {authenticateFinance as authenticate,authenticateFinanceCsrf as authenticateCsrf} from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import { round2 } from '@/lib/accounting';
import {
  rows, num, str, newId, today, nowIso, postingLedgers, type FixedAssetRow,
} from '@/lib/finance-store';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);

  let assets = rows<FixedAssetRow>(db, 'fixed_assets');

  const status = searchParams.get('status');
  if (status) assets = assets.filter(a => str(a.status) === status);
  const category = searchParams.get('category');
  if (category) assets = assets.filter(a => str(a.category) === category);
  const costCenter = searchParams.get('costCenter');
  if (costCenter) assets = assets.filter(a => str(a.costCenter) === costCenter);

  return NextResponse.json(assets);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    if (!body.name) {
      return NextResponse.json({ error: 'name is required' }, { status: 400 });
    }

    const db = await getDb();
    const now = nowIso();

    const assetNo = String(body.assetNo || `FA-${Date.now().toString(36).toUpperCase()}`);
    const duplicate = rows<FixedAssetRow>(db, 'fixed_assets')
      .some(a => str(a.assetNo) === assetNo);
    if (duplicate) {
      return NextResponse.json({ error: 'Asset number already exists' }, { status: 409 });
    }

    const purchaseCost = Number(body.purchaseCost), salvageValue = Number(body.salvageValue ?? 0), usefulLife = Number(body.usefulLife ?? 5);
    if (!String(body.name || '').trim() || !Number.isFinite(purchaseCost) || purchaseCost <= 0 || !Number.isFinite(salvageValue) || salvageValue < 0 || salvageValue > purchaseCost || !Number.isFinite(usefulLife) || usefulLife <= 0) return NextResponse.json({ error: 'Provide a positive purchase cost and useful life; salvage value must be between zero and purchase cost.' }, { status: 400 });
    const asset = {
      id: newId('FA'),
      assetNo,
      name: String(body.name),
      category: String(body.category || ''),
      costCenter: String(body.costCenter || ''),
      purchaseDate: String(body.purchaseDate || today()),
      purchaseCost,
      salvageValue: num(body.salvageValue),
      usefulLife: num(body.usefulLife) || 5,
      depreciationMethod: String(body.depreciationMethod || 'StraightLine'),
      depreciationRate: num(body.depreciationRate),
      accumulatedDepreciation: 0,
      netBookValue: purchaseCost,
      location: String(body.location || ''),
      custodian: String(body.custodian || ''),
      status: 'Active',
      glAssetAccountId: String(body.glAssetAccountId || ''),
      glDepreciationAccountId: String(body.glDepreciationAccountId || ''),
      glAccumDepAccountId: String(body.glAccumDepAccountId || ''),
      createdAt: now,
      updatedAt: now,
    };

    upsert(db, 'fixed_assets', asset);
    saveDb();

    return NextResponse.json({ success: true, asset }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

/**
 * PATCH — edit an asset (audit: Fixed Assets edit).
 * Finance staff change its description, place and custodian. A Finance manager
 * also sets its GL accounts (needed before depreciation can post) and, while no
 * depreciation has been posted on it, its cost, life, salvage value and method.
 * Disposed assets stay read-only. Depreciation and book value stay server-derived.
 */
export async function PATCH(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }
  const db = await getDb();
  const current = rows<FixedAssetRow>(db, 'fixed_assets').find(a => str(a.id) === String(body.id || ''));
  if (!current) return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
  if (str(current.status) === 'Disposed') return NextResponse.json({ error: 'Disposed assets are read-only; they are kept for the audit trail.' }, { status: 409 });

  const given = (key: string) => body[key] !== undefined && String(body[key] ?? '') !== String((current as unknown as Record<string, unknown>)[key] ?? '');
  const manager = canProcessPurchase(auth.user);
  const depreciated = num(current.accumulatedDepreciation) > 0
    || (() => {
      const posted = new Set(rows<Record<string, unknown>>(db, 'depreciation_runs').filter(r => str(r.status) === 'Posted').map(r => str(r.id)));
      return rows<Record<string, unknown>>(db, 'depreciation_lines').some(l => str(l.assetId) === str(current.id) && posted.has(str(l.runId)));
    })();
  const next: Record<string, unknown> = { ...current };

  for (const key of ['name', 'category', 'costCenter', 'location', 'custodian']) if (given(key)) next[key] = String(body[key] ?? '').trim();
  if (!String(next.name || '').trim()) return NextResponse.json({ error: 'The asset needs a name.' }, { status: 400 });

  const glKeys = ['glAssetAccountId', 'glDepreciationAccountId', 'glAccumDepAccountId'] as const;
  const glTypes: Record<string, string> = { glAssetAccountId: 'Asset', glDepreciationAccountId: 'Expense', glAccumDepAccountId: 'Asset' };
  const ledgers = postingLedgers(db);
  for (const key of glKeys) {
    if (!given(key)) continue;
    if (!manager) return NextResponse.json({ error: 'Only a Finance manager can set an asset’s GL accounts.' }, { status: 403 });
    const value = String(body[key] || '');
    // Filling an empty account is always allowed; moving a used account would strand its balance.
    if (str(current[key]) && depreciated) return NextResponse.json({ error: 'This asset already has depreciation on its GL accounts. Ask your accountant for a reclassification journal instead.' }, { status: 409 });
    const account = ledgers.find(a => str(a.id) === value || str(a.code) === value);
    // postingLedgers reads a chart row's isActive 0 as 1, so check the chart itself too.
    const chart = account && rows<Record<string, unknown>>(db, 'chart_of_accounts').find(a => str(a.id) === str(account.chartOfAccountId || account.id));
    if (!account || Number(account.isActive ?? 1) === 0 || (chart && Number(chart.isActive ?? 1) === 0) || str(account.type) !== glTypes[key]) return NextResponse.json({ error: `Choose an active ${glTypes[key]} account for ${key === 'glAssetAccountId' ? 'the asset' : key === 'glDepreciationAccountId' ? 'depreciation expense' : 'accumulated depreciation'}.` }, { status: 400 });
    next[key] = str(account.id);
  }

  const moneyKeys = ['purchaseCost', 'salvageValue', 'usefulLife', 'depreciationMethod', 'depreciationRate', 'purchaseDate'];
  if (moneyKeys.some(given)) {
    if (!manager) return NextResponse.json({ error: 'Only a Finance manager can change an asset’s cost, life or method.' }, { status: 403 });
    if (depreciated) return NextResponse.json({ error: 'This asset already has depreciation. Revalue it through a fixed-asset adjustment so the change is approved and journaled.' }, { status: 409 });
    for (const key of moneyKeys) if (given(key)) next[key] = ['depreciationMethod', 'purchaseDate'].includes(key) ? String(body[key]) : Number(body[key]);
    const cost = num(next.purchaseCost), salvage = num(next.salvageValue), life = num(next.usefulLife);
    if (!(cost > 0) || salvage < 0 || salvage > cost || !(life > 0) || !['StraightLine', 'DecliningBalance'].includes(str(next.depreciationMethod)) || !/^\d{4}-\d{2}-\d{2}$/.test(str(next.purchaseDate)))
      return NextResponse.json({ error: 'Provide a positive cost and useful life, a salvage value between zero and the cost, a method and a purchase date.' }, { status: 400 });
    next.netBookValue = round2(cost - num(current.accumulatedDepreciation));
  }

  next.updatedAt = nowIso();
  if (!upsert(db, 'fixed_assets', next)) return NextResponse.json({ error: 'The asset could not be saved.' }, { status: 500 });
  saveDb();
  return NextResponse.json({ success: true, asset: next });
}
