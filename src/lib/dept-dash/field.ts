import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  str, num, live, day, is, isDate, daysBetween, money, countBy, bars, monthly, upcoming, ageDays, sortDecisions, REVIEW,
} from './core';

const CLOSED = /^(closed|resolved|completed?|done|checked|rejected|returned|cancel+ed|paid|waived)$/i;
const SEV_AR: Record<string, string> = { Critical: 'حرجة', High: 'عالية', Medium: 'متوسطة', Low: 'منخفضة' };

/** Destinations: sites, rangers, inspections, incidents, fines, work orders, warnings. */
export function buildDestination(read: Reader, ctx: DeptCtx): DeptData {
  const { today, fiscalYear } = ctx;
  const sites = read('destinations', ['id', 'name', 'region', 'status', 'statusText', 'condition', 'lastInspection', 'nextMaintenance', 'softDeleted']).filter(live);
  const openSites = sites.filter(s => is(s.status, /^(open|limited access|active|operational)$/i));
  // The people come from HR; the ranger card adds who is on duty, taken from the shifts.
  const cards = read('destination_rangers', ['id', 'empId', 'name', 'status', 'availability', 'region', 'certificationExpiry']);
  const rangers = read('employees', ['id', 'name', 'dept', 'status']).filter(e => is(e.dept, /^rangers$/i) && is(str(e.status) || 'active', /^active$/i))
    .map(e => { const card = cards.find(c => c.empId === e.id); return { id: e.id, name: e.name, region: card?.region, certificationExpiry: card?.certificationExpiry, status: card?.availability || 'Off duty' }; });
  const onDuty = rangers.filter(r => is(r.status, /^on duty$/i));
  const insp = read('inspections', ['id', 'inspectionNo', 'destName', 'inspectionType', 'inspectionDate', 'nextInspectionDate', 'result', 'severity', 'status']);
  const inspDue = insp.filter(i => isDate(day(i.nextInspectionDate)) && daysBetween(today, day(i.nextInspectionDate)) <= 14);
  const inc = read('incidents', ['id', 'incidentNo', 'destName', 'type', 'severity', 'dateTime', 'status', 'reportedBy']);
  const openInc = inc.filter(i => !CLOSED.test(str(i.status)));
  const fines = read('fines', ['id', 'fineNo', 'destName', 'violationCategory', 'dateTime', 'amount', 'status', 'paymentStatus', 'createdDate']);
  const finesFy = fines.filter(f => day(f.dateTime || f.createdDate).startsWith(String(fiscalYear)));
  const wos = read('destination_work_orders', ['id', 'workOrderNo', 'destName', 'scopeOfWork', 'priority', 'status', 'scheduledEnd', 'createdDate', 'softDeleted']).filter(live);
  const openWo = wos.filter(w => !CLOSED.test(str(w.status)));
  const warn = read('warnings', ['id', 'warningNo', 'destName', 'riskDescription', 'severity', 'status', 'dateIdentified', 'reviewDate']);
  const openWarn = warn.filter(w => !CLOSED.test(str(w.status)));

  const decisions: DeptDecision[] = [
    ...openInc.filter(i => is(i.status, /reported|new|pending|review/i)).map(i => ({ key: 'in' + i.id, title: L(`Incident · ${str(i.type)}`, `حادث · ${str(i.type)}`), meta: [str(i.destName), str(i.severity), `${ageDays(str(i.dateTime), today)} d`].filter(Boolean).join(' · '), date: day(i.dateTime), late: is(i.severity, /critical|high/i), go: 'destination-incidents', action: REVIEW, tone: (is(i.severity, /critical|high/i) ? 'red' : 'amb') as 'red' | 'amb' })),
    ...openWo.filter(w => is(w.status, /pending|submitted|approval|requested/i)).map(w => ({ key: 'dw' + w.id, title: L(`Site work order ${str(w.workOrderNo)}`, `أمر عمل موقع ${str(w.workOrderNo)}`), meta: [str(w.destName), str(w.scopeOfWork).slice(0, 50)].filter(Boolean).join(' · '), date: day(w.createdDate), late: false, go: 'destination-maintenance', action: REVIEW, tone: 'gry' as const })),
  ];
  const highInc = openInc.filter(i => is(i.severity, /critical|high/i));
  return {
    dept: 'destination', today, fiscalYear,
    title: L('Destinations', 'الوجهات'),
    subtitle: L('Sites, rangers, inspections, incidents and fines', 'المواقع والحراس والتفتيش والحوادث والمخالفات'),
    kpis: [
      { key: 'sites', label: L('Sites open', 'مواقع مفتوحة'), value: openSites.length, meta: L(`${sites.length} sites on record`, `${sites.length} موقعًا مسجلًا`), color: '#005172' },
      { key: 'insp', label: L('Inspections due', 'تفتيش مستحق'), value: inspDue.length, meta: L('Next 14 days or overdue', 'خلال 14 يومًا أو متأخر'), color: '#9A6B0F' },
      { key: 'inc', label: L('Open incidents', 'حوادث مفتوحة'), value: openInc.length, meta: L(`${highInc.length} high or critical`, `${highInc.length} عالية أو حرجة`), color: '#8E2A22', tone: highInc.length ? 'red' : undefined },
      { key: 'fines', label: L('Fines issued', 'مخالفات صادرة'), value: finesFy.length, meta: L(`AED ${money(finesFy.reduce((s, f) => s + num(f.amount), 0))} · FY ${fiscalYear}`, `${money(finesFy.reduce((s, f) => s + num(f.amount), 0))} درهم · ${fiscalYear}`), color: '#A85622' },
      { key: 'rangers', label: L('Rangers on duty', 'حراس في الخدمة'), value: onDuty.length, meta: L(`${rangers.length} rangers registered`, `${rangers.length} حارسًا مسجلًا`), color: '#2F6B3A' },
      { key: 'wo', label: L('Site work orders', 'أوامر عمل المواقع'), value: openWo.length, meta: L('Open maintenance work', 'أعمال صيانة مفتوحة'), color: '#4B471A' },
      { key: 'warn', label: L('Open warnings', 'تحذيرات مفتوحة'), value: openWarn.length, meta: L('Risks identified on site', 'مخاطر محددة في المواقع'), color: '#5A5750' },
    ],
    alert: highInc.length ? L(`${highInc.length} high or critical ${highInc.length === 1 ? 'incident is' : 'incidents are'} open`, `${highInc.length} حادث عالي الخطورة مفتوح`) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'list', key: 'sites', title: L('Sites', 'المواقع'), sub: L('Status · condition', 'الحالة · الوضع'), empty: L('No destination sites are recorded yet.', 'لا مواقع وجهات مسجلة بعد.'), go: 'destination-sites',
        items: sites.slice(0, 5).map(s => ({ key: str(s.id), title: str(s.name), meta: [str(s.region), str(s.condition)].filter(Boolean).join(' · '), pill: L(str(s.status) || '—', str(s.status) || '—'), tone: is(s.status, /^(open|active)$/i) ? 'grn' as const : 'amb' as const })) },
      { kind: 'bars', key: 'severity', title: L('Open incidents by severity', 'الحوادث المفتوحة حسب الخطورة'), sub: L('Not yet closed', 'لم تُغلق بعد'), empty: L('No open incidents.', 'لا حوادث مفتوحة.'), go: 'destination-incidents', rows: bars(countBy(openInc, i => str(i.severity)), String, k => SEV_AR[k] || k).map(r => ({ ...r, tone: /critical|high/i.test(r.label.en) ? 'red' as const : undefined })) },
      { kind: 'cols', key: 'inc-month', title: L('Incidents and inspections', 'الحوادث وعمليات التفتيش'), sub: L('Last 6 months', 'آخر 6 أشهر'), empty: L('No incidents or inspections in the last 6 months.', 'لا حوادث أو تفتيش في آخر 6 أشهر.'), legend: [L('Inspections', 'تفتيش'), L('Incidents', 'حوادث')],
        cols: monthly(insp, today, 6, r => day(r.inspectionDate), { rows: inc, dateOf: r => day(r.dateTime) }) },
      { kind: 'list', key: 'rangers', title: L('Rangers', 'الحراس'), sub: L('Registered rangers', 'الحراس المسجلون'), empty: L('No rangers are registered yet.', 'لا حراس مسجلون بعد.'), go: 'destination-rangers',
        items: rangers.slice(0, 5).map(r => ({ key: str(r.id), title: str(r.name), meta: str(r.region), pill: L(str(r.status) || '—', str(r.status) || '—'), tone: 'blu' as const })) },
    ],
    deadlines: upcoming([
      ...insp.map(i => ({ date: day(i.nextInspectionDate), title: str(i.destName), source: L('Inspection due', 'موعد تفتيش') })),
      ...openWo.map(w => ({ date: day(w.scheduledEnd), title: `${str(w.workOrderNo)} · ${str(w.destName)}`, source: L('Site work due', 'موعد أعمال موقع') })),
      ...rangers.map(r => ({ date: day(r.certificationExpiry), title: str(r.name), source: L('Ranger certificate expires', 'انتهاء شهادة حارس') })),
      ...openWarn.map(w => ({ date: day(w.reviewDate), title: str(w.riskDescription).slice(0, 60), source: L('Warning review', 'مراجعة تحذير') })),
    ], today),
    note: sites.length || inc.length || insp.length ? null : L('No destination records are in the system yet (sites, rangers, inspections, incidents). The figures appear here as soon as they are entered.', 'لا سجلات وجهات في النظام بعد (مواقع، حراس، تفتيش، حوادث). تظهر الأرقام هنا فور إدخالها.'),
  };
}

/** Exploration: only trails are stored today; expeditions have no table yet. */
export function buildExploration(read: Reader, ctx: DeptCtx): DeptData {
  const { today } = ctx;
  const trails = read('trails', ['id', 'name', 'location', 'difficulty', 'length', 'duration', 'status', 'lastMaintained']);
  const open = trails.filter(t => is(t.status, /open|active/i));
  const maintained = trails.filter(t => isDate(day(t.lastMaintained)) && daysBetween(day(t.lastMaintained), today) <= 90);
  const staff = read('employees', ['id', 'name', 'dept', 'status']).filter(e => is(e.dept, /exploration/i) && !is(e.status, /inactive|terminated|left/i));
  const km = trails.reduce((s, t) => s + num(t.length), 0);
  return {
    dept: 'exploration', today, fiscalYear: ctx.fiscalYear,
    title: L('Exploration', 'الاستكشاف'),
    subtitle: L('Routes, trails and the exploration team', 'المسارات والدروب وفريق الاستكشاف'),
    kpis: [
      { key: 'trails', label: L('Routes surveyed', 'مسارات ممسوحة'), value: trails.length, meta: L(`${money(km)} km recorded`, `${money(km)} كم مسجلة`), color: '#005172' },
      { key: 'open', label: L('Routes open', 'مسارات مفتوحة'), value: open.length, meta: L('Status open or active', 'الحالة مفتوح أو نشط'), color: '#2F6B3A' },
      { key: 'maint', label: L('Maintained in 90 days', 'صيانة خلال 90 يومًا'), value: maintained.length, meta: L('Last maintenance date', 'آخر تاريخ صيانة'), color: '#4B471A' },
      { key: 'team', label: L('Exploration team', 'فريق الاستكشاف'), value: staff.length, meta: L('Active staff in the unit', 'الموظفون النشطون في الوحدة'), color: '#A85622' },
      { key: 'exp', label: L('Expeditions', 'الرحلات الاستكشافية'), value: null, meta: L('Not recorded in the system yet', 'غير مسجلة في النظام بعد'), color: '#9A6B0F' },
      { key: 'part', label: L('Participants', 'المشاركون'), value: null, meta: L('Not recorded in the system yet', 'غير مسجلة في النظام بعد'), color: '#5A5750' },
      { key: 'risk', label: L('Open risks', 'مخاطر مفتوحة'), value: null, meta: L('Not recorded in the system yet', 'غير مسجلة في النظام بعد'), color: '#8E2A22' },
    ],
    alert: null,
    decisions: [],
    panels: [
      { kind: 'bars', key: 'difficulty', title: L('Routes by difficulty', 'المسارات حسب الصعوبة'), sub: L('All recorded routes', 'كل المسارات المسجلة'), empty: L('No routes are recorded yet.', 'لا مسارات مسجلة بعد.'), go: 'exploration', rows: bars(countBy(trails, t => str(t.difficulty))) },
      { kind: 'list', key: 'routes', title: L('Routes', 'المسارات'), sub: L('Location · length · status', 'الموقع · الطول · الحالة'), empty: L('No routes are recorded yet.', 'لا مسارات مسجلة بعد.'), go: 'exploration',
        items: trails.slice(0, 5).map(t => ({ key: str(t.id), title: str(t.name), meta: [str(t.location), num(t.length) ? `${num(t.length)} km` : ''].filter(Boolean).join(' · '), pill: L(str(t.status) || '—', str(t.status) || '—'), tone: is(t.status, /open|active/i) ? 'grn' as const : 'gry' as const })) },
      { kind: 'list', key: 'team', title: L('Exploration team', 'فريق الاستكشاف'), sub: L('From the employee register', 'من سجل الموظفين'), empty: L('No staff in the Exploration unit.', 'لا موظفين في وحدة الاستكشاف.'),
        items: staff.slice(0, 5).map(e => ({ key: str(e.id), title: str(e.name), meta: str(e.dept), pill: L('Active', 'نشط'), tone: 'grn' as const })) },
    ],
    deadlines: [],
    note: L('Exploration has no expedition records in the system yet: only routes and the team are stored. Expeditions, participants and risks show "—" until a place to record them is added.', 'لا سجلات رحلات استكشافية في النظام بعد: تُحفظ المسارات والفريق فقط. تظهر الرحلات والمشاركون والمخاطر "—" حتى يُضاف مكان لتسجيلها.'),
  };
}
