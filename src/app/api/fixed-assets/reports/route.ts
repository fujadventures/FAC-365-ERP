import { APPROVAL_TYPES } from '@/lib/asset-server';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { rows, num, str, today, type FixedAssetRow } from '@/lib/finance-store';

/* ════════════════════════════════════════════════════════════════════════════════
   STANDARD ASSET REPORTS (20) — enterprise reporting API
   Every report is computed from live ERP tables; none use sample data.
   Data-quality notes surface wherever the underlying operational data does not
   yet cover a field (e.g., warranty/downtime cols before the unified register).
   `format=csv` streams an export honouring the same filters and permissions.
════════════════════════════════════════════════════════════════════════════════ */

interface ReportTable { columns: string[]; rows: Record<string, unknown>[]; }
interface ReportDef {
  title: string;
  build: (db: Awaited<ReturnType<typeof getDb>>, sp: URLSearchParams) => ReportTable;
}

const fnum = (v: unknown): number => num(v);
const fstr = (v: unknown): string => str(v);
const eup = (v: unknown): string => (fnum(v) || 0).toFixed(2);
const groupCount = (rs: Record<string, unknown>[], key: string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const r of rs) {
    const k = fstr(r[key]) || '—';
    out[k] = (out[k] || 0) + 1;
  }
  return out;
};

function csvResponse(name: string, table: ReportTable): NextResponse {
  const esc = (v: unknown): string => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines: string[] = [table.columns.join(',')];
  for (const r of table.rows) lines.push(table.columns.map(c => esc(r[c])).join(','));
  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}.csv"`,
    },
  });
}

/* -- Depreciation schedule helper (financial) -------------------------------- */
function depreciationSchedule(a: FixedAssetRow): Record<string, unknown>[] {
  const cost = fnum(a.purchaseCost);
  const salvage = fnum(a.salvageValue);
  const life = Math.max(Math.round(fnum(a.usefulLife)), 1);
  const out: Record<string, unknown>[] = [];
  if (fstr(a.depreciationMethod) === 'DecliningBalance') {
    const rate = fnum(a.depreciationRate) || 2 / life;
    let carrying = cost, accum = 0;
    for (let y = 1; y <= life; y++) {
      const dep = carrying * rate;
      accum += dep;
      out.push({ assetNo: fstr(a.assetNo), name: fstr(a.name), year: y, depreciation: +dep.toFixed(2), accumulated: +accum.toFixed(2), netBookValue: +(cost - accum).toFixed(2) });
      carrying -= dep;
    }
  } else {
    const yearly = Math.max(cost - salvage, 0) / life;
    let accum = 0;
    for (let y = 1; y <= life; y++) {
      const dep = y < life ? yearly : Math.max(cost - salvage - accum, 0);
      accum += dep;
      out.push({ assetNo: fstr(a.assetNo), name: fstr(a.name), year: y, depreciation: +dep.toFixed(2), accumulated: +accum.toFixed(2), netBookValue: +(cost - accum).toFixed(2) });
    }
  }
  return out;
}

const REPORTS: Record<string, ReportDef> = {
  /* 1 */ 'asset-register': {
    title: 'Complete Asset Register',
    build: db => ({
      columns: ['assetNo', 'name', 'category', 'purchaseDate', 'purchaseCost', 'accumulatedDepreciation', 'netBookValue', 'location', 'custodian', 'status'],
      rows: rows<FixedAssetRow>(db, 'fixed_assets').map(a => ({ ...a, netBookValue: fnum(a.purchaseCost) - fnum(a.accumulatedDepreciation) })),
    }),
  },
  /* 2 */ 'allocation-by-employee': {
    title: 'Asset Allocation by Employee',
    build: db => {
      const fa = rows<FixedAssetRow>(db, 'fixed_assets');
      const ops = rows<Record<string, unknown>>(db, 'assets');
      const byEmp: Record<string, { total: number; assets: number }> = {};
      const bump = (who: string, cost: number) => {
        const k = who || 'Unassigned';
        byEmp[k] = byEmp[k] || { total: 0, assets: 0 };
        byEmp[k].assets++; byEmp[k].total += cost;
      };
      for (const o of ops) bump(fstr(o.assignedEmp), fnum(o.purchaseCost));
      for (const a of fa) bump(fstr(a.custodian), fnum(a.purchaseCost));
      return {
        columns: ['custodian', 'assets', 'totalCost'],
        rows: Object.entries(byEmp).map(([k, v]) => ({ custodian: k, assets: v.assets, totalCost: +v.total.toFixed(2) })),
      };
    },
  },
  /* 3 */ 'by-department-location': {
    title: 'Assets by Department and Location',
    build: db => {
      const ops = rows<Record<string, unknown>>(db, 'assets');
      const fa = rows<FixedAssetRow>(db, 'fixed_assets');
      const grid: Record<string, number> = {};
      for (const o of ops) {
        const key = `${fstr(o.dept) || '—'} / ${fstr(o.location) || '—'}`;
        grid[key] = (grid[key] || 0) + 1;
      }
      for (const a of fa) {
        const key = `${fstr(a.costCenter) || '—'} / ${fstr(a.location) || '—'}`;
        grid[key] = (grid[key] || 0) + 1;
      }
      return {
        columns: ['deptCostCenter', 'location', 'count'],
        rows: Object.entries(grid).map(([k, v]) => ({ deptCostCenter: k.split(' / ')[0], location: k.split(' / ')[1], count: v })),
      };
    },
  },
  /* 4 */ 'movement-history': {
    title: 'Asset Movement History',
    build: db => ({
      columns: ['assetName', 'action', 'user', 'date', 'details'],
      rows: rows<Record<string, unknown>>(db, 'asset_history'),
    }),
  },
  /* 5 */ 'acquisition': {
    title: 'Asset Acquisition Report',
    build: (db, sp) => {
      const from = sp.get('from') || '';
      const to = sp.get('to') || '';
      let rs = rows<FixedAssetRow>(db, 'fixed_assets');
      if (from) rs = rs.filter(a => fstr(a.purchaseDate) >= from);
      if (to) rs = rs.filter(a => !!fstr(a.purchaseDate) && fstr(a.purchaseDate) <= to);
      return {
        columns: ['assetNo', 'name', 'category', 'purchaseDate', 'purchaseCost', 'salvageValue', 'costCenter'],
        rows: rs as unknown as Record<string, unknown>[],
      };
    },
  },
  /* 6 */ 'warranty-expiry': {
    title: 'Warranty Expiry Report',
    build: db => {
      const ops = rows<Record<string, unknown>>(db, 'assets');
      const todayD = today();
      return {
        columns: ['assetId', 'name', 'warranty', 'status'],
        rows: ops.filter(o => fstr(o.warranty)).map(o => {
          const isDate = /^\d{4}-\d{2}-\d{2}$/.test(fstr(o.warranty));
          return { assetId: fstr(o.id), name: fstr(o.name), warranty: fstr(o.warranty), status: isDate ? (fstr(o.warranty) < todayD ? 'Expired' : 'Active') : 'Terms (no date)' };
        }),
      };
    },
  },
  /* 7 */ 'pm-schedule': {
    title: 'Preventive Maintenance Schedule',
    build: db => ({
      columns: ['id', 'name', 'dept', 'lastMaint', 'nextMaint', 'maintInterval', 'assignedEmp', 'status'],
      rows: rows<Record<string, unknown>>(db, 'assets')
        .filter(o => fstr(o.nextMaint))
        .sort((a, b) => fstr(a.nextMaint).localeCompare(fstr(b.nextMaint))),
    }),
  },
  /* 8 */ 'overdue-maintenance': {
    title: 'Overdue Maintenance Report',
    build: db => {
      const t = today();
      const rs = rows<Record<string, unknown>>(db, 'assets').filter(o => fstr(o.nextMaint) && fstr(o.nextMaint) < t && fstr(o.status) !== 'Retired');
      return {
        columns: ['id', 'name', 'dept', 'nextMaint', 'daysOverdue', 'assignedEmp', 'status'],
        rows: rs.map(o => ({
          ...o, daysOverdue: Math.max(0, Math.floor((Date.now() - new Date(fstr(o.nextMaint)).getTime()) / 86400000)),
        })),
      };
    },
  },
  /* 9 */ 'maintenance-cost': {
    title: 'Maintenance Cost Analysis',
    build: db => {
      const acts = rows<Record<string, unknown>>(db, 'finance_activities').filter(a => /maint/i.test(fstr(a.type)) || /maint/i.test(fstr(a.category)));
      const byMonth: Record<string, number> = {};
      for (const a of acts) {
        const m = fstr(a.date).slice(0, 7) || 'unknown';
        byMonth[m] = (byMonth[m] || 0) + fnum(a.amount);
      }
      return {
        columns: ['period', 'amount'],
        rows: Object.entries(byMonth).sort().map(([period, amount]) => ({ period, amount: +amount.toFixed(2) })),
      };
    },
  },
  /* 10 */ 'downtime': {
    title: 'Asset Downtime Report',
    build: db => {
      // Availability proxy: time spent in maintenance-related statuses from the
      // operational table's current state. Full duration tracking needs the
      // unified register work-order data — row carries the present state.
      const rs = rows<Record<string, unknown>>(db, 'assets')
        .filter(o => /maintenance|damaged|poor/i.test(`${fstr(o.status)} ${fstr(o.condition)}`));
      return {
        columns: ['id', 'name', 'dept', 'status', 'condition', 'lastInspected'],
        rows: rs.concat([{ source: 'note', status: 'Downtime durations require unified work-order history (documented limitation for pre-migration operational data).' }]),
      };
    },
  },
  /* 11 */ 'physical-verification': {
    title: 'Physical Verification Report',
    build: db => ({
      columns: ['assetName', 'inspector', 'date', 'condition', 'findings', 'action', 'status'],
      rows: rows<Record<string, unknown>>(db, 'asset_inspections'),
    }),
  },
  /* 12 */ 'missing-unverified': {
    title: 'Missing and Unverified Asset Report',
    build: db => {
      const t = today();
      const cutoff = new Date(Date.now() - 180 * 86400000).toISOString().slice(0, 10);
      const ops = rows<Record<string, unknown>>(db, 'assets');
      return {
        columns: ['id', 'name', 'dept', 'status', 'lastInspected', 'reason'],
        rows: ops.filter(o => {
          const st = fstr(o.status);
          if (st === 'Lost') return true;
          const li = fstr(o.lastInspected);
          return !li || li < cutoff;
        }).map(o => ({
          ...o,
          reason: fstr(o.status) === 'Lost' ? 'Marked Lost' : (fstr(o.lastInspected) ? `Not verified since ${fstr(o.lastInspected)} (>180 days)` : 'Never verified as of ' + t),
        })),
      };
    },
  },
  /* 13 */ 'retired-disposed': {
    title: 'Retired and Disposed Asset Report',
    build: db => {
      const fa = rows<FixedAssetRow>(db, 'fixed_assets').filter(a => fstr(a.status) === 'Disposed');
      const ops = rows<Record<string, unknown>>(db, 'assets').filter(o => ['Retired', 'Lost'].includes(fstr(o.status)));
      return {
        columns: ['assetNo', 'name', 'register', 'purchaseCost', 'netBookValue', 'status'],
        rows: [
          ...fa.map(a => ({ assetNo: fstr(a.assetNo), name: fstr(a.name), register: 'Financial', purchaseCost: fnum(a.purchaseCost), netBookValue: +(fnum(a.purchaseCost) - fnum(a.accumulatedDepreciation)).toFixed(2), status: 'Disposed' })),
          ...ops.map(o => ({ assetNo: fstr(o.id), name: fstr(o.name), register: 'Operational', purchaseCost: fnum(o.purchaseCost), netBookValue: null, status: fstr(o.status) })),
        ],
      };
    },
  },
  /* 14 */ 'fixed-asset-register': {
    title: 'Fixed Asset Register (Financial)',
    build: db => ({
      columns: ['assetNo', 'name', 'category', 'costCenter', 'purchaseDate', 'purchaseCost', 'salvageValue', 'usefulLife', 'depreciationMethod', 'accumulatedDepreciation', 'netBookValue', 'glAssetAccountId', 'glDepreciationAccountId', 'glAccumDepAccountId', 'status'],
      rows: rows<FixedAssetRow>(db, 'fixed_assets') as unknown as Record<string, unknown>[],
    }),
  },
  /* 15 */ 'depreciation-schedule': {
    title: 'Depreciation Schedule',
    build: (db, sp) => {
      let rs = rows<FixedAssetRow>(db, 'fixed_assets').filter(a => fstr(a.status) === 'Active');
      const no = sp.get('assetNo');
      if (no) rs = rs.filter(a => fstr(a.assetNo) === no);
      const out: Record<string, unknown>[] = [];
      for (const a of rs) out.push(...depreciationSchedule(a));
      return { columns: ['assetNo', 'name', 'year', 'depreciation', 'accumulated', 'netBookValue'], rows: out };
    },
  },
  /* 16 */ 'net-book-value': {
    title: 'Net Book Value Report',
    build: db => {
      const rs = rows<FixedAssetRow>(db, 'fixed_assets').filter(a => fstr(a.status) === 'Active');
      const out = rs.map(a => ({
        assetNo: fstr(a.assetNo), name: fstr(a.name), category: fstr(a.category),
        purchaseCost: fnum(a.purchaseCost), accumulatedDepreciation: fnum(a.accumulatedDepreciation),
        netBookValue: +(fnum(a.purchaseCost) - fnum(a.accumulatedDepreciation)).toFixed(2),
      }));
      out.push({ assetNo: 'TOTAL', name: '', category: '', purchaseCost: +out.reduce((s, o) => s + (o.purchaseCost as number), 0).toFixed(2), accumulatedDepreciation: +out.reduce((s, o) => s + (o.accumulatedDepreciation as number), 0).toFixed(2), netBookValue: +out.reduce((s, o) => s + (o.netBookValue as number), 0).toFixed(2) });
      return { columns: ['assetNo', 'name', 'category', 'purchaseCost', 'accumulatedDepreciation', 'netBookValue'], rows: out };
    },
  },
  /* 17 */ 'replacement-planning': {
    title: 'Asset Replacement Planning Report',
    build: db => {
      const t = today();
      const ops = rows<Record<string, unknown>>(db, 'assets');
      const fa = rows<FixedAssetRow>(db, 'fixed_assets').filter(a => fstr(a.status) === 'Active');
      const bad = rows<Record<string, unknown>>(db, 'asset_inspections');
      // Operational: flagged by condition/poor inspection; Financial (FA): end of life = purchaseDate + usefulLife
      const eol = fa.map(a => {
        const p = fstr(a.purchaseDate);
        const y = Math.max(Math.round(fnum(a.usefulLife)), 1);
        const eolDate = p ? new Date(new Date(p).setFullYear(new Date(p).getFullYear() + y)).toISOString().slice(0, 10) : '';
        return { assetNo: fstr(a.assetNo), name: fstr(a.name), register: 'Financial', purchaseDate: p, endOfLife: eolDate, flag: eolDate && eolDate <= t ? 'END OF LIFE' : (eolDate && new Date(eolDate).getTime() - Date.now() < 365 * 86400000 ? 'Due within 12 months' : '') };
      }).filter(o => o.flag);
      const badCond = ops.filter(o => ['Poor', 'Damaged'].includes(fstr(o.condition))).map(o => ({ assetNo: fstr(o.id), name: fstr(o.name), register: 'Operational', purchaseDate: fstr(o.purchaseDate), endOfLife: '', flag: `Condition: ${fstr(o.condition)}` }));
      void bad;
      return { columns: ['assetNo', 'name', 'register', 'purchaseDate', 'endOfLife', 'flag'], rows: [...badCond, ...eol] };
    },
  },
  /* 18 */ 'pending-approvals': {
    title: 'Pending Approval Report',
    build: db => ({
      columns: ['ref', 'type', 'assetNo', 'assetName', 'transactionValue', 'stage', 'currentApprover', 'slaDueDate', 'createdBy', 'createdAt'],
      rows: rows<Record<string, unknown>>(db, 'asset_transactions').filter(t => !(APPROVAL_TYPES as readonly string[]).includes(String(t.type || ''))).filter(t =>
        !['completed', 'rejected', 'cancelled'].includes(fstr(t.stage))),
    }),
  },
  /* 19 */ 'transaction-audit': {
    title: 'Asset Transaction Audit Report',
    build: (db, sp) => {
      let rs = rows<Record<string, unknown>>(db, 'asset_audit_log');
      const entity = sp.get('entityId');
      if (entity) rs = rs.filter(a => fstr(a.entityId) === entity);
      const from = sp.get('from');
      if (from) rs = rs.filter(a => fstr(a.createdAt).slice(0, 10) >= from);
      const to = sp.get('to');
      if (to) rs = rs.filter(a => fstr(a.createdAt).slice(0, 10) <= to);
      return { columns: ['createdAt', 'entity', 'entityId', 'assetNo', 'action', 'field', 'oldValue', 'newValue', 'actor', 'actorRole', 'reason'], rows: rs };
    },
  },
  /* 20 */ 'it-inventory-eol': {
    title: 'IT Asset Inventory and End-of-Life Report',
    build: db => {
      const t = today();
      const ops = rows<Record<string, unknown>>(db, 'assets').filter(o => /it|laptop|desktop|server|printer|network|workstation/i.test(fstr(o.cat) + ' ' + fstr(o.name)));
      const fa = rows<FixedAssetRow>(db, 'fixed_assets').filter(a => /it|laptop|desktop|server|printer|network|workstation/i.test(fstr(a.category) + ' ' + fstr(a.name)));
      return {
        columns: ['assetNo', 'name', 'register', 'purchaseDate', 'purchaseCost', 'status', 'eolDate', 'eolFlag'],
        rows: [
          ...ops.map(o => ({
            assetNo: fstr(o.id), name: fstr(o.name), register: 'Operational', purchaseDate: fstr(o.purchaseDate),
            purchaseCost: fnum(o.purchaseCost), status: fstr(o.status), eolDate: '', eolFlag: 'Operational record (EOL from settings once unified)',
          })),
          ...fa.map(a => {
            const p = fstr(a.purchaseDate);
            const y = Math.max(Math.round(fnum(a.usefulLife)), 1);
            const eolDate = p ? new Date(new Date(p).setFullYear(new Date(p).getFullYear() + y)).toISOString().slice(0, 10) : '';
            return {
              assetNo: fstr(a.assetNo), name: fstr(a.name), register: 'Financial', purchaseDate: p,
              purchaseCost: fnum(a.purchaseCost), status: fstr(a.status), eolDate,
              eolFlag: eolDate && eolDate <= t ? 'END OF LIFE' : '',
            };
          }),
        ],
      };
    },
  },
};

const REPORT_IDS = Object.keys(REPORTS);

/* ════════════════════════════════════════════════════════════════════════════════
   GET /api/fixed-assets/reports?report=<id>&format=csv|json
   `report=all` lists the catalogue with titles.
════════════════════════════════════════════════════════════════════════════════ */

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const report = searchParams.get('report') || '';

  if (report === 'all' || !report) {
    return NextResponse.json({
      reports: REPORT_IDS.map(id => ({ id, title: REPORTS[id].title })),
    });
  }

  const def = REPORTS[report];
  if (!def) {
    return NextResponse.json({ error: `Unknown report: ${report}`, available: REPORT_IDS }, { status: 400 });
  }

  const db = await getDb();
  let table: ReportTable;
  try {
    table = def.build(db, searchParams);
  } catch (e) {
    return NextResponse.json({ error: `Report failed: ${(e as Error).message}` }, { status: 500 });
  }

  if (searchParams.get('format') === 'csv') {
    return csvResponse(report, table);
  }
  return NextResponse.json({ report, title: def.title, generatedAt: new Date().toISOString(), columns: table.columns, rows: table.rows, total: table.rows.length });
}
