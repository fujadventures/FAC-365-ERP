import { NextRequest, NextResponse } from 'next/server';
import { closedWrite } from '@/lib/asset-api';
import { authenticate } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';

const canAccessAssets = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting', 'Administration');
import { getDb, queryAll } from '@/lib/db';
import { rows, num, str } from '@/lib/finance-store';

/* ════════════════════════════════════════════════════════════════════════════════
   ASSET TAGS / QR CODES API
   Generate, print, and manage asset identification labels.
════════════════════════════════════════════════════════════════════════════════ */

interface AssetTag {
  id: string;
  assetId: string;
  tagValue: string;
  qrCodeData: string;
  labelFormat: 'standard' | 'compact' | 'detailed';
  printedAt?: string;
  printedBy?: string;
  isActive: boolean;
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessAssets(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  const db = await getDb();
  const { searchParams } = new URL(req.url);

  let list = rows<Record<string, unknown>>(db, 'asset_tags');
  const assetId = searchParams.get('assetId');
  if (assetId) list = list.filter(t => str(t.assetId) === assetId);
  const active = searchParams.get('active');
  if (active !== undefined) list = list.filter(t => num(t.isActive) === (active === 'true' ? 1 : 0));

  // If assetId provided, also return asset info
  if (assetId) {
    const asset = queryAll(db, 'assets').find(a => str(a.id) === assetId);
    if (asset) {
      const tag = list[0] || null;
      return NextResponse.json({
        asset: { id: str(asset.id), name: str(asset.name), assetTag: str(asset.assetTag), category: str(asset.cat), location: str(asset.location), status: str(asset.status) },
        tag
      });
    }
  }

  return NextResponse.json({ items: list, total: list.length });
}

export const POST = closedWrite;

export const PUT = closedWrite;

export const DELETE = closedWrite;
