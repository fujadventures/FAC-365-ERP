import { DEPT_NAMES } from './names';
import {
  L, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  LATE_AFTER, openAt, str, num, live, day, is, isDate, money, pctLabel, share, countBy, bars, upcoming, ageDays, sortDecisions, REVIEW, APPROVE,
} from './core';
import { enrich, monthly } from './period';

const CLOSED_T = /^(done|completed?|closed|cancel+ed)$/i;

export function buildProjects(read: Reader, ctx: DeptCtx): DeptData {
  const { today } = ctx;
  const projects = read('projects', ['id', 'name', 'code', 'projectNumber', 'dept', 'status', 'workflowStage', 'approvalStatus', 'startDate', 'endDate', 'budget', 'approvedBudget', 'spent', 'actualBudget', 'progress', 'currentApprover', 'submittedAt', 'softDeleted'])
    .filter(live).filter(p => !is(p.status, /cancel|rejected|archived/i));
  const active = projects.filter(p => is(p.status, /active|in progress|ongoing|execution|approved/i));
  const byId = new Map(projects.map(p => [str(p.id), p]));
  const tasks = read('project_tasks', ['id', 'projectId', 'name', 'title', 'task', 'status', 'dueDate', 'endDate', 'assignee', 'progress', 'isDeleted']).filter(live).filter(t => byId.has(str(t.projectId)) && !is(t.status, /^cancel+ed$/i));
  const due = (t: Record<string, unknown>) => day(t.dueDate || t.endDate);
  const done = tasks.filter(t => CLOSED_T.test(str(t.status)));
  const openTasks = tasks.filter(t => !CLOSED_T.test(str(t.status)));
  const lateTasks = openTasks.filter(t => isDate(due(t)) && due(t) < today);
  const costs = read('project_costs', ['id', 'projectId', 'description', 'total', 'approvalStatus', 'expenseDate', 'createdAt']).filter(c => byId.has(str(c.projectId)));
  const agreed = costs.filter(c => is(c.approvalStatus, /^(approved|recorded|paid)$/i));
  const spent = agreed.reduce((s, c) => s + num(c.total), 0);
  const budget = projects.reduce((s, p) => s + (num(p.approvedBudget) || num(p.budget)), 0);
  const changes = read('project_change_requests', ['id', 'projectId', 'title', 'type', 'status', 'requestedBy', 'requestedAt']).filter(c => is(c.status, /pending|submitted|review/i));
  const awaiting = projects.filter(p => is(p.workflowStage, /review|submitted|approval|pending/i) || is(p.approvalStatus, /pending|submitted/i));
  const costsWaiting = costs.filter(c => is(c.approvalStatus, /^(submitted|pending)$/i));
  const nm = (p?: Record<string, unknown>) => str(p?.name || p?.code || p?.id);

  const planned = (m: Record<string, unknown>) => day(m.actualDate || m.forecastDate || m.baselineDate);
  const milestones = read('project_milestones', ['id', 'projectId', 'name', 'baselineDate', 'forecastDate', 'actualDate', 'status', 'isDeleted'])
    .filter(live).filter(m => byId.has(str(m.projectId)) && !is(m.status, /^done$/i) && isDate(planned(m))).sort((a, b) => planned(a).localeCompare(planned(b)));
  const lateMiles = milestones.filter(m => planned(m) < today);
  const risks = read('project_risks', ['id', 'projectId', 'type', 'title', 'score', 'owner', 'reviewDate', 'status', 'isDeleted'])
    .filter(live).filter(r => byId.has(str(r.projectId)) && !is(r.status, /^closed$/i) && !is(r.type, /decision/i)).sort((a, b) => num(b.score) - num(a.score));

  const decisions: DeptDecision[] = [
    ...awaiting.map(p => ({ key: 'pj' + p.id, title: L(`Project approval · ${nm(p)}`, `اعتماد مشروع · ${nm(p)}`), meta: [str(p.workflowStage || p.approvalStatus), str(p.currentApprover)].filter(Boolean).join(' · '), date: day(p.submittedAt || p.startDate), late: false, go: 'projects-approvals', action: APPROVE, tone: 'amb' as const })),
    ...changes.map(c => ({ key: 'cr' + c.id, title: L(`Change request · ${str(c.title || c.type)}`, `طلب تغيير · ${str(c.title || c.type)}`), meta: [nm(byId.get(str(c.projectId))), str(c.requestedBy)].filter(Boolean).join(' · '), date: day(c.requestedAt), late: ageDays(str(c.requestedAt), today) > 5, go: 'projects-approvals', action: REVIEW, tone: 'amb' as const })),
    ...costsWaiting.map(c => ({ key: 'pc' + c.id, title: L(`Project cost · AED ${money(num(c.total))}`, `تكلفة مشروع · ${money(num(c.total))} درهم`), meta: [nm(byId.get(str(c.projectId))), str(c.description)].filter(Boolean).join(' · ').slice(0, 70), date: day(c.expenseDate || c.createdAt), late: ageDays(str(c.createdAt || c.expenseDate), today) > LATE_AFTER, go: openAt('/projects/budget', c.id), action: REVIEW, tone: 'gry' as const })),
  ];

  const alertEn: string[] = [], alertAr: string[] = [];
  if (lateTasks.length) { alertEn.push(`${lateTasks.length} project ${lateTasks.length === 1 ? 'task is' : 'tasks are'} overdue`); alertAr.push(`${lateTasks.length} مهمة مشروع متأخرة`); }
  if (lateMiles.length) { alertEn.push(`${lateMiles.length} ${lateMiles.length === 1 ? 'milestone is' : 'milestones are'} late`); alertAr.push(`${lateMiles.length} مرحلة رئيسية متأخرة`); }
  const lateProj = active.filter(p => isDate(day(p.endDate)) && day(p.endDate) < today && num(p.progress) < 100);
  if (lateProj.length) { alertEn.push(`${lateProj.length} ${lateProj.length === 1 ? 'project is' : 'projects are'} past the end date`); alertAr.push(`${lateProj.length} مشروع تجاوز تاريخ الانتهاء`); }

  return {
    dept: 'projects', today, fiscalYear: ctx.fiscalYear,
    title: DEPT_NAMES.projects.title,
    subtitle: L('Projects, tasks, costs and approvals', 'المشاريع والمهام والتكاليف والاعتمادات'),
    kpis: enrich(ctx, [
      { key: 'active', label: L('Active projects', 'مشاريع نشطة'), value: active.length, meta: L(`${projects.length} projects on record`, `${projects.length} مشروعًا مسجلًا`), color: '#005172' },
      { key: 'done', label: L('Tasks done', 'مهام منجزة'), value: tasks.length ? pctLabel(done.length, tasks.length) : null, meta: L(`${done.length} of ${tasks.length} tasks`, `${done.length} من ${tasks.length} مهمة`), color: '#2F6B3A' },
      { key: 'late', label: L('Overdue tasks', 'مهام متأخرة'), value: lateTasks.length, meta: L('Past the due date, not done', 'تجاوزت الموعد ولم تُنجز'), color: '#8E2A22', tone: lateTasks.length ? 'red' : undefined },
      { key: 'open', label: L('Open tasks', 'مهام مفتوحة'), value: openTasks.length, meta: L('Assigned or in progress', 'مُسندة أو قيد التنفيذ'), color: '#4B471A' },
      { key: 'budget', label: L('Project budget', 'ميزانية المشاريع'), value: money(budget), unit: 'AED', meta: L(`${pctLabel(spent, budget)} spent`, `${pctLabel(spent, budget)} مصروف`), color: '#A85622' },
      { key: 'changes', label: L('Change requests', 'طلبات التغيير'), value: changes.length, meta: L('Waiting for a decision', 'بانتظار القرار'), color: '#9A6B0F' },
      { key: 'approvals', label: L('Approvals waiting', 'اعتمادات بالانتظار'), value: awaiting.length + costsWaiting.length, meta: L('Projects and costs', 'مشاريع وتكاليف'), color: '#5A5750' },
    ], {
      active: { go: '/projects/projects' },
      done: { go: '/projects/tasks', better: 'up', raw: tasks.length ? share(done.length, tasks.length) : null, of: { part: done.length, whole: tasks.length } },
      late: { go: '/projects/tasks', better: 'down', of: { part: lateTasks.length, whole: openTasks.length } },
      open: { go: '/projects/tasks' },
      budget: { go: '/projects/budget', raw: budget, of: { part: spent, whole: budget, limit: true } },
      changes: { go: '/projects/changes' },
      approvals: { go: '/projects/approvals' },
    }),
    alert: alertEn.length ? L(alertEn.join(' · '), alertAr.join(' · ')) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'bars', key: 'progress', title: L('Project progress', 'تقدم المشاريع'), sub: L('Percent complete · stage', 'نسبة الإنجاز · المرحلة'), empty: L('No projects recorded.', 'لا مشاريع مسجلة.'), go: 'projects',
        rows: projects.slice(0, 6).map(p => ({ label: L(nm(p), nm(p)), value: num(p.progress), display: `${num(p.progress)}%`, note: L(str(p.status), str(p.status)) })) },
      { kind: 'bars', key: 'status', title: L('Tasks by status', 'المهام حسب الحالة'), sub: L('All project tasks', 'كل مهام المشاريع'), empty: L('No project tasks.', 'لا مهام مشاريع.'), rows: bars(countBy(tasks, t => str(t.status))) },
      { kind: 'list', key: 'next-tasks', title: L('Next tasks due', 'المهام القادمة'), sub: L('Open tasks, earliest due date first', 'المهام المفتوحة، الأقرب أولًا'), empty: L('No open tasks with a due date.', 'لا مهام مفتوحة بموعد.'), go: '/projects/tasks',
        items: openTasks.filter(t => isDate(due(t))).sort((a, b) => due(a).localeCompare(due(b))).slice(0, 5).map(t => ({ key: str(t.id), title: str(t.title || t.name || t.task), meta: [nm(byId.get(str(t.projectId))), str(t.assignee)].filter(Boolean).join(' · '), pill: L(due(t), due(t)), tone: due(t) < today ? 'red' as const : 'amb' as const })) },
      { kind: 'cols', key: 'costs', title: L('Project costs by month', 'تكاليف المشاريع حسب الشهر'), sub: L('Approved cost, AED, last 6 months', 'التكلفة المعتمدة بالدرهم، آخر 6 أشهر'), empty: L('No project costs in the last 6 months.', 'لا تكاليف في آخر 6 أشهر.'), legend: [L('AED', 'درهم')],
        cols: monthly(agreed, ctx, r => day(r.expenseDate || r.createdAt), undefined, r => num(r.total)) },
      { kind: 'list', key: 'milestones', title: L('Milestones', 'المراحل الرئيسية'), sub: L('Not reached yet, earliest first', 'لم تُنجز بعد، الأقرب أولًا'), empty: L('No open milestones.', 'لا مراحل رئيسية مفتوحة.'), go: '/projects/gantt',
        items: milestones.slice(0, 5).map(m => ({ key: str(m.id), title: str(m.name), meta: nm(byId.get(str(m.projectId))), pill: L(planned(m), planned(m)), tone: planned(m) < today ? 'red' as const : 'amb' as const })) },
      { kind: 'list', key: 'risks', title: L('Top risks', 'أعلى المخاطر'), sub: L('Open risks and issues, highest score first', 'المخاطر والمشكلات المفتوحة، الأعلى درجة أولًا'), empty: L('No open risks.', 'لا مخاطر مفتوحة.'), go: '/projects/risks',
        items: risks.slice(0, 5).map(r => ({ key: str(r.id), title: str(r.title), meta: nm(byId.get(str(r.projectId))), pill: L(`Score ${num(r.score)}`, `الدرجة ${num(r.score)}`), tone: num(r.score) >= 15 ? 'red' as const : num(r.score) >= 9 ? 'amb' as const : 'grn' as const })) },
    ],
    deadlines: upcoming([
      ...milestones.map(m => ({ date: planned(m), title: str(m.name), source: L(`Milestone · ${nm(byId.get(str(m.projectId)))}`, `مرحلة · ${nm(byId.get(str(m.projectId)))}`), go: openAt('/projects/gantt', m.id), due: true })),
      ...openTasks.map(t => ({ date: due(t), title: str(t.title || t.name || t.task), source: L(`Task · ${nm(byId.get(str(t.projectId)))}`, `مهمة · ${nm(byId.get(str(t.projectId)))}`), go: openAt('/projects/tasks', t.id), due: true })),
      ...projects.filter(p => num(p.progress) < 100).map(p => ({ date: day(p.endDate), title: nm(p), source: L('Project end date', 'تاريخ انتهاء المشروع'), go: openAt('/projects/projects', p.id), due: active.includes(p) })),
    ], today),
    note: projects.length ? null : L('No projects are recorded yet. Figures appear here as projects are created.', 'لا مشاريع مسجلة بعد. تظهر الأرقام هنا عند إنشاء المشاريع.'),
  };
}
