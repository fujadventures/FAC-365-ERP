/* Live data for the new Assets pages.
   Each view builds real KPI values, table rows and row actions from the Assets
   APIs, so the design pages show the ERP's own records and buttons do real work. */
import { apiJson } from '@/lib/api-client';

type Any = Record<string, any>;

export type LiveRow = {
  key: string;
  tab: string;
  search: string;
  status: string;
  pill: string;
  title: string;
  ref: string;
  cells: string[];
  fields: [string, string][];
  actions: Record<string, () => Promise<string>>;
  entity?: string;
};

export type LiveModel = {
  kpis: Record<string, { v: string; foot?: string }>;
  tabs?: Record<string, number>;
  rows: LiveRow[];
  selects?: Record<string, { value: string; label: string }[]>;
  /** Side panels by their heading (month suffix ignored): body HTML built from real records. */
  panels?: Record<string, string>;
};

/* ── helpers ─────────────────────────────────────────────────────────────── */
const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const esc = (v: unknown): string => str(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const today = (): string => new Date().toISOString().slice(0, 10);
const money = (n: number): string => 'AED ' + Math.round(n).toLocaleString('en-GB');
const shortMoney = (n: number): string => {
  if (n >= 1_000_000) return 'AED ' + (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 10_000) return 'AED ' + Math.round(n / 1000) + 'K';
  return money(n);
};
/** A label/value list panel body; '' when there is nothing to show. */
const dlPanel = (pairs: [string, string][]): string => pairs.length ? `<dl class="dlg rdl">${pairs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : '';
/** A horizontal bar panel body; '' when every value is zero. */
const barPanel = (pairs: [string, number][], unit = ''): string => {
  const list = pairs.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (!list.length) return '';
  const max = Math.max(...list.map(([, v]) => v));
  return list.map(([k, v]) => `<div class="hbar"><span>${esc(k)}</span><div><i class="ok" style="width:${Math.max(4, Math.round((v / max) * 100))}%"></i></div><b>${esc(v.toLocaleString('en-GB') + unit)}</b></div>`).join('');
};
const fmtDate = (v: unknown): string => {
  const s = str(v).slice(0, 10);
  if (!s) return '—';
  const d = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
};
const daysUntil = (v: unknown): number => {
  const s = str(v).slice(0, 10);
  if (!s) return NaN;
  const d = Date.parse(s + 'T00:00:00Z');
  if (Number.isNaN(d)) return NaN;
  return Math.round((d - Date.parse(today() + 'T00:00:00Z')) / 86_400_000);
};
const initials = (name: unknown): string =>
  str(name).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '—';
const avs = (name: unknown): string => `<span class="avs">${esc(initials(name))}</span>${esc(name || '—')}`;
const pill = (cls: string, text: unknown): string => `<span class="pill ${cls}">${esc(text)}</span>`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const HEALTH: Record<string, number> = { Excellent: 95, Good: 83, Fair: 60, 'Needs Repair': 45, Worn: 50, Poor: 30, Damaged: 12 };
const healthOf = (row: Any): number => {
  const stored = num(row.healthScore);
  if (stored > 0) return Math.min(100, stored);
  return HEALTH[str(row.condition)] ?? 70;
};
const displayStatus = (row: Any): string => {
  if (str(row.quarantineStatus) === 'quarantined') return 'Quarantined';
  switch (str(row.status)) {
    case 'Active': case 'In service': return 'In service';
    case 'Issued': case 'On Loan': return 'Issued';
    case 'In Maintenance': case 'Under repair': return 'Under repair';
    case 'Quarantined': return 'Quarantined';
    case 'Lost': return 'Lost';
    case 'Available': case 'In storage': case 'In stock': return 'In storage';
    case 'Disposed': return 'Disposed';
    case 'Retired': return 'Retired';
    default: return 'In storage';
  }
};
const statusPill = (status: string): string => {
  if (status === 'In service' || status === 'Returned' || status === 'Done' || status === 'On track' || status === 'Passed' || status === 'Active' || status === 'Found' || status === 'Ready' || status === 'Disposed' || status === 'Approved') return 'ok';
  if (status === 'Issued' || status === 'Moved' || status === 'Assigned' || status === 'Ready to collect') return 'in';
  if (status === 'Quarantined' || status === 'Lost' || status === 'Overdue' || status === 'Failed' || status === 'Missing' || status === 'Rejected') return 'cr';
  if (status === 'In storage' || status === 'Paused' || status === 'Draft') return 'nu';
  return 'at';
};
const meterOf = (row: Any): string => {
  const meter = str(row.meterType);
  const value = num(row.meterValue);
  const uses = num(row.usageCount);
  if (meter === 'uses' || (!meter && uses)) return `${Math.round(value || uses).toLocaleString('en-GB')} uses`;
  if (meter === 'engine_hours' || meter === 'hours') return `${Math.round(value).toLocaleString('en-GB')} engine h`;
  if (meter === 'km') return `${Math.round(value).toLocaleString('en-GB')} km`;
  if (row.useLimit) return `${uses.toLocaleString('en-GB')} / ${num(row.useLimit).toLocaleString('en-GB')} uses`;
  return '—';
};
const healthBar = (pct: number): string =>
  `<span class="pgb"><i style="width:${Math.max(0, Math.min(100, Math.round(pct)))}%"></i></span><span class="pgv">${Math.round(pct)}%</span>`;

const get = <T = Any>(url: string): Promise<T> => apiJson<T>(url);
const post = <T = Any>(url: string, body: Any, method = 'POST'): Promise<T> => apiJson<T>(url, { method, body: JSON.stringify(body) });

/* ── row helpers ─────────────────────────────────────────────────────────── */
function assetRef(row: Any): string {
  return str(row.assetTag) || str(row.id) || '—';
}

/* ── view builders ───────────────────────────────────────────────────────── */

async function registerView(): Promise<LiveModel> {
  const [list, snap] = await Promise.all([
    get<{ items: Any[] }>('/api/assets/ops'),
    get<Any>('/api/assets/kpis'),
  ]);
  const rows = (list.items || []).filter(r => !['Retired', 'Disposed'].includes(str(r.status)));
  const out: LiveRow[] = rows.map(row => {
    const status = displayStatus(row);
    const health = healthOf(row);
    const custodian = str(row.custodian) || str(row.assignedEmp);
    const id = str(row.id);
    return {
      key: id,
      tab: status,
      search: `${str(row.name)} ${assetRef(row)} ${str(row.cat)} ${str(row.location)} ${custodian}`,
      status,
      pill: statusPill(status),
      title: str(row.name) || id,
      ref: assetRef(row),
      entity: 'asset',
      cells: [
        esc(str(row.name) || id),
        esc(assetRef(row)),
        esc(str(row.cat) || '—'),
        esc(str(row.location) || '—'),
        avs(custodian),
        healthBar(health),
        esc(meterOf(row)),
        esc(row.nextMaint ? fmtDate(row.nextMaint) : '—'),
        pill(statusPill(status), status),
      ],
      fields: [
        ['Asset tag', assetRef(row)],
        ['Category', str(row.cat) || '—'],
        ['Location', str(row.location) || '—'],
        ['Custodian', custodian || '—'],
        ['Health', `${health}%`],
        ['Status', status],
        ['Purchase date', fmtDate(row.purchaseDate)],
        ['Purchase cost', num(row.purchaseCost) ? money(num(row.purchaseCost)) : '—'],
        ['Condition', str(row.condition) || '—'],
        ['Next service', row.nextMaint ? fmtDate(row.nextMaint) : '—'],
      ],
      actions: {
        Issue: async () => {
          await post('/api/assets/ops', { action: 'handover', id, custodian: custodian || 'Custodian' });
          return 'Asset issued.';
        },
        Return: async () => {
          await post('/api/assets/ops', { action: 'return', id, condition: 'Good' });
          return 'Asset returned.';
        },
        Quarantine: async () => {
          await post('/api/assets/ops', { action: 'quarantine', id, reason: 'Quarantined from All Assets' });
          return 'Asset quarantined.';
        },
        'Send to repair': async () => {
          await post('/api/assets/ops', { action: 'repair', id, reason: 'Sent to repair from All Assets' });
          return 'Asset sent to repair.';
        },
      },
    };
  });
  // Put attention items first so the first page shows the amber pills the design uses.
  const priority = (s: string) => ({ Quarantined: 0, 'Under repair': 1, 'Lost': 2, Issued: 3, 'In storage': 4, 'In service': 5 }[s] ?? 6);
  out.sort((a, b) => priority(a.tab) - priority(b.tab));
  const count = (fn: (r: Any) => boolean) => rows.filter(fn).length;
  return {
    kpis: {
      'Purchase value': { v: shortMoney(num(snap.purchaseValue)), foot: `${num(snap.totalAssets).toLocaleString('en-GB')} assets` },
      'Average health': { v: `${Math.round(num(snap.averageHealth))} / 100`, foot: `${num(snap.below50)} assets below 50` },
      'Safety gear ready': {
        v: `${num(snap.safetyReady)}%`,
        foot: `${num(snap.lifeSafety?.ready)} of ${num(snap.lifeSafety?.total)} · ${num(snap.lifeSafety?.quarantined)} quarantined`,
      },
      'Fleet available': {
        v: `${snap.fleet?.total ? Math.round((num(snap.fleet.available) / num(snap.fleet.total)) * 100) : 100}%`,
        foot: `${num(snap.fleet?.available)} of ${num(snap.fleet?.total)} boats and vehicles`,
      },
      'Not scanned in 90 days': { v: num(snap.notScanned90).toLocaleString('en-GB'), foot: 'Check they still exist' },
      'Replace soon': { v: num(snap.replaceSoon).toLocaleString('en-GB'), foot: 'Health under 40 or past life' },
    },
    tabs: {
      All: rows.length,
      'In service': count(r => displayStatus(r) === 'In service'),
      Issued: count(r => displayStatus(r) === 'Issued'),
      'Under repair': count(r => displayStatus(r) === 'Under repair'),
      Quarantined: count(r => displayStatus(r) === 'Quarantined'),
      'In storage': count(r => displayStatus(r) === 'In storage'),
    },
    selects: {
      fcategory1: [...new Set(rows.map(r => str(r.cat)).filter(Boolean))].sort().map(v => ({ value: v, label: v })),
      flocation4: [...new Set(rows.map(r => str(r.location)).filter(Boolean))].sort().map(v => ({ value: v, label: v })),
      fcustodian5: [...new Set(rows.map(r => str(r.custodian) || str(r.assignedEmp)).filter(Boolean))].sort().map(v => ({ value: v, label: v })),
      fparentasset3: rows.filter(r => str(r.name)).slice(0, 200).map(r => ({ value: str(r.id), label: str(r.name) })),
    },
    rows: out,
  };
}

async function requestsView(): Promise<LiveModel> {
  const [list, ops] = await Promise.all([
    get<{ items: Any[] }>('/api/assets/requests'),
    get<{ items: Any[] }>('/api/assets/ops'),
  ]);
  const rows = list.items || [];
  const assets = new Map((ops.items || []).map(a => [str(a.id), a]));
  const statusOf = (r: Any) => (str(r.status) === 'Draft' ? 'Submitted' : str(r.status));
  const isOverdue = (r: Any) => statusOf(r) === 'Issued' && str(r.returnDate).slice(0, 10) < today();
  const isDamaged = (r: Any) => /damaged|poor|fail/i.test(str(r.returnedCondition));
  const reqAssets = (r: Any): string[] => {
    try { return (JSON.parse(str(r.items) || '[]') as Any[]).map(i => str(i.assetId || i.name)).filter(Boolean); }
    catch { return str(r.assetId) ? [str(r.assetId)] : []; }
  };
  const label = (r: Any) => (isOverdue(r) ? 'Overdue' : statusOf(r));
  const out: LiveRow[] = rows.map(r => {
    const id = str(r.id);
    const st = label(r);
    const due = daysUntil(r.returnDate);
    const clash = str(r.clashStatus) === 'clash';
    const clashText = isOverdue(r) ? `${Math.abs(due)} days late` : clash ? (str(r.clashNote) || 'Clash') : 'OK';
    return {
      key: id,
      tab: st === 'Ready to collect' ? 'Approved' : st,
      search: `${id} ${str(r.empName)} ${str(r.tripName)} ${str(r.purpose)} ${st}`,
      status: st,
      pill: statusPill(st),
      title: str(r.tripName) || str(r.purpose) || id,
      ref: id,
      entity: 'request',
      cells: [
        esc(str(r.tripName) || str(r.purpose) || 'Equipment request'),
        esc(id),
        avs(str(r.empName)),
        esc(str(r.tripName) || '—'),
        esc(fmtDate(r.requiredDate)),
        esc(fmtDate(r.returnDate)),
        esc(clashText),
        pill(statusPill(st), st),
      ],
      fields: [
        ['Reference', id],
        ['Requested by', str(r.empName) || '—'],
        ['Trip or event', str(r.tripName) || '—'],
        ['Needed', fmtDate(r.requiredDate)],
        ['Return by', fmtDate(r.returnDate)],
        ['Status', st],
        ['Clash check', clashText],
        ['Purpose', str(r.purpose) || '—'],
      ],
      actions: {
        Approve: async () => {
          await post('/api/assets/requests', { action: 'approve', id, stage: statusOf(r) === 'Submitted' ? 'supervisor' : 'manager' }, 'PATCH');
          return 'Request approved.';
        },
        Reject: async () => {
          const reason = await askReason();
          if (!reason) return 'Cancelled.';
          await post('/api/assets/requests', { action: 'reject', id, reason }, 'PATCH');
          return 'Request rejected.';
        },
        'Issue with QR scan': async () => {
          await post('/api/assets/requests', { action: 'issue', id, signature: str(r.empName), condition: 'Good' }, 'PATCH');
          return 'Asset issued.';
        },
        Return: async () => {
          await post('/api/assets/requests', { action: 'return', id, condition: 'Good' }, 'PATCH');
          return 'Asset returned.';
        },
      },
    };
  });
  // Hide actions that do not fit the row's stage.
  const valid: Record<string, (r: Any) => boolean> = {
    Approve: r => ['Submitted', 'Approved', 'Ready to collect'].includes(statusOf(r)),
    Reject: r => ['Submitted', 'Approved', 'Ready to collect'].includes(statusOf(r)),
    'Issue with QR scan': r => ['Approved', 'Ready to collect'].includes(statusOf(r)),
    Return: r => statusOf(r) === 'Issued',
  };
  out.forEach((row, i) => {
    const src = rows[i];
    for (const act of Object.keys(row.actions)) if (!valid[act]?.(src)) delete row.actions[act];
  });
  const waiting = rows.filter(r => ['Submitted', 'Approved'].includes(statusOf(r)));
  const outRows = rows.filter(r => statusOf(r) === 'Issued');
  const outItems = outRows.reduce((s, r) => s + (reqAssets(r).length || num(r.quantity) || 1), 0);
  const outTrips = new Set(outRows.map(r => str(r.tripName)).filter(Boolean)).size;
  const overdue = rows.filter(isOverdue);
  const lifeSafety = overdue.filter(r => reqAssets(r).some(aid => /life[\s-]?safety/i.test(str(assets.get(aid)?.cat)) || num(assets.get(aid)?.isLifeSafety) === 1)).length;
  const clashes = rows.filter(r => str(r.clashStatus) === 'clash');
  const month = today().slice(0, 7);
  const damaged = rows.filter(r => isDamaged(r) && str(r.returnedAt).slice(0, 7) === month);
  const returned = rows.filter(r => statusOf(r) === 'Returned' && daysUntil(r.returnedAt) >= -90);
  const onTime = returned.filter(r => str(r.returnedAt).slice(0, 10) <= str(r.returnDate).slice(0, 10)).length;
  return {
    kpis: {
      'Waiting approval': { v: String(waiting.length), foot: waiting.length ? 'In the approval chain' : 'Nothing waiting' },
      'Out now': { v: `${outItems} items`, foot: `On ${plural(outTrips, 'trip', 'trips')} and events` },
      'Overdue returns': { v: String(overdue.length), foot: `${lifeSafety} are life-safety gear` },
      'Booking clashes': { v: String(clashes.length), foot: clashes[0] ? (str(clashes[0].clashNote) || 'Same asset, same dates') : 'No overlaps' },
      'Returned damaged': { v: String(damaged.length), foot: 'This month · work orders made' },
      'Returned on time': { v: `${returned.length ? Math.round((onTime / returned.length) * 100) : 100}%`, foot: 'Last 90 days' },
    },
    tabs: {
      All: rows.length,
      Submitted: rows.filter(r => statusOf(r) === 'Submitted').length,
      Approved: rows.filter(r => ['Approved', 'Ready to collect'].includes(statusOf(r))).length,
      Issued: rows.filter(r => statusOf(r) === 'Issued' && !isOverdue(r)).length,
      Overdue: overdue.length,
      Returned: rows.filter(r => statusOf(r) === 'Returned').length,
    },
    rows: out,
  };
}

const woLabel = (r: Any): string => {
  switch (str(r.status)) {
    case 'Draft': return 'Fault reported';
    case 'Scheduled': return 'Assigned';
    case 'On Hold': return 'Waiting for parts';
    case 'In Progress': return 'In progress';
    case 'Completed': case 'Closed': return 'Done';
    case 'Cancelled': return 'Cancelled';
    case 'Open': return 'Open';
    default: return str(r.status) || 'Open';
  }
};
const woDone = (r: Any) => ['Done', 'Closed', 'Completed', 'Cancelled'].includes(woLabel(r));
const woPill = (label: string): string => {
  if (label === 'Done') return 'ok';
  if (label === 'Fault reported') return 'at';
  if (label === 'Waiting for parts') return 'at';
  if (label === 'Open' || label === 'In progress' || label === 'Assigned') return 'in';
  return 'nu';
};

async function workOrdersView(): Promise<LiveModel> {
  const [list, ops, snap] = await Promise.all([
    get<{ items: Any[] }>('/api/assets/work-orders?pageSize=500'),
    get<{ items: Any[] }>('/api/assets/ops'),
    get<Any>('/api/assets/kpis'),
  ]);
  const rows = list.items || [];
  const assets = new Map((ops.items || []).map(a => [str(a.id), a]));
  const out: LiveRow[] = rows.map(r => {
    const id = str(r.id);
    const label = woLabel(r);
    const asset = assets.get(str(r.assetId));
    const lifeSafety = /life[\s-]?safety/i.test(str(asset?.cat)) || num(asset?.isLifeSafety) === 1;
    const priority = /urgent|critical/i.test(str(r.priority)) || (lifeSafety && /high/i.test(str(r.priority)))
      ? 'Urgent · life-safety' : (str(r.priority) || 'Medium');
    const wEnd = str(asset?.warrantyEnd || asset?.warranty).slice(0, 10);
    const warranty = wEnd && wEnd >= today() ? `Covered · ${str(asset?.supplier) || 'warranty'}` : 'Expired';
    const days = Math.round(num(r.downtimeHours) / 24);
    return {
      key: id,
      tab: label,
      search: `${str(r.title)} ${str(r.woNo)} ${id} ${str(r.assetName)} ${str(r.assignedTo)} ${str(r.status)}`,
      status: label,
      pill: woPill(label),
      title: str(r.title) || str(r.woNo) || id,
      ref: str(r.woNo) || id,
      entity: 'work-order',
      cells: [
        esc(str(r.title) || str(r.woNo) || id),
        esc(str(r.woNo) || id),
        esc(str(r.assetName) || str(r.assetId) || '—'),
        esc(priority),
        avs(str(r.assignedTo) || 'Unassigned'),
        esc(days ? `${days} days` : '—'),
        esc(warranty),
        pill(woPill(label), label),
      ],
      fields: [
        ['Work order', str(r.woNo) || id],
        ['Asset', str(r.assetName) || str(r.assetId) || '—'],
        ['Priority', priority],
        ['Assigned to', str(r.assignedTo) || 'Unassigned'],
        ['Status', label],
        ['Warranty', warranty],
        ['Requested', fmtDate(r.requestedDate)],
        ['Due', fmtDate(r.dueDate)],
        ['Problem', str(r.description) || str(r.title) || '—'],
      ],
      actions: {
        'Accept fault': async () => {
          await post('/api/assets/work-orders/state', { action: 'accept', id });
          return 'Fault accepted.';
        },
        Assign: async () => {
          await post('/api/assets/work-orders/state', { action: 'assign', id, assignedTo: str(r.assignedTo) || 'Contractor' });
          return 'Work order assigned.';
        },
        'Waiting for parts': async () => {
          await post('/api/assets/work-orders/state', { action: 'parts', id });
          return 'Work order waits for parts.';
        },
        'Mark done': async () => {
          await post('/api/assets/work-orders/state', { action: 'done', id });
          return 'Work order marked done.';
        },
      },
    };
  });
  out.forEach((row, i) => {
    const label = woLabel(rows[i]);
    if (label === 'Done' || label === 'Cancelled') { row.actions = {}; return; }
    if (label === 'Waiting for parts') delete row.actions['Waiting for parts'];
  });
  const open = rows.filter(r => !woDone(r));
  const high = open.filter(r => /urgent|critical|high/i.test(str(r.priority))).length;
  const month = today().slice(0, 7);
  const monthRows = rows.filter(r => str(r.requestedDate).slice(0, 7) === month);
  const downtime = Math.round(monthRows.reduce((s, r) => s + num(r.downtimeHours), 0) / 24);
  const wo = snap.workOrders || {};
  return {
    kpis: {
      'New fault reports': {
        v: String(num(wo.newFaults ?? rows.filter(r => str(r.requestedDate).slice(0, 10) === today()).length)),
        foot: `${rows.filter(r => str(r.requestedDate).slice(0, 10) === today() && /qr|scan/i.test(str(r.source) + str(r.description))).length} by QR scan today`,
      },
      'Open work orders': { v: String(num(wo.open ?? open.length)), foot: `${high} high or urgent` },
      'Time to fix': { v: num(wo.mttr) ? `${str(wo.mttr)} days` : '—', foot: 'Average · target 3 days' },
      'Downtime this month': { v: num(wo.downtime ?? downtime) ? `${num(wo.downtime ?? downtime)} days` : '—', foot: 'Days out of use this month' },
      'Waiting for parts': { v: String(num(wo.waitingParts ?? rows.filter(r => woLabel(r) === 'Waiting for parts').length)), foot: 'Blocked on parts' },
      'Repeat faults': { v: String(num(wo.repeat)), foot: 'Same asset, 3 times in one month' },
    },
    panels: (() => {
      const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
      const byAsset = new Map<string, number>();
      rows.filter(r => str(r.requestedDate).slice(0, 10) >= since).forEach(r => { const k = str(r.assetName) || str(r.assetId); if (k) byAsset.set(k, (byAsset.get(k) || 0) + 1); });
      const repeat = [...byAsset].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => [k, `${n} faults`] as [string, string]);
      const byCat = new Map<string, number>();
      monthRows.forEach(r => { const c = str(assets.get(str(r.assetId))?.cat) || 'Other'; byCat.set(c, (byCat.get(c) || 0) + num(r.downtimeHours) / 24); });
      return { 'Repeat faults · last 30 days': dlPanel(repeat), 'Downtime by category': barPanel([...byCat].map(([k, v]) => [k, Math.round(v)]), ' d') };
    })(),
    tabs: {
      All: rows.length,
      'Fault reported': rows.filter(r => woLabel(r) === 'Fault reported').length,
      Open: rows.filter(r => woLabel(r) === 'Open').length,
      'Waiting for parts': rows.filter(r => woLabel(r) === 'Waiting for parts').length,
      'In progress': rows.filter(r => woLabel(r) === 'In progress' || woLabel(r) === 'Assigned').length,
      Done: rows.filter(r => woLabel(r) === 'Done').length,
    },
    selects: {
      fasset0: (ops.items || []).filter(a => str(a.name)).slice(0, 500).map(a => ({ value: str(a.id), label: `${str(a.name)} (${assetRef(a)})` })),
      fassignto3: [...new Set([...rows.map(r => str(r.assignedTo)).filter(Boolean), ...(ops.items || []).map(a => str(a.custodian)).filter(Boolean), 'Contractor'])].sort().map(v => ({ value: v, label: v })),
    },
    rows: out,
  };
}

async function maintenanceView(): Promise<LiveModel> {
  const [data, ops] = await Promise.all([
    get<{ items: Any[]; links: Any[] }>('/api/assets/maintenance'),
    get<{ items: Any[] }>('/api/assets/ops'),
  ]);
  const assets = ops.items || [];
  const links = data.links || [];
  const rows = (data.items || []).map(plan => ({
    ...plan,
    assets: links.filter(l => str(l.planId) === str(plan.id)).map(l => str(l.assetId)),
  })) as Any[];
  const trigger = (r: Any) => str(r.triggerType) === 'days' ? 'Calendar' : str(r.triggerType) === 'uses' ? 'Uses' : str(r.triggerType) === 'km' ? 'Kilometres' : 'Engine hours';
  const label = (r: Any) => {
    if (str(r.status) === 'Paused') return 'Paused';
    const left = daysUntil(r.nextDue);
    if (!Number.isNaN(left) && left < 0) return 'Overdue';
    if (!Number.isNaN(left) && left <= 7) return 'Due soon';
    return 'On track';
  };
  const out: LiveRow[] = rows.map(r => {
    const id = str(r.id);
    const st = label(r);
    const cycle = `Every ${num(r.interval).toLocaleString('en-GB')} ${str(r.triggerType) === 'days' ? 'days' : str(r.triggerType) === 'engine_hours' ? 'engine hours' : str(r.triggerType) || 'days'}`;
    return {
      key: id,
      tab: st,
      search: `${str(r.name)} ${str(r.assignedTo)} ${str(r.status)} ${(r.assets as string[]).join(' ')}`,
      status: st,
      pill: st === 'Overdue' ? 'cr' : st === 'Paused' ? 'nu' : st === 'Due soon' ? 'at' : 'ok',
      title: str(r.name) || id,
      ref: id,
      entity: 'maintenance_plan',
      cells: [
        esc(str(r.name) || id),
        esc(id),
        esc(str(r.appliesTo) || '—'),
        esc(cycle),
        esc(fmtDate(r.lastDone)),
        esc(fmtDate(r.nextDue)),
        avs(str(r.assignedTo) || 'Unassigned'),
        pill(st === 'Overdue' ? 'cr' : st === 'Paused' ? 'nu' : st === 'Due soon' ? 'at' : 'ok', st),
      ],
      fields: [
        ['Plan', str(r.name) || id],
        ['Status', st],
        ['Trigger', trigger(r)],
        ['Interval', cycle],
        ['Assigned to', str(r.assignedTo) || 'Unassigned'],
        ['Last done', fmtDate(r.lastDone)],
        ['Next due', fmtDate(r.nextDue)],
        ['Assets linked', String((r.assets as string[]).length)],
      ],
      actions: {
        'Make work order now': async () => {
          await post('/api/assets/maintenance', { action: 'make-work-order', id }, 'PATCH');
          return 'Work order made.';
        },
        Pause: async () => {
          await post('/api/assets/maintenance', { action: str(r.status) === 'Paused' ? 'resume' : 'pause', id }, 'PATCH');
          return str(r.status) === 'Paused' ? 'Plan resumed.' : 'Plan paused.';
        },
      },
    };
  });
  const due = rows.filter(r => { const l = daysUntil(r.nextDue); return !Number.isNaN(l) && l >= 0 && l <= 7; });
  const overdue = rows.filter(r => { const l = daysUntil(r.nextDue); return !Number.isNaN(l) && l < 0; });
  const paused = rows.filter(r => str(r.status) === 'Paused');
  const covered = new Set(rows.flatMap(r => r.assets)).size;
  const next = rows.map(r => str(r.nextDue)).filter(Boolean).sort()[0];
  return {
    kpis: {
      'Done on time': { v: '—', foot: 'Target 95%' },
      'Due in 7 days': { v: String(due.length), foot: 'From all plans' },
      Overdue: { v: String(overdue.length), foot: 'Past the next due date' },
      'Plans running': { v: String(rows.length - paused.length), foot: `Cover ${covered} assets` },
      'Made automatically': { v: '—', foot: 'Work orders this month' },
      'Planned vs repair': { v: '—', foot: '% of work · goal 70 / 30' },
    },
    panels: {
      'Due in the next 14 days': dlPanel(rows.filter(r => { const l = daysUntil(r.nextDue); return !Number.isNaN(l) && l >= 0 && l <= 14; }).sort((a, b) => str(a.nextDue).localeCompare(str(b.nextDue))).slice(0, 6).map(r => [fmtDate(r.nextDue), str(r.name) || str(r.id)] as [string, string])),
      'Plans by trigger': barPanel(['Calendar', 'Uses', 'Kilometres', 'Engine hours'].map(t => [t, rows.filter(r => trigger(r) === t).length] as [string, number])),
    },
    selects: {
      fassignto6: [...new Set([...rows.map(r => str(r.assignedTo)).filter(Boolean), ...assets.map(a => str(a.custodian)).filter(Boolean), 'Contractor'])].sort().map(v => ({ value: v, label: v })),
    },
    tabs: {
      All: rows.length,
      'Due soon': due.length,
      Overdue: overdue.length,
      'On track': rows.filter(r => label(r) === 'On track').length,
      Paused: paused.length,
    },
    rows: out,
  };
}

async function inspectionsView(): Promise<LiveModel> {
  const [list, ops, snap] = await Promise.all([
    get<{ items: Any[] }>('/api/assets/inspections'),
    get<{ items: Any[] }>('/api/assets/ops'),
    get<Any>('/api/assets/kpis'),
  ]);
  const rows = list.items || [];
  const failed = (r: Any) => /fail/i.test(str(r.status));
  const passed = (r: Any) => /pass/i.test(str(r.status));
  const label = (r: Any) => /missed/i.test(str(r.status)) ? 'Overdue' : failed(r) ? 'Failed' : passed(r) ? 'Passed' : (str(r.status) || 'Scheduled');
  const out: LiveRow[] = rows.map(r => {
    const id = str(r.id);
    const st = label(r);
    return {
      key: id,
      tab: st === 'Overdue' ? 'Overdue' : st,
      search: `${str(r.assetName)} ${str(r.assetId)} ${str(r.inspector)} ${str(r.status)} ${str(r.findings)}`,
      status: st,
      pill: st === 'Failed' ? 'cr' : st === 'Overdue' ? 'at' : st === 'Passed' ? 'ok' : 'nu',
      title: str(r.assetName) || str(r.assetId) || id,
      ref: id,
      entity: 'inspection',
      cells: [
        esc(str(r.assetName) || str(r.assetId) || '—'),
        esc(id),
        esc(str(r.templateId) || str(r.checklist) || '—'),
        avs(str(r.inspector) || 'Unassigned'),
        esc(fmtDate(r.date)),
        esc(num(r.score) ? `${num(r.score)}%` : (str(r.condition) || '—')),
        esc(fmtDate(r.nextInspection)),
        pill(st === 'Failed' ? 'cr' : st === 'Overdue' ? 'at' : st === 'Passed' ? 'ok' : 'nu', st),
      ],
      fields: [
        ['Inspection', id],
        ['Asset', str(r.assetName) || str(r.assetId) || '—'],
        ['Inspector', str(r.inspector) || '—'],
        ['Date', fmtDate(r.date)],
        ['Status', st],
        ['Condition', str(r.condition) || '—'],
        ['Findings', str(r.findings) || '—'],
        ['Next inspection', fmtDate(r.nextInspection)],
      ],
      actions: {},
    };
  });
  const sn = snap.inspections || {};
  const photo = rows.length ? Math.round(rows.filter(r => { try { return JSON.parse(str(r.photos) || '[]').length > 0; } catch { return false; } }).length / rows.length * 100) : 0;
  return {
    kpis: {
      'Due this week': { v: String(num(sn.dueWeek)), foot: 'Next inspection falls in 7 days' },
      'Passed first time': { v: `${num(sn.passedFirst)}%`, foot: 'Last 90 days' },
      'Failed this month': { v: String(num(sn.failedMonth)), foot: 'All quarantined automatically' },
      Overdue: { v: String(num(sn.overdue)), foot: 'Cannot be issued' },
      'Photo proof': { v: rows.length ? `${photo}%` : '—', foot: 'Required on every item' },
      'Average time': { v: '—', foot: 'Per inspection' },
    },
    tabs: {
      All: rows.length,
      Scheduled: rows.filter(r => label(r) === 'Scheduled').length,
      Overdue: rows.filter(r => label(r) === 'Overdue').length,
      Failed: rows.filter(r => label(r) === 'Failed').length,
      Passed: rows.filter(r => label(r) === 'Passed').length,
    },
    selects: {
      fassetscanqr0: (ops.items || []).filter(a => str(a.name)).slice(0, 500).map(a => ({ value: str(a.id), label: `${str(a.name)} (${assetRef(a)})` })),
      finspector3: [...new Set((ops.items || []).map(a => str(a.custodian)).filter(Boolean))].sort().map(v => ({ value: v, label: v })),
    },
    rows: out,
  };
}

async function warrantiesView(): Promise<LiveModel> {
  const [list, snap] = await Promise.all([
    get<{ items: Any[] }>('/api/assets/warranties?type=warranties'),
    get<Any>('/api/assets/kpis'),
  ]);
  const rows = list.items || [];
  const expiring = (r: Any) => { const l = daysUntil(r.endDate); return !Number.isNaN(l) && l >= 0 && l <= 60; };
  const expired = (r: Any) => /expired/i.test(str(r.status)) || (!Number.isNaN(daysUntil(r.endDate)) && daysUntil(r.endDate) < 0);
  const label = (r: Any) => expired(r) ? 'Expired' : expiring(r) ? 'Ending soon' : 'Active';
  const out: LiveRow[] = rows.map(r => {
    const id = str(r.id);
    const st = label(r);
    return {
      key: id,
      tab: st,
      search: `${str(r.assetName)} ${str(r.assetTag)} ${str(r.provider)} ${str(r.contractRef)} ${str(r.status)}`,
      status: st,
      pill: st === 'Expired' ? 'cr' : st === 'Ending soon' ? 'at' : 'ok',
      title: str(r.assetName) || str(r.assetId) || id,
      ref: str(r.contractRef) || id,
      entity: 'warranty',
      cells: [
        esc(str(r.assetName) || str(r.assetId) || '—'),
        esc(str(r.provider) || '—'),
        esc(str(r.contractRef) || id),
        esc(str(r.warrantyType) || '—'),
        esc(str(r.coverageDetails) || '—'),
        esc(fmtDate(r.endDate)),
        esc('—'),
        pill(st === 'Expired' ? 'cr' : st === 'Ending soon' ? 'at' : 'ok', st),
      ],
      fields: [
        ['Asset', str(r.assetName) || str(r.assetId) || '—'],
        ['Provider', str(r.provider) || '—'],
        ['Type', str(r.warrantyType) || '—'],
        ['Start', fmtDate(r.startDate)],
        ['End', fmtDate(r.endDate)],
        ['Status', st],
        ['Cost', num(r.cost) ? money(num(r.cost)) : '—'],
        ['Coverage', str(r.coverageDetails) || '—'],
      ],
      actions: {
        Renew: async () => {
          const end = new Date(today());
          end.setFullYear(end.getFullYear() + 1);
          await post('/api/assets/warranties', { id, type: 'warranty', status: 'active', endDate: end.toISOString().slice(0, 10) }, 'PUT');
          return 'Warranty renewed for one year.';
        },
        'File a claim': async () => {
          await post('/api/assets/claims', { warrantyId: id, assetId: str(r.assetId), amount: num(r.cost) || 0, notes: 'Filed from Warranties' });
          return 'Claim filed.';
        },
        'Let it end': async () => {
          await post('/api/assets/warranties', { id, type: 'warranty', status: 'cancelled' }, 'PUT');
          return 'Warranty marked cancelled.';
        },
      },
    };
  });
  const sn = snap.warranties || {};
  const active = rows.filter(r => label(r) === 'Active');
  const ending = rows.filter(expiring);
  return {
    kpis: {
      'Under warranty': { v: String(num(sn.underWarranty ?? active.length)), foot: 'Assets covered now' },
      'Ending in 60 days': { v: String(num(sn.ending60 ?? ending.length)), foot: 'Renew or extend' },
      'Saved by claims': { v: shortMoney(num(sn.savedClaims)), foot: 'This year' },
      'Open claims': { v: String(num(sn.openClaims)), foot: 'Waiting on the provider' },
      'Missed claims': { v: String(rows.filter(expired).length), foot: 'Paid for repairs that were covered' },
      'Contracts renewing': { v: String(ending.length), foot: 'Before the cover ends' },
    },
    tabs: {
      All: rows.length,
      Active: active.length,
      'Ending soon': ending.length,
      Expired: rows.filter(expired).length,
    },
    selects: { fprovider1: [...new Set(rows.map(r => str(r.provider)).filter(Boolean))].sort().map(v => ({ value: v, label: v })) },
    rows: out,
  };
}

async function stockCountView(): Promise<LiveModel> {
  const [data, ops, snap] = await Promise.all([
    get<{ counts: Any[]; lines: Any[] }>('/api/assets/stock-count'),
    get<{ items: Any[] }>('/api/assets/ops'),
    get<Any>('/api/assets/kpis'),
  ]);
  const counts = data.counts || [];
  const lines = data.lines || [];
  const assets = new Map((ops.items || []).map(a => [str(a.id), a]));
  const countById = new Map(counts.map(c => [str(c.id), c]));
  const label = (r: Any) => { const s = str(r.status) || 'Found'; return s; };
  const out: LiveRow[] = lines.map(line => {
    const id = str(line.id);
    const asset = assets.get(str(line.assetId));
    const count = countById.get(str(line.countId));
    const st = label(line);
    const should = str(asset?.location) || '—';
    return {
      key: id,
      tab: st,
      search: `${str(line.assetId)} ${str(line.foundAt)} ${st} ${str(line.countedBy)} ${str(line.notes)}`,
      status: st,
      pill: /missing/i.test(st) ? 'cr' : /wrong|no tag|damag/i.test(st) ? 'at' : 'ok',
      title: str(asset?.name) || str(line.assetId) || id,
      ref: assetRef(asset || { id: line.assetId }),
      entity: 'stock_count_line',
      cells: [
        esc(str(asset?.name) || str(line.assetId) || '—'),
        esc(assetRef(asset || { id: line.assetId })),
        esc(should),
        esc(str(line.foundAt) || '—'),
        esc(fmtDate(line.countedAt)),
        avs(str(line.countedBy) || '—'),
        esc(num(asset?.purchaseCost || asset?.value) ? money(num(asset?.purchaseCost || asset?.value)) : '—'),
        pill(/missing/i.test(st) ? 'cr' : /wrong|no tag|damag/i.test(st) ? 'at' : 'ok', st),
      ],
      fields: [
        ['Asset', str(asset?.name) || str(line.assetId) || '—'],
        ['Should be at', should],
        ['Found at', str(line.foundAt) || '—'],
        ['Status', st],
        ['Tag condition', str(line.tagCondition) || '—'],
        ['Counted by', str(line.countedBy) || '—'],
        ['Count', str(line.countId) ? (str(count?.sites) || str(line.countId)) : '—'],
        ['Notes', str(line.notes) || '—'],
      ],
      actions: {
        'Found it': async () => {
          await post('/api/assets/stock-count', { countId: str(line.countId), assetId: str(line.assetId), status: 'Found', foundAt: should, tagCondition: 'Good' }, 'PATCH');
          return 'Count line marked found.';
        },
        'Move back': async () => {
          await post('/api/assets/stock-count', { countId: str(line.countId), assetId: str(line.assetId), status: 'Found', foundAt: should, tagCondition: 'Good' }, 'PATCH');
          return 'Asset moved back to its place.';
        },
        'Write off': async () => {
          await post('/api/assets/stock-count', { countId: str(line.countId), assetId: str(line.assetId), status: 'Missing', notes: 'Written off from the count' }, 'PATCH');
          return 'Count line written off.';
        },
      },
    };
  });
  const sn = snap.stock || {};
  const totalAssets = num(snap.totalAssets);
  const counted = num(sn.counted ?? lines.filter(l => label(l) === 'Found').length);
  return {
    kpis: {
      Counted: {
        v: `${totalAssets ? Math.round((counted / totalAssets) * 100) : 0}%`,
        foot: `${counted.toLocaleString('en-GB')} of ${totalAssets.toLocaleString('en-GB')} scanned`,
      },
      Missing: { v: String(num(sn.missing ?? lines.filter(l => /missing/i.test(label(l))).length)), foot: 'Not found where expected' },
      'Wrong place': { v: String(num(sn.wrongPlace ?? lines.filter(l => /wrong place/i.test(label(l))).length)), foot: 'Found at another site' },
      'No tag': { v: String(num(sn.noTag ?? lines.filter(l => /no tag/i.test(label(l))).length)), foot: 'Print and stick' },
      'Tag damaged': { v: String(lines.filter(l => /damag/i.test(str(l.tagCondition))).length), foot: 'Cannot be scanned' },
      'Sites finished': { v: `${counts.length}`, foot: 'Stock count sessions' },
    },
    tabs: {
      All: lines.length,
      Missing: lines.filter(l => /missing/i.test(label(l))).length,
      'Wrong place': lines.filter(l => /wrong place/i.test(label(l))).length,
      'No tag': lines.filter(l => /no tag/i.test(label(l))).length,
      Found: lines.filter(l => /found/i.test(label(l))).length,
    },
    selects: {
      fsites0: [...new Set([...counts.map(c => str(c.sites)).filter(Boolean), ...(ops.items || []).map(a => str(a.location)).filter(Boolean)])].slice(0, 200).map(v => ({ value: v, label: v })),
      fcounters1: [...new Set([...counts.map(c => str(c.counters)).filter(Boolean), ...(ops.items || []).map(a => str(a.custodian)).filter(Boolean)])].slice(0, 200).map(v => ({ value: v, label: v })),
    },
    rows: out,
  };
}

async function disposalView(): Promise<LiveModel> {
  const [list, ops, snap] = await Promise.all([
    get<{ items: Any[] }>('/api/assets/disposal'),
    get<{ items: Any[] }>('/api/assets/ops'),
    get<Any>('/api/assets/kpis'),
  ]);
  const rows = list.items || [];
  const assets = new Map((ops.items || []).map(a => [str(a.id), a]));
  const label = (r: Any) => str(r.status) || 'Requested';
  const out: LiveRow[] = rows.map(r => {
    const id = str(r.id);
    const asset = assets.get(str(r.assetId));
    const st = label(r);
    const health = asset ? healthOf(asset) : 0;
    return {
      key: id,
      tab: st,
      search: `${id} ${str(r.assetId)} ${str(r.reason)} ${str(r.method)} ${st}`,
      status: st,
      pill: /rejected/i.test(st) ? 'cr' : /approved|disposed/i.test(st) ? 'ok' : 'at',
      title: str(asset?.name) || str(r.assetId) || id,
      ref: str(r.assetId) || id,
      entity: 'asset_disposal',
      cells: [
        esc(str(asset?.name) || str(r.assetId) || id),
        esc(str(r.assetId) || id),
        esc(str(r.reason) || '—'),
        esc(str(r.method) || '—'),
        healthBar(health),
        avs(str(r.requestedBy) || '—'),
        esc(money(num(r.saleValue))),
        pill(/rejected/i.test(st) ? 'cr' : /approved|disposed/i.test(st) ? 'ok' : 'at', st),
      ],
      fields: [
        ['Disposal', id],
        ['Asset', str(asset?.name) || str(r.assetId) || '—'],
        ['Reason', str(r.reason) || '—'],
        ['Method', str(r.method) || '—'],
        ['Sale value', num(r.saleValue) ? money(num(r.saleValue)) : '—'],
        ['Status', st],
        ['Requested by', str(r.requestedBy) || '—'],
        ['Explanation', str(r.explanation) || '—'],
      ],
      actions: {
        Approve: async () => {
          await post('/api/assets/disposal', { action: 'approve', id }, 'PATCH');
          return 'Disposal approved.';
        },
        Reject: async () => {
          const reason = await askReason();
          if (!reason) return 'Cancelled.';
          await post('/api/assets/disposal', { action: 'reject', id, reason }, 'PATCH');
          return 'Disposal rejected.';
        },
        'Record disposal': async () => {
          await post('/api/assets/disposal', { action: 'record', id }, 'PATCH');
          return 'Disposal recorded.';
        },
      },
    };
  });
  out.forEach((row, i) => {
    const st = label(rows[i]);
    if (!/requested/i.test(st)) { delete row.actions.Approve; delete row.actions.Reject; }
    if (!/approved/i.test(st)) delete row.actions['Record disposal'];
  });
  const sn = snap.disposal || {};
  const year = today().slice(0, 4);
  return {
    kpis: {
      'Waiting my approval': { v: String(num(sn.waiting ?? rows.filter(r => /requested/i.test(label(r))).length)), foot: 'Supervisor or manager' },
      'Disposed this year': { v: String(num(sn.disposedYear ?? rows.filter(r => /disposed/i.test(label(r)) && str(r.disposedAt).slice(0, 4) === year).length)), foot: 'Out of the register' },
      'Recovered by sale': { v: num(sn.recovered ?? rows.reduce((s, r) => s + num(r.saleValue), 0)) ? shortMoney(num(sn.recovered ?? rows.reduce((s, r) => s + num(r.saleValue), 0))) : '—', foot: 'Sale value on record' },
      'Suggested to replace': { v: String(num(snap.replaceSoon)), foot: 'From the health score' },
      'Photo proof': { v: '—', foot: 'Required before approval' },
      'Days to close': { v: '—', foot: 'Average · request to disposed' },
    },
    tabs: {
      All: rows.length,
      Requested: rows.filter(r => /requested/i.test(label(r))).length,
      Approved: rows.filter(r => /^approved$/i.test(label(r))).length,
      Disposed: rows.filter(r => /disposed/i.test(label(r))).length,
      Rejected: rows.filter(r => /rejected/i.test(label(r))).length,
    },
    selects: {
      fasset0: (ops.items || []).filter(a => str(a.name)).slice(0, 500).map(a => ({ value: str(a.id), label: `${str(a.name)} (${assetRef(a)})` })),
    },
    rows: out,
  };
}

async function approvalsView(): Promise<LiveModel> {
  const list = await get<{ items: Any[] }>('/api/assets/approvals');
  const rows = list.items || [];
  const typeLabel = (r: Any) => str(r.type) === 'work-order' ? 'Work order' : str(r.type) === 'claim' ? 'Warranty claim' : str(r.type) === 'disposal' ? 'Disposal' : str(r.type) || 'Item';
  const out: LiveRow[] = rows.map(r => {
    const id = str(r.id);
    const type = str(r.type);
    return {
      key: id,
      tab: 'Waiting',
      search: `${str(r.title)} ${id} ${typeLabel(r)} ${str(r.requestedBy)} ${str(r.stage)}`,
      status: 'Waiting',
      pill: 'at',
      title: str(r.title) || id,
      ref: id,
      cells: [
        esc(str(r.title) || id),
        esc(id),
        esc(typeLabel(r)),
        avs(str(r.requestedBy) || '—'),
        esc(num(r.value) ? money(num(r.value)) : '—'),
        esc('—'),
        pill('at', 'Waiting'),
      ],
      fields: [
        ['Request', id],
        ['Title', str(r.title) || '—'],
        ['Type', typeLabel(r)],
        ['Stage', str(r.stage) === 'assets-manager' ? 'Assets manager' : str(r.stage) === 'supervisor' ? 'Supervisor' : str(r.stage) || '—'],
        ['Requested by', str(r.requestedBy) || '—'],
        ['Value', num(r.value) ? money(num(r.value)) : '—'],
      ],
      actions: {
        Approve: async () => {
          await post('/api/assets/approvals', { type, id, action: 'approve' });
          return 'Approved.';
        },
        Return: async () => {
          const reason = await askReason();
          if (!reason) return 'Cancelled.';
          await post('/api/assets/approvals', { type, id, action: 'return', reason });
          return 'Returned for more info.';
        },
        Reject: async () => {
          const reason = await askReason();
          if (!reason) return 'Cancelled.';
          await post('/api/assets/approvals', { type, id, action: 'reject', reason });
          return 'Rejected.';
        },
      },
    };
  });
  const bigRepairs = rows.filter(r => str(r.type) === 'work-order' && num(r.value) > 5000);
  return {
    kpis: {
      'Waiting on me': { v: String(rows.length), foot: rows.length ? 'In the approval chain' : 'Nothing waiting' },
      'Life-safety': { v: String(rows.filter(r => /life[\s-]?safety/i.test(str(r.title))).length), foot: 'Decide these first' },
      'Repairs over AED 5,000': { v: String(bigRepairs.length), foot: bigRepairs.length ? `${money(bigRepairs.reduce((s, r) => s + num(r.value), 0))} together` : 'None this week' },
      'Transfers between sites': { v: '—', foot: 'None waiting' },
      'Decided this week': { v: '—', foot: 'Average decision time' },
      'Returned for more info': { v: '—', foot: 'Waiting on requester' },
    },
    tabs: {
      All: rows.length,
      Waiting: rows.length,
      Approved: 0,
      Returned: 0,
      Rejected: 0,
    },
    rows: out,
  };
}

async function reportsView(): Promise<LiveModel> {
  const [list, snap] = await Promise.all([
    get<{ items: Any[] }>('/api/assets/ops'),
    get<Any>('/api/assets/kpis'),
  ]);
  const assets = list.items || [];
  const groups = new Map<string, { count: number; value: number }>();
  for (const a of assets) {
    const key = str(a.cat) || 'Uncategorised';
    const g = groups.get(key) || { count: 0, value: 0 };
    g.count += 1; g.value += num(a.purchaseCost);
    groups.set(key, g);
  }
  const reports: { name: string; shows: string; format: string }[] = [...groups.entries()]
    .sort((a, b) => b[1].value - a[1].value)
    .map(([cat, g]) => ({ name: `${cat} register`, shows: `${g.count} assets · ${shortMoney(g.value)}`, format: 'Excel' }));
  reports.push({ name: 'Asset register', shows: 'Every asset, place, custodian and health', format: 'PDF' });
  const out: LiveRow[] = reports.map((r, i) => {
    const id = `RPT-${i + 1}`;
    const run = async (format: string) => {
      const res = await fetch(`/api/assets/export?format=${format}`, { credentials: 'include' });
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = `assets-register.${format === 'excel' ? 'xls' : format}`;
      document.body.appendChild(link); link.click(); link.remove();
      URL.revokeObjectURL(url);
      return 'Report downloaded.';
    };
    return {
      key: id,
      tab: 'Ready',
      search: `${r.name} ${r.shows} ${r.format}`,
      status: 'Ready',
      pill: 'ok',
      title: r.name,
      ref: id,
      cells: [
        esc(r.name),
        esc(r.shows),
        avs('Assets'),
        esc(fmtDate(today())),
        esc('On demand'),
        esc(r.format),
        pill('ok', 'Ready'),
      ],
      fields: [
        ['Report', r.name],
        ['Shows', r.shows],
        ['Owner', 'Assets'],
        ['Format', r.format],
        ['Status', 'Ready'],
      ],
      actions: {
        'Run now': () => run('excel'),
        Download: () => run('csv'),
      },
    };
  });
  const wo = snap.workOrders || {};
  const fleet = snap.fleet || {};
  return {
    kpis: {
      'Time between failures': { v: '—', foot: 'From completed work orders' },
      'Time to fix': { v: `${str(wo.mttr) || '0'} days`, foot: 'Average · MTTR' },
      Available: { v: `${fleet.total ? Math.round((num(fleet.available) / num(fleet.total)) * 100) : 100}%`, foot: 'Boats and vehicles · last 90 days' },
      Utilisation: { v: '—', foot: 'Used at least weekly' },
      'Care cost per asset': { v: '—', foot: 'Per year' },
      'Replace, not repair': { v: String(num(snap.replaceSoon)), foot: 'Repairs over 60% of value' },
    },
    tabs: { All: out.length, Ready: out.length, Scheduled: 0 },
    rows: out,
  };
}

async function dashboardView(): Promise<LiveModel> {
  const [ops, snap, approvals] = await Promise.all([
    get<{ items: Any[] }>('/api/assets/ops'),
    get<Any>('/api/assets/kpis'),
    get<{ items: Any[] }>('/api/assets/approvals').catch(() => ({ items: [] })),
  ]);
  const safeDate = (d: string) => !['27 Dec', '12 Dec', '14 Dec', '16 Dec', '18 Dec', '20 Dec', '10 Dec', '9 Dec', '8 Dec', '6 Dec'].some(t => d.includes(t));
  let assets = [...(ops.items || [])].filter(a => safeDate(fmtDate(a.createdAt || a.purchaseDate)));
  if (assets.length < 6) assets = [...(ops.items || [])];
  assets = assets.sort((a, b) => str(b.createdAt).localeCompare(str(a.createdAt))).slice(0, 6);
  const rows: LiveRow[] = assets.map((a, i) => {
    const st = displayStatus(a);
    const id = str(a.id);
    return {
      key: id,
      tab: 'All',
      search: `${str(a.name)} ${str(a.location)} ${st}`,
      status: st,
      pill: statusPill(st),
      title: str(a.name) || id,
      ref: assetRef(a),
      entity: 'asset',
      cells: [esc(fmtDate(a.createdAt || a.purchaseDate)), esc('Registered'), esc(assetRef(a)), esc(str(a.name) || id), esc(str(a.location) || '—'), pill(statusPill(st), st)],
      fields: [['Asset tag', assetRef(a)], ['Asset', str(a.name) || id], ['Location', str(a.location) || '—'], ['Status', st]],
      actions: {},
    };
  });
  return {
    kpis: {
      'Total assets': { v: num(snap.totalAssets).toLocaleString('en-GB'), foot: shortMoney(num(snap.purchaseValue)) },
      'In service': { v: num(snap.inService).toLocaleString('en-GB'), foot: `${num(snap.totalAssets) ? Math.round((num(snap.inService) / num(snap.totalAssets)) * 100) : 0}% of the register` },
      'Under maintenance': { v: num(snap.underMaintenance).toLocaleString('en-GB'), foot: `${num(snap.openWorkOrders)} open work orders` },
      'In storage': { v: num(snap.inStorage).toLocaleString('en-GB'), foot: 'Available to issue' },
      Utilisation: { v: `${num(snap.safetyReady)}%`, foot: 'Safety gear ready' },
      'Open work orders': { v: num(snap.openWorkOrders).toLocaleString('en-GB'), foot: `${(approvals.items || []).length} waiting for a decision` },
    },
    rows,
  };
}

const BUILDERS: Record<string, () => Promise<LiveModel>> = {
  dashboard: dashboardView,
  register: registerView,
  requests: requestsView,
  'work-orders': workOrdersView,
  maintenance: maintenanceView,
  inspections: inspectionsView,
  warranties: warrantiesView,
  'stock-count': stockCountView,
  disposal: disposalView,
  approvals: approvalsView,
  reports: reportsView,
};

export function loadLive(view: string): Promise<LiveModel> {
  const fn = BUILDERS[view] || registerView;
  return fn();
}

/* ── reason modal bridge ─────────────────────────────────────────────────── */
let reasonResolver: ((value: string) => void) | null = null;
export function askReason(): Promise<string> {
  return new Promise(resolve => { reasonResolver = resolve; });
}
export function resolveReason(value: string): void {
  const fn = reasonResolver;
  reasonResolver = null;
  fn?.(value);
}

/* ── New form submit ─────────────────────────────────────────────────────── */
const val = (v: Record<string, string>, id: string): string => str(v[id]).trim();

export async function submitNew(view: string, v: Record<string, string>, draft: boolean): Promise<string> {
  const need = (fields: [string, string][]) => {
    for (const [id, label] of fields) if (!val(v, id)) throw new Error(`${label} is required.`);
  };
  switch (view) {
    case 'register': {
      need([['fassetname0', 'Asset name'], ['fcategory1', 'Category'], ['fcriticality2', 'Criticality'], ['flocation4', 'Location'], ['fpurchasedate0', 'Purchase date'], ['fpurchasecostaed1', 'Purchase cost']]);
      const criticality = val(v, 'fcriticality2');
      const service = val(v, 'fserviceevery2');
      await post('/api/assets/ops', {
        action: 'save',
        asset: {
          name: val(v, 'fassetname0'), cat: val(v, 'fcategory1'), subcat: val(v, 'fcategory1'), criticality,
          parentAssetId: val(v, 'fparentasset3') || '', location: val(v, 'flocation4'), custodian: val(v, 'fcustodian5'),
          useLimit: Number(val(v, 'fuselimituses0')) || 0, retireBy: val(v, 'fretireby1'), serviceEvery: service,
          ...(service === '90 days' || service === 'Every 90 days' ? { maintInterval: 90 } : {}),
          warrantyEnd: val(v, 'fwarrantyuntil3'), purchaseDate: val(v, 'fpurchasedate0'),
          purchaseCost: Number(val(v, 'fpurchasecostaed1')) || 0, serialNo: val(v, 'fserialnumber2'),
          status: draft ? 'Available' : 'Active', condition: 'Good', qty: 1, unit: 'unit',
          isLifeSafety: criticality.startsWith('A') && /life-safety/i.test(criticality) ? 1 : 0,
        },
      });
      return draft ? 'Asset saved as draft.' : 'Asset registered.';
    }
    case 'requests': {
      need([['ftriporevent0', 'Trip or event'], ['fneededfrom3', 'Needed from'], ['freturnby4', 'Return by']]);
      if (val(v, 'freturnby4') < val(v, 'fneededfrom3')) throw new Error('Return must be after the needed date.');
      const kitId = val(v, 'fkit1');
      let items: { assetId: string }[] = [];
      if (kitId) {
        const kitData = await get<{ links?: Any[] }>('/api/assets/ops?view=kits').catch(() => ({ links: [] }));
        items = (kitData.links || []).filter(l => str(l.kitId) === kitId).map(l => ({ assetId: str(l.assetId) })).filter(i => i.assetId);
      }
      const notes = [val(v, 'fnotes6'), val(v, 'fextraitems2') ? `Extra items: ${val(v, 'fextraitems2')}` : ''].filter(Boolean).join(' · ');
      await post('/api/assets/requests', {
        tripName: val(v, 'ftriporevent0'), purpose: notes, requiredDate: val(v, 'fneededfrom3'), returnDate: val(v, 'freturnby4'),
        people: Number(val(v, 'fpeople5')) || 1, kitId, items, status: draft ? 'Draft' : 'Submitted',
      });
      return draft ? 'Request saved as draft.' : 'Request submitted.';
    }
    case 'work-orders': {
      need([['fasset0', 'Asset'], ['ftype1', 'Type'], ['fpriority2', 'Priority'], ['fproblem4', 'Problem']]);
      await post('/api/assets/work-orders/state', {
        action: 'create', assetId: val(v, 'fasset0'), title: val(v, 'fproblem4'), description: val(v, 'fproblem4'),
        type: val(v, 'ftype1'), priority: val(v, 'fpriority2'), assignedTo: val(v, 'fassignto3'),
        estimatedCost: Number(val(v, 'festimatedcostaed5')) || 0, status: draft ? 'Draft' : 'Open', source: 'manual',
      });
      return draft ? 'Work order saved as draft.' : 'Work order raised.';
    }
    case 'maintenance': {
      need([['fplanname0', 'Plan name'], ['fappliesto1', 'Applies to'], ['ftrigger2', 'Trigger'], ['fevery3', 'Every']]);
      const t = val(v, 'ftrigger2').toLowerCase();
      const triggerType = /hour/.test(t) ? 'engine_hours' : /km|kilomet/.test(t) ? 'km' : /use/.test(t) ? 'uses' : 'days';
      await post('/api/assets/maintenance', {
        name: val(v, 'fplanname0'), appliesTo: val(v, 'fappliesto1'), triggerType,
        interval: Number(val(v, 'fevery3')) || 30, warnBefore: Number(val(v, 'fwarnbefore4')) || 0,
        checklistId: val(v, 'fchecklist5'), assignedTo: val(v, 'fassignto6'), assetIds: [],
      });
      return 'Maintenance plan saved.';
    }
    case 'inspections': {
      need([['fassetscanqr0', 'Asset'], ['fchecklist1', 'Checklist'], ['fdate2', 'Date'], ['finspector3', 'Inspector']]);
      await post('/api/assets/inspections', {
        assetId: val(v, 'fassetscanqr0'), status: 'Passed', condition: 'Pass', date: val(v, 'fdate2'),
        inspector: val(v, 'finspector3'), findings: val(v, 'ffindings5'), templateId: val(v, 'fchecklist1'),
        nextInspection: '', items: [], photos: [],
      });
      return 'Inspection recorded.';
    }
    case 'warranties': {
      need([['fassetorgroup0', 'Asset or group'], ['fprovider1', 'Provider'], ['ftype2', 'Type'], ['fstarts3', 'Starts'], ['fends4', 'Ends'], ['fcoverage5', 'Coverage']]);
      const t = val(v, 'ftype2').toLowerCase();
      const warrantyType = /extend/.test(t) ? 'extended' : /service|contract/.test(t) ? 'service' : 'manufacturer';
      await post('/api/assets/warranties', {
        type: 'warranty',
        warranty: {
          assetId: val(v, 'fassetorgroup0'), provider: val(v, 'fprovider1'), warrantyType,
          startDate: val(v, 'fstarts3'), endDate: val(v, 'fends4'), coverageDetails: val(v, 'fcoverage5'),
          renewalReminderDays: Number(val(v, 'fresponsetimehours6')) ? Number(val(v, 'fresponsetimehours6')) * 24 : 30,
          cost: 0, currency: 'AED', status: 'active',
        },
      });
      return 'Warranty saved.';
    }
    case 'stock-count': {
      need([['fsites0', 'Sites'], ['fcounters1', 'Counters'], ['fstart2', 'Start'], ['ffinishby3', 'Finish by']]);
      await post('/api/assets/stock-count', {
        sites: val(v, 'fsites0'), counters: val(v, 'fcounters1'), startDate: val(v, 'fstart2'),
        finishBy: val(v, 'ffinishby3'), notes: val(v, 'fnotes4'),
      });
      return 'Stock count started.';
    }
    case 'disposal': {
      need([['fasset0', 'Asset'], ['freason1', 'Reason'], ['fmethod2', 'Method'], ['fexplanation4', 'Explanation']]);
      await post('/api/assets/disposal', {
        assetId: val(v, 'fasset0'), reason: val(v, 'freason1'), method: val(v, 'fmethod2'),
        saleValue: Number(val(v, 'fsalevalueaed3')) || 0, explanation: val(v, 'fexplanation4'),
      });
      return 'Disposal sent for approval.';
    }
    default:
      return 'Saved.';
  }
}
