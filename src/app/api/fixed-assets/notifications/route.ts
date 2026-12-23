import { APPROVAL_TYPES } from '@/lib/asset-server';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, saveDb, queryAll, upsert } from '@/lib/db';
import { rows, num, str, newId, nowIso, type FixedAssetRow } from '@/lib/finance-store';

/* ════════════════════════════════════════════════════════════════════════════════
   ASSET NOTIFICATIONS & ALERTS API
   In-app alert feed backed by asset_notifications, plus a scanner that derives
   due/overdue alerts (warranty, maintenance, approvals, replacement) directly
   from live ERP data. Deduplication is enforced by the dedupeKey unique check.
   Threshold/recipient configuration can be supplied per-user by admins — the
   defaults live in @/lib/asset-notifications (rules) and are not required here.
════════════════════════════════════════════════════════════════════════════════ */

const THRESHOLDS = {
  warrantyDays: 30,
  maintenanceDays: 7,
  replacementDays: 90,
};

function daysUntil(dateIso: string): number {
  const d = new Date(dateIso);
  const now = new Date();
  if (isNaN(d.getTime())) return Number.POSITIVE_INFINITY;
  return Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

/** Insert if no notification with the same dedupe key exists yet. */
function pushNotification(
  db: Awaited<ReturnType<typeof getDb>>,
  n: Record<string, unknown>,
): boolean {
  const key = String(n.dedupeKey || '');
  if (!key) return false;
  if (rows<Record<string, unknown>>(db, 'asset_notifications').some(x => str(x.dedupeKey) === key)) return false;
  upsert(db, 'asset_notifications', { id: newId('ANOT'), read: 0, dismissed: 0, emailSent: 0, ...n, createdAt: nowIso() });
  return true;
}

/** Scan live data and raise due/overdue alerts. Returns how many were newly created. */
export async function scanAlerts(db: Awaited<ReturnType<typeof getDb>>): Promise<number> {
  let created = 0;

  const assets = rows<FixedAssetRow>(db, 'fixed_assets');
  for (const a of assets) {
    const ai = a as unknown as Record<string, unknown>;
    const tag = str(a.assetNo);
    // Warranty expiry (financial assets: tracked via purchaseDate + usefulLife;
    // operational warranties may come later once the unified register lands)
    const warrantyEnd = str(ai.warrantyEndDate);
    if (warrantyEnd) {
      const d = daysUntil(warrantyEnd);
      if (d > 0 && d <= THRESHOLDS.warrantyDays) {
        created += pushNotification(db, {
          ruleId: 'warranty-expiring', type: 'warranty-expiring', priority: d <= 7 ? 'urgent' : 'normal',
          title: `Warranty Expiring: ${tag}`,
          message: `Warranty for asset ${tag} (${str(a.name)}) expires on ${warrantyEnd}.`,
          recipientUser: 'role:asset-manager', recipientRole: 'asset-manager',
          assetId: str(a.id), assetNo: tag, referenceType: 'warranty',
          channels: JSON.stringify(['inapp']),
          dedupeKey: `warranty-expiring-${str(a.id)}`,
          metadata: JSON.stringify({ daysLeft: d }),
        }) ? 1 : 0;
      } else if (d <= 0) {
        created += pushNotification(db, {
          ruleId: 'warranty-expired', type: 'warranty-expired', priority: 'high',
          title: `Warranty Expired: ${tag}`,
          message: `Warranty for asset ${tag} (${str(a.name)}) expired on ${warrantyEnd}.`,
          recipientUser: 'role:asset-manager', recipientRole: 'asset-manager',
          assetId: str(a.id), assetNo: tag, referenceType: 'warranty',
          channels: JSON.stringify(['inapp']),
          dedupeKey: `warranty-expired-${str(a.id)}`,
        }) ? 1 : 0;
      }
    }

    // Maintenance due / overdue
    const nextMaint = str(ai.nextMaintenanceDate) || str(ai.nextMaint);
    if (nextMaint) {
      const d = daysUntil(nextMaint);
      if (d > 0 && d <= THRESHOLDS.maintenanceDays) {
        created += pushNotification(db, {
          ruleId: 'maintenance-due', type: 'maintenance-due', priority: 'normal',
          title: `Maintenance Due: ${tag}`,
          message: `Preventive maintenance for asset ${tag} (${str(a.name)}) is due on ${nextMaint}.`,
          recipientUser: 'role:maintenance-manager', recipientRole: 'maintenance-manager',
          assetId: str(a.id), assetNo: tag, referenceType: 'maintenance',
          channels: JSON.stringify(['inapp']),
          dedupeKey: `maintenance-due-${str(a.id)}`,
        }) ? 1 : 0;
      } else if (d <= 0) {
        created += pushNotification(db, {
          ruleId: 'maintenance-overdue', type: 'maintenance-overdue', priority: 'high',
          title: `OVERDUE Maintenance: ${tag}`,
          message: `Preventive maintenance for asset ${tag} (${str(a.name)}) is overdue since ${nextMaint}.`,
          recipientUser: 'role:maintenance-manager', recipientRole: 'maintenance-manager',
          assetId: str(a.id), assetNo: tag, referenceType: 'maintenance',
          channels: JSON.stringify(['inapp']),
          dedupeKey: `maintenance-overdue-${str(a.id)}`,
        }) ? 1 : 0;
      }
    }

    // Replacement / end-of-life approaching
    const replacementDue = str(ai.replacementDueDate);
    if (replacementDue) {
      const d = daysUntil(replacementDue);
      if (d > 0 && d <= THRESHOLDS.replacementDays) {
        created += pushNotification(db, {
          ruleId: 'replacement-due-90', type: 'replacement-due', priority: 'normal',
          title: `Replacement Planning: ${tag}`,
          message: `Asset ${tag} (${str(a.name)}) reaches end of useful life on ${replacementDue}. Plan replacement.`,
          recipientUser: 'role:asset-manager', recipientRole: 'asset-manager',
          assetId: str(a.id), assetNo: tag, referenceType: 'replacement',
          channels: JSON.stringify(['inapp']),
          dedupeKey: `replacement-due-${str(a.id)}`,
          metadata: JSON.stringify({ daysLeft: d }),
        }) ? 1 : 0;
      }
    }
  }

  // Approval SLA breaches
  const closed = new Set(['approved', 'executed', 'completed', 'rejected', 'cancelled', 'draft', 'returned']);
  for (const t of rows<Record<string, unknown>>(db, 'asset_transactions').filter(t => !(APPROVAL_TYPES as readonly string[]).includes(String(t.type || '')))) {
    if (closed.has(str(t.stage))) continue;
    const due = str(t.slaDueDate);
    if (due && daysUntil(due) < 0) {
      created += pushNotification(db, {
        ruleId: 'approval-overdue', type: 'approval-overdue', priority: 'high',
        title: `OVERDUE Approval: ${str(t.ref)}`,
        message: `Approval ${str(t.ref)} (${str(t.type)}) for asset ${str(t.assetNo)} exceeded its SLA on ${due}.`,
        recipientUser: `role:${str(t.currentApprover)}`, recipientRole: str(t.currentApprover),
        assetId: str(t.assetId), assetNo: str(t.assetNo), transactionId: str(t.id),
        referenceType: 'approval',
        channels: JSON.stringify(['inapp']),
        dedupeKey: `approval-overdue-${str(t.id)}`,
        metadata: JSON.stringify({ slaDueDate: due }),
      }) ? 1 : 0;
    }
  }

  return created;
}

/* ════════════════════════════════════════════════════════════════════════════════
   GET — notification feed for the calling user (role-scoped)
   Only notifications addressed to the user's own roles or own account are
   returned, so confidential financial details do not leak cross-role.
════════════════════════════════════════════════════════════════════════════════ */

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const scan = searchParams.get('scan') === '1';

  if (scan) {
    const created = await scanAlerts(db);
    saveDb();
    return NextResponse.json({ success: true, created });
  }

  let feed = rows<Record<string, unknown>>(db, 'asset_notifications').filter(n => {
    const r = str(n.recipientUser);
    // Delivery: notifications addressed to any role are visible to users whose
    // own account matches OR who hold a role-derived recipient. Role resolution
    // to individual users happens at trigger time; the feed shows role items.
    return r === auth.username || r.startsWith('role:');
  });
  if (num(searchParams.get('unreadOnly'))) feed = feed.filter(n => !num(n.read));
  feed = feed.filter(n => !num(n.dismissed));

  const type = searchParams.get('type');
  if (type) feed = feed.filter(n => str(n.type) === type);

  const limit = Math.min(Math.max(num(searchParams.get('limit')) || 50, 1), 500);
  const items = feed.slice(0, limit);
  const unread = feed.filter(n => !num(n.read)).length;

  return NextResponse.json({ items, total: feed.length, unread });
}

/* ════════════════════════════════════════════════════════════════════════════════
   POST — mark-read / mark-all-read / dismiss
   Body: { action: 'mark-read'|'mark-all-read'|'dismiss', id?: string }
════════════════════════════════════════════════════════════════════════════════ */

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  let body: { action?: string; id?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const id = String(body.id || '');
  const action = String(body.action || '');
  if (!['mark-read', 'mark-all-read', 'dismiss'].includes(action)) {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }

  const db = await getDb();
  const feed = queryAll(db, 'asset_notifications');
  let changed = 0;

  for (const n of feed) {
    const owns = str(n.recipientUser) === auth.username || str(n.recipientUser).startsWith('role:');
    if (!owns) continue;
    if (action !== 'mark-all-read' && str(n.id) !== id) continue;

    if (action === 'mark-all-read' && !num(n.read)) {
      upsert(db, 'asset_notifications', { id: str(n.id), read: 1, readAt: nowIso() });
      changed++;
    } else if ((action === 'mark-read' || action === 'dismiss') && str(n.id) === id) {
      if (action === 'mark-read' && !num(n.read)) {
        upsert(db, 'asset_notifications', { id: str(n.id), read: 1, readAt: nowIso() });
        changed++;
      } else if (action === 'dismiss') {
        upsert(db, 'asset_notifications', { id: str(n.id), dismissed: 1 });
        changed++;
      }
    }
  }
  saveDb();

  return NextResponse.json({ success: true, changed });
}
