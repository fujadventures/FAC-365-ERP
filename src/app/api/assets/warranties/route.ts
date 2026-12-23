import { NextRequest, NextResponse } from 'next/server';
import { closedWrite } from '@/lib/asset-api';
import { authenticate } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';

const canAccessAssets = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting', 'Administration');
import { getDb } from '@/lib/db';
import { rows, str, today } from '@/lib/finance-store';

/* ════════════════════════════════════════════════════════════════════════════════
   WARRANTIES & SERVICE CONTRACTS API
   Track warranty expirations, service contracts, renewal reminders.
════════════════════════════════════════════════════════════════════════════════ */

interface Warranty {
  id: string;
  assetId: string;
  assetTag: string;
  assetName: string;
  provider: string;
  vendorId?: string;
  warrantyType: 'manufacturer' | 'extended' | 'service';
  startDate: string;
  endDate: string;
  terms?: string;
  coverageDetails?: string;
  contractRef?: string;
  cost: number;
  currency: string;
  status: 'active' | 'expired' | 'expiring' | 'cancelled';
  renewalReminderDays: number;
  autoRenew: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ServiceContract {
  id: string;
  name: string;
  vendorId: string;
  vendorName: string;
  contractType: 'maintenance' | 'calibration' | 'support' | 'warranty';
  assetIds: string[];
  startDate: string;
  endDate: string;
  renewalDate?: string;
  slaDetails?: string;
  cost: number;
  currency: string;
  paymentTerms?: string;
  status: 'active' | 'expired' | 'pending_renewal' | 'cancelled';
  autoRenew: boolean;
  reminderDays: number;
  contactPerson?: string;
  contactEmail?: string;
  createdAt: string;
  updatedAt: string;
}

/* ── GET ─────────────────────────────────────────────────────────────────── */

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessAssets(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type') || 'warranties'; // 'warranties' | 'contracts'

  if (type === 'contracts') {
    let list = rows<Record<string, unknown>>(db, 'service_contracts');
    const status = searchParams.get('status');
    if (status) list = list.filter(c => str(c.status) === status);
    const vendorId = searchParams.get('vendorId');
    if (vendorId) list = list.filter(c => str(c.vendorId) === vendorId);
    const expiring = searchParams.get('expiring');
    if (expiring === 'true') {
      const soon = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
      const t = today();
      list = list.filter(c => str(c.endDate) && str(c.endDate) >= t && str(c.endDate) <= soon);
    }
    list.sort((a, b) => str(a.endDate).localeCompare(str(b.endDate)));
    return NextResponse.json({ items: list, total: list.length });
  }

  // Warranties
  let list = rows<Record<string, unknown>>(db, 'warranties');
  const assetId = searchParams.get('assetId');
  if (assetId) list = list.filter(w => str(w.assetId) === assetId);
  const status = searchParams.get('status');
  if (status) list = list.filter(w => str(w.status) === status);
  const warrantyType = searchParams.get('warrantyType');
  if (warrantyType) list = list.filter(w => str(w.warrantyType) === warrantyType);

  // Expiring/expired filters
  const filter = searchParams.get('filter');
  if (filter === 'expiring') {
    const soon = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const t = today();
    list = list.filter(w => str(w.endDate) && str(w.endDate) >= t && str(w.endDate) <= soon && str(w.status) === 'active');
  } else if (filter === 'expired') {
    const t = today();
    list = list.filter(w => str(w.endDate) && str(w.endDate) < t && str(w.status) === 'active');
  } else if (filter === 'renewal') {
    // Warranties due for renewal decision (60 days before expiry)
    const soon = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    const t = today();
    list = list.filter(w => str(w.endDate) && str(w.endDate) >= t && str(w.endDate) <= soon && str(w.status) === 'active');
  }

  list.sort((a, b) => str(a.endDate).localeCompare(str(b.endDate)));
  return NextResponse.json({ items: list, total: list.length });
}

/* ── POST ────────────────────────────────────────────────────────────────── */

export const POST = closedWrite;

export const PUT = closedWrite;

export const DELETE = closedWrite;
