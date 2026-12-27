import { DEPT_NAMES } from './names';
import { PAUSED_STATUSES, stampMs } from '@/lib/it-service-desk';
import { markText } from '@/lib/it-plan-rules';
import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  openAt, str, live, day, is, isDate, daysBetween, pctLabel, countBy, bars, lastMonths, upcoming, ageDays, sortDecisions, REVIEW, APPROVE,
} from './core';
import { enrich, periodFor, within } from './period';

const CLOSED_T = /^(resolved|closed|cancel+ed|done|completed?)$/i;
const PRI_AR: Record<string, string> = { Critical: 'حرجة', High: 'عالية', Medium: 'متوسطة', Low: 'منخفضة' };

export function buildIt(read: Reader, ctx: DeptCtx): DeptData {
  const { today } = ctx;
  const ym = today.slice(0, 7);
  const tickets = read('tickets', ['id', 'title', 'category', 'priority', 'status', 'requester', 'assignee', 'createdDate', 'createdDateFallback', 'resolvedDate', 'closedDate', 'resolutionDue', 'dueDate', 'slaStatus']);
  const opened = (t: Record<string, unknown>) => day(t.createdDate || t.createdDateFallback);
  const open = tickets.filter(t => !CLOSED_T.test(str(t.status)));
  // As on the Tickets page: late from the minute it was due, and the clock stops while a ticket waits for somebody else.
  const now = Date.parse(ctx.now || `${today}T00:00:00+04:00`);
  const dueAt = (t: Record<string, unknown>) => stampMs(str(t.resolutionDue || t.dueDate));
  const dueOf = (t: Record<string, unknown>) => { const at = dueAt(t); return Number.isNaN(at) ? '' : new Date(at + 4 * 36e5).toISOString().slice(0, 10); };
  const breached = open.filter(t => !PAUSED_STATUSES.includes(str(t.status)) && (dueOf(t) ? dueAt(t) < now : is(t.slaStatus, /breach/i)));
  const dueToday = open.filter(t => dueOf(t) === today);
  const solved = tickets.filter(t => !is(t.status, /^cancel+ed$/i));
  const resolvedMonth = solved.filter(t => day(t.resolvedDate || t.closedDate).startsWith(ym));
  const access = read('it_access_requests', ['id', 'requestNo', 'userName', 'system', 'requestedRole', 'provisioningStatus', 'approvedBy', 'createdDate', 'effectiveDate']);
  const accessWaiting = access.filter(a => !str(a.approvedBy) && !is(a.provisioningStatus, /done|completed?|provisioned|rejected|revoked/i));
  const requests = read('it_requests', ['id', 'requestNo', 'requester', 'dept', 'type', 'requiredItem', 'status', 'dueDate', 'requiredDate', 'createdDate']).filter(q => is(q.status, /^(submitted|under review|pending approval|approved|assigned|in progress)$/i));
  const requestsWaiting = requests.filter(q => is(q.status, /^(submitted|under review|pending approval)$/i));
  const changes = read('it_change_requests', ['id', 'changeNo', 'title', 'owner', 'status', 'plannedStart', 'createdDate']).filter(c => is(c.status, /^(submitted|risk review|pending approval)$/i));
  // Incidents are restricted, so only managers see how many are open, and nobody sees details here.
  const incidents = ctx.centre || is(ctx.user.role, /manager|admin/i) ? read('it_security_incidents', ['id', 'status']).filter(i => !is(i.status, /^(closed|resolved|cancel+ed)$/i)).length : 0;
  const itAssets = read('assets', ['id', 'name', 'cat', 'status', 'assignedTo', 'custodian', 'location', 'disposalDate', 'warrantyEnd']).filter(live)
    .filter(a => /it equipment|computer|laptop|network|it /i.test(str(a.cat)) && !/dispos|retir/i.test(str(a.status)) && !str(a.disposalDate));
  const assigned = itAssets.filter(a => str(a.assignedTo).trim() || str(a.custodian).trim()).length;
  const licences = read('it_licences', ['id', 'name', 'vendor', 'renewalDate', 'qtyPurchased', 'qtyAllocated']);
  const certs = read('it_certificates', ['id', 'name', 'owner', 'expiryDate', 'renewalStatus']);
  const expired = [
    ...licences.map(l => ({ key: 'lic' + l.id, id: l.id, name: str(l.name), date: day(l.renewalDate), kind: L('Licence expired', 'ترخيص منتهٍ'), who: str(l.vendor) })),
    ...certs.filter(c => !is(c.renewalStatus, /^renewed$/i)).map(c => ({ key: 'crt' + c.id, id: c.id, name: str(c.name), date: day(c.expiryDate), kind: L('Certificate expired', 'شهادة منتهية'), who: str(c.owner) })),
  ].filter(x => isDate(x.date) && x.date < today);
  const plan = ctx.itPlan;
  const monthName = plan ? lastMonths(`${plan.month}-01`, 1)[0].label : L('', '');
  const linkErrors = [plan?.links.zabbix?.error ? L('Zabbix', 'Zabbix') : null, plan?.links.backup?.error ? L('Backup emails', 'رسائل النسخ الاحتياطي') : null].filter(x => x !== null);
  const failedBackups = (plan?.backups || []).filter(b => !b.ok);

  const decisions: DeptDecision[] = [
    ...expired.map(x => ({ key: x.key, title: L(`${x.kind.en} · ${x.name}`, `${x.kind.ar} · ${x.name}`), meta: [x.date, x.who].filter(Boolean).join(' · '), date: x.date, late: true, go: openAt('/it/assets', x.id), action: REVIEW, tone: 'red' as const })),
    ...requestsWaiting.map(q => { const due = day(q.dueDate || q.requiredDate); const late = isDate(due) && due < today; return { key: 'rq' + q.id, title: L(`IT request · ${str(q.requiredItem) || str(q.type)}`, `طلب تقنية · ${str(q.requiredItem) || str(q.type)}`), meta: [str(q.requestNo), str(q.requester), `${ageDays(str(q.createdDate), today)} d`].filter(Boolean).join(' · '), date: day(q.createdDate), late, go: openAt('/it/requests', q.id), action: REVIEW, tone: late ? 'red' as const : 'amb' as const }; }),
    ...changes.map(c => { const late = isDate(day(c.plannedStart)) && day(c.plannedStart) < today; return { key: 'ch' + c.id, title: L(`Change · ${str(c.title)}`, `تغيير · ${str(c.title)}`), meta: [str(c.changeNo), str(c.owner)].filter(Boolean).join(' · '), date: day(c.createdDate), late, go: openAt('/it/changes', c.id), action: REVIEW, tone: late ? 'red' as const : 'amb' as const }; }),
    ...accessWaiting.map(a => ({ key: 'acc' + a.id, title: L(`Access request · ${str(a.system)}`, `طلب صلاحية · ${str(a.system)}`), meta: [str(a.userName), str(a.requestedRole), `${ageDays(str(a.createdDate), today)} d`].filter(Boolean).join(' · '), date: day(a.createdDate), late: ageDays(str(a.createdDate), today) > 2, go: openAt('/it/security', a.id), action: APPROVE, tone: 'amb' as const })),
    ...open.filter(t => !str(t.assignee)).map(t => ({ key: 'tk' + t.id, title: L(`Ticket not assigned · ${str(t.title).slice(0, 50)}`, `تذكرة غير مُسندة · ${str(t.title).slice(0, 50)}`), meta: [str(t.priority), str(t.requester)].filter(Boolean).join(' · '), date: opened(t), late: breached.includes(t), go: openAt('/it/tickets', t.id), action: REVIEW, tone: (breached.includes(t) ? 'red' : 'gry') as 'red' | 'gry' })),
  ];
  const months = periodFor(ctx).spans;
  const alertEn: string[] = [], alertAr: string[] = [];
  if (breached.length) { alertEn.push(`${breached.length} ${breached.length === 1 ? 'ticket is' : 'tickets are'} past the SLA`); alertAr.push(`${breached.length} تذكرة تجاوزت مستوى الخدمة`); }

  const say = (n: number, en: string, ar: string) => { if (n) { alertEn.push(`${n} ${en}`); alertAr.push(`${n} ${ar}`); } };
  say(plan?.down.length || 0, plan?.down.length === 1 ? 'system is down' : 'systems are down', 'أنظمة متوقفة الآن');
  say(failedBackups.length, failedBackups.length === 1 ? 'backup failed' : 'backups failed', 'نسخ احتياطية فشلت');
  say(expired.length, expired.length === 1 ? 'licence or certificate has expired' : 'licences or certificates have expired', 'تراخيص أو شهادات منتهية');
  say(incidents, incidents === 1 ? 'security incident is open' : 'security incidents are open', 'حوادث أمنية مفتوحة');
  for (const name of linkErrors) { alertEn.push(`${name.en} could not be read`); alertAr.push(`تعذّرت قراءة ${name.ar}`); }

  const scored = (plan?.history || []).filter(h => h.score !== null).map(h => ({ label: lastMonths(`${h.month}-01`, 1)[0].label, value: Number(markText(h.score)) }));
  const planTrend = plan?.score != null && scored.length > 1 ? (() => { const before = scored[scored.length - 2]; const diff = Math.round((scored[scored.length - 1].value - before.value) * 100) / 100; return { trend: scored, delta: { dir: diff > 0 ? 'up' as const : diff < 0 ? 'down' as const : 'same' as const, text: String(Math.abs(diff)), good: diff ? diff > 0 : null, vs: L(`vs ${before.label.en}`, `مقارنة بـ${before.label.ar}`) } }; })() : {};
  return {
    dept: 'it', today, fiscalYear: ctx.fiscalYear,
    title: DEPT_NAMES.it.title,
    subtitle: L('Tickets, requests, systems and the operational plan', 'التذاكر والطلبات والأنظمة والخطة التشغيلية'),
    kpis: enrich(ctx, [
      { key: 'open', label: L('Open tickets', 'تذاكر مفتوحة'), value: open.length, meta: L(`${tickets.length} tickets on record`, `${tickets.length} تذكرة مسجلة`), color: '#005172' },
      { key: 'breach', label: L('Past SLA', 'تجاوزت مستوى الخدمة'), value: breached.length, meta: L('Resolution time passed', 'تجاوز زمن الحل'), color: '#8E2A22', tone: breached.length ? 'red' : undefined },
      { key: 'today', label: L('Due today', 'مستحقة اليوم'), value: dueToday.length, meta: L('Resolution due today', 'موعد الحل اليوم'), color: '#9A6B0F' },
      { key: 'resolved', label: L('Resolved this month', 'حُلّت هذا الشهر'), value: resolvedMonth.length, meta: L('Tickets resolved or closed', 'تذاكر محلولة أو مغلقة'), color: '#2F6B3A' },
      { key: 'requests', label: L('IT requests open', 'طلبات تقنية مفتوحة'), value: requests.length + accessWaiting.length, meta: L(`${requestsWaiting.length + accessWaiting.length} waiting for a decision`, `${requestsWaiting.length + accessWaiting.length} بانتظار القرار`), color: '#A85622' },
      { key: 'assets', label: L('IT equipment', 'المعدات التقنية'), value: itAssets.length, meta: itAssets.length ? L(`${pctLabel(assigned, itAssets.length)} held by a named person`, `${pctLabel(assigned, itAssets.length)} بعهدة موظف`) : L('In the asset register', 'في سجل الأصول'), color: '#4B471A' },
      { key: 'plan', label: L('Plan score /100', 'درجة الخطة من 100'), value: plan && plan.score !== null ? markText(plan.score) : null, meta: plan?.count ? L(`${monthName.en} · ${plan.marks.length} of ${plan.count} measured`, `${monthName.ar} · قيس ${plan.marks.length} من ${plan.count}`) : L(`No plan for ${today.slice(0, 4)} yet`, `لا خطة لسنة ${today.slice(0, 4)} بعد`), color: '#5A5750' },
    ], {
      // A cancelled ticket keeps no closing date, so it is not counted in the past either.
      open: { go: '/it/tickets', better: 'down', level: { rows: tickets.filter(t => !is(t.status, /^cancel+ed$/i)), from: opened, open: t => !CLOSED_T.test(str(t.status)), to: t => day(t.resolvedDate || t.closedDate) } },
      breach: { go: '/it/tickets', better: 'down', of: { part: breached.length, whole: open.length } },
      today: { go: '/it/tickets', dayOnly: true },
      resolved: { go: '/it/tickets', better: 'up', label: L('Tickets resolved', 'تذاكر محلولة'), flow: { rows: solved, date: t => day(t.resolvedDate || t.closedDate) } },
      requests: { go: '/it/requests' },
      assets: { go: '/it/assets', of: { part: assigned, whole: itAssets.length } },
      plan: { go: '/it/reports', dayOnly: true, of: { part: plan?.score ?? 0, whole: plan && plan.score !== null ? 1 : 0 } },
    }).map(k => (k.key === 'plan' ? { ...k, ...planTrend, now: undefined } : k)),
    alert: alertEn.length ? L(alertEn.join(' · '), alertAr.join(' · ')) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'cols', key: 'flow', title: L('Tickets opened and resolved', 'التذاكر المفتوحة والمحلولة'), sub: L('Last 6 months', 'آخر 6 أشهر'), empty: L('No tickets recorded in the last 6 months.', 'لا تذاكر مسجلة في آخر 6 أشهر.'), legend: [L('Resolved', 'محلولة'), L('Opened', 'مفتوحة')], go: 'it-tickets',
        cols: months.map(m => ({ label: m.label, a: solved.filter(t => within(day(t.resolvedDate || t.closedDate), m)).length, b: tickets.filter(t => within(opened(t), m)).length })) },
      { kind: 'bars', key: 'priority', title: L('Open tickets by priority', 'التذاكر المفتوحة حسب الأولوية'), sub: L('Not yet resolved', 'غير محلولة بعد'), empty: L('No open tickets.', 'لا تذاكر مفتوحة.'), rows: bars(countBy(open, t => str(t.priority)), String, k => PRI_AR[k] || k) },
      { kind: 'list', key: 'breach', title: L('Closest to the SLA', 'الأقرب لتجاوز مستوى الخدمة'), sub: L('Open tickets by resolution due time', 'التذاكر المفتوحة حسب موعد الحل'), empty: L('No open tickets with a due time.', 'لا تذاكر مفتوحة بموعد حل.'), go: 'it-tickets',
        items: open.filter(t => isDate(dueOf(t))).sort((a, b) => dueAt(a) - dueAt(b)).slice(0, 5).map(t => ({ key: str(t.id), title: str(t.title), meta: [str(t.priority), str(t.assignee) || '—'].join(' · '), pill: L(dueOf(t), dueOf(t)), tone: breached.includes(t) ? 'red' as const : 'amb' as const })) },
      { kind: 'bars', key: 'equip', title: L('IT equipment by location', 'المعدات التقنية حسب الموقع'), sub: L('From the asset register', 'من سجل الأصول'), empty: L('No IT equipment in the register.', 'لا معدات تقنية في السجل.'), go: 'it-assets', rows: bars(countBy(itAssets.filter(a => str(a.location).trim()), a => str(a.location)), String, undefined, 5) },
      { kind: 'list', key: 'plan', title: L('Operational plan', 'الخطة التشغيلية'), sub: L(`Marks out of 100, lowest first · ${monthName.en}`, `الدرجة من 100، الأقل أولًا · ${monthName.ar}`), go: '/it/reports',
        empty: plan?.count ? L('Nothing is measured for this month yet.', 'لم يُقس شيء لهذا الشهر بعد.') : L(`No plan for ${today.slice(0, 4)} yet. Import it in IT reports.`, `لا خطة لسنة ${today.slice(0, 4)} بعد. استوردها من تقارير التقنية.`),
        items: (plan?.marks || []).slice(0, 5).map((m, i) => ({ key: `plan${i}`, title: L(m.name, m.nameAr), meta: m.ok ? L('On target', 'ضمن الهدف') : L('Below target', 'دون الهدف'), pill: L(markText(m.mark), markText(m.mark)), tone: m.ok ? 'grn' as const : 'red' as const })) },
      { kind: 'list', key: 'watch', title: L('Systems and backups', 'الأنظمة والنسخ الاحتياطي'), sub: L('Stopped now, and the last result of each backup', 'المتوقف الآن وآخر نتيجة لكل نسخة'), go: '/it/reports',
        empty: plan?.links.zabbix ? L('Nothing is stopped, and no backup result is recorded yet.', 'لا شيء متوقف، ولا نتيجة نسخ احتياطي مسجلة بعد.') : L('No results yet. Connect Zabbix and the backup emails in IT Settings.', 'لا نتائج بعد. اربط Zabbix ورسائل النسخ الاحتياطي من إعدادات التقنية.'),
        items: [
          ...(plan?.down || []).map((d, i) => ({ key: `down${i}`, title: d.what || '—', meta: d.from.replace('T', ' '), pill: L('Down now', 'متوقف الآن'), tone: 'red' as const })),
          // A result older than yesterday is not a sign that the backup works today.
          ...(plan?.backups || []).map((b, i) => { const old = daysBetween(b.date, today) > 1; return { key: `bak${i}`, title: b.system || '—', meta: b.date, pill: !b.ok ? L('Failed', 'فشل') : old ? L('No new result', 'لا نتيجة جديدة') : L('Success', 'ناجح'), tone: !b.ok ? 'red' as const : old ? 'amb' as const : 'grn' as const }; }),
        ] },
    ],
    deadlines: upcoming([
      ...requests.map(q => ({ date: day(q.dueDate || q.requiredDate), title: str(q.requiredItem) || str(q.type), source: L('IT request due', 'موعد طلب تقنية'), go: openAt('/it/requests', q.id), due: true })),
      ...open.map(t => ({ date: dueOf(t), title: str(t.title), source: L('Ticket resolution due', 'موعد حل تذكرة'), go: openAt('/it/tickets', t.id), due: true })),
      ...licences.map(l => ({ date: day(l.renewalDate), title: str(l.name), source: L('Licence renewal', 'تجديد ترخيص'), go: openAt('/it/assets', l.id), due: true })),
      ...certs.filter(c => !is(c.renewalStatus, /^renewed$/i)).map(c => ({ date: day(c.expiryDate), title: str(c.name), source: L('Certificate expires', 'انتهاء شهادة'), go: openAt('/it/assets', c.id), due: true })),
    ], today),
    note: tickets.length ? null : L('No IT tickets are recorded yet. Ticket and SLA figures appear here once tickets are logged; IT equipment comes from the asset register.', 'لا تذاكر تقنية مسجلة بعد. تظهر أرقام التذاكر ومستوى الخدمة عند تسجيلها؛ المعدات من سجل الأصول.'),
  };
}
