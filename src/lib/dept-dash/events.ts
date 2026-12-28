import { DEPT_NAMES } from './names';
import { placesTaken } from '@/lib/events-rules';
import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision, type Row,
  openAt, str, num, live, day, is, isDate, daysBetween, money, pctLabel, upcoming, sortDecisions, REVIEW, APPROVE, unpack,
} from './core';
import { enrich, monthly } from './period';

/** Event finance tables store amounts in fils (1/100 AED). */
const aed = (fils: unknown) => num(fils) / 100;
const PERMIT_AR: Record<string, string> = { 'Not Applied': 'لم يُقدّم', Applied: 'مُقدّم', Pending: 'قيد الانتظار', Rejected: 'مرفوض', Waiting: 'بالانتظار' };
const DEAD = /cancel+ed|rejected|archived/i;
const DONE = /completed?|closed/i;

export function buildEvents(read: Reader, ctx: DeptCtx): DeptData {
  const { today } = ctx;
  const ym = today.slice(0, 7);
  const events = read('events', ['id', 'title', 'status', 'approvalStatus', 'approvalStage', 'startDate', 'endDate', 'budget', 'venue', 'dept', 'softDeleted', 'eventNo'])
    .filter(live).filter(e => !DEAD.test(str(e.status)));
  const byId = new Map(events.map(e => [str(e.id), e]));
  const upcomingEv = events.filter(e => !DONE.test(str(e.status)) && day(e.startDate) >= today).sort((a, b) => day(a.startDate).localeCompare(day(b.startDate)));
  const thisMonth = events.filter(e => day(e.startDate).startsWith(ym) || day(e.endDate).startsWith(ym));
  // "Not Submitted" is a plan nobody has sent yet.
  const waiting = events.filter(e => is(e.approvalStatus, /pending|submitted|review/i) && !is(e.approvalStatus, /^not /i));

  const miles = read('event_milestones', ['id', 'eventId', 'title', 'dueDate', 'status', 'owner'])
    .filter(m => byId.has(str(m.eventId)) && !is(m.status, /^(completed?|done|closed|cancel+ed)$/i));
  const lateMiles = miles.filter(m => isDate(day(m.dueDate)) && day(m.dueDate) < today);
  const dueSoon = miles.filter(m => isDate(day(m.dueDate)) && day(m.dueDate) >= today && daysBetween(today, day(m.dueDate)) <= 14);

  // Event Finance's own figures: only a released budget counts, and spending is posted orders, expenses and approved bills.
  const purse = [...(ctx.eventMoney || [])].filter(([id]) => byId.has(id));
  const budgeted = purse.filter(([, m]) => m.budget > 0);
  const advances = read('event_finance_advances', ['id', 'eventId', 'requester', 'purpose', 'amount', 'status', 'returned', 'date', 'settlementDue']).filter(a => byId.has(str(a.eventId)));
  const bills = read('event_finance_bills', ['id', 'advanceId', 'description', 'amount', 'status', 'uploadedAt', 'supplier']);
  const advIds = new Set(advances.map(a => str(a.id)));
  const approvedBudget = budgeted.reduce((s, [, m]) => s + m.budget, 0);
  const spent = purse.reduce((s, [, m]) => s + m.spent, 0);
  const plannedBudget = events.reduce((s, e) => s + num(e.budget), 0);
  const reviewDue = events.filter(e => is(e.status, /post-event|review|evaluation/i));

  const advWaiting = advances.filter(a => is(a.status, /^(requested|verified|pending|submitted)$/i));
  const billsWaiting = bills.filter(b => is(b.status, /^(pending|submitted|uploaded)$/i) && (!str(b.advanceId) || advIds.has(str(b.advanceId))));
  const requests = read('event_requests', ['id', 'title', 'status', 'requester', 'requestedBy', 'createdBy', 'createdDate', 'softDeleted']).filter(live).filter(r => is(r.status, /^(submitted|under review)$/i));
  const buys = unpack(read('event_records', ['id', 'kind', 'data'])).filter(r => is(r.kind, /^(purchase|budget-request)$/) && r.status === 'Waiting approval' && (!str(r.eventId) || byId.has(str(r.eventId))));
  const guests = unpack(read('event_attendees', ['id', 'eventId', 'registrationStatus', 'attendanceStatus', 'checkInTime', 'data']));
  const seats = read('events', ['id', 'maxCapacity', 'expectedCapacity']);
  const placesOf = (id: unknown) => { const row = seats.find(e => e.id === id); return num(row?.maxCapacity) || num(row?.expectedCapacity); };
  const permits = unpack(read('event_permits', ['id', 'permitNo', 'eventId', 'eventTitle', 'permitType', 'issuingAuthority', 'approvalStatus', 'expiryDate', 'data'])).filter(p => byId.has(str(p.eventId)) && !is(p.approvalStatus, /cancel/i))
    .map(p => ({ id: str(p.id), type: str(p.permitType) || 'Permit', event: str(byId.get(str(p.eventId))?.title), start: day(byId.get(str(p.eventId))?.startDate), end: day(byId.get(str(p.eventId))?.endDate || byId.get(str(p.eventId))?.startDate), ok: is(p.approvalStatus, /approved|granted|issued/i), status: str(p.approvalStatus) || 'Waiting' }))
    .filter(p => !isDate(p.end) || p.end >= today).sort((a, b) => Number(a.ok) - Number(b.ok) || a.start.localeCompare(b.start));

  const decisions: DeptDecision[] = [
    ...waiting.map(e => ({ key: 'ev' + e.id, title: L(`Event approval · ${str(e.title)}`, `اعتماد فعالية · ${str(e.title)}`), meta: [str(e.approvalStage || e.approvalStatus), day(e.startDate)].filter(Boolean).join(' · '), date: day(e.startDate), late: day(e.startDate) < today, go: '/events/approvals', action: APPROVE, tone: 'amb' as const })),
    ...advWaiting.map(a => ({ key: 'adv' + a.id, title: L(`Cash advance · AED ${money(aed(a.amount))}`, `سلفة نقدية · ${money(aed(a.amount))} درهم`), meta: [str(byId.get(str(a.eventId))?.title), str(a.requester)].filter(Boolean).join(' · '), date: day(a.date), late: false, go: '/finance/event-finance', action: REVIEW, tone: 'amb' as const })),
    ...billsWaiting.map(b => ({ key: 'bill' + b.id, title: L(`Bill to verify · AED ${money(aed(b.amount))}`, `فاتورة للتحقق · ${money(aed(b.amount))} درهم`), meta: [str(b.supplier), str(b.description)].filter(Boolean).join(' · ').slice(0, 70), date: day(b.uploadedAt), late: false, go: '/finance/event-finance', action: REVIEW, tone: 'gry' as const })),
  ];

  const budgetRows = budgeted.slice().sort((a, b) => b[1].budget - a[1].budget).slice(0, 5).map(([id, m]) => ({
    label: L(str(byId.get(id)?.title) || id, str(byId.get(id)?.title) || id), value: m.budget, display: money(m.budget),
    note: L(`${pctLabel(m.spent, m.budget)} spent`, `${pctLabel(m.spent, m.budget)} مصروف`), tone: m.spent > m.budget ? 'red' as const : undefined,
  }));

  const alertEn: string[] = [], alertAr: string[] = [];
  if (lateMiles.length) { alertEn.push(`${lateMiles.length} ${lateMiles.length === 1 ? 'milestone' : 'milestones'} overdue`); alertAr.push(`${lateMiles.length} مرحلة متأخرة`); }
  const lateAdv = advances.filter(a => !is(a.status, /settled|closed|rejected/i) && isDate(day(a.settlementDue)) && day(a.settlementDue) < today);
  if (lateAdv.length) { alertEn.push(`${lateAdv.length} cash ${lateAdv.length === 1 ? 'advance' : 'advances'} past settlement date`); alertAr.push(`${lateAdv.length} سلفة تجاوزت موعد التسوية`); }

  const next = upcomingEv[0];
  return {
    dept: 'events', today, fiscalYear: ctx.fiscalYear,
    title: DEPT_NAMES.events.title,
    subtitle: L('Events, milestones, approvals and event finance', 'الفعاليات والمراحل والاعتمادات ومالية الفعاليات'),
    kpis: enrich(ctx, [
      { key: 'upcoming', label: L('Upcoming events', 'فعاليات قادمة'), value: upcomingEv.length, meta: next ? L(`Next: ${str(next.title)} · ${day(next.startDate)}`, `التالية: ${str(next.title)} · ${day(next.startDate)}`) : L('None scheduled', 'لا فعاليات مجدولة'), color: '#005172' },
      { key: 'month', label: L('Events this month', 'فعاليات هذا الشهر'), value: thisMonth.length, meta: L(`${events.length} active events in total`, `${events.length} فعالية نشطة إجمالًا`), color: '#4B471A' },
      { key: 'approvals', label: L('Approvals waiting', 'اعتمادات بالانتظار'), value: waiting.length + requests.length + buys.length + advWaiting.length + billsWaiting.length, meta: L('Events, requests, purchases and advances', 'فعاليات وطلبات ومشتريات وسلف'), color: '#9A6B0F' },
      { key: 'budget', label: L('Approved event budget', 'ميزانية الفعاليات المعتمدة'), value: approvedBudget ? money(approvedBudget) : (plannedBudget ? money(plannedBudget) : 0), unit: 'AED', meta: approvedBudget ? L(`${budgeted.length} finance ${budgeted.length === 1 ? 'allocation' : 'allocations'}`, `${budgeted.length} تخصيصات مالية`) : L('Planned on event records', 'المخطط في سجلات الفعاليات'), color: '#005172' },
      { key: 'spent', label: L('Spent', 'المصروف'), value: money(spent), unit: 'AED', meta: L(`${pctLabel(spent, approvedBudget)} of approved budget`, `${pctLabel(spent, approvedBudget)} من المعتمد`), color: '#A85622' },
      { key: 'miles', label: L('Milestones due', 'مراحل مستحقة'), value: dueSoon.length + lateMiles.length, meta: L(`${lateMiles.length} overdue · next 14 days`, `${lateMiles.length} متأخرة · 14 يومًا`), color: '#8E2A22', tone: lateMiles.length ? 'red' : undefined },
      { key: 'review', label: L('Post-event reviews', 'مراجعات ما بعد الفعالية'), value: reviewDue.length, meta: L('Waiting for the evaluation report', 'بانتظار تقرير التقييم'), color: '#5A5750' },
    ], {
      upcoming: { go: '/events/all' },
      month: { go: '/events/all?view=calendar', label: L('Events', 'الفعاليات'), flow: { rows: events, date: e => day(e.startDate) } },
      approvals: { go: '/events/approvals' },
      budget: { go: '/events/workspace', raw: approvedBudget || plannedBudget || 0 },
      spent: { go: '/events/workspace', raw: spent, of: { part: spent, whole: approvedBudget, limit: true } },
      miles: { go: '/events/workspace' },
      review: { go: '/events/reports' },
    }),
    alert: alertEn.length ? L(alertEn.join(' · '), alertAr.join(' · ')) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'list', key: 'next', title: L('Next events', 'الفعاليات القادمة'), sub: L('Date · venue · status', 'التاريخ · المكان · الحالة'), empty: L('No upcoming events are scheduled.', 'لا فعاليات قادمة مجدولة.'), go: '/events/all',
        items: (upcomingEv.length ? upcomingEv : events.slice().sort((a, b) => day(b.startDate).localeCompare(day(a.startDate)))).slice(0, 5).map(e => ({ key: str(e.id), title: str(e.title), meta: [day(e.startDate), str(e.venue)].filter(Boolean).join(' · '), pill: L(str(e.status) || '—', str(e.status) || '—'), tone: is(e.status, /planning|approved/i) ? 'blu' as const : 'gry' as const })) },
      { kind: 'bars', key: 'budget', title: L('Budget by event', 'الميزانية حسب الفعالية'), sub: L('Approved AED · share spent', 'المعتمد بالدرهم · نسبة الصرف'), empty: L('No event budgets approved yet.', 'لم تُعتمد ميزانيات فعاليات بعد.'), go: '/finance/event-finance', rows: budgetRows },
      { kind: 'list', key: 'miles', title: L('Milestones due', 'المراحل المستحقة'), sub: L('Open milestones, earliest first', 'المراحل المفتوحة، الأقرب أولًا'), empty: L('No open milestones.', 'لا مراحل مفتوحة.'), go: '/events/workspace',
        items: miles.filter(m => isDate(day(m.dueDate))).sort((a, b) => day(a.dueDate).localeCompare(day(b.dueDate))).slice(0, 5).map(m => ({ key: str(m.id), title: str(m.title), meta: [str(byId.get(str(m.eventId))?.title), str(m.owner)].filter(Boolean).join(' · '), pill: L(day(m.dueDate), day(m.dueDate)), tone: day(m.dueDate) < today ? 'red' as const : 'amb' as const, go: openAt('/events/all', m.eventId) })) },
      { kind: 'cols', key: 'per-month', title: L('Events by month', 'الفعاليات حسب الشهر'), sub: L('By start date, last 6 months', 'حسب تاريخ البدء، آخر 6 أشهر'), empty: L('No events in the last 6 months.', 'لا فعاليات في آخر 6 أشهر.'), legend: [L('Events', 'فعاليات')],
        cols: monthly(events, ctx, r => day(r.startDate)) },
      { kind: 'table', key: 'advances', title: L('Cash advances', 'السلف النقدية'), sub: L('Event advances and what was returned', 'سلف الفعاليات والمبالغ المعادة'), empty: L('No cash advances recorded.', 'لا سلف مسجلة.'), go: '/finance/event-finance',
        head: [L('Event', 'الفعالية'), L('Amount AED', 'المبلغ بالدرهم'), L('Returned AED', 'المُعاد بالدرهم'), L('Status', 'الحالة'), L('Requested by', 'مقدم الطلب')],
        rows: advances.slice(0, 6).map((a: Row) => [str(byId.get(str(a.eventId))?.title) || str(a.eventId), money(aed(a.amount)), money(aed(a.returned)), str(a.status), str(a.requester) || '—']) },
      { kind: 'bars', key: 'registrations', max: 100, title: L('Registrations', 'التسجيلات'), sub: L('Coming events · people registered', 'الفعاليات القادمة · عدد المسجلين'), empty: L('Nobody is registered for a coming event yet.', 'لا مسجلين في فعالية قادمة بعد.'), go: '/events/registrations',
        rows: upcomingEv.map(e => { const taken = placesTaken(guests.filter(g => g.eventId === e.id)); const room = placesOf(e.id); return { taken, room, e }; }).filter(x => x.taken > 0).slice(0, 6)
          .map(({ taken, room, e }) => ({ label: L(str(e.title), str(e.title)), value: room ? Math.min(100, (taken / room) * 100) : 0, display: String(taken), note: room ? L(`of ${room}`, `من ${room}`) : L('No limit set', 'بلا حد') })) },
      { kind: 'list', key: 'permits', title: L('Event permits', 'تصاريح الفعاليات'), sub: L('Coming events, missing approvals first', 'الفعاليات القادمة، غير المعتمد أولًا'), empty: L('No permits recorded for coming events.', 'لا تصاريح مسجلة لفعاليات قادمة.'), go: '/events/safety',
        items: permits.slice(0, 5).map(p => { const soon = isDate(p.start) && daysBetween(today, p.start) <= 14; return { key: p.id, title: `${p.type} · ${p.event}`, meta: p.start, pill: p.ok ? L('Approved', 'معتمد') : L(p.status, PERMIT_AR[p.status] || p.status), tone: p.ok ? 'grn' as const : soon || is(p.status, /reject/i) ? 'red' as const : 'amb' as const }; }) },
    ],
    deadlines: upcoming([
      ...miles.map(m => ({ date: day(m.dueDate), title: str(m.title), source: L(`Milestone · ${str(byId.get(str(m.eventId))?.title)}`, `مرحلة · ${str(byId.get(str(m.eventId))?.title)}`), go: openAt('/events/all', m.eventId), due: true })),
      ...upcomingEv.map(e => ({ date: day(e.startDate), title: str(e.title), source: L('Event starts', 'بدء الفعالية'), go: openAt('/events/all', e.id) })),
      ...advances.filter(a => !is(a.status, /settled|closed|rejected/i)).map(a => ({ date: day(a.settlementDue), title: str(byId.get(str(a.eventId))?.title), source: L('Advance settlement due', 'موعد تسوية السلفة'), go: `/finance/event-finance?event=${encodeURIComponent(str(a.eventId))}`, due: is(a.status, /^(issued|paid|released)$/i) })),
    ], today),
    note: null,
  };
}
