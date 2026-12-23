import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, upsert, saveDb, queryAll, queryById } from '@/lib/db';
import { APPROVAL_TYPES } from '@/lib/asset-server';
import { rows, num, str, newId, nowIso } from '@/lib/finance-store';
import {
  DEFAULT_ASSET_WORKFLOWS,
  applyAssetWorkflowAction,
  availableAssetActions,
  assetRolesForUser,
  ASSET_ROLE_LABELS,
  type AssetTransactionType,
  type AssetWorkflowAction,
  type AssetActor,
} from '@/lib/asset-workflow';

/* ════════════════════════════════════════════════════════════════════════════════
   ASSET APPROVAL WORKFLOW API
   Persists approval-engine transactions (asset_transactions), the append-only
   approval history (asset_transaction_steps), field-level audit entries
   (asset_audit_log), and the in-app notification feed (asset_notifications).
   Workflow transition rules live in @/lib/asset-workflow — this route only
   loads/saves state and enforces authentication. It never bypasses the engine.
════════════════════════════════════════════════════════════════════════════════ */

/** Approvals of the Assets pages share this table and are decided only at /assets/approvals. */
const ownApproval = (txn: Record<string, unknown>) => (APPROVAL_TYPES as readonly string[]).includes(String(txn.type || ''));

interface UserLike {
  name?: string;
  username?: string;
  role?: string;
  dept?: string;
}

function actorFor(auth: { user: UserLike; username: string }): AssetActor {
  const user = auth.user || {};
  return {
    name: String(user.name || auth.username || 'unknown'),
    role: String(user.role || ''),
    dept: String(user.dept || ''),
    username: String(auth.username || user.username || ''),
    roles: assetRolesForUser(user),
  };
}

/** Append-only audit write. Old/new values are JSON-stringified scalars/objects. */
function logAudit(
  db: Awaited<ReturnType<typeof getDb>>,
  entry: {
    entity: string;
    entityId: string;
    assetNo?: string;
    action: string;
    field?: string;
    oldValue?: unknown;
    newValue?: unknown;
    actor: string;
    actorRole?: string;
    reason?: string;
    correlationId?: string;
  },
): void {
  try {
    const str2 = (v: unknown): string | null =>
      v === undefined || v === null ? null
      : typeof v === 'object' ? JSON.stringify(v)
      : String(v);
    upsert(db, 'asset_audit_log', {
      id: newId('AAL'),
      entity: entry.entity,
      entityId: entry.entityId,
      assetNo: entry.assetNo || null,
      action: entry.action,
      field: entry.field || null,
      oldValue: str2(entry.oldValue),
      newValue: str2(entry.newValue),
      actor: entry.actor,
      actorRole: entry.actorRole || null,
      reason: entry.reason || null,
      correlationId: entry.correlationId || null,
      createdAt: nowIso(),
    });
  } catch (e) {
    // Audit failures must not corrupt the transaction, but must be visible.
    console.error('[asset-workflow] audit write failed:', e);
  }
}

/** Best-effort in-app notification on pending approval handoffs. */
function notifyPendingApproval(
  db: Awaited<ReturnType<typeof getDb>>,
  txn: { id: string; ref: string; type: string; assetNo?: string; assetName?: string },
  nextApproverRole: string,
  slaDays: number,
): void {
  if (!nextApproverRole) return;
  try {
    const roleLabel = ASSET_ROLE_LABELS[nextApproverRole as keyof typeof ASSET_ROLE_LABELS] || nextApproverRole;
    upsert(db, 'asset_notifications', {
      id: newId('ANOT'),
      ruleId: 'approval-pending',
      type: 'approval-pending',
      priority: 'normal',
      title: `Approval Required: ${txn.type}`,
      message: `New approval request ${txn.ref} waiting for ${roleLabel}` +
        (txn.assetNo ? ` on asset ${txn.assetNo}` : '') +
        (txn.assetName ? ` (${txn.assetName})` : '') +
        (slaDays ? `. SLA: ${slaDays} days.` : '.'),
      recipientUser: `role:${nextApproverRole}`,
      recipientRole: nextApproverRole,
      assetId: txn.assetNo || null,
      assetNo: txn.assetNo || null,
      transactionId: txn.id,
      referenceType: 'approval',
      channels: JSON.stringify(['inapp']),
      emailSent: 0,
      read: 0,
      dismissed: 0,
      dedupeKey: `approval-pending-${txn.id}-${nextApproverRole}`,
      metadata: JSON.stringify({ ref: txn.ref, type: txn.type, slaDays }),
      createdAt: nowIso(),
    });
    // Notify the requester too, when they have an account to read it in-app.
  } catch (e) {
    console.error('[asset-workflow] notification write failed:', e);
  }
}

function parsePayload(row: Record<string, unknown>): Record<string, unknown> {
  try {
    const raw = row.payload;
    if (typeof raw === 'string') return JSON.parse(raw) as Record<string, unknown>;
    if (raw && typeof raw === 'object') return raw as Record<string, unknown>;
  } catch { /* malformed → treated as fresh */ }
  return {};
}

/** Resolve the caller's auth headers so this route can re-use internal
 *  business services (disposal) instead of duplicating their logic. */
async function callInternalService(
  req: NextRequest,
  path: string,
  body: Record<string, unknown>,
): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const url = `${req.nextUrl.origin}${path}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: req.headers.get('cookie') || '',
      'x-csrf-token': req.headers.get('x-csrf-token') || '',
    },
    body: JSON.stringify(body),
  });
  let json: Record<string, unknown> | null = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}

/**
 * Real-world effects of the `Execute` action, applied only after the engine
 * authorizes it. Failures reject the Execute (no silent success).
 *  - asset-transfer  → moves the asset to the approved location/custodian
 *  - asset-disposal  → runs the audited disposal service (status + GL journal)
 */
async function executeTransactionEffects(
  req: NextRequest,
  db: Awaited<ReturnType<typeof getDb>>,
  txn: Record<string, unknown>,
  payload: Record<string, unknown>,
  actor: AssetActor,
): Promise<{ error?: string; effect?: string }> {
  const type = str(txn.type);
  const assetId = str(txn.assetId);

  if (type === 'asset-transfer') {
    if (!assetId) return { };
    const current = queryById(db, 'fixed_assets', assetId);
    if (!current) return { error: 'Asset no longer exists' };
    const newLocation = String(payload.newLocation ?? '');
    const newCustodian = String(payload.newCustodian ?? '');
    if (!newLocation && !newCustodian) return {};
    upsert(db, 'fixed_assets', {
      id: assetId,
      location: newLocation || str(current.location),
      custodian: newCustodian || str(current.custodian),
      updatedAt: nowIso(),
    });
    logAudit(db, {
      entity: 'fixed_asset',
      entityId: assetId,
      assetNo: str(txn.assetNo),
      action: 'Transferred (workflow executed)',
      field: 'location',
      oldValue: { location: current.location, custodian: current.custodian },
      newValue: { location: newLocation || current.location, custodian: newCustodian || current.custodian },
      actor: actor.name,
      actorRole: actor.role,
      correlationId: str(txn.id),
    });
    return { effect: 'Asset transferred to approved location/custodian.' };
  }

  if (type === 'asset-disposal') {
    const assetId2 = str(txn.assetId);
    if (!assetId2) return { };
    const res = await callInternalService(req, '/api/fixed-assets/disposal', {
      action: 'dispose',
      assetId: assetId2,
      disposalDate: String(payload.disposalDate ?? today2()),
      disposalValue: Number(payload.disposalValue ?? 0),
    });
    if (res.status >= 300 || !res.json || res.json.error) {
      return { error: `Disposal service failed: ${String(res.json?.error || res.status)}` };
    }
    logAudit(db, {
      entity: 'fixed_asset',
      entityId: assetId2,
      assetNo: str(txn.assetNo),
      action: 'Disposal posted (workflow executed)',
      field: 'status',
      oldValue: { status: 'Active' },
      newValue: { status: 'Disposed', disposalValue: Number(payload.disposalValue ?? 0) },
      actor: actor.name,
      actorRole: actor.role,
      correlationId: str(txn.id),
    });
    return { effect: 'Disposal posted to the general ledger.' };
  }

  return {};
}

function today2(): string {
  return new Date().toISOString().slice(0, 10);
}

/* ════════════════════════════════════════════════════════════════════════════════
   GET — approval queue / transaction detail
════════════════════════════════════════════════════════════════════════════════ */

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  // Single transaction with steps + what the caller may do next
  if (id) {
    const txn = rows<Record<string, unknown>>(db, 'asset_transactions').find(t => str(t.id) === id && !ownApproval(t));
    if (!txn) return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });
    const steps = queryAll(db, 'asset_transaction_steps').filter(s => str(s.transactionId) === id);
    const audit = queryAll(db, 'asset_audit_log').filter(a =>
      str(a.entityId) === id || (str(a.entity) === 'asset_transaction' && str(a.correlationId) && steps.some(s => str(s.date) === str(a.correlationId))),
    );
    const payload = parsePayload(txn);
    const transaction = { ...payload, id: id, type: str(txn.type) } as never;
    const available = availableAssetActions({
      transaction,
      actor: actorFor(auth),
      config: DEFAULT_ASSET_WORKFLOWS[str(txn.type) as AssetTransactionType],
    });
    return NextResponse.json({ transaction: { ...txn, payload }, steps, audit, availableActions: available });
  }

  // Queue list with server-side filters
  let list = rows<Record<string, unknown>>(db, 'asset_transactions').filter(t => !ownApproval(t));
  const type = searchParams.get('type');
  if (type) list = list.filter(t => str(t.type) === type);
  const stage = searchParams.get('stage');
  if (stage) list = list.filter(t => str(t.stage) === stage);
  const assetNo = searchParams.get('assetNo');
  if (assetNo) list = list.filter(t => str(t.assetNo) === assetNo);

  const mine = searchParams.get('mine') === '1';
  if (mine) {
    const actor = actorFor(auth);
    const isAdmin = actor.roles.includes('asset-admin');
    if (!isAdmin) {
      // Least-privilege queue: only stages the user's roles can act on.
      const approverRoles = actor.roles;
      list = list.filter(t =>
        approverRoles.includes(str(t.currentApprover) as never) ||
        (str(t.delegatedTo) && str(t.delegatedTo) === actor.name) ||
        str(t.createdBy) === actor.name,
      );
    }
  }

  const openOnly = searchParams.get('open') === '1';
  if (openOnly) {
    const closed = new Set(['completed', 'rejected', 'cancelled', 'approved', 'executed']);
    list = list.filter(t => !closed.has(str(t.stage)));
  }

  const limit = Math.min(Math.max(num(searchParams.get('limit')) || 100, 1), 500);
  const offset = Math.max(num(searchParams.get('offset')) || 0, 0);
  return NextResponse.json({
    items: list.slice(offset, offset + limit),
    total: list.length,
    offset,
    limit,
  });
}

/* ════════════════════════════════════════════════════════════════════════════════
   POST — initiate a new transaction or act on an existing one
   Body: { action: 'initiate', transaction: {...} }
      or { id: string, action: AssetWorkflowAction, reason?, comment?, delegateTo?, slaDays? }
════════════════════════════════════════════════════════════════════════════════ */

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const actor = actorFor(auth);
  const db = await getDb();

  /* -- Initiate ---------------------------------------------------------- */
  if (body.action === 'initiate') {
    const tx = (body.transaction || {}) as Record<string, unknown>;
    const type = String(tx.type || '') as AssetTransactionType;
    if (!DEFAULT_ASSET_WORKFLOWS[type]) {
      return NextResponse.json({ error: `Unknown transaction type: ${type}` }, { status: 400 });
    }
    if (!tx.assetId && !tx.assetNo) {
      return NextResponse.json({ error: 'At least one of assetId or assetNo is required' }, { status: 400 });
    }

    const txnId = newId('AXT');
    const ref = `${String(tx.refPrefix || type.toUpperCase()).slice(0, 12)}-${txnId}`;
    const { action: _dropAction, type: _dropType, refPrefix: _dropRef, ...extra } = tx as Record<string, unknown>;
    const transaction = {
      ...extra,
      id: txnId,
      type,
      assetId: str(tx.assetId),
      assetNo: str(tx.assetNo),
      assetName: str(tx.assetName),
      assetValue: num(tx.assetValue),
      companyId: str(tx.companyId),
      departmentId: str(tx.departmentId),
      categoryId: str(tx.categoryId),
      isITAsset: tx.isITAsset === true,
      isIntercompany: tx.isIntercompany === true,
      isRevaluation: tx.isRevaluation === true,
      isDisposal: tx.isDisposal === true,
      financialImpact: tx.financialImpact === true,
      custodianChange: tx.custodianChange === true,
      metadata: {},
    };

    const result = applyAssetWorkflowAction({
      transaction: transaction as never,
      action: 'Submit',
      actor,
      config: DEFAULT_ASSET_WORKFLOWS[type],
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error, requiresReason: result.requiresReason }, { status: 400 });
    }

    const staged = { ...transaction, ...result.patch } as never;
    const slaDays = DEFAULT_ASSET_WORKFLOWS[type].stages.find(s => s.order === 1)?.slaDays || 0;
    upsert(db, 'asset_transactions', {
      id: txnId,
      ref,
      type,
      status: str((staged as never as Record<string, unknown>).status) || result.toStatus,
      stage: result.toStage,
      currentApprover: str(result.nextApprover),
      assignedApprover: '',
      delegatedTo: '',
      slaDueDate: str((staged as never as Record<string, unknown>).approverDueDate),
      escalationLevel: 0,
      assetId: str(tx.assetId),
      assetNo: str(tx.assetNo),
      assetName: str(tx.assetName),
      transactionValue: num(tx.assetValue),
      companyId: str(tx.companyId),
      departmentId: str(tx.departmentId),
      categoryId: str(tx.categoryId),
      payload: JSON.stringify(staged),
      createdBy: actor.name,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
    upsert(db, 'asset_transaction_steps', { id: newId('AXS'), transactionId: txnId, ...result.step });
    logAudit(db, {
      entity: 'asset_transaction',
      entityId: txnId,
      assetNo: str(tx.assetNo),
      action: 'Workflow Initiated',
      newValue: { type, stage: result.toStage },
      actor: actor.name,
      actorRole: actor.role,
      correlationId: result.step.date,
    });
    saveDb();

    notifyPendingApproval(
      db,
      { id: txnId, ref, type, assetNo: str(tx.assetNo), assetName: str(tx.assetName) },
      str(result.nextApprover),
      slaDays,
    );
    saveDb();

    return NextResponse.json({ success: true, id: txnId, ref, result }, { status: 201 });
  }

  /* -- Act on existing ---------------------------------------------------- */
  const id = String(body.id || '');
  const action = String(body.action || '') as AssetWorkflowAction;
  if (!id || !action) {
    return NextResponse.json({ error: 'id and action are required' }, { status: 400 });
  }

  const row = rows<Record<string, unknown>>(db, 'asset_transactions').find(t => str(t.id) === id);
  if (!row || ownApproval(row)) return NextResponse.json({ error: 'Transaction not found' }, { status: 404 });

  const payload = parsePayload(row);
  const transaction = {
    ...payload,
    id,
    type: str(row.type),
    assetId: str(row.assetId),
    assetNo: str(row.assetNo),
    assetName: str(row.assetName),
    assetValue: num(payload.assetValue) || num(row.transactionValue),
    companyId: str(row.companyId),
    departmentId: str(row.departmentId),
    categoryId: str(row.categoryId),
  };

  const result = applyAssetWorkflowAction({
    transaction: transaction as never,
    action,
    actor,
    config: DEFAULT_ASSET_WORKFLOWS[str(row.type) as AssetTransactionType],
    reason: String(body.reason || ''),
    comment: String(body.comment || ''),
    delegateTo: String(body.delegateTo || ''),
    slaDays: num(body.slaDays) || 0,
  });
  if (!result.ok) {
    logAudit(db, {
      entity: 'asset_transaction',
      entityId: id,
      assetNo: str(row.assetNo),
      action: `Workflow Rejected Action: ${action}`,
      oldValue: { stage: result.fromStage },
      newValue: result.error,
      actor: actor.name,
      actorRole: actor.role,
      reason: 'Unauthorized or invalid workflow action attempt',
    });
    saveDb();
    return NextResponse.json({ error: result.error, requiresReason: result.requiresReason }, { status: 400 });
  }

  // Execute effects BEFORE persisting the new stage so a failed side-effect
  // (e.g., disposal service down) never leaves a transaction falsely executed.
  let effectMsg = '';
  if (action === 'Execute') {
    const fx = await executeTransactionEffects(req, db, row as Record<string, unknown>, payload, actor);
    if (fx.error) {
      logAudit(db, {
        entity: 'asset_transaction',
        entityId: id,
        assetNo: str(row.assetNo),
        action: 'Workflow Execute Failed',
        oldValue: { stage: result.fromStage },
        newValue: fx.error,
        actor: actor.name,
        actorRole: actor.role,
        reason: 'Execution side-effect failed; transaction remains at Approved',
      });
      saveDb();
      return NextResponse.json({ error: fx.error }, { status: 400 });
    }
    effectMsg = fx.effect || '';
  }

  const staged = { ...transaction, ...result.patch } as never as Record<string, unknown>;
  upsert(db, 'asset_transactions', {
    id,
    status: str(staged.status) || result.toStatus,
    stage: result.toStage,
    currentApprover: str(staged.currentApprover) || '',
    assignedApprover: str(staged.assignedApprover) || '',
    delegatedTo: str(staged.delegatedTo) || '',
    slaDueDate: str(staged.approverDueDate) || '',
    escalationLevel: num(staged.escalationLevel) || 0,
    payload: JSON.stringify(staged),
    updatedAt: nowIso(),
  });
  upsert(db, 'asset_transaction_steps', {
    id: newId('AXS'),
    transactionId: id,
    ...result.step,
    comment: effectMsg ? `${effectMsg} ${result.step.comment}`.trim() : result.step.comment,
  });
  logAudit(db, {
    entity: 'asset_transaction',
    entityId: id,
    assetNo: str(row.assetNo),
    action: `Workflow ${action}`,
    oldValue: { stage: result.fromStage, status: result.fromStatus },
    newValue: { stage: result.toStage, status: result.toStatus, reason: body.reason || body.comment || '' },
    actor: actor.name,
    actorRole: actor.role,
    correlationId: result.step.date,
  });

  // Handoff to the next approver stage → queue a pending-approval notification
  const nextApprover = str(result.nextApprover);
  const nextStageSla = DEFAULT_ASSET_WORKFLOWS[str(row.type) as AssetTransactionType]
    .stages.find(s => s.id === result.toStage)?.slaDays || 0;
  if (nextApprover && (action === 'Submit' || action === 'Resubmit' || action === 'Approve') && result.toStage !== 'approved') {
    notifyPendingApproval(
      db,
      { id, ref: str(row.ref), type: str(row.type), assetNo: str(row.assetNo), assetName: str(row.assetName) },
      nextApprover,
      nextStageSla,
    );
  }
  saveDb();

  return NextResponse.json({ success: true, result });
}
