import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById, upsert } from '@/lib/db';
import { newId, nowIso, num, str, today } from '@/lib/finance-store';

/*
 * Assets operations engine (Phase 1).
 *
 * All server rules live here so the routes stay thin and the rules are unit
 * testable: quarantine, issue/return, booking clash, warranty coverage,
 * maintenance triggers, the Assets-only approval chain, and the audit trail.
 * Every mutation writes asset_audit_log and asset_history (where relevant).
 */

export interface AssetActor {
  username: string;
  name?: string;
  role?: string;
  dept?: string;
}

export type Row = Record<string, unknown>;

const addDays = (date: string, days: number): string => {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const parseJson = <T,>(value: unknown, fallback: T): T => {
  if (typeof value === 'string' && value) {
    try { return JSON.parse(value) as T; } catch { return fallback; }
  }
  return (value as T) ?? fallback;
};

/* ── audit + history ─────────────────────────────────────────────────────── */

export function writeAssetAudit(
  db: SqlJsDatabase,
  entry: {
    entity: string; entityId: string; assetNo?: string; action: string;
    field?: string; oldValue?: unknown; newValue?: unknown;
    actor: AssetActor; reason?: string; correlationId?: string;
  },
): void {
  try {
    const toText = (v: unknown): string | null =>
      v === undefined || v === null ? null : typeof v === 'object' ? JSON.stringify(v) : String(v);
    upsert(db, 'asset_audit_log', {
      id: newId('AAL'),
      entity: entry.entity,
      entityId: entry.entityId,
      assetNo: entry.assetNo || null,
      action: entry.action,
      field: entry.field || null,
      oldValue: toText(entry.oldValue),
      newValue: toText(entry.newValue),
      actor: entry.actor.username || entry.actor.name || 'unknown',
      actorRole: entry.actor.role || null,
      reason: entry.reason || null,
      correlationId: entry.correlationId || null,
      createdAt: nowIso(),
    });
  } catch (e) {
    console.error('[asset-ops] audit write failed:', e);
  }
}

export function writeAssetHistory(
  db: SqlJsDatabase,
  entry: { assetId: string; assetName?: string; action: string; actor: AssetActor; details: string },
): void {
  try {
    upsert(db, 'asset_history', {
      id: newId('HST'),
      assetId: entry.assetId,
      assetName: entry.assetName || '',
      action: entry.action,
      user: entry.actor.username || entry.actor.name || '',
      date: nowIso(),
      details: entry.details,
    });
  } catch (e) {
    console.error('[asset-ops] history write failed:', e);
  }
}

/* ── asset helpers ──────────────────────────────────────────────────────── */

export function isLifeSafety(asset: Row): boolean {
  return num(asset.isLifeSafety) === 1
    || /life[\s-]?safety/i.test(str(asset.cat))
    || /life[\s-]?safety/i.test(str(asset.subcat));
}

export function computeHealth(asset: Row): number {
  let score = 100;
  const condition = str(asset.condition).toLowerCase();
  if (condition.includes('good')) score -= 10;
  else if (condition.includes('fair')) score -= 30;
  else if (condition.includes('poor') || condition.includes('damaged')) score -= 55;

  const cost = num(asset.purchaseCost);
  const repairs = num(asset.repairsCost);
  if (cost > 0 && repairs / cost > 0.6) score -= 25;
  else if (cost > 0 && repairs / cost > 0.4) score -= 12;

  if (str(asset.quarantineStatus) === 'quarantined') score -= 35;
  if (['under repair', 'in maintenance'].includes(str(asset.status).toLowerCase())) score -= 10;

  const limit = num(asset.useLimit);
  const used = num(asset.usageCount);
  if (limit > 0) {
    if (used >= limit) score -= 30;
    else if (used >= limit * 0.8) score -= 10;
  }
  if (str(asset.status) === 'Disposed' || str(asset.status) === 'Retired') score = 0;
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function usageLimitReached(asset: Row): boolean {
  const limit = num(asset.useLimit);
  return limit > 0 && num(asset.usageCount) >= limit;
}

export function patchAsset(
  db: SqlJsDatabase,
  id: string,
  patch: Row,
  actor: AssetActor,
  action: string,
  reason?: string,
): Row {
  const before = queryById(db, 'assets', id);
  if (!before) throw new Error('Asset not found.');
  const next: Row = { ...before, ...patch, updatedAt: nowIso() };
  if (next.healthScore === undefined) next.healthScore = computeHealth(next);
  if (!upsert(db, 'assets', next)) throw new Error('Asset save failed.');
  for (const field of Object.keys(patch)) {
    if (String(before[field] ?? '') === String((patch as Row)[field] ?? '')) continue;
    writeAssetAudit(db, {
      entity: 'asset', entityId: id, assetNo: str(before.assetTag), action,
      field, oldValue: before[field], newValue: (patch as Row)[field], actor, reason,
    });
  }
  return queryById(db, 'assets', id) as Row;
}

export function quarantineAsset(
  db: SqlJsDatabase,
  assetId: string,
  reason: string,
  actor: AssetActor,
): Row {
  const asset = queryById(db, 'assets', assetId);
  if (!asset) throw new Error('Asset not found.');
  if (str(asset.quarantineStatus) === 'quarantined') return asset;
  patchAsset(db, assetId, {
    status: 'Quarantined',
    quarantineStatus: 'quarantined',
    quarantineReason: reason,
    quarantinedAt: nowIso(),
    quarantinedBy: actor.username || actor.name || '',
  }, actor, 'Quarantined', reason);
  writeAssetHistory(db, {
    assetId, assetName: str(asset.name), action: 'Quarantined', actor,
    details: reason,
  });
  return queryById(db, 'assets', assetId) as Row;
}

export function saveAsset(
  db: SqlJsDatabase,
  input: Row,
  actor: AssetActor,
): Row {
  const id = str(input.id) || newId('AST');
  const before = str(input.id) ? queryById(db, 'assets', id) : null;
  const record: Row = { ...(before || {}), ...input, id, updatedAt: nowIso() };
  if (record.isLifeSafety === undefined) record.isLifeSafety = isLifeSafety(record) ? 1 : 0;
  record.healthScore = computeHealth(record);
  if (!upsert(db, 'assets', record)) throw new Error('Asset save failed.');
  if (!before) {
    writeAssetHistory(db, { assetId: id, assetName: str(record.name), action: 'Registered', actor, details: 'Asset registered' });
    writeAssetAudit(db, { entity: 'asset', entityId: id, assetNo: str(record.assetTag), action: 'Created', actor });
  } else {
    for (const field of Object.keys(input)) {
      if (String(before[field] ?? '') === String((input as Row)[field] ?? '')) continue;
      writeAssetAudit(db, {
        entity: 'asset', entityId: id, assetNo: str(record.assetTag), action: 'Updated',
        field, oldValue: before[field], newValue: (input as Row)[field], actor,
      });
    }
  }
  return queryById(db, 'assets', id) as Row;
}

export function setAssetStatus(
  db: SqlJsDatabase,
  id: string,
  status: string,
  actor: AssetActor,
  reason?: string,
): Row {
  const next = patchAsset(db, id, { status }, actor, 'Status changed', reason);
  writeAssetHistory(db, { assetId: id, assetName: str(next.name), action: `Status: ${status}`, actor, details: reason || '' });
  return next;
}

export function scanAsset(db: SqlJsDatabase, id: string, actor: AssetActor): Row {
  const asset = queryById(db, 'assets', id);
  if (!asset) throw new Error('Asset not found.');
  const next = patchAsset(db, id, { lastScannedAt: nowIso() }, actor, 'QR scanned');
  writeAssetHistory(db, { assetId: id, assetName: str(asset.name), action: 'QR Scanned', actor, details: 'QR tag scanned' });
  return next;
}

/* ── work orders + warranty ─────────────────────────────────────────────── */

export function createWorkOrder(
  db: SqlJsDatabase,
  input: {
    assetId: string; title: string; description?: string; type?: string;
    priority?: string; source?: string; assignedTo?: string;
    estimatedCost?: number; downtimeHours?: number; status?: string;
  },
  actor: AssetActor,
): Row {
  const asset = queryById(db, 'assets', input.assetId);
  const id = newId('WO');
  const row: Row = {
    id,
    woNo: id,
    assetId: input.assetId,
    assetTag: str(asset?.assetTag),
    assetName: str(asset?.name),
    type: input.type || 'Repair',
    priority: input.priority || 'High',
    status: input.status || 'Open',
    title: input.title,
    description: input.description || '',
    requestedBy: actor.username || actor.name || '',
    requestedDate: today(),
    dueDate: addDays(today(), 3),
    assignedTo: input.assignedTo || '',
    estimatedCost: input.estimatedCost || 0,
    downtimeHours: input.downtimeHours || 0,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  if (!upsert(db, 'work_orders', row)) throw new Error('Work order save failed.');
  writeAssetAudit(db, {
    entity: 'work_order', entityId: id, assetNo: str(asset?.assetTag), action: 'Created', actor,
    reason: input.source || 'manual',
  });
  writeAssetHistory(db, {
    assetId: input.assetId, assetName: str(asset?.name), action: 'Work order created', actor,
    details: input.title,
  });
  return row;
}

export function checkWarranty(
  db: SqlJsDatabase,
  assetId: string,
  date = today(),
): { covered: boolean; warrantyId?: string; provider?: string; endDate?: string } {
  const warranty = queryAll(db, 'warranties').find(w =>
    str(w.assetId) === assetId
    && /active/i.test(str(w.status)) && str(w.startDate).slice(0, 10) <= date && str(w.endDate).slice(0, 10) >= date);
  if (warranty) {
    return { covered: true, warrantyId: str(warranty.id), provider: str(warranty.provider), endDate: str(warranty.endDate) };
  }
  const asset = queryById(db, 'assets', assetId);
  if (asset) {
    const end = str(asset.warrantyEnd || asset.warranty).slice(0, 10);
    if (end && end >= date) {
      return { covered: true, provider: str(asset.supplier), endDate: end };
    }
  }
  return { covered: false };
}

export function fileWarrantyClaim(
  db: SqlJsDatabase,
  input: {
    warrantyId?: string; assetId: string; workOrderId?: string;
    amount?: number; savedAmount?: number; notes?: string;
  },
  actor: AssetActor,
): Row {
  const id = newId('WC');
  const row: Row = {
    id,
    warrantyId: input.warrantyId || '',
    assetId: input.assetId,
    workOrderId: input.workOrderId || '',
    amount: input.amount || 0,
    savedAmount: input.savedAmount || input.amount || 0,
    status: 'Filed',
    filedAt: nowIso(),
    decidedAt: '',
    notes: input.notes || '',
    createdBy: actor.username || actor.name || '',
  };
  if (!upsert(db, 'warranty_claims', row)) throw new Error('Claim save failed.');
  writeAssetAudit(db, { entity: 'warranty_claim', entityId: id, action: 'Filed', actor });
  return row;
}

export function approveWorkOrder(
  db: SqlJsDatabase,
  id: string,
  actor: AssetActor,
): { covered: boolean; message: string; claimId?: string; provider?: string } {
  const wo = queryById(db, 'work_orders', id);
  if (!wo) throw new Error('Work order not found.');
  const warranty = checkWarranty(db, str(wo.assetId));
  if (warranty.covered) {
    const claim = fileWarrantyClaim(db, {
      warrantyId: warranty.warrantyId,
      assetId: str(wo.assetId),
      workOrderId: id,
      amount: num(wo.estimatedCost),
      savedAmount: num(wo.estimatedCost),
      notes: `Covered by ${warranty.provider || 'warranty'} · claim, do not pay`,
    }, actor);
    writeAssetAudit(db, {
      entity: 'work_order', entityId: id, assetNo: str(wo.assetTag), action: 'Warranty covered', actor,
      reason: 'Claim filed instead of paying',
    });
    return { covered: true, message: 'Covered — claim, do not pay', claimId: str(claim.id), provider: warranty.provider };
  }
  const next = { ...wo, status: 'Assigned', updatedAt: nowIso() };
  upsert(db, 'work_orders', next);
  writeAssetAudit(db, { entity: 'work_order', entityId: id, assetNo: str(wo.assetTag), action: 'Approved', actor });
  return { covered: false, message: 'Approved' };
}

/* ── bookings + requests ────────────────────────────────────────────────── */

export function hasBookingClash(
  db: SqlJsDatabase,
  assetIds: string[],
  fromDate: string,
  toDate: string,
  excludeRequestId?: string,
): Row | null {
  if (!assetIds.length || !fromDate || !toDate) return null;
  return queryAll(db, 'asset_bookings').find(b =>
    str(b.status) === 'Approved'
    && assetIds.includes(str(b.assetId))
    && str(b.fromDate) <= toDate && str(b.toDate) >= fromDate
    && str(b.requestId) !== (excludeRequestId || '')) || null;
}

const requestAssets = (request: Row): string[] => {
  const items = parseJson<Row[]>(request.items, []);
  const ids = items.map(i => str(i.assetId)).filter(Boolean);
  if (str(request.assetId)) ids.push(str(request.assetId));
  return [...new Set(ids)];
};

export function createRequest(
  db: SqlJsDatabase,
  input: Row,
  actor: AssetActor,
): Row {
  const id = newId('AR');
  const row: Row = {
    id,
    empId: input.empId || actor.username || '',
    empName: input.empName || actor.name || '',
    dept: input.dept || actor.dept || '',
    assetCat: input.assetCat || '',
    assetType: input.assetType || '',
    quantity: num(input.quantity) || 1,
    purpose: input.purpose || '',
    requiredDate: input.requiredDate || input.fromDate || '',
    returnDate: input.returnDate || input.toDate || '',
    priority: input.priority || 'Medium',
    tripName: input.tripName || '',
    items: JSON.stringify(input.items || []),
    people: num(input.people) || 1,
    kitId: input.kitId || '',
    status: str(input.status) || 'Submitted',
    submittedBy: actor.username || '',
    submittedDate: nowIso(),
    data: JSON.stringify(input),
  };
  const clash = hasBookingClash(db, requestAssets(row), str(row.requiredDate), str(row.returnDate), id);
  row.clashStatus = clash ? 'clash' : 'ok';
  row.clashNote = clash ? `Overlaps booking ${str(clash.id)}` : 'OK';
  if (!upsert(db, 'asset_requests', row)) throw new Error('Request save failed.');
  writeAssetAudit(db, { entity: 'asset_request', entityId: id, action: 'Submitted', actor });
  return row;
}

export function approveRequest(
  db: SqlJsDatabase,
  id: string,
  stage: 'supervisor' | 'manager',
  actor: AssetActor,
): Row {
  const request = queryById(db, 'asset_requests', id);
  if (!request) throw new Error('Request not found.');
  const stamp = nowIso();
  if (stage === 'supervisor') {
    const next = { ...request, status: 'Approved', managerApproval: JSON.stringify({ by: actor.name || actor.username, date: stamp }) };
    upsert(db, 'asset_requests', next);
    writeAssetAudit(db, { entity: 'asset_request', entityId: id, action: 'Supervisor approved', actor });
    return next;
  }
  const clash = hasBookingClash(db, requestAssets(request), str(request.requiredDate), str(request.returnDate), id);
  if (clash) throw new Error(`Booking clash: ${str(clash.assetId)} is already booked for those dates.`);
  if (!str(request.managerApproval)) throw new Error('Supervisor approval is required first.');
  const next = {
    ...request, status: 'Ready to collect',
    assetAdminApproval: JSON.stringify({ by: actor.name || actor.username, date: stamp }),
    clashStatus: 'ok', clashNote: 'OK',
  };
  upsert(db, 'asset_requests', next);
  const assets = requestAssets(request);
  const from = str(request.requiredDate), to = str(request.returnDate);
  for (const assetId of assets) {
    upsert(db, 'asset_bookings', {
      id: newId('ABK'), assetId, requestId: id, fromDate: from, toDate: to,
      status: 'Approved', createdBy: actor.username || '', createdAt: stamp,
    });
  }
  writeAssetAudit(db, { entity: 'asset_request', entityId: id, action: 'Manager approved', actor });
  return next;
}

export function rejectRequest(db: SqlJsDatabase, id: string, reason: string, actor: AssetActor): Row {
  const request = queryById(db, 'asset_requests', id);
  if (!request) throw new Error('Request not found.');
  const next = { ...request, status: 'Rejected', data: JSON.stringify({ ...parseJson<Row>(request.data, {}), rejectionReason: reason }) };
  upsert(db, 'asset_requests', next);
  writeAssetAudit(db, { entity: 'asset_request', entityId: id, action: 'Rejected', actor, reason });
  return next;
}

export function issueAsset(
  db: SqlJsDatabase,
  input: { requestId: string; assetId: string; signature?: string; conditionOut?: string; photos?: unknown[] },
  actor: AssetActor,
): { asset: Row; request: Row } {
  const request = queryById(db, 'asset_requests', input.requestId);
  if (!request) throw new Error('Request not found.');
  if (str(request.status) !== 'Ready to collect') throw new Error('Approve the request before issuing.');
  const asset = queryById(db, 'assets', input.assetId);
  if (!asset) throw new Error('Asset not found.');
  if (str(asset.quarantineStatus) === 'quarantined' || str(asset.status) === 'Quarantined') {
    throw new Error('Quarantined gear cannot be issued.');
  }
  const usage = num(asset.usageCount) + 1;
  const nextAsset = patchAsset(db, input.assetId, {
    status: 'Issued',
    custodian: str(request.empName) || str(asset.custodian),
    location: str(request.tripName) || str(asset.location),
    usageCount: usage,
    lastScannedAt: nowIso(),
  }, actor, 'Issued');
  const nextRequest = {
    ...request, status: 'Issued', issuedBy: actor.username || '',
    issuedAt: nowIso(), conditionOut: input.conditionOut || '', signature: input.signature || '',
    photos: JSON.stringify(input.photos || []),
    // Remember what was actually handed over: returnAsset reads this back.
    assetId: input.assetId,
    items: (() => {
      try {
        const parsed = JSON.parse(String(request.items || '[]')) as unknown[];
        return parsed.length ? String(request.items) : JSON.stringify([{ assetId: input.assetId }]);
      } catch { return JSON.stringify([{ assetId: input.assetId }]); }
    })(),
  };
  upsert(db, 'asset_requests', nextRequest);
  writeAssetAudit(db, { entity: 'asset_request', entityId: input.requestId, action: 'Issued', actor });
  writeAssetHistory(db, {
    assetId: input.assetId, assetName: str(asset.name), action: 'Issued', actor,
    details: `Issued on request ${input.requestId}`,
  });
  if (isLifeSafety(nextAsset) && usageLimitReached(nextAsset)) {
    quarantineAsset(db, input.assetId, 'Use limit reached', actor);
  }
  return { asset: queryById(db, 'assets', input.assetId) as Row, request: nextRequest };
}

export function returnAsset(
  db: SqlJsDatabase,
  input: { requestId: string; condition: string; photos?: unknown[]; notes?: string },
  actor: AssetActor,
): { asset: Row; request: Row; workOrderId?: string } {
  const request = queryById(db, 'asset_requests', input.requestId);
  if (!request) throw new Error('Request not found.');
  if (str(request.status) !== 'Issued') throw new Error('Only an issued request can be returned.');
  const assetId = requestAssets(request)[0] || str(request.assetId);
  const asset = queryById(db, 'assets', assetId);
  if (!asset) throw new Error('Asset not found.');
  const damaged = /damaged|poor|fail/i.test(input.condition);
  const nextAsset = patchAsset(db, assetId, {
    status: damaged ? 'Under repair' : 'In service',
    custodian: '',
    lastScannedAt: nowIso(),
  }, actor, 'Returned');
  const nextRequest: Row = {
    ...request, status: 'Returned', returnedAt: nowIso(),
    returnedCondition: input.condition, conditionIn: input.condition,
    photos: JSON.stringify(input.photos || []),
    notes: input.notes || str(request.notes),
  };
  upsert(db, 'asset_requests', nextRequest);
  writeAssetAudit(db, { entity: 'asset_request', entityId: input.requestId, action: 'Returned', actor, reason: input.condition });
  writeAssetHistory(db, {
    assetId, assetName: str(asset.name), action: 'Returned', actor,
    details: `Returned condition: ${input.condition}`,
  });
  let workOrderId: string | undefined;
  if (damaged) {
    const wo = createWorkOrder(db, {
      assetId,
      title: `Repair after return · ${str(asset.name)}`,
      description: `Returned damaged: ${input.condition}`,
      type: 'Repair', priority: 'High', source: 'return',
    }, actor);
    workOrderId = str(wo.id);
    nextRequest.workOrderId = workOrderId;
    upsert(db, 'asset_requests', nextRequest);
  }
  return { asset: queryById(db, 'assets', assetId) as Row, request: nextRequest, workOrderId };
}

/* ── inspections ───────────────────────────────────────────────────────── */

export function completeInspection(
  db: SqlJsDatabase,
  input: Row,
  actor: AssetActor,
): { inspection: Row; workOrderId?: string } {
  const assetId = str(input.assetId);
  const asset = queryById(db, 'assets', assetId);
  if (!asset) throw new Error('Asset not found.');
  const id = str(input.id) || newId('INS');
  const status = str(input.status) || 'Passed';
  const failed = /fail/i.test(status);
  const row: Row = {
    id, assetId, assetName: str(asset.name),
    inspector: str(input.inspector) || actor.name || actor.username || '',
    date: str(input.date) || today(),
    condition: str(input.condition) || (failed ? 'Fail' : 'Pass'),
    findings: str(input.findings),
    action: str(input.action),
    nextInspection: str(input.nextInspection),
    status,
    items: JSON.stringify(input.items || []),
    photos: JSON.stringify(input.photos || []),
    score: num(input.score),
    templateId: str(input.templateId || input.checklistId),
  };
  if (!upsert(db, 'asset_inspections', row)) throw new Error('Inspection save failed.');
  writeAssetAudit(db, { entity: 'inspection', entityId: id, assetNo: str(asset.assetTag), action: `Inspection ${status}`, actor });

  let workOrderId: string | undefined;
  if (failed) {
    const wo = createWorkOrder(db, {
      assetId,
      title: `Inspection failed · ${str(asset.name)}`,
      description: str(input.findings) || 'Fail',
      type: 'Inspection',
      priority: isLifeSafety(asset) ? 'Urgent · life-safety' : 'High',
      source: 'inspection',
    }, actor);
    workOrderId = str(wo.id);
    if (isLifeSafety(asset)) quarantineAsset(db, assetId, 'Inspection failed', actor);
    writeAssetHistory(db, { assetId, assetName: str(asset.name), action: 'Inspection failed', actor, details: `Work order ${workOrderId}` });
  }
  return { inspection: row, workOrderId };
}

export function markInspectionMissed(
  db: SqlJsDatabase,
  assetId: string,
  actor: AssetActor,
  date = today(),
): Row {
  const asset = queryById(db, 'assets', assetId);
  if (!asset) throw new Error('Asset not found.');
  const id = newId('INS');
  upsert(db, 'asset_inspections', {
    id, assetId, assetName: str(asset.name), inspector: '', date,
    condition: '', findings: 'Inspection missed', action: '', nextInspection: '',
    status: 'Overdue', missed: 1, items: '[]', photos: '[]', score: 0,
  });
  if (isLifeSafety(asset)) quarantineAsset(db, assetId, 'Inspection missed', actor);
  writeAssetAudit(db, { entity: 'inspection', entityId: id, assetNo: str(asset.assetTag), action: 'Inspection missed', actor });
  return { id, assetId, status: 'Overdue' };
}

/* ── maintenance ────────────────────────────────────────────────────────── */

export function createMaintenancePlan(db: SqlJsDatabase, input: Row, actor: AssetActor): Row {
  const id = newId('PM');
  const row: Row = {
    id,
    name: input.name || 'Maintenance plan',
    appliesTo: input.appliesTo || '',
    triggerType: input.triggerType || 'days',
    interval: num(input.interval) || 30,
    warnBefore: num(input.warnBefore) || 0,
    checklistId: input.checklistId || '',
    assignedTo: input.assignedTo || '',
    status: input.status || 'On track',
    lastDone: input.lastDone || '',
    nextDue: input.nextDue || addDays(today(), num(input.interval) || 30),
    createdBy: actor.username || '',
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  if (!upsert(db, 'maintenance_plans', row)) throw new Error('Plan save failed.');
  for (const assetId of (input.assetIds as string[] || [])) {
    upsert(db, 'maintenance_plan_assets', { id: newId('PMA'), planId: id, assetId });
  }
  writeAssetAudit(db, { entity: 'maintenance_plan', entityId: id, action: 'Created', actor });
  return row;
}

export function runMaintenanceDue(db: SqlJsDatabase, actor: AssetActor, date = today()): Row[] {
  const plans = queryAll(db, 'maintenance_plans').filter(p => str(p.status) !== 'Paused');
  const created: Row[] = [];
  for (const plan of plans) {
    const links = queryAll(db, 'maintenance_plan_assets').filter(l => str(l.planId) === str(plan.id));
    const assets = links.map(l => queryById(db, 'assets', str(l.assetId))).filter(Boolean) as Row[];
    const trigger = str(plan.triggerType) || 'days';
    let due = false;
    if (trigger === 'days') {
      due = !!str(plan.nextDue) && str(plan.nextDue).slice(0, 10) <= date;
    } else {
      const next = num(plan.nextDue);
      const current = Math.max(0, ...assets.map(a => trigger === 'uses' ? num(a.usageCount) : num(a.meterValue)));
      due = next > 0 && current >= next;
    }
    if (!due) continue;
    for (const asset of assets) {
      created.push(createWorkOrder(db, {
        assetId: str(asset.id),
        title: `${str(plan.name)} · ${str(asset.name)}`,
        description: `Automatic work order from plan ${str(plan.id)}`,
        type: 'Preventive', priority: 'Medium', source: 'maintenance_plan',
        assignedTo: str(plan.assignedTo),
      }, actor));
    }
    const interval = num(plan.interval) || 30;
    const nextDue = trigger === 'days'
      ? addDays(date, interval)
      : String(Math.max(0, ...assets.map(a => trigger === 'uses' ? num(a.usageCount) : num(a.meterValue))) + interval);
    upsert(db, 'maintenance_plans', { ...plan, lastDone: date, nextDue, status: 'On track', updatedAt: nowIso() });
  }
  return created;
}

/* ── stock count ────────────────────────────────────────────────────────── */

export function startStockCount(db: SqlJsDatabase, input: Row, actor: AssetActor): Row {
  const id = newId('SC');
  const row: Row = {
    id, sites: input.sites || '', counters: input.counters || '',
    startDate: input.startDate || today(), finishBy: input.finishBy || '',
    status: 'Open', notes: input.notes || '', createdBy: actor.username || '', createdAt: nowIso(),
  };
  if (!upsert(db, 'asset_stock_counts', row)) throw new Error('Stock count save failed.');
  writeAssetAudit(db, { entity: 'stock_count', entityId: id, action: 'Started', actor });
  return row;
}

export function recordStockLine(db: SqlJsDatabase, input: Row, actor: AssetActor): Row {
  const id = str(input.id) || newId('SCL');
  const row: Row = {
    id,
    countId: input.countId || '',
    assetId: input.assetId || '',
    foundAt: input.foundAt || '',
    status: input.status || 'Found',
    tagCondition: input.tagCondition || 'Good',
    countedBy: input.countedBy || actor.username || '',
    countedAt: input.countedAt || nowIso(),
    photos: JSON.stringify(input.photos || []),
    notes: input.notes || '',
  };
  if (!upsert(db, 'asset_stock_count_lines', row)) throw new Error('Stock line save failed.');
  writeAssetAudit(db, { entity: 'stock_count_line', entityId: id, action: 'Counted', actor, newValue: row.status });
  return row;
}

/* ── disposal ───────────────────────────────────────────────────────────── */

export function requestDisposal(db: SqlJsDatabase, input: Row, actor: AssetActor): Row {
  const id = newId('DSP');
  const row: Row = {
    id,
    assetId: input.assetId || '',
    reason: input.reason || '',
    method: input.method || '',
    saleValue: num(input.saleValue) || 0,
    explanation: input.explanation || '',
    photos: JSON.stringify(input.photos || []),
    status: 'Requested', stage: 'supervisor',
    requestedBy: actor.username || actor.name || '',
    approvedBy: '', approvedAt: '', disposedAt: '',
    createdAt: nowIso(),
  };
  if (!upsert(db, 'asset_disposals', row)) throw new Error('Disposal save failed.');
  writeAssetAudit(db, { entity: 'asset_disposal', entityId: id, action: 'Requested', actor });
  return row;
}

export function decideDisposal(
  db: SqlJsDatabase,
  id: string,
  decision: 'approve' | 'reject',
  actor: AssetActor,
  reason?: string,
): Row {
  const row = queryById(db, 'asset_disposals', id);
  if (!row) throw new Error('Disposal not found.');
  if (decision === 'reject') {
    const next = { ...row, status: 'Rejected', approvedBy: actor.username || '', approvedAt: nowIso() };
    upsert(db, 'asset_disposals', next);
    writeAssetAudit(db, { entity: 'asset_disposal', entityId: id, action: 'Rejected', actor, reason });
    return next;
  }
  if (str(row.stage) === 'supervisor') {
    const next = { ...row, stage: 'assets-manager', status: 'Requested' };
    upsert(db, 'asset_disposals', next);
    writeAssetAudit(db, { entity: 'asset_disposal', entityId: id, action: 'Supervisor approved', actor });
    return next;
  }
  const next = { ...row, stage: 'approved', status: 'Approved', approvedBy: actor.username || '', approvedAt: nowIso() };
  upsert(db, 'asset_disposals', next);
  writeAssetAudit(db, { entity: 'asset_disposal', entityId: id, action: 'Assets manager approved', actor });
  return next;
}

export function recordDisposal(db: SqlJsDatabase, id: string, actor: AssetActor): Row {
  const row = queryById(db, 'asset_disposals', id);
  if (!row) throw new Error('Disposal not found.');
  if (str(row.status) !== 'Approved') throw new Error('Only an approved disposal can be recorded.');
  const next = { ...row, status: 'Disposed', disposedAt: nowIso() };
  upsert(db, 'asset_disposals', next);
  const asset = queryById(db, 'assets', str(row.assetId));
  if (asset) {
    patchAsset(db, str(row.assetId), {
      status: 'Disposed', disposalDate: today(), disposalMethod: str(row.method),
      disposalProceeds: num(row.saleValue),
    }, actor, 'Disposed');
    writeAssetHistory(db, { assetId: str(row.assetId), assetName: str(asset.name), action: 'Disposed', actor, details: str(row.method) });
  }
  writeAssetAudit(db, { entity: 'asset_disposal', entityId: id, action: 'Disposed', actor });
  return next;
}

/* ── tags ───────────────────────────────────────────────────────────────── */

export function printTags(db: SqlJsDatabase, assetIds: string[], actor: AssetActor): Row[] {
  const labels: Row[] = [];
  for (const id of assetIds) {
    const asset = queryById(db, 'assets', id);
    if (!asset) continue;
    const tag = queryAll(db, 'asset_tags').find(t => str(t.assetId) === id);
    const tagValue = str(asset.assetTag) || str(asset.id);
    const row = {
      id: str(tag?.id) || newId('TAG'),
      assetId: id,
      tagValue,
      qrCodeData: str(asset.qrData) || tagValue,
      labelFormat: str(tag?.labelFormat) || 'standard',
      printedAt: nowIso(),
      printedBy: actor.username || '',
      isActive: 1,
    };
    try { upsert(db, 'asset_tags', row); } catch { /* tag table optional */ }
    labels.push({ tag: tagValue, name: str(asset.name), assetId: id, location: str(asset.location) });
    writeAssetAudit(db, { entity: 'asset', entityId: id, assetNo: tagValue, action: 'Tag printed', actor });
  }
  return labels;
}

/* ── KPIs ───────────────────────────────────────────────────────────────── */

export function kpiSnapshot(db: SqlJsDatabase): Row {
  const assets = queryAll(db, 'assets');
  const active = assets.filter(a => !['Retired', 'Disposed'].includes(str(a.status)));
  const countStatus = (statuses: string[]) => active.filter(a => statuses.includes(str(a.status))).length;
  const lifeSafety = assets.filter(isLifeSafety);
  const workOrders = queryAll(db, 'work_orders');
  const openWo = workOrders.filter(w => !['Done', 'Closed', 'Completed', 'Cancelled'].includes(str(w.status))).length;
  const purchaseValue = active.reduce((s, a) => s + num(a.purchaseCost), 0);
  const health = active.length ? Math.round(active.reduce((s, a) => s + (num(a.healthScore) || computeHealth(a)), 0) / active.length) : 0;
  return {
    totalAssets: active.length,
    inService: countStatus(['In service', 'Active', 'Issued']),
    underMaintenance: countStatus(['Under repair', 'In Maintenance']),
    inStorage: countStatus(['In storage', 'Available', 'In stock']),
    quarantined: assets.filter(a => str(a.quarantineStatus) === 'quarantined').length,
    purchaseValue,
    averageHealth: health,
    safetyReady: lifeSafety.length ? Math.round((lifeSafety.filter(a => str(a.quarantineStatus) !== 'quarantined').length / lifeSafety.length) * 100) : 100,
    openWorkOrders: openWo,
    notScanned90: active.filter(a => !str(a.lastScannedAt) || str(a.lastScannedAt).slice(0, 10) < addDays(today(), -90)).length,
    replaceSoon: active.filter(a => computeHealth(a) < 40).length,
  };
}
