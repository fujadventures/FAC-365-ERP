import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { rows, num, str, type FixedAssetRow } from '@/lib/finance-store';

/* ════════════════════════════════════════════════════════════════════════════════
   ENTERPRISE ASSET SEARCH
   Server-side filtering, sorting and pagination over the fixed-asset register.
   Free-text query covers asset number, name and category. Financial and
   operational data both live here so the register can be searched without
   loading whole datasets into the browser.
════════════════════════════════════════════════════════════════════════════════ */

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  let list = rows<FixedAssetRow>(db, 'fixed_assets');

  // Free-text search
  const q = (searchParams.get('q') || '').trim().toLowerCase();
  if (q) {
    list = list.filter(a =>
      str(a.assetNo).toLowerCase().includes(q) ||
      str(a.name).toLowerCase().includes(q) ||
      str(a.category).toLowerCase().includes(q) ||
      str(a.costCenter).toLowerCase().includes(q) ||
      str(a.location).toLowerCase().includes(q) ||
      str(a.custodian).toLowerCase().includes(q),
    );
  }

  // Scoped filters
  const status = searchParams.get('status');
  if (status) list = list.filter(a => str(a.status) === status);
  const category = searchParams.get('category');
  if (category) list = list.filter(a => str(a.category) === category);
  const location = searchParams.get('location');
  if (location) list = list.filter(a => str(a.location) === location);
  const costCenter = searchParams.get('costCenter');
  if (costCenter) list = list.filter(a => str(a.costCenter) === costCenter);
  const companyId = searchParams.get('companyId');
  if (companyId) list = list.filter(a => str((a as unknown as Record<string, unknown>).companyId) === companyId);
  const custodian = searchParams.get('custodian'); // partial match
  if (custodian) list = list.filter(a => str(a.custodian).toLowerCase().includes(custodian.toLowerCase()));

  const minCost = num(searchParams.get('minCost'));
  if (searchParams.get('minCost')) list = list.filter(a => num(a.purchaseCost) >= minCost);
  const maxCost = num(searchParams.get('maxCost'));
  if (searchParams.get('maxCost')) list = list.filter(a => num(a.purchaseCost) <= maxCost);

  const from = searchParams.get('purchasedFrom');
  if (from) list = list.filter(a => str(a.purchaseDate) >= from);
  const to = searchParams.get('purchasedTo');
  if (to) list = list.filter(a => str(a.purchaseDate) <= to && str(a.purchaseDate));

  const method = searchParams.get('method');
  if (method) list = list.filter(a => str(a.depreciationMethod) === method);

  // Sorting
  const sortParam = searchParams.get('sort') || 'assetNo';
  const dir = searchParams.get('dir') === 'desc' ? -1 : 1;
  const getters: Record<string, (a: FixedAssetRow) => string | number> = {
    assetNo: a => str(a.assetNo),
    name: a => str(a.name),
    category: a => str(a.category),
    purchaseDate: a => str(a.purchaseDate),
    purchaseCost: a => num(a.purchaseCost),
    netBookValue: a => num(a.netBookValue),
    status: a => str(a.status),
  };
  const get = getters[sortParam] || getters.assetNo;
  list = [...list].sort((a, b) => {
    const va = get(a), vb = get(b);
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return String(va).localeCompare(String(vb)) * dir;
  });

  // Pagination
  const pageSize = Math.min(Math.max(num(searchParams.get('pageSize')) || 25, 1), 200);
  const page = Math.max(num(searchParams.get('page')) || 1, 1);
  const total = list.length;
  const pages = Math.max(Math.ceil(total / pageSize), 1);
  const items = list.slice((page - 1) * pageSize, page * pageSize);

  return NextResponse.json({ items, total, page, pageSize, pages });
}
