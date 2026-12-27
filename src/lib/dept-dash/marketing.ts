import { DEPT_NAMES } from './names';
import { campaignStage, leadStage } from '@/lib/marketing-rules';
import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  openAt, str, num, live, day, is, isDate, daysBetween, money, pctLabel, countBy, bars, upcoming, ageDays, sortDecisions, REVIEW, APPROVE, unpack,
} from './core';
import { enrich, monthly } from './period';

const LEAD_AR: Record<string, string> = { New: 'جديد', Contacted: 'تم التواصل', 'Quote sent': 'أُرسل العرض', Won: 'مكسوب' };

export function buildMarketing(read: Reader, ctx: DeptCtx): DeptData {
  const { today } = ctx;
  const camps = read('campaigns', ['id', 'name', 'status', 'budget', 'plannedBudget', 'approvedBudget', 'spent', 'startDate', 'endDate', 'channel', 'owner', 'archived', 'updatedAt'])
    .filter(live).filter(c => !is(c.status, /cancel|rejected|archived/i));
  const active = camps.filter(c => campaignStage(c, today) === 'Live' || is(c.status, /^(running|live|in progress)$/i));
  const pending = camps.filter(c => is(c.status, /pending|submitted|review/i));
  const budgetOf = (c: Record<string, unknown>) => num(c.approvedBudget) || num(c.budget) || num(c.plannedBudget);
  // A campaign belongs to the year it starts in, as its budget line does. One without dates has not run, so it is this year's plan.
  const yearly = camps.filter(c => !isDate(day(c.startDate) || day(c.endDate)) || (day(c.startDate) || day(c.endDate)).startsWith(str(ctx.fiscalYear)));
  const budget = yearly.reduce((s, c) => s + budgetOf(c), 0);
  const spent = yearly.reduce((s, c) => s + num(c.spent), 0);
  const ending = camps.filter(c => !is(c.status, /completed|closed/i) && isDate(day(c.endDate)) && day(c.endDate) >= today && daysBetween(today, day(c.endDate)) <= 14);
  const reqs = read('marketing_requests', ['id', 'title', 'type', 'requester', 'dept', 'status', 'priority', 'requiredDate', 'createdAt', 'assignedTo']);
  const openReq = reqs.filter(r => !is(r.status, /^(done|completed?|delivered|closed|cancel+ed|rejected)$/i));
  const reqWaiting = reqs.filter(r => is(r.status, /^(new|submitted|pending)$/i));
  const posts = read('social_posts', ['id', 'title', 'platform', 'status', 'scheduledDate', 'postedDate', 'campaignName']);
  // The other registers the Marketing Manager signs, as the approval inbox lists them.
  const waits = (table: string, status: RegExp) => read(table, ['id', 'status', 'archived', 'isDeleted']).filter(live).filter(r => !num(r.isDeleted) && is(r.status, status)).length;
  const others = posts.filter(p => is(p.status, /^pending approval$/i)).length + waits('marketing_media', /^waiting approval$/i) + waits('marketing_expenses', /^submitted$/i) + waits('marketing_vendors', /^under review$/i)
    + unpack(read('marketing_records', ['id', 'kind', 'data']).filter(r => r.kind === 'audience' || r.kind === 'transfer')).filter(r => is(r.status, /^pending approval$/i)).length;
  const scheduled = posts.filter(p => is(p.status, /scheduled|approved/i) && day(p.scheduledDate) >= today);
  const appr = read('marketing_approvals', ['id', 'refType', 'refTitle', 'requester', 'amount', 'stage', 'decision', 'actor', 'date']).sort((a, b) => day(b.date).localeCompare(day(a.date)));

  const leads = unpack(read('crm_leads', ['id', 'leadNo', 'firstName', 'lastName', 'company', 'status', 'estimatedValue', 'createdAt', 'data']));
  const leadsOpen = leads.filter(l => !['Won', 'Lost'].includes(leadStage(l)));
  const leadBars = ['New', 'Contacted', 'Quote sent', 'Won'].map(name => ({ name, rows: leads.filter(l => leadStage(l) === name && (name !== 'Won' || day(l.wonAt || l.updatedAt || l.createdAt).startsWith(str(ctx.fiscalYear)))) })).filter(x => x.rows.length);

  const decisions: DeptDecision[] = [
    ...pending.map(c => ({ key: 'cp' + c.id, title: L(`Campaign approval · ${str(c.name)}`, `اعتماد حملة · ${str(c.name)}`), meta: [budgetOf(c) ? `AED ${money(budgetOf(c))}` : '', str(c.owner), day(c.startDate)].filter(Boolean).join(' · '), date: day(c.updatedAt || c.startDate), late: isDate(day(c.startDate)) && day(c.startDate) < today, go: 'marketing-approvals', action: APPROVE, tone: 'amb' as const })),
    ...reqWaiting.map(r => ({ key: 'mr' + r.id, title: L(`${str(r.type) || 'Content'} request · ${str(r.title)}`, `طلب ${str(r.type) || 'محتوى'} · ${str(r.title)}`), meta: [str(r.requester), str(r.dept), `${ageDays(str(r.createdAt), today)} d`].filter(Boolean).join(' · '), date: day(r.createdAt), late: isDate(day(r.requiredDate)) && day(r.requiredDate) < today, go: openAt('/marketing/requests', r.id), action: REVIEW, tone: 'gry' as const })),
  ];
  const alertEn: string[] = [], alertAr: string[] = [];
  const lateCamp = pending.filter(c => isDate(day(c.startDate)) && day(c.startDate) < today);
  if (lateCamp.length) { alertEn.push(`${lateCamp.length} ${lateCamp.length === 1 ? 'campaign has' : 'campaigns have'} passed the start date without approval`); alertAr.push(`${lateCamp.length} حملة تجاوزت تاريخ البدء دون اعتماد`); }
  const lateReq = openReq.filter(r => isDate(day(r.requiredDate)) && day(r.requiredDate) < today);
  if (lateReq.length) { alertEn.push(`${lateReq.length} content ${lateReq.length === 1 ? 'request is' : 'requests are'} past the required date`); alertAr.push(`${lateReq.length} طلب محتوى تجاوز الموعد`); }

  return {
    dept: 'marketing', today, fiscalYear: ctx.fiscalYear,
    title: DEPT_NAMES.marketing.title,
    subtitle: L('Campaigns, content requests, social posts and approvals', 'الحملات وطلبات المحتوى والمنشورات والاعتمادات'),
    kpis: enrich(ctx, [
      { key: 'active', label: L('Active campaigns', 'حملات نشطة'), value: active.length, meta: L(`${camps.length} campaigns on record`, `${camps.length} حملة مسجلة`), color: '#005172' },
      { key: 'budget', label: L('Campaign budget', 'ميزانية الحملات'), value: money(budget), unit: 'AED', meta: L(`Approved or planned, ${ctx.fiscalYear}`, `المعتمد أو المخطط، ${ctx.fiscalYear}`), color: '#4B471A' },
      { key: 'spent', label: L('Campaign spend', 'صرف الحملات'), value: money(spent), unit: 'AED', meta: L(`${pctLabel(spent, budget)} of budget`, `${pctLabel(spent, budget)} من الميزانية`), color: '#A85622' },
      { key: 'approvals', label: L('Approvals waiting', 'اعتمادات بالانتظار'), value: pending.length + reqWaiting.length + others, meta: L('Campaigns, requests, content and spending', 'حملات وطلبات ومحتوى ومصروفات'), color: '#9A6B0F' },
      { key: 'requests', label: L('Content requests', 'طلبات المحتوى'), value: openReq.length, meta: L('Open design and content work', 'أعمال تصميم ومحتوى مفتوحة'), color: '#5A5750' },
      { key: 'posts', label: L('Posts scheduled', 'منشورات مجدولة'), value: scheduled.length, meta: L('From today onward', 'من اليوم فصاعدًا'), color: '#2F6B3A' },
      { key: 'ending', label: L('Ending in 14 days', 'تنتهي خلال 14 يومًا'), value: ending.length, meta: L('Campaigns reaching the end date', 'حملات تقترب من نهايتها'), color: '#8E2A22' },
    ], {
      active: { go: 'marketing-campaigns' },
      budget: { go: 'marketing-campaigns', raw: budget, yearly: true },
      spent: { go: 'marketing-expenses', raw: spent, yearly: true, of: { part: spent, whole: budget, limit: true } },
      approvals: { go: 'marketing-approvals' },
      requests: { go: 'marketing-requests' },
      posts: { go: 'marketing-social' },
      ending: { go: 'marketing-campaigns' },
    }),
    alert: alertEn.length ? L(alertEn.join(' · '), alertAr.join(' · ')) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'list', key: 'campaigns', title: L('Campaigns', 'الحملات'), sub: L('Dates · status', 'التواريخ · الحالة'), empty: L('No campaigns recorded.', 'لا حملات مسجلة.'), go: 'marketing-campaigns',
        items: camps.slice().sort((a, b) => day(b.startDate).localeCompare(day(a.startDate))).slice(0, 5).map(c => ({ key: str(c.id), title: str(c.name), meta: [`${day(c.startDate)} → ${day(c.endDate)}`, str(c.channel)].filter(Boolean).join(' · '), pill: L(str(c.status), str(c.status)), tone: is(c.status, /pending/i) ? 'amb' as const : is(c.status, /active|approved/i) ? 'grn' as const : 'gry' as const })) },
      { kind: 'bars', key: 'budget', title: L('Budget by campaign', 'الميزانية حسب الحملة'), sub: L('AED · share spent', 'بالدرهم · نسبة الصرف'), empty: L('No campaign budgets recorded.', 'لا ميزانيات حملات مسجلة.'), go: 'marketing-expenses',
        rows: camps.filter(c => budgetOf(c) > 0).sort((a, b) => budgetOf(b) - budgetOf(a)).slice(0, 5).map(c => ({ label: L(str(c.name), str(c.name)), value: budgetOf(c), display: money(budgetOf(c)), note: L(`${pctLabel(num(c.spent), budgetOf(c))} spent`, `${pctLabel(num(c.spent), budgetOf(c))} مصروف`) })) },
      { kind: 'bars', key: 'pipeline', title: L('Content pipeline', 'مسار المحتوى'), sub: L('Requests by status', 'الطلبات حسب الحالة'), empty: L('No content requests yet.', 'لا طلبات محتوى بعد.'), go: 'marketing-requests', rows: bars(countBy(reqs, r => str(r.status))) },
      { kind: 'cols', key: 'posts', title: L('Social posts by month', 'المنشورات حسب الشهر'), sub: L('Posted, last 6 months', 'المنشورة، آخر 6 أشهر'), empty: L('No social posts recorded.', 'لا منشورات مسجلة.'), legend: [L('Posts', 'منشورات')], go: 'marketing-social',
        cols: monthly(posts, ctx, r => day(r.postedDate || r.scheduledDate)) },
      { kind: 'table', key: 'approvals', title: L('Approval history', 'سجل الاعتمادات'), sub: L('Latest marketing decisions', 'أحدث قرارات التسويق'), empty: L('No marketing approvals recorded.', 'لا اعتمادات تسويق مسجلة.'), go: 'marketing-approvals',
        head: [L('Date', 'التاريخ'), L('Item', 'العنصر'), L('Stage', 'المرحلة'), L('Decision', 'القرار'), L('AED', 'درهم')],
        rows: appr.slice(0, 6).map(a => [day(a.date), str(a.refTitle || a.refType), str(a.stage), str(a.decision), money(num(a.amount))]) },
      { kind: 'bars', key: 'leads', title: L('Leads', 'العملاء المحتملون'), sub: L(`${leadsOpen.length} open · won this year`, `${leadsOpen.length} مفتوحة · المكسوبة هذه السنة`), empty: L('No leads recorded yet.', 'لا عملاء محتملين مسجلين بعد.'), go: '/marketing/leads',
        rows: leadBars.map(x => { const worth = x.rows.reduce((sum, l) => sum + num(l.estimatedValue), 0); return { label: L(x.name, LEAD_AR[x.name]), value: x.rows.length, display: String(x.rows.length), note: worth ? L(`AED ${money(worth)}`, `${money(worth)} درهم`) : undefined }; }) },
      { kind: 'bars', key: 'results', title: L('Leads by campaign', 'العملاء المحتملون حسب الحملة'), sub: L('Which campaign brings people in', 'أي حملة تجذب الناس'), empty: L('No lead is linked to a campaign yet.', 'لا عميل محتمل مرتبط بحملة بعد.'), go: '/marketing/campaigns',
        rows: bars(countBy(leads.filter(l => str(l.campaignId) || str(l.campaign)), l => str(camps.find(c => c.id === (l.campaignId || l.campaign))?.name) || str(l.campaign) || '—')) },
    ],
    deadlines: upcoming([
      ...camps.map(c => ({ date: day(c.startDate), title: str(c.name), source: L('Campaign starts', 'بدء حملة'), go: openAt('/marketing/campaigns', c.id) })),
      ...camps.filter(c => !is(c.status, /completed|closed/i)).map(c => ({ date: day(c.endDate), title: str(c.name), source: L('Campaign ends', 'نهاية حملة'), go: openAt('/marketing/campaigns', c.id) })),
      ...openReq.map(r => ({ date: day(r.requiredDate), title: str(r.title), source: L('Content needed by', 'موعد تسليم محتوى'), go: openAt('/marketing/requests', r.id), due: true })),
      ...scheduled.map(p => ({ date: day(p.scheduledDate), title: str(p.title || p.platform), source: L('Post scheduled', 'منشور مجدول'), go: openAt('/marketing/social', p.id) })),
    ], today),
    note: null,
  };
}
