import { NextRequest, NextResponse } from 'next/server';
import { getDb, queryAll } from '@/lib/db';
import { num, str, today } from '@/lib/finance-store';
import { authenticateRequest } from '@/lib/asset-api';
import { computeHealth, isLifeSafety, kpiSnapshot } from '@/lib/asset-ops';

/** GET /api/assets/kpis — the design's KPI numbers from real data. */
export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  const base = kpiSnapshot(db);
  const requests = queryAll(db, 'asset_requests');
  const workOrders = queryAll(db, 'work_orders');
  const inspections = queryAll(db, 'asset_inspections');
  const plans = queryAll(db, 'maintenance_plans');
  const warranties = queryAll(db, 'warranties');
  const claims = queryAll(db, 'warranty_claims');
  const lines = queryAll(db, 'asset_stock_count_lines');
  const disposals = queryAll(db, 'asset_disposals');
  const assets = queryAll(db, 'assets');
  const now = today();
  /* Register facts the All Assets deck needs, computed once here so the screen
     never re-derives a rule the server already owns. */
  const registerActive = assets.filter(a => !['Retired', 'Disposed'].includes(str(a.status)));
  const lifeSafety = assets.filter(isLifeSafety);
  const fleet = registerActive.filter(a => /boat|vehicle|fleet|truck|jet ?ski|kayak|generator/i.test(`${str(a.cat)} ${str(a.name)}`));
  const fleetAvailable = fleet.filter(a => str(a.quarantineStatus) !== 'quarantined' && !['Under repair', 'In Maintenance'].includes(str(a.status))).length;
  const below50 = registerActive.filter(a => (num(a.healthScore) || computeHealth(a)) < 50).length;
  const quarantinedLifeSafety = lifeSafety.filter(a => str(a.quarantineStatus) === 'quarantined').length;
  const inDays = (date: string, days: number) => {
    const d = new Date(now + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days);
    return date >= now && date <= d.toISOString().slice(0, 10);
  };
  const requestsWaiting = requests.filter(r => ['Submitted', 'Pending'].includes(str(r.status))).length;
  const requestsOut = requests.filter(r => str(r.status) === 'Issued').length;
  const requestsOverdue = requests.filter(r => str(r.status) === 'Issued' && str(r.returnDate) < now).length;
  const requestsClash = requests.filter(r => str(r.clashStatus) === 'clash').length;
  const requestsDamaged = requests.filter(r => /damaged|poor/i.test(str(r.returnedCondition))).length;
  const openWo = workOrders.filter(w => !['Done', 'Closed', 'Completed', 'Cancelled'].includes(str(w.status)));
  const completed = workOrders.filter(w => w.completedDate && w.startedDate);
  const mttr = completed.length
    ? (completed.reduce((s, w) => s + (Date.parse(String(w.completedDate)) - Date.parse(String(w.startedDate))) / 86_400_000, 0) / completed.length).toFixed(1)
    : '0';
  const repeat = assets.filter(a => workOrders.filter(w => str(w.assetId) === str(a.id) && str(w.requestedDate) >= new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)).length >= 3).length;
  return NextResponse.json({
    ...base,
    below50,
    lifeSafety: {
      total: lifeSafety.length,
      ready: lifeSafety.length - quarantinedLifeSafety,
      quarantined: quarantinedLifeSafety,
    },
    fleet: { total: fleet.length, available: fleetAvailable },
    requests: {
      waiting: requestsWaiting, out: requestsOut, overdue: requestsOverdue,
      clashes: requestsClash, damaged: requestsDamaged,
      onTime: requests.filter(r => str(r.status) === 'Returned').length
        ? Math.round((requests.filter(r => str(r.status) === 'Returned' && str(r.returnedAt).slice(0, 10) <= str(r.returnDate)).length / requests.filter(r => str(r.status) === 'Returned').length) * 100)
        : 100,
    },
    workOrders: {
      newFaults: workOrders.filter(w => str(w.requestedDate).slice(0, 10) === now).length,
      open: openWo.length,
      mttr,
      downtime: workOrders.reduce((s, w) => s + num(w.downtimeHours), 0),
      waitingParts: workOrders.filter(w => /waiting for parts/i.test(str(w.status))).length,
      repeat,
    },
    maintenance: {
      due7: plans.filter(p => str(p.nextDue) && str(p.nextDue).slice(0, 10) >= now && inDays(str(p.nextDue).slice(0, 10), 7)).length,
      overdue: plans.filter(p => str(p.nextDue) && str(p.nextDue).slice(0, 10) < now).length,
      running: plans.filter(p => str(p.status) !== 'Paused').length,
    },
    inspections: {
      dueWeek: inspections.filter(i => inDays(str(i.nextInspection).slice(0, 10), 7)).length,
      passedFirst: inspections.length ? Math.round((inspections.filter(i => /pass/i.test(str(i.status))).length / inspections.length) * 100) : 100,
      failedMonth: inspections.filter(i => /fail/i.test(str(i.status)) && str(i.date).slice(0, 7) === now.slice(0, 7)).length,
      overdue: inspections.filter(i => /overdue/i.test(str(i.status))).length,
    },
    warranties: {
      underWarranty: warranties.filter(w => /active/i.test(str(w.status))).length,
      ending60: warranties.filter(w => inDays(str(w.endDate).slice(0, 10), 60)).length,
      savedClaims: claims.reduce((s, c) => s + num(c.savedAmount), 0),
      openClaims: claims.filter(c => /filed|open/i.test(str(c.status))).length,
    },
    stock: {
      counted: lines.length,
      missing: lines.filter(l => str(l.status) === 'Missing').length,
      wrongPlace: lines.filter(l => str(l.status) === 'Wrong place').length,
      noTag: lines.filter(l => str(l.status) === 'No tag').length,
    },
    disposal: {
      waiting: disposals.filter(d => str(d.status) === 'Requested').length,
      disposedYear: disposals.filter(d => str(d.status) === 'Disposed' && str(d.disposedAt).slice(0, 4) === now.slice(0, 4)).length,
      recovered: disposals.reduce((s, d) => s + num(d.saleValue), 0),
    },
    approvals: {
      waiting: disposals.filter(d => str(d.status) === 'Requested').length + openWo.length + claims.filter(c => /filed/i.test(str(c.status))).length,
    },
  });
}
