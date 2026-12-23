import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb, queryAll, queryById } from '@/lib/db';
import { nowIso, num, str } from '@/lib/finance-store';
import { authenticateRequest, assetActor, assetError, assetWriter, moved } from '@/lib/asset-api';
import { isGone, issueBlocks, itemsOut } from '@/lib/asset-rules';
import { dubaiToday, tableRows } from '@/lib/marketing-server';
import {
  saveAsset, setAssetStatus, quarantineAsset, patchAsset, kpiSnapshot,
  createWorkOrder, isLifeSafety, usageLimitReached, writeAssetHistory,
} from '@/lib/asset-ops';

/** GET /api/assets/ops — list/filter assets, or ?view=kpis for KPI numbers. */
export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  const { searchParams } = new URL(req.url);
  if (searchParams.get('view') === 'kpis') return NextResponse.json(kpiSnapshot(db));
  if (searchParams.get('view') === 'history') {
    const id = searchParams.get('id') || '';
    const items = queryAll(db, 'asset_history')
      .filter(entry => str(entry.assetId) === id)
      .sort((a, b) => str(b.date).localeCompare(str(a.date)));
    return NextResponse.json({ items });
  }
  if (searchParams.get('view') === 'kits') {
    return NextResponse.json({
      items: queryAll(db, 'asset_kits'),
      links: queryAll(db, 'asset_kit_items'),
    });
  }

  let list = queryAll(db, 'assets');
  const q = (searchParams.get('q') || '').toLowerCase();
  if (q) {
    list = list.filter(a => `${str(a.id)} ${str(a.name)} ${str(a.assetTag)} ${str(a.cat)} ${str(a.location)} ${str(a.custodian)}`.toLowerCase().includes(q));
  }
  for (const [param, col] of [['status', 'status'], ['category', 'cat'], ['location', 'location'], ['custodian', 'custodian']] as const) {
    const value = searchParams.get(param);
    if (value) list = list.filter(a => str(a[col]) === value);
  }
  return NextResponse.json({ items: list, total: list.length, kpis: kpiSnapshot(db) });
}

/** POST /api/assets/ops — what the IT devices page does to the shared register. Every change is audited. */
export async function POST(req: NextRequest) {
  const guard = await assetWriter(req);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const action = String(body.action || 'save');
    let result: unknown;
    // IT adds and hands out its devices here; every other change belongs to the Assets pages.
    if (!['create', 'handover', 'return', 'repair', 'status'].includes(action)) return moved();
    if (action !== 'create') {
      const asset = queryById(db, 'assets', String(body.id));
      if (!asset) throw new Error('Asset not found.');
      if (isGone(asset)) return NextResponse.json({ error: 'This asset has left the register.' }, { status: 409 });
      if (tableRows(db, 'asset_requests').some(request => itemsOut(request).some(item => item.assetId === asset.id))) return NextResponse.json({ error: 'This asset is out on a request. Take it back on the Assets Requests page first.' }, { status: 409 });
      if (action === 'status' && !['Lost', 'Retired'].includes(String(body.status))) return moved();
      if (action === 'handover') {
        const why = issueBlocks({ ...asset, status: str(asset.status) === 'Issued' ? 'Active' : asset.status }, dubaiToday());
        if (why.length) return NextResponse.json({ error: why.join(' ') }, { status: 409 });
      }
    }
    if (action === 'create') {
      const asset = { ...((body.asset as Record<string, unknown>) || body) };
      if (!str(asset.name)) throw new Error('Enter the asset name.');
      if (asset.id && queryById(db, 'assets', String(asset.id))) return moved();
      result = saveAsset(db, { ...asset, assetTag: str(asset.assetTag) || null, assignedTo: str(asset.custodian) || null }, actor);
    } else if (action === 'status') {
      result = setAssetStatus(db, String(body.id), String(body.status), actor, body.reason ? String(body.reason) : undefined);
    } else if (action === 'handover') {
      const asset = queryById(db, 'assets', String(body.id));
      if (!asset) throw new Error('Asset not found.');
      if (str(asset.quarantineStatus) === 'quarantined') throw new Error('Quarantined gear cannot be issued.');
      const next = patchAsset(db, String(body.id), {
        status: 'Issued',
        custodian: String(body.custodian || asset.custodian || ''),
        assignedTo: String(body.custodian || asset.custodian || ''),
        assignedEmp: str(queryAll(db, 'employees').find(person => str(person.name) === String(body.custodian || ''))?.id) || null,
        location: body.location !== undefined ? String(body.location) : str(asset.location),
        usageCount: num(asset.usageCount) + 1,
        lastScannedAt: nowIso(),
      }, actor, 'Issued');
      writeAssetHistory(db, {
        assetId: String(body.id), assetName: str(asset.name), action: 'Issued', actor,
        details: `Handed to ${String(body.custodian || asset.custodian || 'custodian')}`,
      });
      if (isLifeSafety(next) && usageLimitReached(next)) {
        quarantineAsset(db, String(body.id), 'Use limit reached', actor);
      }
      result = queryById(db, 'assets', String(body.id));
    } else if (action === 'return') {
      const asset = queryById(db, 'assets', String(body.id));
      if (!asset) throw new Error('Asset not found.');
      const condition = String(body.condition || 'Good');
      const damaged = /damaged|poor|fail/i.test(condition);
      patchAsset(db, String(body.id), {
        status: damaged ? 'Under repair' : 'Active',
        custodian: null, assignedTo: null, assignedEmp: null,
        lastScannedAt: nowIso(),
      }, actor, 'Returned');
      writeAssetHistory(db, {
        assetId: String(body.id), assetName: str(asset.name), action: 'Returned', actor,
        details: `Condition: ${condition}`,
      });
      let workOrderId = '';
      if (damaged) {
        const wo = createWorkOrder(db, {
          assetId: String(body.id),
          title: `Repair after return · ${str(asset.name)}`,
          description: `Returned damaged: ${condition}`,
          type: 'Repair', priority: 'High', source: 'return',
        }, actor);
        workOrderId = str(wo.id);
      }
      result = { asset: queryById(db, 'assets', String(body.id)), workOrderId };
    } else if (action === 'repair') {
      const asset = queryById(db, 'assets', String(body.id));
      if (!asset) throw new Error('Asset not found.');
      patchAsset(db, String(body.id), { status: 'Under repair' }, actor, 'Sent to repair', body.reason ? String(body.reason) : undefined);
      writeAssetHistory(db, {
        assetId: String(body.id), assetName: str(asset.name), action: 'Sent to repair', actor,
        details: String(body.reason || ''),
      });
      result = queryById(db, 'assets', String(body.id));
    } else {
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    }
    saveDb();
    return NextResponse.json({ success: true, result });
  } catch (error) {
    return assetError(error);
  }
}
