import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb, queryAll, queryById, upsert } from '@/lib/db';
import { newId, nowIso, num, str } from '@/lib/finance-store';
import { authenticateRequest, assetActor, assetError } from '@/lib/asset-api';
import {
  saveAsset, setAssetStatus, quarantineAsset, scanAsset, printTags, patchAsset, kpiSnapshot,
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

/**
 * POST /api/assets/ops — create/edit asset, change status, quarantine, scan,
 * print tags or record a meter reading. Every mutation is audited.
 */
export async function POST(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const action = String(body.action || 'save');
    let result: unknown;
    if (action === 'save' || action === 'create' || action === 'edit') {
      result = saveAsset(db, (body.asset as Record<string, unknown>) || body, actor);
    } else if (action === 'status') {
      result = setAssetStatus(db, String(body.id), String(body.status), actor, body.reason ? String(body.reason) : undefined);
    } else if (action === 'quarantine') {
      result = quarantineAsset(db, String(body.id), String(body.reason || 'Quarantined'), actor);
    } else if (action === 'scan') {
      result = scanAsset(db, String(body.id), actor);
    } else if (action === 'print-tags') {
      result = printTags(db, Array.isArray(body.assetIds) ? (body.assetIds as unknown[]).map(String) : [], actor);
    } else if (action === 'meter') {
      const asset = queryAll(db, 'assets').find(a => str(a.id) === String(body.id));
      if (!asset) throw new Error('Asset not found.');
      const meterType = String(body.meterType || 'uses');
      const value = num(body.value);
      upsert(db, 'asset_meter_readings', {
        id: newId('AMR'), assetId: String(body.id), type: meterType, value,
        date: String(body.date || new Date().toISOString().slice(0, 10)),
        byPerson: actor.username, notes: String(body.notes || ''),
      });
      result = patchAsset(db, String(body.id), {
        meterType, meterValue: value,
        ...(meterType === 'uses' ? { usageCount: value } : {}),
      }, actor, 'Meter reading');
    } else if (action === 'handover') {
      const asset = queryById(db, 'assets', String(body.id));
      if (!asset) throw new Error('Asset not found.');
      if (str(asset.quarantineStatus) === 'quarantined') throw new Error('Quarantined gear cannot be issued.');
      const next = patchAsset(db, String(body.id), {
        status: 'Issued',
        custodian: String(body.custodian || asset.custodian || ''),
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
        status: damaged ? 'Under repair' : 'In service',
        custodian: '',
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
    } else if (action === 'files') {
      result = patchAsset(db, String(body.id), {
        files: JSON.stringify(Array.isArray(body.files) ? body.files : []),
      }, actor, 'Documents updated');
    } else {
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    }
    saveDb();
    return NextResponse.json({ success: true, result });
  } catch (error) {
    return assetError(error);
  }
}
