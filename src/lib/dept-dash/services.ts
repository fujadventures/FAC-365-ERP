import { feedbackStage, kindOf, permitActive, permitOpen, permitRef, permitStage, permitTitle, type Rec } from '@/lib/services-rules';
import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  str, num, day, isDate, daysBetween, money, countBy, bars, monthly, upcoming, ageDays, sortDecisions, REVIEW,
} from './core';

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
  const revenue = permits.filter(p => day(p.paymentDate || p.issuedDate).startsWith(String(fiscalYear))).reduce((s, p) => s + num(p.revenue), 0);
  const complaints = open(read('service_complaints', ['id', 'status', 'category', 'data'])).filter(c => kindOf(c) === 'Complaint' && feedbackStage(c, today) !== 'Closed');
  const events = permits.filter(p => p.type === 'Event on site');

  const decisions: DeptDecision[] = review.map(p => ({ key: 'pm' + p.id, title: L(`${permitTitle(p)} · ${str(p.company)}`, `${permitTitle(p)} · ${str(p.company)}`), meta: `${ageDays(str(p.submittedDate), today)} d`, date: day(p.submittedDate), late: ageDays(str(p.submittedDate), today) > 5, go: '/services/permits', action: REVIEW, tone: 'amb' as const }));
  return {
    dept: 'services', today, fiscalYear,
    title: L('Services and Permits', 'الخدمات والتصاريح'),
    subtitle: L('Permit applications, licences, event permits and complaints', 'طلبات التصاريح والتراخيص وتصاريح الفعاليات والشكاوى'),
    kpis: [
      { key: 'open', label: L('Open applications', 'طلبات مفتوحة'), value: waiting.length, meta: L(`${permits.length} applications on record`, `${permits.length} طلبًا مسجلًا`), color: '#005172' },
      { key: 'waiting', label: L('Waiting review', 'بانتظار المراجعة'), value: review.length, meta: L('With the Services Manager', 'لدى مدير الخدمات'), color: '#9A6B0F' },
      { key: 'issued', label: L('Issued this month', 'صدرت هذا الشهر'), value: issuedMonth.length, meta: L(`${issued.length} valid permits`, `${issued.length} تصريحًا ساريًا`), color: '#2F6B3A' },
      { key: 'expiring', label: L('Renewals in 60 days', 'تجديدات خلال 60 يومًا'), value: expiring.length, meta: L('Renewal needed soon', 'تحتاج تجديدًا قريبًا'), color: '#8E2A22' },
      { key: 'revenue', label: L('Permit revenue', 'إيرادات التصاريح'), value: money(revenue), unit: 'AED', meta: L(`Fiscal year ${fiscalYear}`, `السنة المالية ${fiscalYear}`), color: '#A85622' },
      { key: 'event', label: L('Event permits', 'تصاريح الفعاليات'), value: events.length, meta: L('Events on site, all stages', 'فعاليات في المواقع، كل المراحل'), color: '#4B471A' },
      { key: 'complaints', label: L('Open complaints', 'شكاوى مفتوحة'), value: complaints.length, meta: L('Not yet closed', 'لم تُغلق بعد'), color: '#5A5750' },
    ],
    alert: expiring.length ? L(`${expiring.length} ${expiring.length === 1 ? 'permit expires' : 'permits expire'} within 60 days`, `${expiring.length} تصريح ينتهي خلال 60 يومًا`) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'bars', key: 'type', title: L('Applications by type', 'الطلبات حسب النوع'), sub: L('All applications', 'كل الطلبات'), empty: L('No permit applications recorded yet.', 'لا طلبات تصاريح مسجلة بعد.'), go: '/services/permits', rows: bars(countBy(permits, p => permitTitle(p).split(' · ')[0])) },
      { kind: 'cols', key: 'month', title: L('Applications and permits issued', 'الطلبات والتصاريح الصادرة'), sub: L('Last 6 months', 'آخر 6 أشهر'), empty: L('No applications in the last 6 months.', 'لا طلبات في آخر 6 أشهر.'), legend: [L('Issued', 'صادرة'), L('Received', 'مستلمة')],
        cols: monthly(permits, today, 6, r => day(r.issuedDate), { rows: permits, dateOf: r => day(r.submittedDate) }) },
      { kind: 'list', key: 'expiring', title: L('Permits expiring', 'تصاريح قاربت الانتهاء'), sub: L('Valid permits, earliest expiry first', 'التصاريح السارية، الأقرب انتهاءً'), empty: L('No valid permits with an expiry date.', 'لا تصاريح سارية بتاريخ انتهاء.'),
        items: issued.filter(p => isDate(day(p.expiryDate)) && day(p.expiryDate) >= today).sort((a, b) => day(a.expiryDate).localeCompare(day(b.expiryDate))).slice(0, 5).map(p => ({ key: str(p.id), title: str(p.company), meta: `${permitRef(p)} · ${permitTitle(p)}`, pill: L(day(p.expiryDate), day(p.expiryDate)), tone: 'amb' as const })) },
      { kind: 'table', key: 'latest', title: L('Latest applications', 'أحدث الطلبات'), sub: L('Newest first', 'الأحدث أولًا'), empty: L('No permit applications recorded yet.', 'لا طلبات تصاريح مسجلة بعد.'), go: '/services/permits',
        head: [L('Date', 'التاريخ'), L('Company', 'الشركة'), L('Type', 'النوع'), L('Status', 'الحالة')],
        rows: permits.slice().sort((a, b) => day(b.submittedDate).localeCompare(day(a.submittedDate))).slice(0, 6).map(p => [day(p.submittedDate) || '—', str(p.company), permitTitle(p), permitStage(p, today)]) },
    ],
    deadlines: upcoming([
      ...issued.map(p => ({ date: day(p.expiryDate), title: str(p.company), source: L('Permit expires', 'انتهاء تصريح') })),
      ...events.filter(p => p.status !== 'Rejected').map(p => ({ date: day(p.startDate), title: str(p.subject) || str(p.company), source: L('Permitted event day', 'يوم فعالية مصرّح بها') })),
    ], today),
    note: permits.length ? null : L('No permit applications are recorded in the system yet. Figures appear here as soon as applications are entered.', 'لا طلبات تصاريح مسجلة في النظام بعد. تظهر الأرقام هنا فور إدخال الطلبات.'),
  };
}
