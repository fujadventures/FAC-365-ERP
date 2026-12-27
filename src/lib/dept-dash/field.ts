import { DEPT_NAMES } from './names';
import { safeCapacity, visitorsBetween, visitorsOn } from '@/lib/destination-rules';
import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision, type Row,
  LATE_AFTER, openAt, str, num, live, day, is, isDate, daysBetween, money, countBy, bars, upcoming, ageDays, sortDecisions, REVIEW, unpack,
} from './core';
import { enrich, monthly, periodFor, within } from './period';
import { checkOn, debriefDue, fixesOf, kitStage, missionLive, notCleared, routeStage, teamStage, WAITING } from '@/lib/exploration-rules';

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
  const incMore = new Map(unpack(read('incidents', ['id', 'data'])).map(i => [str(i.id), i]));
  const closedOn = (i: Row) => day(incMore.get(str(i.id))?.closedAt);
  const openInc = inc.filter(i => !CLOSED.test(str(i.status)));
  const fines = read('fines', ['id', 'fineNo', 'destName', 'violationCategory', 'dateTime', 'amount', 'status', 'paymentStatus', 'createdDate']);
  const finesNow = fines.filter(f => within(day(f.dateTime || f.createdDate), periodFor(ctx)));
  const wos = read('destination_work_orders', ['id', 'workOrderNo', 'destName', 'scopeOfWork', 'priority', 'status', 'scheduledEnd', 'createdDate', 'softDeleted']).filter(live);
  const openWo = wos.filter(w => !CLOSED.test(str(w.status)));
  const warn = read('warnings', ['id', 'warningNo', 'destName', 'riskDescription', 'severity', 'status', 'dateIdentified', 'reviewDate']);
  const openWarn = warn.filter(w => !CLOSED.test(str(w.status)));

  const counts = unpack(read('destination_records', ['id', 'kind', 'data']).filter(r => r.kind === 'count'));
  const limits = unpack(read('destinations', ['id', 'visitorCapacity', 'data']));
  const cameToday = visitorsBetween(counts, today, today);
  const crowd = sites.map(site => ({ site, v: visitorsOn(counts, site.id, today), room: safeCapacity(limits.find(l => l.id === site.id) || {}).people })).filter(x => x.v.today > 0).sort((x, y) => y.v.now - x.v.now);
  const full = crowd.filter(x => x.room && x.v.now / x.room >= 0.85);

  const decisions: DeptDecision[] = [
    ...openInc.filter(i => is(i.status, /reported|new|pending|review/i)).map(i => ({ key: 'in' + i.id, title: L(`Incident · ${str(i.type)}`, `حادث · ${str(i.type)}`), meta: [str(i.destName), str(i.severity), `${ageDays(str(i.dateTime), today)} d`].filter(Boolean).join(' · '), date: day(i.dateTime), late: is(i.severity, /critical|high/i), go: openAt('/destination/incidents', i.id), action: REVIEW, tone: (is(i.severity, /critical|high/i) ? 'red' : 'amb') as 'red' | 'amb' })),
    ...openWo.filter(w => is(w.status, /pending|submitted|approval|requested/i)).map(w => ({ key: 'dw' + w.id, title: L(`Site work order ${str(w.workOrderNo)}`, `أمر عمل موقع ${str(w.workOrderNo)}`), meta: [str(w.destName), str(w.scopeOfWork).slice(0, 50)].filter(Boolean).join(' · '), date: day(w.createdDate), late: ageDays(str(w.createdDate), today) > LATE_AFTER, go: 'destination-maintenance', action: REVIEW, tone: 'gry' as const })),
  ];
  const highInc = openInc.filter(i => is(i.severity, /critical|high/i));
  return {
    dept: 'destination', today, fiscalYear,
    title: DEPT_NAMES.destination.title,
    subtitle: L('Sites, rangers, inspections, incidents and fines', 'المواقع والحراس والتفتيش والحوادث والمخالفات'),
    kpis: enrich(ctx, [
      { key: 'sites', label: L('Sites open', 'مواقع مفتوحة'), value: openSites.length, meta: L(`${sites.length} sites on record`, `${sites.length} موقعًا مسجلًا`), color: '#005172' },
      { key: 'insp', label: L('Inspections due', 'تفتيش مستحق'), value: inspDue.length, meta: L('Next 14 days or overdue', 'خلال 14 يومًا أو متأخر'), color: '#9A6B0F' },
      { key: 'inc', label: L('Open incidents', 'حوادث مفتوحة'), value: openInc.length, meta: L(`${highInc.length} high or critical`, `${highInc.length} عالية أو حرجة`), color: '#8E2A22', tone: highInc.length ? 'red' : undefined },
      { key: 'fines', label: L('Fines issued', 'مخالفات صادرة'), value: finesNow.length, meta: L(`AED ${money(finesNow.reduce((s, f) => s + num(f.amount), 0))} · ${periodFor(ctx).name.en}`, `${money(finesNow.reduce((s, f) => s + num(f.amount), 0))} درهم · ${periodFor(ctx).name.ar}`), color: '#A85622' },
      { key: 'rangers', label: L('Rangers on duty', 'حراس في الخدمة'), value: onDuty.length, meta: L(`${rangers.length} rangers registered`, `${rangers.length} حارسًا مسجلًا`), color: '#2F6B3A' },
      { key: 'wo', label: L('Site work orders', 'أوامر عمل المواقع'), value: openWo.length, meta: L('Open maintenance work', 'أعمال صيانة مفتوحة'), color: '#4B471A' },
      { key: 'warn', label: L('Open warnings', 'تحذيرات مفتوحة'), value: openWarn.length, meta: L('Risks identified on site', 'مخاطر محددة في المواقع'), color: '#5A5750' },
    ], {
      sites: { go: '/destination/sites', of: { part: openSites.length, whole: sites.length } },
      insp: { go: 'destination-inspections' },
      inc: { go: 'destination-incidents', better: 'down', level: { rows: inc, from: i => day(i.dateTime), open: i => openInc.includes(i), to: i => closedOn(i) } },
      fines: { go: 'destination-fines', flow: { rows: fines, date: f => day(f.dateTime || f.createdDate) } },
      rangers: { go: 'destination-rangers', dayOnly: true, of: { part: onDuty.length, whole: rangers.length } },
      wo: { go: 'destination-maintenance' },
      warn: { go: '/destination/sites' },
    }),
    alert: highInc.length || full.length ? L(
      [highInc.length ? `${highInc.length} high or critical ${highInc.length === 1 ? 'incident is' : 'incidents are'} open` : '', full.length ? `${full.length} ${full.length === 1 ? 'site is' : 'sites are'} near safe capacity` : ''].filter(Boolean).join(' · '),
      [highInc.length ? `${highInc.length} حادث عالي الخطورة مفتوح` : '', full.length ? `${full.length} موقع قارب السعة الآمنة` : ''].filter(Boolean).join(' · ')) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'list', key: 'sites', title: L('Sites', 'المواقع'), sub: L('Status · condition', 'الحالة · الوضع'), empty: L('No destination sites are recorded yet.', 'لا مواقع وجهات مسجلة بعد.'), go: 'destination-sites',
        items: sites.slice(0, 5).map(s => ({ key: str(s.id), title: str(s.name), meta: [str(s.region), str(s.condition)].filter(Boolean).join(' · '), pill: L(str(s.status) || '—', str(s.status) || '—'), tone: is(s.status, /^(open|active)$/i) ? 'grn' as const : 'amb' as const })) },
      { kind: 'bars', key: 'severity', title: L('Open incidents by severity', 'الحوادث المفتوحة حسب الخطورة'), sub: L('Not yet closed', 'لم تُغلق بعد'), empty: L('No open incidents.', 'لا حوادث مفتوحة.'), go: 'destination-incidents', rows: bars(countBy(openInc, i => str(i.severity)), String, k => SEV_AR[k] || k).map(r => ({ ...r, tone: /critical|high/i.test(r.label.en) ? 'red' as const : undefined })) },
      { kind: 'cols', key: 'inc-month', title: L('Incidents and inspections', 'الحوادث وعمليات التفتيش'), sub: L('Last 6 months', 'آخر 6 أشهر'), empty: L('No incidents or inspections in the last 6 months.', 'لا حوادث أو تفتيش في آخر 6 أشهر.'), legend: [L('Inspections', 'تفتيش'), L('Incidents', 'حوادث')],
        cols: monthly(insp, ctx, r => day(r.inspectionDate), { rows: inc, dateOf: r => day(r.dateTime) }) },
      { kind: 'list', key: 'rangers', title: L('Rangers', 'الحراس'), sub: L('Registered rangers', 'الحراس المسجلون'), empty: L('No rangers are registered yet.', 'لا حراس مسجلون بعد.'), go: 'destination-rangers',
        items: rangers.slice(0, 5).map(r => ({ key: str(r.id), title: str(r.name), meta: str(r.region), pill: L(str(r.status) || '—', str(r.status) || '—'), tone: 'blu' as const })) },
      { kind: 'bars', key: 'visitors', title: L('Visitors today', 'الزوار اليوم'), sub: L(`${cameToday.toLocaleString('en-US')} came in · on site now`, `دخل ${cameToday.toLocaleString('en-US')} · الموجودون الآن`), empty: L('No visitors counted today.', 'لم يُسجل زوار اليوم.'), go: '/destination/sites',
        rows: crowd.slice(0, 6).map(x => ({ label: L(str(x.site.name), str(x.site.name)), value: x.v.now, display: String(x.v.now), note: x.room ? L(`of ${x.room} safe`, `من ${x.room} آمن`) : undefined, tone: full.includes(x) ? 'red' as const : undefined })) },
      { kind: 'cols', key: 'visitors-month', title: L('Visitors by month', 'الزوار حسب الشهر'), sub: L('Counted at the gates, last 6 months', 'حسب عد البوابات، آخر 6 أشهر'), empty: L('No visitors counted in the last 6 months.', 'لا زوار مسجلين في آخر 6 أشهر.'), legend: [L('Visitors', 'الزوار')], go: '/destination/sites', cols: monthly(counts, ctx, r => day(r.date), undefined, r => num(r.in)) },
    ],
    deadlines: upcoming([
      ...insp.map(i => ({ date: day(i.nextInspectionDate), title: str(i.destName), source: L('Inspection due', 'موعد تفتيش'), go: openAt('/destination/inspections', i.id), due: !insp.some(x => x.destName === i.destName && x.inspectionType === i.inspectionType && day(x.inspectionDate) > day(i.inspectionDate)) })),
      ...openWo.map(w => ({ date: day(w.scheduledEnd), title: `${str(w.workOrderNo)} · ${str(w.destName)}`, source: L('Site work due', 'موعد أعمال موقع'), go: openAt('/destination/maintenance', w.id), due: true })),
      ...rangers.map(r => ({ date: day(r.certificationExpiry), title: str(r.name), source: L('Ranger certificate expires', 'انتهاء شهادة حارس'), go: openAt('/destination/rangers', r.id), due: true })),
      ...openWarn.map(w => ({ date: day(w.reviewDate), title: str(w.riskDescription).slice(0, 60), source: L('Warning review', 'مراجعة تحذير'), due: true })),
    ], today),
    note: sites.length || inc.length || insp.length ? null : L('No destination records are in the system yet (sites, rangers, inspections, incidents). The figures appear here as soon as they are entered.', 'لا سجلات وجهات في النظام بعد (مواقع، حراس، تفتيش، حوادث). تظهر الأرقام هنا فور إدخالها.'),
  };
}

const KIT_AR: Record<string, string> = { Ready: 'جاهزة', 'Out on mission': 'في مهمة', 'Check due': 'تحتاج فحصًا' };

/** Exploration: missions, teams in the field, routes, heritage finds and safety. The exact place of a find is never read here. */
export function buildExploration(read: Reader, ctx: DeptCtx): DeptData {
  const { today, fiscalYear } = ctx;
  const open = (rows: Row[]) => rows.map((r): Row => { let more: Row = {}; try { more = JSON.parse(str(r.data) || '{}'); } catch { /* the columns still count */ } return { ...r, ...more, id: r.id }; });
  const missions = open(read('exploration_missions', ['id', 'title', 'targetArea', 'status', 'startDate', 'endDate', 'teamLead', 'data']));
  const sites = open(read('exploration_sites', ['id', 'name', 'type', 'status', 'difficulty', 'distance', 'data']));
  const finds = open(read('exploration_petroglyphs', ['id', 'name', 'condition', 'data'])).map((f): Row => ({ id: f.id, name: f.name, status: f.status, priority: f.priority }));
  const records = read('exploration_records', ['id', 'kind', 'data', 'createdAt']);
  const of = (kind: string) => open(records.filter(r => r.kind === kind));
  const [incidents, warnings, checks] = [of('incident'), of('warning'), of('check')];
  const teams = of('team').filter(t => t.status === 'Out');
  const late = teams.filter(t => ['Overdue', 'Need help', 'SOS'].includes(teamStage(t, Date.now())));
  const live_ = missions.filter(missionLive);
  const field = missions.filter(m => m.status === 'In the field');
  const waiting = missions.filter(m => m.status === 'In approval');
  const next30 = missions.filter(m => ['In approval', 'Approved'].includes(str(m.status)) && day(m.startDate) >= today && daysBetween(today, day(m.startDate)) <= 30);
  const stage = (s: Row) => routeStage(s, warnings, checkOn(checks, s.id, today), today);
  const closed = sites.filter(s => stage(s) === 'Closed'), caution = sites.filter(s => stage(s) === 'Caution');
  const openInc = incidents.filter(i => i.status !== 'Closed');
  const danger = finds.filter(f => f.status === 'Needs protection');
  const km = sites.reduce((s, r) => s + num(r.distance), 0);
  const debriefs = missions.filter(m => m.status === 'Debrief');
  const asked = (rows: Row[], tag: string, en: string, ar: string, name: (r: Row) => string, more: (r: Row) => string): DeptDecision[] => rows.map(r => ({ key: tag + r.id, title: L(`${en} · ${name(r)}`, `${ar} · ${name(r)}`), meta: more(r), date: day(r.waitingSince || r.submittedAt || r.createdAt), late: ageDays(str(r.waitingSince || r.submittedAt || r.createdAt), today) > LATE_AFTER, go: '/exploration/approvals', action: REVIEW, tone: 'amb' as const }));
  const waits = (kind: string) => of(kind).filter(r => r.status === WAITING);
  const cost = (r: Row) => num(r.amount) ? `AED ${num(r.amount).toLocaleString('en-US')}` : '';
  const reports = open(read('exploration_reports', ['id', 'missionId', 'status', 'data'])).filter(r => r.status === 'Submitted');
  const kit = of('kit').map(k => ({ k, at: kitStage(k, today) }));
  const kitNow = (['Ready', 'Out on mission', 'Check due'] as const).map(at => [at, kit.filter(x => x.at === at).length] as [string, number]).filter(([, n]) => n);
  const team = open(read('exploration_team', ['id', 'name', 'role', 'active', 'certs', 'data'])).filter(m => m.active === undefined || m.active === null || num(m.active) || m.active === true);
  const blocked = team.filter(m => notCleared(m, today));
  const decisions: DeptDecision[] = [...waiting.map(m => ({ key: 'xm' + m.id, title: L(`Mission plan · ${str(m.title)}`, `خطة مهمة · ${str(m.title)}`), meta: [str(m.targetArea), day(m.startDate)].filter(Boolean).join(' · '), date: day(m.waitingSince), late: day(m.startDate) <= today, go: '/exploration/approvals', action: REVIEW, tone: 'amb' as const })),
    ...asked(waits('equipment'), 'xe', 'Equipment', 'معدات', r => str(r.name), cost),
    ...asked(waits('reroute'), 'xr', 'Re-route', 'تغيير المسار', r => str(r.missionName) || str(r.missionId), r => `${str(r.fromName)} to ${str(r.siteName)}`),
    ...asked(waits('budget-change'), 'xb', 'Budget transfer', 'تحويل ميزانية', r => `${str(r.from)} to ${str(r.to)}`, cost),
    ...asked(reports, 'xf', 'Field report', 'تقرير ميداني', r => str(r.missionName) || str(r.missionId), r => str(r.author)),
  ];
  const pill = (v: unknown) => L(str(v) || '—', str(v) || '—');
  return {
    dept: 'exploration', today, fiscalYear,
    title: DEPT_NAMES.exploration.title,
    subtitle: L('Missions, routes, heritage finds and safety in the field', 'المهام والمسارات والمكتشفات التراثية والسلامة الميدانية'),
    kpis: enrich(ctx, [
      { key: 'field', label: L('In the field', 'في الميدان'), value: field.length, meta: L(`${live_.length} running or coming`, `${live_.length} جارية أو قادمة`), color: '#005172' },
      { key: 'next', label: L('Starting in 30 days', 'تبدأ خلال 30 يومًا'), value: next30.length, meta: L(`${waiting.length} waiting for approval`, `${waiting.length} بانتظار الموافقة`), color: '#9A6B0F' },
      { key: 'late', label: L('Late check-ins', 'تسجيل وصول متأخر'), value: late.length, meta: L(`${teams.length} ${teams.length === 1 ? 'team' : 'teams'} out now`, `${teams.length} فريق في الخارج الآن`), color: '#8E2A22', tone: late.length ? 'red' : undefined },
      { key: 'routes', label: L('Sites and trails', 'المواقع والمسارات'), value: sites.length, meta: L(`${money(km)} km on record`, `${money(km)} كم مسجلة`), color: '#2F6B3A' },
      { key: 'closed', label: L('Routes closed', 'مسارات مغلقة'), value: closed.length, meta: L(`${caution.length} with caution`, `${caution.length} بحذر`), color: '#A85622' },
      { key: 'finds', label: L('Heritage finds', 'المكتشفات التراثية'), value: finds.length, meta: L(`${danger.length} need protection`, `${danger.length} تحتاج حماية`), color: '#4B471A' },
      { key: 'inc', label: L('Open incidents', 'حوادث مفتوحة'), value: openInc.length, meta: L('Not yet closed', 'لم تُغلق بعد'), color: '#5A5750', tone: openInc.some(i => i.severity === 'Major') ? 'red' : undefined },
    ], {
      field: { go: '/exploration/missions', dayOnly: true },
      next: { go: '/exploration/missions' },
      late: { go: '/exploration/tracking', dayOnly: true },
      routes: { go: '/exploration/sites' },
      closed: { go: '/exploration/warnings', of: { part: closed.length, whole: sites.length } },
      finds: { go: '/exploration/petroglyphs' },
      inc: { go: '/exploration/incidents', better: 'down', level: { rows: incidents, from: i => day(i.date || i.createdAt), open: i => i.status !== 'Closed', to: i => day(i.closedAt) } },
    }),
    alert: late.length ? L(`${late.length} ${late.length === 1 ? 'team is' : 'teams are'} late or asking for help`, `${late.length} فريق متأخر أو يطلب المساعدة`) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'list', key: 'missions', title: L('Missions', 'المهام'), sub: L('Running and coming', 'الجارية والقادمة'), empty: L('No missions are planned.', 'لا مهام مخططة.'), go: '/exploration/missions',
        items: [...live_].sort((a, b) => day(a.startDate).localeCompare(day(b.startDate))).slice(0, 5).map(m => ({ key: str(m.id), title: str(m.title), meta: [str(m.targetArea), day(m.startDate), str(m.teamLead)].filter(Boolean).join(' · '), pill: pill(m.status), tone: m.status === 'In the field' ? 'blu' as const : m.status === 'Approved' ? 'grn' as const : 'amb' as const })) },
      { kind: 'list', key: 'routes', title: L('Routes to watch', 'مسارات تحتاج متابعة'), sub: L('Closed or with caution today', 'مغلقة أو بحذر اليوم'), empty: L('No route is closed or under caution.', 'لا مسارات مغلقة أو بحذر.'), go: '/exploration/warnings',
        items: [...closed, ...caution].slice(0, 5).map(s => ({ key: str(s.id), title: str(s.name), meta: [str(s.type), str(s.difficulty)].filter(Boolean).join(' · '), pill: pill(stage(s)), tone: closed.includes(s) ? 'red' as const : 'amb' as const })) },
      { kind: 'bars', key: 'inc-kind', title: L('Incidents by type', 'الحوادث حسب النوع'), sub: L('All recorded incidents', 'كل الحوادث المسجلة'), empty: L('No incidents are recorded.', 'لا حوادث مسجلة.'), go: '/exploration/incidents', rows: bars(countBy(incidents, i => str(i.kind))) },
      { kind: 'cols', key: 'mis-month', title: L('Missions by month', 'المهام حسب الشهر'), sub: L('Last 6 months, by start date', 'آخر 6 أشهر حسب تاريخ البدء'), empty: L('No missions in the last 6 months.', 'لا مهام في آخر 6 أشهر.'), legend: [L('Missions', 'مهام')],
        cols: monthly(missions.filter(m => m.status !== 'Cancelled'), ctx, r => day(r.startDate)) },
      { kind: 'bars', key: 'kit', title: L('Kit readiness', 'جاهزية المعدات'), sub: L('Can it go on a mission today?', 'هل يمكن أن تخرج في مهمة اليوم؟'), empty: L('No kit recorded yet.', 'لا معدات مسجلة بعد.'), go: '/exploration/kit', rows: bars(kitNow, String, k => KIT_AR[k] || k).map(r => ({ ...r, tone: r.label.en === 'Check due' ? 'red' as const : undefined })) },
      { kind: 'list', key: 'team', title: L('Team not cleared', 'أعضاء غير مصرح لهم'), sub: L(`${team.length - blocked.length} of ${team.length} cleared for the field`, `${team.length - blocked.length} من ${team.length} مصرح لهم ميدانيًا`), empty: team.length ? L('Everybody is cleared.', 'الجميع مصرح لهم.') : L('No team member recorded yet.', 'لا أعضاء مسجلين بعد.'), go: '/exploration/team',
        items: blocked.slice(0, 5).map(m => ({ key: str(m.id), title: str(m.name), meta: str(m.role), pill: L('Not cleared', 'غير مصرح'), tone: 'red' as const })) },
    ],
    deadlines: upcoming([
      ...missions.filter(m => ['In approval', 'Approved'].includes(str(m.status))).map(m => ({ date: day(m.startDate), title: str(m.title), source: L('Mission starts', 'بدء مهمة'), go: openAt('/exploration/missions', m.id) })),
      ...debriefs.map(m => ({ date: debriefDue(m), title: str(m.title), source: L('Debrief due', 'موعد المراجعة'), go: openAt('/exploration/missions', m.id), due: true })),
      ...openInc.flatMap(i => fixesOf(i).filter(fix => !fix.doneAt).map(fix => ({ date: day(fix.due), title: str(fix.text).slice(0, 60), source: L('Incident action due', 'موعد إجراء حادث'), go: openAt('/exploration/incidents', i.id), due: true }))),
    ], today),
    note: missions.length || sites.length || finds.length ? null : L('No missions, routes or finds are recorded in the system yet. The figures appear here as soon as the team enters them.', 'لا مهام أو مسارات أو مكتشفات في النظام بعد. تظهر الأرقام هنا فور إدخالها.'),
  };
}
