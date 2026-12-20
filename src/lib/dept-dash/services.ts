import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  str, num, day, is, isDate, daysBetween, money, countBy, bars, monthly, upcoming, ageDays, sortDecisions, REVIEW,
} from './core';

const DONE = /^(issued|approved|completed?|closed|rejected|cancel+ed|expired)$/i;

/** Services = permits, licences and complaints handled by the permits unit. */
export function buildServices(read: Reader, ctx: DeptCtx): DeptData {
  const { today, fiscalYear } = ctx;
  const ym = today.slice(0, 7);
  const permits = read('permits', ['id', 'type', 'category', 'company', 'permitNo', 'activities', 'expiryDate', 'status', 'submittedDate', 'issuedDate', 'paymentDate', 'revenue']);
  const open = permits.filter(p => !DONE.test(str(p.status)));
  const waiting = open.filter(p => is(p.status, /submitted|pending|review|new/i));
  const issuedMonth = permits.filter(p => day(p.issuedDate).startsWith(ym));
  const issued = permits.filter(p => is(p.status, /issued|approved|active/i));
  const expiring = issued.filter(p => isDate(day(p.expiryDate)) && day(p.expiryDate) >= today && daysBetween(today, day(p.expiryDate)) <= 30);
  const revenue = permits.filter(p => day(p.paymentDate || p.issuedDate).startsWith(String(fiscalYear))).reduce((s, p) => s + num(p.revenue), 0);
  // The Permits Unit's own registers (service_*), saved from /services since 19 Dec 2026.
  const complaints = read('service_complaints', ['id', 'status']).filter(c => !is(c.status, /^(resolved|closed)$/i));
  const evPermits = read('service_event_permits', ['id', 'eventName', 'organizer', 'eventDate', 'status', 'submittedDate']);
  const evWaiting = evPermits.filter(p => is(p.status, /^(submitted|under review)$/i));

  const decisions: DeptDecision[] = [
    ...waiting.map(p => ({ key: 'pm' + p.id, title: L(`${str(p.type) || 'Permit'} · ${str(p.company)}`, `${str(p.type) || 'تصريح'} · ${str(p.company)}`), meta: [str(p.category), `${ageDays(str(p.submittedDate), today)} d`].filter(Boolean).join(' · '), date: day(p.submittedDate), late: ageDays(str(p.submittedDate), today) > 5, go: '/services/permits', action: REVIEW, tone: 'amb' as const })),
    ...evWaiting.map(p => ({ key: 'ep' + p.id, title: L(`Event permit · ${str(p.eventName)}`, `تصريح فعالية · ${str(p.eventName)}`), meta: [str(p.organizer), day(p.eventDate)].filter(Boolean).join(' · '), date: day(p.submittedDate), late: ageDays(str(p.submittedDate), today) > 5, go: '/services/events', action: REVIEW, tone: 'gry' as const })),
  ];
  return {
    dept: 'services', today, fiscalYear,
    title: L('Services and Permits', 'الخدمات والتصاريح'),
    subtitle: L('Permit applications, licences, event permits and complaints', 'طلبات التصاريح والتراخيص وتصاريح الفعاليات والشكاوى'),
    kpis: [
      { key: 'open', label: L('Open applications', 'طلبات مفتوحة'), value: open.length, meta: L(`${permits.length} applications on record`, `${permits.length} طلبًا مسجلًا`), color: '#005172' },
      { key: 'waiting', label: L('Waiting review', 'بانتظار المراجعة'), value: waiting.length + evWaiting.length, meta: L('Permits and event permits', 'تصاريح وتصاريح فعاليات'), color: '#9A6B0F' },
      { key: 'issued', label: L('Issued this month', 'صدرت هذا الشهر'), value: issuedMonth.length, meta: L(`${issued.length} valid permits`, `${issued.length} تصريحًا ساريًا`), color: '#2F6B3A' },
      { key: 'expiring', label: L('Expiring in 30 days', 'تنتهي خلال 30 يومًا'), value: expiring.length, meta: L('Renewal needed soon', 'تحتاج تجديدًا قريبًا'), color: '#8E2A22' },
      { key: 'revenue', label: L('Permit revenue', 'إيرادات التصاريح'), value: money(revenue), unit: 'AED', meta: L(`Fiscal year ${fiscalYear}`, `السنة المالية ${fiscalYear}`), color: '#A85622' },
      { key: 'event', label: L('Event permits', 'تصاريح الفعاليات'), value: evPermits.length, meta: L(`${evWaiting.length} waiting`, `${evWaiting.length} بالانتظار`), color: '#4B471A' },
      { key: 'complaints', label: L('Open complaints', 'شكاوى مفتوحة'), value: complaints.length, meta: L('Not yet closed', 'لم تُغلق بعد'), color: '#5A5750' },
    ],
    alert: expiring.length ? L(`${expiring.length} ${expiring.length === 1 ? 'permit expires' : 'permits expire'} within 30 days`, `${expiring.length} تصريح ينتهي خلال 30 يومًا`) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'bars', key: 'type', title: L('Applications by type', 'الطلبات حسب النوع'), sub: L('All applications', 'كل الطلبات'), empty: L('No permit applications recorded yet.', 'لا طلبات تصاريح مسجلة بعد.'), go: '/services/permits', rows: bars(countBy(permits, p => str(p.type || p.category))) },
      { kind: 'cols', key: 'month', title: L('Applications and permits issued', 'الطلبات والتصاريح الصادرة'), sub: L('Last 6 months', 'آخر 6 أشهر'), empty: L('No applications in the last 6 months.', 'لا طلبات في آخر 6 أشهر.'), legend: [L('Issued', 'صادرة'), L('Received', 'مستلمة')],
        cols: monthly(permits, today, 6, r => day(r.issuedDate), { rows: permits, dateOf: r => day(r.submittedDate) }) },
      { kind: 'list', key: 'expiring', title: L('Permits expiring', 'تصاريح قاربت الانتهاء'), sub: L('Valid permits, earliest expiry first', 'التصاريح السارية، الأقرب انتهاءً'), empty: L('No valid permits with an expiry date.', 'لا تصاريح سارية بتاريخ انتهاء.'),
        items: issued.filter(p => isDate(day(p.expiryDate)) && day(p.expiryDate) >= today).sort((a, b) => day(a.expiryDate).localeCompare(day(b.expiryDate))).slice(0, 5).map(p => ({ key: str(p.id), title: str(p.company), meta: [str(p.permitNo), str(p.type)].filter(Boolean).join(' · '), pill: L(day(p.expiryDate), day(p.expiryDate)), tone: 'amb' as const })) },
      { kind: 'table', key: 'latest', title: L('Latest applications', 'أحدث الطلبات'), sub: L('Newest first', 'الأحدث أولًا'), empty: L('No permit applications recorded yet.', 'لا طلبات تصاريح مسجلة بعد.'), go: '/services/permits',
        head: [L('Date', 'التاريخ'), L('Company', 'الشركة'), L('Type', 'النوع'), L('Status', 'الحالة')],
        rows: permits.slice().sort((a, b) => day(b.submittedDate).localeCompare(day(a.submittedDate))).slice(0, 6).map(p => [day(p.submittedDate) || '—', str(p.company), str(p.type || p.category), str(p.status)]) },
    ],
    deadlines: upcoming([
      ...issued.map(p => ({ date: day(p.expiryDate), title: str(p.company), source: L('Permit expires', 'انتهاء تصريح') })),
      ...evPermits.filter(p => !is(p.status, /^rejected$/i)).map(p => ({ date: day(p.eventDate), title: str(p.eventName), source: L('Permitted event day', 'يوم فعالية مصرّح بها') })),
    ], today),
    note: permits.length ? null : L('No permit applications are recorded in the system yet. Figures appear here as soon as applications are entered.', 'لا طلبات تصاريح مسجلة في النظام بعد. تظهر الأرقام هنا فور إدخال الطلبات.'),
  };
}
