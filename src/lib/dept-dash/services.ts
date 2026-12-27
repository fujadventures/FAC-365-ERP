import { DEPT_NAMES } from './names';
import { feedbackStage, guideStage, kindOf, permitActive, permitOpen, permitRef, permitStage, permitTitle, type Rec } from '@/lib/services-rules';
import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  openAt, str, num, day, isDate, daysBetween, money, countBy, bars, upcoming, ageDays, sortDecisions, REVIEW,
} from './core';
import { enrich, monthly, periodFor, within } from './period';

/** Services = permits, licences and complaints handled by the permits unit. */
export function buildServices(read: Reader, ctx: DeptCtx): DeptData {
  const { today, fiscalYear } = ctx;
  const ym = today.slice(0, 7);
  const open = (rows: Rec[]) => rows.map((r): Rec => { let more: Rec = {}; try { more = JSON.parse(str(r.data) || '{}'); } catch { /* the columns still count */ } return { ...r, ...more, id: r.id }; });
  const permits = open(read('permits', ['id', 'type', 'category', 'company', 'permitNo', 'facRef', 'expiryDate', 'status', 'submittedDate', 'issuedDate', 'paymentDate', 'revenue', 'data'])).filter(p => p.status !== 'Draft');
  const waiting = permits.filter(permitOpen);
  const review = permits.filter(p => permitStage(p, today) === 'Under review');
  const issuedMonth = permits.filter(p => day(p.issuedDate).startsWith(ym));
  const issued = permits.filter(p => permitActive(p, today));
  const expiring = issued.filter(p => isDate(day(p.expiryDate)) && daysBetween(today, day(p.expiryDate)) <= 60);
  const revenue = permits.filter(p => within(day(p.paymentDate || p.issuedDate), periodFor(ctx))).reduce((s, p) => s + num(p.revenue), 0);
  const allComplaints = open(read('service_complaints', ['id', 'status', 'category', 'submittedDate', 'closedDate', 'data'])).filter(c => kindOf(c) === 'Complaint');
  const complaints = allComplaints.filter(c => feedbackStage(c, today) !== 'Closed');
  const events = permits.filter(p => p.type === 'Event on site' && !/^(rejected|cancel+ed)$/i.test(permitStage(p, today)));

  const visits = open(read('services_records', ['id', 'kind', 'data']).filter(r => r.kind === 'inspection')).filter(v => !v.doneAt && !/cancel/i.test(str(v.status))).sort((a, b) => day(a.date).localeCompare(day(b.date)));
  const guides = open(read('service_guides', ['id', 'name', 'status', 'expiryDate', 'data'])).filter(g => ['Licensed', 'Renewal due', 'Suspended'].includes(guideStage(g, today))).sort((a, b) => (day(a.expiryDate) || '9999').localeCompare(day(b.expiryDate) || '9999'));
  const letters = open(read('service_gov_requests', ['id', 'entity', 'requestType', 'status', 'submittedDate', 'data'])).filter(g => !/answered|closed|completed|reject|cancel|sent/i.test(str(g.status)));

  const decisions: DeptDecision[] = review.map(p => ({ key: 'pm' + p.id, title: L(`${permitTitle(p)} · ${str(p.company)}`, `${permitTitle(p)} · ${str(p.company)}`), meta: `${ageDays(str(p.submittedDate), today)} d`, date: day(p.submittedDate), late: ageDays(str(p.submittedDate), today) > 5, go: '/services/permits', action: REVIEW, tone: 'amb' as const }));
  return {
    dept: 'services', today, fiscalYear,
    title: DEPT_NAMES.services.title,
    subtitle: L('Permit applications, licences, event permits and complaints', 'طلبات التصاريح والتراخيص وتصاريح الفعاليات والشكاوى'),
    kpis: enrich(ctx, [
      { key: 'open', label: L('Open applications', 'طلبات مفتوحة'), value: waiting.length, meta: L(`${permits.length} applications on record`, `${permits.length} طلبًا مسجلًا`), color: '#005172' },
      { key: 'waiting', label: L('Waiting review', 'بانتظار المراجعة'), value: review.length, meta: L('With the Services Manager', 'لدى مدير الخدمات'), color: '#9A6B0F' },
      { key: 'issued', label: L('Issued this month', 'صدرت هذا الشهر'), value: issuedMonth.length, meta: L(`${issued.length} valid permits`, `${issued.length} تصريحًا ساريًا`), color: '#2F6B3A' },
      { key: 'expiring', label: L('Renewals in 60 days', 'تجديدات خلال 60 يومًا'), value: expiring.length, meta: L('Renewal needed soon', 'تحتاج تجديدًا قريبًا'), color: '#8E2A22' },
      { key: 'revenue', label: L('Permit revenue', 'إيرادات التصاريح'), value: money(revenue), unit: 'AED', meta: periodFor(ctx).name, color: '#A85622' },
      { key: 'event', label: L('Event permits', 'تصاريح الفعاليات'), value: events.length, meta: L('Events on site, open and issued', 'فعاليات في المواقع، المفتوحة والصادرة'), color: '#4B471A' },
      { key: 'complaints', label: L('Open complaints', 'شكاوى مفتوحة'), value: complaints.length, meta: L('Not yet closed', 'لم تُغلق بعد'), color: '#5A5750' },
    ], {
      open: { go: '/services/permits', better: 'down', level: { rows: permits, from: p => day(p.submittedDate), open: permitOpen, to: p => day(p.issuedDate || p.decidedAt) } },
      waiting: { go: '/services/permits' },
      issued: { go: '/services/permits', better: 'up', label: L('Permits issued', 'تصاريح صادرة'), flow: { rows: permits, date: p => day(p.issuedDate) } },
      expiring: { go: '/services/permits' },
      revenue: { go: '/services/permits', better: 'up', flow: { rows: permits, date: p => day(p.paymentDate || p.issuedDate), val: p => num(p.revenue) } },
      event: { go: '/services/permits' },
      complaints: { go: '/services/complaints', better: 'down', level: { rows: allComplaints, from: c => day(c.submittedDate), open: c => complaints.includes(c), to: c => day(c.closedAt || c.closedDate) } },
    }),
    alert: expiring.length ? L(`${expiring.length} ${expiring.length === 1 ? 'permit expires' : 'permits expire'} within 60 days`, `${expiring.length} تصريح ينتهي خلال 60 يومًا`) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'bars', key: 'type', title: L('Applications by type', 'الطلبات حسب النوع'), sub: L('All applications', 'كل الطلبات'), empty: L('No permit applications recorded yet.', 'لا طلبات تصاريح مسجلة بعد.'), go: '/services/permits', rows: bars(countBy(permits, p => permitTitle(p).split(' · ')[0])) },
      { kind: 'cols', key: 'month', title: L('Applications and permits issued', 'الطلبات والتصاريح الصادرة'), sub: L('Last 6 months', 'آخر 6 أشهر'), empty: L('No applications in the last 6 months.', 'لا طلبات في آخر 6 أشهر.'), legend: [L('Issued', 'صادرة'), L('Received', 'مستلمة')],
        cols: monthly(permits, ctx, r => day(r.issuedDate), { rows: permits, dateOf: r => day(r.submittedDate) }) },
      { kind: 'list', key: 'expiring', title: L('Permits expiring', 'تصاريح قاربت الانتهاء'), sub: L('Valid permits, earliest expiry first', 'التصاريح السارية، الأقرب انتهاءً'), empty: L('No valid permits with an expiry date.', 'لا تصاريح سارية بتاريخ انتهاء.'), go: '/services/permits',
        items: issued.filter(p => isDate(day(p.expiryDate)) && day(p.expiryDate) >= today).sort((a, b) => day(a.expiryDate).localeCompare(day(b.expiryDate))).slice(0, 5).map(p => ({ key: str(p.id), title: str(p.company), meta: `${permitRef(p)} · ${permitTitle(p)}`, pill: L(day(p.expiryDate), day(p.expiryDate)), tone: 'amb' as const })) },
      { kind: 'table', key: 'latest', title: L('Latest applications', 'أحدث الطلبات'), sub: L('Newest first', 'الأحدث أولًا'), empty: L('No permit applications recorded yet.', 'لا طلبات تصاريح مسجلة بعد.'), go: '/services/permits',
        head: [L('Date', 'التاريخ'), L('Company', 'الشركة'), L('Type', 'النوع'), L('Status', 'الحالة')],
        rows: permits.slice().sort((a, b) => day(b.submittedDate).localeCompare(day(a.submittedDate))).slice(0, 6).map(p => [day(p.submittedDate) || '—', str(p.company), permitTitle(p), permitStage(p, today)]) },
      { kind: 'list', key: 'visits', title: L('Inspections planned', 'عمليات التفتيش المخططة'), sub: L('Not done yet, earliest first', 'لم تُنفذ بعد، الأقرب أولًا'), empty: L('No inspection is planned.', 'لا تفتيش مخطط.'), go: '/services/inspections',
        items: visits.slice(0, 5).map(v => ({ key: str(v.id), title: str(v.holder) || str(v.site), meta: [str(v.checklist), str(v.site)].filter(Boolean).join(' · '), pill: L(day(v.date) || '—', day(v.date) || '—'), tone: isDate(day(v.date)) && day(v.date) < today ? 'red' as const : 'amb' as const })) },
      { kind: 'list', key: 'guides', title: L('Guide licences', 'رخص المرشدين'), sub: L('Earliest expiry first', 'الأقرب انتهاءً أولًا'), empty: L('No licensed guide yet.', 'لا مرشد مرخّص بعد.'), go: '/services/guides',
        items: guides.slice(0, 5).map(g => { const at = guideStage(g, today); return { key: str(g.id), title: str(g.name), meta: day(g.expiryDate), pill: at === 'Licensed' ? L('Licensed', 'مرخّص') : at === 'Suspended' ? L('Suspended', 'موقوف') : L('Renewal due', 'يحتاج تجديدًا'), tone: at === 'Licensed' ? 'grn' as const : at === 'Suspended' ? 'red' as const : 'amb' as const }; }) },
      { kind: 'list', key: 'gov', title: L('Government requests open', 'طلبات حكومية مفتوحة'), sub: L('Waiting for our answer, oldest first', 'بانتظار ردنا، الأقدم أولًا'), empty: L('Every government request is answered.', 'تم الرد على كل الطلبات الحكومية.'), go: '/services/government',
        items: letters.sort((a, b) => day(a.submittedDate).localeCompare(day(b.submittedDate))).slice(0, 5).map(g => ({ key: str(g.id), title: str(g.entity), meta: [str(g.requestType), day(g.submittedDate)].filter(Boolean).join(' · '), pill: L(str(g.status) || 'New', str(g.status) || 'جديد'), tone: ageDays(str(g.submittedDate), today) > 5 ? 'red' as const : 'amb' as const })) },
    ],
    deadlines: upcoming([
      ...visits.map(v => ({ date: day(v.date), title: str(v.holder) || str(v.site), source: L('Inspection planned', 'تفتيش مخطط'), go: openAt('/services/inspections', v.id), due: true })),
      ...guides.map(g => ({ date: day(g.expiryDate), title: str(g.name), source: L('Guide licence expires', 'انتهاء رخصة مرشد'), go: openAt('/services/guides', g.id), due: true })),
      ...issued.map(p => ({ date: day(p.expiryDate), title: str(p.company), source: L('Permit expires', 'انتهاء تصريح'), go: openAt('/services/permits', p.id) })),
      ...events.map(p => ({ date: day(p.startDate), title: str(p.subject) || str(p.company), source: L('Permitted event day', 'يوم فعالية مصرّح بها'), go: openAt('/services/permits', p.id) })),
    ], today),
    note: permits.length ? null : L('No permit applications are recorded in the system yet. Figures appear here as soon as applications are entered.', 'لا طلبات تصاريح مسجلة في النظام بعد. تظهر الأرقام هنا فور إدخال الطلبات.'),
  };
}
