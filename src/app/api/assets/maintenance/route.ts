import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb, queryAll, queryById, upsert } from '@/lib/db';
import { newId, nowIso, str } from '@/lib/finance-store';
import { authenticateRequest, assetActor, assetError } from '@/lib/asset-api';
import { createMaintenancePlan, runMaintenanceDue, createWorkOrder, writeAssetAudit } from '@/lib/asset-ops';

export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  return NextResponse.json({
    items: queryAll(db, 'maintenance_plans'),
    links: queryAll(db, 'maintenance_plan_assets'),
  });
}

export async function POST(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const plan = createMaintenancePlan(db, body, actor);
    saveDb();
    return NextResponse.json({ success: true, plan }, { status: 201 });
  } catch (error) {
    return assetError(error);
  }
}

/**
 * PATCH /api/assets/maintenance
 * action: run-due (creates work orders for due plans) · pause · resume · make-work-order.
 */
export async function PATCH(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const action = String(body.action || 'run-due');
    if (action === 'run-due') {
      const created = runMaintenanceDue(db, actor, body.date ? String(body.date) : undefined);
      for (const wo of created) {
        writeAssetAudit(db, { entity: 'work_order', entityId: str(wo.id), action: 'Created automatically', actor, reason: 'maintenance plan due' });
      }
      saveDb();
      return NextResponse.json({ success: true, created });
    }
    const id = String(body.id || '');
    const plan = id ? queryById(db, 'maintenance_plans', id) : null;
    if (!plan) return NextResponse.json({ error: 'Plan not found.' }, { status: 404 });
    if (action === 'pause' || action === 'resume') {
      const next = { ...plan, status: action === 'pause' ? 'Paused' : 'On track', updatedAt: nowIso() };
      upsert(db, 'maintenance_plans', next);
      writeAssetAudit(db, { entity: 'maintenance_plan', entityId: id, action: action === 'pause' ? 'Paused' : 'Resumed', actor });
      saveDb();
      return NextResponse.json({ success: true, plan: next });
    }
    if (action === 'make-work-order') {
      const link = queryAll(db, 'maintenance_plan_assets').find(l => str(l.planId) === id);
      if (!link) return NextResponse.json({ error: 'Plan has no asset.' }, { status: 400 });
      const wo = createWorkOrder(db, {
        assetId: str(link.assetId), title: `${str(plan.name)} · manual`,
        description: `Work order from plan ${id}`, type: 'Preventive',
        priority: 'Medium', source: 'maintenance_plan', assignedTo: str(plan.assignedTo),
      }, actor);
      saveDb();
      return NextResponse.json({ success: true, workOrder: wo });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (error) {
    return assetError(error);
  }
}
