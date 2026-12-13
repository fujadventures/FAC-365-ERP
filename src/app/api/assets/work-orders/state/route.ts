import { NextRequest, NextResponse } from 'next/server';
import { getDb, queryById, saveDb, upsert } from '@/lib/db';
import { nowIso, num, str, today } from '@/lib/finance-store';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';
import { authenticateRequest, assetActor, assetError } from '@/lib/asset-api';
import { approveWorkOrder, createWorkOrder, writeAssetAudit, writeAssetHistory } from '@/lib/asset-ops';

/**
 * POST /api/assets/work-orders/state
 * The Assets-owned work-order actions, because the legacy PUT only knows its
 * own Draft/Scheduled/Assigned/In Progress/On Hold/Completed codes.
 *
 * action: create | accept | assign | parts | done | status
 */
const TRANSITIONS: Record<string, { to: string; label: string; from: string[] }> = {
  accept: { to: 'Open', label: 'Fault accepted', from: ['Fault reported', 'Open', 'Draft'] },
  assign: { to: 'Assigned', label: 'Assigned', from: ['Fault reported', 'Open', 'Draft', 'Scheduled', 'On Hold'] },
  parts: { to: 'On Hold', label: 'Waiting for parts', from: ['Fault reported', 'Open', 'Draft', 'Scheduled', 'Assigned', 'In Progress'] },
  done: { to: 'Completed', label: 'Marked done', from: ['Open', 'Assigned', 'On Hold', 'In Progress', 'Scheduled', 'Fault reported'] },
};

const canWriteWorkOrders = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance');

export async function POST(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  if (!canWriteWorkOrders(guard.auth.user)) {
    return NextResponse.json({ error: 'The Assets team raises and moves work orders.' }, { status: 403 });
  }
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const action = String(body.action || '');

    if (action === 'create') {
      const assetId = String(body.assetId || '');
      const title = String(body.title || '').trim();
      if (!assetId) throw new Error('Choose the asset.');
      if (!title) throw new Error('Describe the problem.');
      const workOrder = createWorkOrder(db, {
        assetId,
        title,
        description: body.description ? String(body.description) : '',
        type: body.type ? String(body.type) : 'Repair',
        priority: body.priority ? String(body.priority) : 'Medium',
        assignedTo: body.assignedTo ? String(body.assignedTo) : '',
        estimatedCost: Number(body.estimatedCost) || 0,
        status: body.status ? String(body.status) : 'Open',
        source: String(body.source || 'manual'),
      }, actor);
      writeAssetAudit(db, { entity: 'work_order', entityId: str(workOrder.id), action: 'Raised', actor });
      saveDb();
      return NextResponse.json({ success: true, workOrder }, { status: 201 });
    }

    const id = String(body.id || '');
    if (!id) throw new Error('Work order id is required.');
    const existing = queryById(db, 'work_orders', id);
    if (!existing) throw new Error('Work order not found.');

    if (action === 'edit') {
      const next: Record<string, unknown> = {
        ...existing,
        title: body.title !== undefined ? String(body.title) : str(existing.title),
        description: body.description !== undefined ? String(body.description) : str(existing.description),
        type: body.type !== undefined ? String(body.type) : str(existing.type),
        priority: body.priority !== undefined ? String(body.priority) : str(existing.priority),
        assignedTo: body.assignedTo !== undefined ? String(body.assignedTo) : str(existing.assignedTo),
        estimatedCost: body.estimatedCost !== undefined ? Number(body.estimatedCost) || 0 : num(existing.estimatedCost),
        updatedAt: nowIso(),
      };
      if (!upsert(db, 'work_orders', next)) throw new Error('Work order save failed.');
      writeAssetAudit(db, { entity: 'work_order', entityId: id, action: 'Edited', actor });
      saveDb();
      return NextResponse.json({ success: true, workOrder: next });
    }

    if (action === 'status') {
      const to = String(body.status || '');
      if (!to) throw new Error('Choose a status.');
      const next = { ...existing, status: to, updatedAt: nowIso() };
      upsert(db, 'work_orders', next);
      writeAssetAudit(db, { entity: 'work_order', entityId: id, action: `Status: ${to}`, actor });
      saveDb();
      return NextResponse.json({ success: true, workOrder: next });
    }

    const transition = TRANSITIONS[action];
    if (!transition) return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
    if (!transition.from.includes(str(existing.status))) {
      throw new Error(`A work order that is ${str(existing.status)} cannot be moved to ${transition.label}.`);
    }

    let warranty: { covered: boolean; message?: string; provider?: string } | null = null;
    if (action === 'accept') {
      // Repair approval checks the cover first: a covered job files a claim.
      warranty = approveWorkOrder(db, id, actor);
    }

    const assignedTo = body.assignedTo !== undefined ? String(body.assignedTo) : str(existing.assignedTo);
    if (action === 'assign' && !assignedTo) throw new Error('Choose who the job is assigned to.');

    const next: Record<string, unknown> = {
      ...(action === 'accept' ? (queryById(db, 'work_orders', id) as Record<string, unknown>) : existing),
      status: transition.to,
      assignedTo,
      ...(action === 'done' ? { completedDate: today() } : {}),
      updatedAt: nowIso(),
    };
    if (!upsert(db, 'work_orders', next)) throw new Error('Work order save failed.');
    writeAssetAudit(db, {
      entity: 'work_order', entityId: id, assetNo: str(next.assetTag),
      action: transition.label, actor, reason: body.reason ? String(body.reason) : undefined,
    });
    writeAssetHistory(db, {
      assetId: str(next.assetId), assetName: str(next.assetName), action: transition.label, actor,
      details: str(next.title),
    });
    saveDb();
    return NextResponse.json({ success: true, workOrder: next, warranty });
  } catch (error) {
    return assetError(error);
  }
}
