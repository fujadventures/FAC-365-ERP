import { NextRequest, NextResponse } from 'next/server';
import { closedWrite } from '@/lib/asset-api';
import { authenticate } from '@/lib/auth';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';

const canAccessAssets = (user: { role?: string; dept?: string }) =>
  hasOrganizationAccess(user) || inDepartment(user, 'Assets', 'Asset Management', 'Maintenance', 'Finance', 'Accounting', 'Administration');
import { getDb } from '@/lib/db';
import { rows, num, str, nowIso } from '@/lib/finance-store';

/* ════════════════════════════════════════════════════════════════════════════════
   UNIFIED ASSET REGISTER API
   Single authoritative register combining operational + financial asset data.
   Replaces the dual-register pattern (localStorage assets + fixed_assets).
════════════════════════════════════════════════════════════════════════════════ */

interface UnifiedAsset {
  id: string;
  assetTag?: string;
  name: string;
  cat: string;
  subcat?: string;
  category?: string;
  dept?: string;
  departmentId?: string;
  costCenter?: string;
  location?: string;
  status: string;
  condition: string;
  value: number;
  purchaseCost: number;
  purchaseDate: string;
  supplier?: string;
  warranty?: string;
  warrantyEnd?: string;
  assignedTo?: string;
  assignedEmp?: string;
  custodian?: string;
  qty: number;
  unit?: string;
  minStock: number;
  lastMaint?: string;
  nextMaint?: string;
  maintInterval: number;
  notes?: string;
  image?: string;
  qrData?: string;
  usageCount: number;
  lastInspected?: string;
  safetyExpiry?: string;
  safetyCertStatus?: string;
  safetyCert?: string;
  // Financial fields
  depreciationMethod?: 'StraightLine' | 'DecliningBalance';
  usefulLife?: number;
  salvageValue?: number;
  accumulatedDepreciation: number;
  netBookValue: number;
  glAssetAccountId?: string;
  glDepreciationAccountId?: string;
  glAccumDepAccountId?: string;
  disposalDate?: string;
  disposalMethod?: string;
  disposalProceeds?: number;
  // Metadata
  manufacturer?: string;
  model?: string;
  serialNo?: string;
  criticality?: string;
  riskLevel?: string;
  customFields?: Record<string, unknown>;
  companyId?: string;
  projectId?: string;
  leaseEnd?: string;
  contractRef?: string;
  createdAt: string;
  updatedAt: string;
  files?: { name: string; data: string; type: string }[];
  // Computed
  register: 'operational' | 'financial' | 'both';
  isDepreciable: boolean;
}

function toUnifiedAsset(row: Record<string, unknown>, register: 'operational' | 'financial' | 'both'): UnifiedAsset {
  const cost = num(row.purchaseCost || row.value);
  const accum = num(row.accumulatedDepreciation);
  const nbv = register === 'financial' ? num(row.netBookValue) : cost - accum;
  return {
    id: str(row.id),
    assetTag: str(row.assetTag),
    name: str(row.name),
    cat: str(row.cat),
    subcat: str(row.subcat),
    category: str(row.category),
    dept: str(row.dept),
    departmentId: str(row.departmentId),
    costCenter: str(row.costCenter),
    location: str(row.location),
    status: str(row.status) || 'Active',
    condition: str(row.condition) || 'Good',
    value: num(row.value),
    purchaseCost: cost,
    purchaseDate: str(row.purchaseDate),
    supplier: str(row.supplier),
    warranty: str(row.warranty),
    warrantyEnd: str(row.warrantyEnd),
    assignedTo: str(row.assignedTo),
    assignedEmp: str(row.assignedEmp),
    custodian: str(row.custodian),
    qty: num(row.qty),
    unit: str(row.unit),
    minStock: num(row.minStock),
    lastMaint: str(row.lastMaint),
    nextMaint: str(row.nextMaint),
    maintInterval: num(row.maintInterval),
    notes: str(row.notes),
    image: str(row.image),
    qrData: str(row.qrData),
    usageCount: num(row.usageCount),
    lastInspected: str(row.lastInspected),
    safetyExpiry: str(row.safetyExpiry),
    safetyCertStatus: str(row.safetyCertStatus),
    safetyCert: str(row.safetyCert),
    depreciationMethod: str(row.depreciationMethod) as any,
    usefulLife: num(row.usefulLife),
    salvageValue: num(row.salvageValue),
    accumulatedDepreciation: accum,
    netBookValue: nbv,
    glAssetAccountId: str(row.glAssetAccountId),
    glDepreciationAccountId: str(row.glDepreciationAccountId),
    glAccumDepAccountId: str(row.glAccumDepAccountId),
    disposalDate: str(row.disposalDate),
    disposalMethod: str(row.disposalMethod),
    disposalProceeds: num(row.disposalProceeds),
    manufacturer: str(row.manufacturer),
    model: str(row.model),
    serialNo: str(row.serialNo),
    criticality: str(row.criticality),
    riskLevel: str(row.riskLevel),
    customFields: row.customFields ? (typeof row.customFields === 'string' ? JSON.parse(row.customFields) : row.customFields) : {},
    companyId: str(row.companyId),
    projectId: str(row.projectId),
    leaseEnd: str(row.leaseEnd),
    contractRef: str(row.contractRef),
    createdAt: str(row.createdAt) || nowIso(),
    updatedAt: str(row.updatedAt) || nowIso(),
    files: row.files ? (typeof row.files === 'string' ? JSON.parse(row.files) : row.files) : [],
    register,
    isDepreciable: register === 'financial' || (str(row.depreciationMethod) !== '' && num(row.usefulLife) > 0),
  };
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  if (!canAccessAssets(auth.user)) return NextResponse.json({ error: 'Access denied.' }, { status: 403 });

  const db = await getDb();
  const { searchParams } = new URL(req.url);

  const q = (searchParams.get('q') || '').trim().toLowerCase();
  const status = searchParams.get('status');
  const category = searchParams.get('category') || searchParams.get('cat');
  const location = searchParams.get('location');
  const custodian = searchParams.get('custodian');
  const companyId = searchParams.get('companyId');
  const register = searchParams.get('register') || 'all'; // 'operational' | 'financial' | 'both' | 'all'
  const isDepreciable = searchParams.get('depreciable');

  let assets: UnifiedAsset[] = [];

  // Fetch from operational register (assets table)
  if (register === 'all' || register === 'operational' || register === 'both') {
    let ops = rows<Record<string, unknown>>(db, 'assets');
    if (q) {
      ops = ops.filter(a =>
        str(a.id).toLowerCase().includes(q) || str(a.name).toLowerCase().includes(q) ||
        str(a.assetTag).toLowerCase().includes(q) || str(a.serialNo).toLowerCase().includes(q) ||
        str(a.cat).toLowerCase().includes(q) || str(a.dept).toLowerCase().includes(q) ||
        str(a.location).toLowerCase().includes(q) || str(a.custodian).toLowerCase().includes(q)
      );
    }
    if (status) ops = ops.filter(a => str(a.status) === status);
    if (category) ops = ops.filter(a => str(a.cat) === category || str(a.category) === category);
    if (location) ops = ops.filter(a => str(a.location) === location);
    if (custodian) ops = ops.filter(a => str(a.custodian).toLowerCase().includes(custodian.toLowerCase()));
    if (companyId) ops = ops.filter(a => str(a.companyId) === companyId);
    if (isDepreciable === 'true') ops = ops.filter(a => str(a.depreciationMethod) && num(a.usefulLife) > 0);

    assets.push(...ops.map(a => toUnifiedAsset(a, 'operational')));
  }

  // Fetch from financial register (fixed_assets table)
  if (register === 'all' || register === 'financial' || register === 'both') {
    let fas = rows<Record<string, unknown>>(db, 'fixed_assets');
    if (q) {
      fas = fas.filter(a =>
        str(a.id).toLowerCase().includes(q) || str(a.assetNo).toLowerCase().includes(q) ||
        str(a.name).toLowerCase().includes(q) || str(a.category).toLowerCase().includes(q) ||
        str(a.costCenter).toLowerCase().includes(q) || str(a.location).toLowerCase().includes(q) ||
        str(a.custodian).toLowerCase().includes(q)
      );
    }
    if (status) fas = fas.filter(a => str(a.status) === status);
    if (category) fas = fas.filter(a => str(a.category) === category);
    if (location) fas = fas.filter(a => str(a.location) === location);
    if (custodian) fas = fas.filter(a => str(a.custodian).toLowerCase().includes(custodian.toLowerCase()));
    if (companyId) fas = fas.filter(a => str((a as any).companyId) === companyId);

    assets.push(...fas.map(a => toUnifiedAsset(a, 'financial')));
  }

  // Deduplicate by assetTag (if present) or id
  const seen = new Set<string>();
  const deduped = assets.filter(a => {
    const key = a.assetTag || a.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Sort
  const sortParam = searchParams.get('sort') || 'name';
  const dir = searchParams.get('dir') === 'desc' ? -1 : 1;
  const getters: Record<string, (a: UnifiedAsset) => string | number> = {
    id: a => a.id,
    assetTag: a => a.assetTag || '',
    name: a => a.name,
    cat: a => a.cat || a.category || '',
    purchaseDate: a => a.purchaseDate,
    purchaseCost: a => a.purchaseCost,
    netBookValue: a => a.netBookValue,
    status: a => a.status,
    location: a => a.location || '',
    custodian: a => a.custodian || '',
  };
  const get = getters[sortParam] || getters.name;
  deduped.sort((a, b) => {
    const va = get(a), vb = get(b);
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return String(va).localeCompare(String(vb)) * dir;
  });

  // Pagination
  const pageSize = Math.min(Math.max(num(searchParams.get('pageSize')) || 50, 1), 200);
  const page = Math.max(num(searchParams.get('page')) || 1, 1);
  const total = deduped.length;
  const pages = Math.max(Math.ceil(total / pageSize), 1);
  const items = deduped.slice((page - 1) * pageSize, page * pageSize);

  return NextResponse.json({ items, total, page, pageSize, pages });
}

export const POST = closedWrite;

export const DELETE = closedWrite;
