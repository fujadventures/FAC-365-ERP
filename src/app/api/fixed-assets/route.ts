import { NextRequest, NextResponse } from 'next/server';
import {authenticateFinance as authenticate,authenticateFinanceCsrf as authenticateCsrf} from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import { round2 } from '@/lib/accounting';
import {
  rows, num, str, newId, today, nowIso, type FixedAssetRow,
} from '@/lib/finance-store';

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
