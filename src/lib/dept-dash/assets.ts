import { DEPT_NAMES } from './names';
import { countOpen, inspectionWaiting, lineStage } from '@/lib/asset-rules';
import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision, type Row,
  LATE_AFTER, openAt, str, num, live, day, is, isDate, money, pctLabel, share, countBy, sumBy, bars, upcoming, ageDays, sortDecisions, REVIEW, APPROVE, unpack,
} from './core';
import { enrich, monthly } from './period';

const GONE = /dispos|retir|written|lost|stolen|sold|scrap|^draft$/i;
const REPAIR = /repair|maint|service due|out of service|broken|quarantin/i;
const STORE = /stor|stock|spare|warehouse|unassigned/i;
const CAT_AR: Record<string, string> = { 'Furniture & Fixtures': 'الأثاث والتجهيزات', 'Tools & Equipment': 'الأدوات والمعدات', 'IT Equipment': 'معدات تقنية المعلومات', 'Life-safety gear': 'معدات السلامة', Vehicles: 'المركبات' };
const ST_AR: Record<string, string> = { Active: 'في الخدمة', 'Under repair': 'قيد الإصلاح', 'In Storage': 'في المخزن', Disposed: 'مستبعد' };

const COUNT_AR: Record<string, string> = { Found: 'موجود', Missing: 'مفقود', 'Wrong place': 'في مكان آخر', 'No tag': 'بلا ملصق', 'Not counted': 'لم يُعد بعد' };

export function buildAssets(read: Reader, ctx: DeptCtx): DeptData {
  const { today } = ctx;
  const all = read('assets', ['id', 'name', 'cat', 'status', 'value', 'purchaseCost', 'assignedTo', 'custodian', 'location', 'nextMaint', 'warrantyEnd', 'safetyExpiry', 'quarantineStatus', 'assetTag', 'disposalDate']).filter(live);
  const assets = all.filter(a => !GONE.test(str(a.status)) && !str(a.disposalDate));
  const val = (a: Row) => num(a.value) || num(a.purchaseCost);
  const repair = assets.filter(a => REPAIR.test(str(a.status)) || is(a.quarantineStatus, /quarantin|hold/i));
  const store = assets.filter(a => STORE.test(str(a.status)));
  const inService = assets.length - repair.length - store.length;
  // assignedEmp is a yes/no flag in the imported register, not a person: count named holders only.
  const assigned = assets.filter(a => str(a.assignedTo).trim() || str(a.custodian).trim()).length;

  const wos = read('work_orders', ['id', 'woNo', 'assetName', 'assetTag', 'title', 'status', 'priority', 'assignedTo', 'dueDate', 'requestedDate', 'completedDate', 'createdAt']);
  const openWo = wos.filter(w => !is(w.status, /^(completed?|closed|cancel+ed|done|resolved|rejected)$/i));
  const lateWo = openWo.filter(w => isDate(day(w.dueDate)) && day(w.dueDate) < today);

  const reqs = read('asset_requests', ['id', 'empName', 'dept', 'assetType', 'assetCat', 'status', 'submittedDate', 'requiredDate', 'returnDate', 'priority']);
  const waitingReq = reqs.filter(r => is(r.status, /^(submitted|pending|manager approved|under review)$/i));
  const disposals = read('asset_disposals', ['id', 'assetId', 'reason', 'status', 'stage', 'requestedBy', 'createdAt']).filter(d => !is(d.status, /^(approved|rejected|disposed|completed|cancel+ed)$/i));

  // ---------- decisions ----------
  const counts = unpack(read('asset_stock_counts', ['id', 'sites', 'startDate', 'finishBy', 'status', 'createdAt', 'data'])).sort((a, b) => str(b.createdAt || b.startDate).localeCompare(str(a.createdAt || a.startDate)));
  const count = counts.find(countOpen) || counts[0];
  const counted = count ? countBy(unpack(read('asset_stock_count_lines', ['id', 'countId', 'status', 'data'])).filter(l => l.countId === count.id), l => lineStage(l, count)) : [];
  const checks = unpack(read('asset_inspections', ['id', 'assetName', 'inspector', 'date', 'status', 'data'])).filter(inspectionWaiting).sort((a, b) => day(a.date).localeCompare(day(b.date)));

  const decisions: DeptDecision[] = [
    ...waitingReq.map(r => ({ key: 'ar' + r.id, title: L(`Asset request · ${str(r.assetType || r.assetCat) || 'equipment'}`, `طلب أصل · ${str(r.assetType || r.assetCat) || 'معدات'}`), meta: [str(r.empName), str(r.dept), `${ageDays(str(r.submittedDate), today)} d`].filter(Boolean).join(' · '), date: day(r.submittedDate), late: isDate(day(r.requiredDate)) && day(r.requiredDate) < today, go: '/assets/approvals', action: APPROVE, tone: 'amb' as const })),
    ...disposals.map(d => ({ key: 'ad' + d.id, title: L('Disposal request', 'طلب استبعاد أصل'), meta: [str(d.reason), str(d.requestedBy)].filter(Boolean).join(' · '), date: day(d.createdAt), late: ageDays(str(d.createdAt), today) > LATE_AFTER, go: '/assets/disposal', action: REVIEW, tone: 'gry' as const })),
    ...openWo.filter(w => !str(w.assignedTo) || lateWo.includes(w)).map(w => ({ key: 'wo' + w.id, title: L(`Work order ${str(w.woNo || w.id)}${str(w.assignedTo) ? '' : ' · not assigned'}`, `أمر عمل ${str(w.woNo || w.id)}${str(w.assignedTo) ? '' : ' · غير مُسند'}`), meta: [str(w.assetName || w.title).slice(0, 60), str(w.priority)].filter(Boolean).join(' · '), date: day(w.requestedDate || w.createdAt), late: lateWo.includes(w), go: openAt('/assets/work-orders', w.id), action: REVIEW, tone: (lateWo.includes(w) ? 'red' : 'gry') as 'red' | 'gry' })),
  ];

  // ---------- panels ----------
  const byCat = countBy(assets, a => str(a.cat));
  const valCat = new Map(sumBy(assets, a => str(a.cat), val));
  const byStatus = countBy(assets, a => str(a.status));
  const maint = assets
    .filter(a => isDate(day(a.nextMaint)))
    .sort((a, b) => day(a.nextMaint).localeCompare(day(b.nextMaint)))
    .slice(0, 5)
    .map(a => ({ key: str(a.id), title: str(a.name), meta: [str(a.assetTag), str(a.location)].filter(Boolean).join(' · '), pill: L(day(a.nextMaint), day(a.nextMaint)), tone: (day(a.nextMaint) < today ? 'red' : 'amb') as 'red' | 'amb', go: openAt('/assets/register', a.id) }));
  const log = read('asset_audit_log', ['id', 'entity', 'entityId', 'assetNo', 'action', 'field', 'actor', 'createdAt'])
    .sort((a, b) => str(b.createdAt).localeCompare(str(a.createdAt)));

  const deadlines = upcoming([
    ...openWo.map(w => ({ date: day(w.dueDate), title: str(w.title || w.assetName).slice(0, 70), source: L(`Work order ${str(w.woNo || w.id)}`, `أمر عمل ${str(w.woNo || w.id)}`), go: openAt('/assets/work-orders', w.id), due: true })),
    ...assets.map(a => ({ date: day(a.nextMaint), title: str(a.name), source: L('Maintenance due', 'موعد صيانة'), go: openAt('/assets/register', a.id), due: true })),
    ...assets.map(a => ({ date: day(a.warrantyEnd), title: str(a.name), source: L('Warranty ends', 'انتهاء الضمان'), go: openAt('/assets/register', a.id) })),
    ...assets.map(a => ({ date: day(a.safetyExpiry), title: str(a.name), source: L('Safety certificate expires', 'انتهاء شهادة السلامة'), go: openAt('/assets/register', a.id), due: true })),
    ...reqs.filter(r => !is(r.status, /return|reject|cancel/i)).map(r => ({ date: day(r.returnDate), title: str(r.assetType || r.assetCat || r.id), source: L('Asset due back', 'موعد إرجاع الأصل'), go: openAt('/assets/requests', r.id), due: is(r.status, /issued|collected|on loan/i) })),
  ], today);

  const totalVal = assets.reduce((s, a) => s + val(a), 0);
  const alertBits: string[] = [], alertAr: string[] = [];
  if (lateWo.length) { alertBits.push(`${lateWo.length} work ${lateWo.length === 1 ? 'order' : 'orders'} past due`); alertAr.push(`${lateWo.length} أمر عمل متأخر`); }
  if (repair.length) { alertBits.push(`${repair.length} ${repair.length === 1 ? 'asset' : 'assets'} out of service`); alertAr.push(`${repair.length} أصل خارج الخدمة`); }

  return {
    dept: 'assets', today, fiscalYear: ctx.fiscalYear,
    title: DEPT_NAMES.assets.title,
    subtitle: L('Register, requests, work orders and maintenance', 'السجل والطلبات وأوامر العمل والصيانة'),
    kpis: enrich(ctx, [
      { key: 'total', label: L('Total assets', 'إجمالي الأصول'), value: assets.length, meta: L(`AED ${money(totalVal)} recorded value`, `${money(totalVal)} درهم القيمة المسجلة`), color: '#005172' },
      { key: 'service', label: L('In service', 'في الخدمة'), value: inService, meta: L(`${pctLabel(inService, assets.length)} of all assets`, `${pctLabel(inService, assets.length)} من الأصول`), color: '#2F6B3A' },
      { key: 'repair', label: L('Under maintenance', 'قيد الصيانة'), value: repair.length, meta: L('Under repair or on hold', 'قيد الإصلاح أو موقوفة'), color: '#A85622', tone: repair.length ? 'red' : undefined },
      { key: 'store', label: L('In storage', 'في المخزن'), value: store.length, meta: L('Not issued to anyone', 'غير مصروفة لأحد'), color: '#5A5750' },
      { key: 'util', label: L('Assigned', 'مُسندة'), value: assets.length ? pctLabel(assigned, assets.length) : null, meta: L(`${assigned} assigned to a person`, `${assigned} مُسندة لموظف`), color: '#4B471A' },
      { key: 'wo', label: L('Open work orders', 'أوامر عمل مفتوحة'), value: openWo.length, meta: L(`${lateWo.length} past due date`, `${lateWo.length} تجاوزت الموعد`), color: '#8E2A22', tone: lateWo.length ? 'red' : undefined },
      { key: 'req', label: L('Requests waiting', 'طلبات بالانتظار'), value: waitingReq.length + disposals.length, meta: L('Asset requests and disposals', 'طلبات الأصول والاستبعاد'), color: '#9A6B0F' },
    ], {
      total: { go: '/assets/register' },
      service: { go: '/assets/register', of: { part: inService, whole: assets.length } },
      repair: { go: '/assets/maintenance', better: 'down' },
      store: { go: '/assets/register', of: { part: store.length, whole: assets.length } },
      util: { go: '/assets/register', raw: assets.length ? share(assigned, assets.length) : null, of: { part: assigned, whole: assets.length } },
      wo: { go: '/assets/work-orders', better: 'down', level: { rows: wos.filter(w => !is(w.status, /^(cancel+ed|rejected)$/i)), from: w => day(w.requestedDate || w.createdAt), open: w => openWo.includes(w), to: w => day(w.completedDate) } },
      req: { go: '/assets/approvals' },
    }),
    alert: alertBits.length ? L(alertBits.join(' · '), alertAr.join(' · ')) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'bars', key: 'cat', title: L('Inventory by category', 'الأصول حسب الفئة'), sub: L('Number of assets · recorded value', 'عدد الأصول · القيمة المسجلة'), empty: L('No assets registered.', 'لا أصول مسجلة.'), go: '/assets/register',
        rows: byCat.slice(0, 6).map(([k, n]) => ({ label: L(k, CAT_AR[k] || k), value: n, display: String(n), note: L(`AED ${money(valCat.get(k) || 0)}`, `${money(valCat.get(k) || 0)} درهم`) })) },
      { kind: 'bars', key: 'status', title: L('Asset status', 'حالة الأصول'), sub: L('As recorded in the register', 'كما في السجل'), empty: L('No assets registered.', 'لا أصول مسجلة.'),
        rows: bars(byStatus, String, k => ST_AR[k] || k).map(r => ({ ...r, tone: REPAIR.test(r.label.en) ? 'red' as const : undefined })),
        extra: { title: L('Top locations', 'أكثر المواقع'), rows: bars(countBy(assets.filter(a => str(a.location).trim()), a => str(a.location)), String, undefined, 4) } },
      { kind: 'list', key: 'maint', title: L('Maintenance schedule', 'جدول الصيانة'), sub: L('Next service date on each asset', 'موعد الصيانة التالي لكل أصل'), empty: L('No maintenance dates are set on any asset yet.', 'لم تُحدد مواعيد صيانة لأي أصل بعد.'), go: '/assets/maintenance', items: maint },
      { kind: 'cols', key: 'activity', title: L('Register changes', 'تغييرات السجل'), sub: L('Recorded changes per month, last 6 months', 'التغييرات المسجلة شهريًا، آخر 6 أشهر'), empty: L('No changes recorded.', 'لا تغييرات مسجلة.'), legend: [L('Changes', 'تغييرات')],
        cols: monthly(log, ctx, r => day(r.createdAt)) },
      { kind: 'table', key: 'log', title: L('Recent asset activity', 'آخر حركات الأصول'), sub: L('Latest entries in the asset audit log', 'أحدث القيود في سجل تدقيق الأصول'), empty: L('No activity recorded.', 'لا حركات مسجلة.'), go: '/assets/reports',
        head: [L('Date', 'التاريخ'), L('Action', 'الإجراء'), L('Asset', 'الأصل'), L('By', 'بواسطة')],
        rows: log.slice(0, 6).map(r => [day(r.createdAt), str(r.action), str(r.assetNo || r.entityId || r.entity) || '—', str(r.actor) || '—']) },
      { kind: 'bars', key: 'count', title: L('Stock count', 'الجرد'), sub: count ? L(`${countOpen(count) ? 'Running now' : 'Last count'} · started ${day(count.startDate)}`, `${countOpen(count) ? 'جارٍ الآن' : 'آخر جرد'} · بدأ ${day(count.startDate)}`) : L('Found, missing and in the wrong place', 'الموجود والمفقود وغير المكان'), empty: L('No stock count yet.', 'لا جرد بعد.'), go: '/assets/stock-count', rows: bars(counted, String, k => COUNT_AR[k] || k) },
      { kind: 'list', key: 'checks', title: L('Safety checks due', 'فحوص السلامة المستحقة'), sub: L('Planned checks, earliest first', 'الفحوص المخططة، الأقرب أولًا'), empty: L('No check is planned.', 'لا فحص مخطط.'), go: '/assets/inspections',
        items: checks.slice(0, 5).map(c => ({ key: str(c.id), title: str(c.assetName), meta: str(c.inspector), pill: L(day(c.date) || '—', day(c.date) || '—'), tone: isDate(day(c.date)) && day(c.date) < today ? 'red' as const : 'amb' as const })) },
    ],
    deadlines,
    note: null,
  };
}
