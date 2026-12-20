import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  str, live, day, is, isDate, pctLabel, countBy, bars, lastMonths, upcoming, ageDays, sortDecisions, REVIEW, APPROVE,
} from './core';

const CLOSED_T = /^(resolved|closed|cancel+ed|done|completed?)$/i;
const PRI_AR: Record<string, string> = { Critical: 'حرجة', High: 'عالية', Medium: 'متوسطة', Low: 'منخفضة' };

export function buildIt(read: Reader, ctx: DeptCtx): DeptData {
  const { today } = ctx;
  const ym = today.slice(0, 7);
  const tickets = read('tickets', ['id', 'title', 'category', 'priority', 'status', 'requester', 'assignee', 'createdDate', 'createdDateFallback', 'resolvedDate', 'closedDate', 'resolutionDue', 'dueDate', 'slaStatus']);
  const opened = (t: Record<string, unknown>) => day(t.createdDate || t.createdDateFallback);
  const open = tickets.filter(t => !CLOSED_T.test(str(t.status)));
  const dueOf = (t: Record<string, unknown>) => day(t.resolutionDue || t.dueDate);
  const breached = open.filter(t => is(t.slaStatus, /breach/i) || (isDate(dueOf(t)) && dueOf(t) < today));
  const dueToday = open.filter(t => dueOf(t) === today);
  const resolvedMonth = tickets.filter(t => day(t.resolvedDate || t.closedDate).startsWith(ym));
  const access = read('it_access_requests', ['id', 'requestNo', 'userName', 'system', 'requestedRole', 'provisioningStatus', 'approvedBy', 'createdDate', 'effectiveDate']);
  const accessWaiting = access.filter(a => !str(a.approvedBy) && !is(a.provisioningStatus, /done|completed?|provisioned|rejected|revoked/i));
  const itAssets = read('assets', ['id', 'name', 'cat', 'status', 'assignedTo', 'custodian', 'location', 'disposalDate', 'warrantyEnd']).filter(live)
    .filter(a => /it equipment|computer|laptop|network|it /i.test(str(a.cat)) && !/dispos|retir/i.test(str(a.status)) && !str(a.disposalDate));
  const assigned = itAssets.filter(a => str(a.assignedTo).trim() || str(a.custodian).trim()).length;
  const licences = read('it_licences', ['id', 'name', 'vendor', 'renewalDate', 'qtyPurchased', 'qtyAllocated']);
  const certs = read('it_certificates', ['id', 'name', 'owner', 'expiryDate', 'renewalStatus']);

  const decisions: DeptDecision[] = [
    ...accessWaiting.map(a => ({ key: 'acc' + a.id, title: L(`Access request · ${str(a.system)}`, `طلب صلاحية · ${str(a.system)}`), meta: [str(a.userName), str(a.requestedRole), `${ageDays(str(a.createdDate), today)} d`].filter(Boolean).join(' · '), date: day(a.createdDate), late: ageDays(str(a.createdDate), today) > 2, go: 'it-security', action: APPROVE, tone: 'amb' as const })),
    ...open.filter(t => !str(t.assignee)).map(t => ({ key: 'tk' + t.id, title: L(`Ticket not assigned · ${str(t.title).slice(0, 50)}`, `تذكرة غير مُسندة · ${str(t.title).slice(0, 50)}`), meta: [str(t.priority), str(t.requester)].filter(Boolean).join(' · '), date: opened(t), late: breached.includes(t), go: 'it-tickets', action: REVIEW, tone: (breached.includes(t) ? 'red' : 'gry') as 'red' | 'gry' })),
  ];
  const months = lastMonths(today, 6);
  const alertEn: string[] = [], alertAr: string[] = [];
  if (breached.length) { alertEn.push(`${breached.length} ${breached.length === 1 ? 'ticket is' : 'tickets are'} past the SLA`); alertAr.push(`${breached.length} تذكرة تجاوزت مستوى الخدمة`); }

  return {
    dept: 'it', today, fiscalYear: ctx.fiscalYear,
    title: L('Information Technology', 'تقنية المعلومات'),
    subtitle: L('Tickets, access requests and IT equipment', 'التذاكر وطلبات الصلاحيات والمعدات التقنية'),
    kpis: [
      { key: 'open', label: L('Open tickets', 'تذاكر مفتوحة'), value: open.length, meta: L(`${tickets.length} tickets on record`, `${tickets.length} تذكرة مسجلة`), color: '#005172' },
      { key: 'breach', label: L('Past SLA', 'تجاوزت مستوى الخدمة'), value: breached.length, meta: L('Resolution time passed', 'تجاوز زمن الحل'), color: '#8E2A22', tone: breached.length ? 'red' : undefined },
      { key: 'today', label: L('Due today', 'مستحقة اليوم'), value: dueToday.length, meta: L('Resolution due today', 'موعد الحل اليوم'), color: '#9A6B0F' },
      { key: 'resolved', label: L('Resolved this month', 'حُلّت هذا الشهر'), value: resolvedMonth.length, meta: L('Tickets resolved or closed', 'تذاكر محلولة أو مغلقة'), color: '#2F6B3A' },
      { key: 'access', label: L('Access requests', 'طلبات الصلاحيات'), value: accessWaiting.length, meta: L('Waiting for approval', 'بانتظار الاعتماد'), color: '#A85622' },
      { key: 'assets', label: L('IT equipment', 'المعدات التقنية'), value: itAssets.length, meta: L('In the asset register', 'في سجل الأصول'), color: '#4B471A' },
      { key: 'assigned', label: L('Equipment assigned', 'معدات مُسندة'), value: itAssets.length ? pctLabel(assigned, itAssets.length) : null, meta: L(`${assigned} held by a named person`, `${assigned} بعهدة موظف`), color: '#5A5750' },
    ],
    alert: alertEn.length ? L(alertEn.join(' · '), alertAr.join(' · ')) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'cols', key: 'flow', title: L('Tickets opened and resolved', 'التذاكر المفتوحة والمحلولة'), sub: L('Last 6 months', 'آخر 6 أشهر'), empty: L('No tickets recorded in the last 6 months.', 'لا تذاكر مسجلة في آخر 6 أشهر.'), legend: [L('Resolved', 'محلولة'), L('Opened', 'مفتوحة')], go: 'it-tickets',
        cols: months.map(m => ({ label: m.label, a: tickets.filter(t => day(t.resolvedDate || t.closedDate).startsWith(m.ym)).length, b: tickets.filter(t => opened(t).startsWith(m.ym)).length })) },
      { kind: 'bars', key: 'priority', title: L('Open tickets by priority', 'التذاكر المفتوحة حسب الأولوية'), sub: L('Not yet resolved', 'غير محلولة بعد'), empty: L('No open tickets.', 'لا تذاكر مفتوحة.'), rows: bars(countBy(open, t => str(t.priority)), String, k => PRI_AR[k] || k) },
      { kind: 'list', key: 'breach', title: L('Closest to the SLA', 'الأقرب لتجاوز مستوى الخدمة'), sub: L('Open tickets by resolution due time', 'التذاكر المفتوحة حسب موعد الحل'), empty: L('No open tickets with a due time.', 'لا تذاكر مفتوحة بموعد حل.'), go: 'it-tickets',
        items: open.filter(t => isDate(dueOf(t))).sort((a, b) => dueOf(a).localeCompare(dueOf(b))).slice(0, 5).map(t => ({ key: str(t.id), title: str(t.title), meta: [str(t.priority), str(t.assignee) || '—'].join(' · '), pill: L(dueOf(t), dueOf(t)), tone: dueOf(t) < today ? 'red' as const : 'amb' as const })) },
      { kind: 'bars', key: 'equip', title: L('IT equipment by location', 'المعدات التقنية حسب الموقع'), sub: L('From the asset register', 'من سجل الأصول'), empty: L('No IT equipment in the register.', 'لا معدات تقنية في السجل.'), go: 'it-assets', rows: bars(countBy(itAssets.filter(a => str(a.location).trim()), a => str(a.location)), String, undefined, 5) },
    ],
    deadlines: upcoming([
      ...open.map(t => ({ date: dueOf(t), title: str(t.title), source: L('Ticket resolution due', 'موعد حل تذكرة') })),
      ...licences.map(l => ({ date: day(l.renewalDate), title: str(l.name), source: L('Licence renewal', 'تجديد ترخيص') })),
      ...certs.map(c => ({ date: day(c.expiryDate), title: str(c.name), source: L('Certificate expires', 'انتهاء شهادة') })),
    ], today),
    note: tickets.length ? null : L('No IT tickets are recorded yet. Ticket and SLA figures appear here once tickets are logged; IT equipment comes from the asset register.', 'لا تذاكر تقنية مسجلة بعد. تظهر أرقام التذاكر ومستوى الخدمة عند تسجيلها؛ المعدات من سجل الأصول.'),
  };
}
