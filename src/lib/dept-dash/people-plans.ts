import {
  L, type Row, type Reader, type DeptCtx, type DeptData, type DeptDecision,
  openAt, str, num, live, day, is, isDate, daysBetween, money, pctLabel, share, countBy, bars, upcoming, sortDecisions, REVIEW, unpack,
} from './core';
import { enrich, monthly } from './period';
import { GM, goalStage, initiativeStage, type KpiFace, measure, OWNER, RUNNING, STRATEGY, targetText, unitText, updateRows, WAITING } from '@/lib/strategy-rules';

export function buildStrategy(_read: Reader, ctx: DeptCtx): DeptData {
  const { today } = ctx;
  const plan = ctx.plan;
  const live = (status: unknown) => ['Active', 'Achieved', ...RUNNING, 'Completed'].includes(str(status));
  const measured = plan ? measure(plan, today) : null;
  // Drafts and plans still waiting for approval are not counted as strategy.
  const goals = (plan?.goals || []).filter(g => live(g.status)).map(g => { const done = measured!.progress.get(str(g.id)) ?? null; return { ...g, done, stage: goalStage(g, done, today) } as Row; });
  const inits = (plan?.initiatives || []).filter(i => live(i.status)).map(i => ({ ...i, stage: initiativeStage(i, today) }) as Row);
  const kpis = (plan?.kpis || []).filter(k => measured!.faces.has(str(k.id))).map((k): Row & { face: KpiFace } => ({ ...k, face: measured!.faces.get(str(k.id))! }));
  const risk = [...inits, ...goals].filter(i => i.stage === 'At risk');
  const behind = [...inits.filter(i => i.stage !== 'Completed' && isDate(day(i.endDate)) && day(i.endDate) < today), ...goals.filter(g => g.stage === 'Behind')];
  const on = inits.filter(i => ['In progress', 'Completed'].includes(str(i.stage)) && !behind.includes(i));
  const updated = kpis.filter(k => k.face.actual !== null);
  const reached = updated.filter(k => k.face.reached !== null);
  const avg = reached.length ? reached.reduce((sum, k) => sum + Math.min(100, k.face.reached!), 0) / reached.length : null;
  const offTarget = reached.filter(k => k.face.status === 'Off target').sort((a, b) => a.face.reached! - b.face.reached!);
  const goalName = new Map(goals.map(g => [str(g.id), str(g.title)]));
  // Only what this person may decide: nobody signs what they sent.
  const seats = [...(/^strategy/i.test(ctx.user.dept) ? [STRATEGY] : []), ...(ctx.centre ? [GM] : [])];
  const me = (who: unknown) => [ctx.user.username, ctx.user.name].some(name => !!name && name.toLowerCase() === str(who).toLowerCase());
  const waits = (rows: Row[]) => rows.filter(r => r.status === WAITING && seats.includes(str(r.waitingFor)) && ![r.sentBy, ...(Array.isArray(r.signed) ? r.signed : [])].some(me));
  const planName = (id: unknown) => { const found = plan && [...plan.goals, ...plan.initiatives].find(row => row.id === id); return found ? found.title || found.name : id; };
  const ask = (r: Row, key: string, kind: string, ar: string, name: unknown, go: string, since: unknown): DeptDecision => ({ key: key + r.id, title: L(`${kind} · ${str(name)}`, `${ar} · ${str(name)}`), meta: str(r.owner || r.lead || r.by), date: day(since), late: false, go: '/strategy/' + go, action: REVIEW, tone: 'amb' });
  const decisions: DeptDecision[] = plan ? [
    ...waits(plan.goals).map(g => ask(g, 'sg', 'Goal', 'هدف', g.title, 'goals', g.waitingSince)),
    ...waits(plan.initiatives).map(i => ask(i, 'si', 'Initiative', 'مبادرة', i.name, 'initiatives', i.waitingSince)),
    ...waits(plan.targets).map(t => ask(t, 'st', 'KPI target', 'مستهدف مؤشر', plan.kpis.find(k => k.id === t.kpiId)?.name, 'kpis-strategic', t.waitingSince)),
    ...(seats.includes(STRATEGY) ? updateRows(plan, today).filter(u => u.status === 'Submitted' && !me(u.by)).map(u => ask({ id: u.id, by: u.by }, 'su', u.kind, 'تحديث', u.name, 'kpis-enter-readings', u.at)) : []),
    ...waits(plan.changes).map(c => ask(c, 'sc', 'Plan change', 'تغيير خطة', planName(c.refId), str(c.refId).startsWith('INI-') ? 'initiatives' : 'goals', c.waitingSince)),
    ...waits(plan.criteria).map(c => ask({ ...c, id: c.key }, 'se', 'Excellence score', 'تقييم تميز', c.name, 'excellence', c.waitingSince)),
    ...plan.processes.filter(p => p.status === WAITING && (p.waitingFor === OWNER ? me(p.owner) : waits([p]).length > 0)).map(p => ask(p, 'sp', 'Process', 'عملية', p.name, 'processes', p.waitingSince)),
    ...plan.reviews.filter(r => r.minutesWaiting && (me(r.chair) || ctx.centre) && !me(r.minutesBy)).map(r => ask({ id: r.id, by: r.minutesBy }, 'sm', 'Minutes', 'محضر', r.title, 'reviews', r.minutesAt)),
    ...(ctx.centre ? plan.risks.filter(r => r.status === 'Escalated').map(r => ({ ...ask(r, 'sr', 'Escalated risk', 'خطر مُصعّد', r.name, 'risks', r.escalatedAt), late: true, tone: 'red' as const })) : []),
  ] : [];
  return {
    dept: 'strategy', today, fiscalYear: ctx.fiscalYear,
    title: L('Strategy and Performance', 'الاستراتيجية والأداء'),
    subtitle: L('Strategic goals, initiatives and performance indicators', 'الأهداف الاستراتيجية والمبادرات ومؤشرات الأداء'),
    kpis: enrich(ctx, [
      { key: 'goals', label: L('Strategic goals', 'الأهداف الاستراتيجية'), value: goals.filter(g => g.level === 'Strategic').length, meta: L('Approved and in force', 'الأهداف المسجلة'), color: '#005172' },
      { key: 'inits', label: L('Initiatives', 'المبادرات'), value: inits.length, meta: L(`${goals.length} goals`, `${goals.length} أهداف`), color: '#4B471A' },
      { key: 'on', label: L('On track', 'على المسار'), value: on.length, meta: L(`${pctLabel(on.length, inits.length)} of initiatives`, `${pctLabel(on.length, inits.length)} من المبادرات`), color: '#2F6B3A' },
      { key: 'risk', label: L('At risk', 'معرضة للخطر'), value: risk.length, meta: L('Goals and initiatives', 'أهداف ومبادرات'), color: '#9A6B0F' },
      { key: 'behind', label: L('Behind', 'متأخرة'), value: behind.length, meta: L('Goals and initiatives', 'أهداف ومبادرات'), color: '#8E2A22', tone: behind.length ? 'red' : undefined },
      { key: 'updated', label: L('KPIs updated', 'مؤشرات محدّثة'), value: updated.length, meta: L(`of ${kpis.length} indicators`, `من ${kpis.length} مؤشرًا`), color: '#5A5750' },
      { key: 'perf', label: L('Average achievement', 'متوسط الإنجاز'), value: avg === null ? null : `${Math.round(avg)}%`, meta: L('Across updated indicators', 'للمؤشرات المحدّثة'), color: '#A85622' },
    ], {
      goals: { go: '/strategy/goals' },
      inits: { go: '/strategy/initiatives' },
      on: { go: '/strategy/initiatives', better: 'up', of: { part: on.length, whole: inits.length } },
      risk: { go: '/strategy/risks', better: 'down' },
      behind: { go: '/strategy/initiatives', better: 'down' },
      updated: { go: '/strategy/kpis-enter-readings', better: 'up', of: { part: updated.length, whole: kpis.length } },
      perf: { go: '/strategy/kpis-strategic', better: 'up', raw: avg, of: { part: avg ?? 0, whole: avg === null ? 0 : 100 } },
    }),
    alert: behind.length ? L(`${behind.length} ${behind.length === 1 ? 'goal or initiative is' : 'goals and initiatives are'} behind plan`, `${behind.length} من الأهداف والمبادرات متأخرة عن الخطة`) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'bars', key: 'goals', title: L('Goal progress', 'تقدم الأهداف'), sub: L('Percent complete', 'نسبة الإنجاز'), empty: L('No strategic goals are recorded yet.', 'لا أهداف استراتيجية مسجلة بعد.'), go: '/strategy/goals',
        rows: goals.slice(0, 6).map(g => ({ label: L(str(g.title), str(g.title)), value: num(g.done), display: g.done === null ? '—' : `${num(g.done)}%`, note: L(str(g.stage), str(g.stage)) })) },
      { kind: 'bars', key: 'init-status', title: L('Initiative status', 'حالة المبادرات'), sub: L('All initiatives', 'كل المبادرات'), empty: L('No initiatives are recorded yet.', 'لا مبادرات مسجلة بعد.'), rows: bars(countBy(inits, i => str(i.stage))).map(r => ({ ...r, tone: r.label.en === 'At risk' ? 'red' as const : undefined })) },
      { kind: 'list', key: 'due', title: L('Initiatives ending soon', 'مبادرات تنتهي قريبًا'), sub: L('Open initiatives by end date', 'المبادرات المفتوحة حسب تاريخ الانتهاء'), empty: L('No open initiatives with an end date.', 'لا مبادرات مفتوحة بتاريخ انتهاء.'),
        items: inits.filter(i => isDate(day(i.endDate)) && i.stage !== 'Completed').sort((a, b) => day(a.endDate).localeCompare(day(b.endDate))).slice(0, 5).map(i => ({ key: str(i.id), title: str(i.name), meta: [goalName.get(str(i.goalId)), str(i.lead)].filter(Boolean).join(' · '), pill: L(day(i.endDate), day(i.endDate)), tone: day(i.endDate) < today ? 'red' as const : 'amb' as const })) },
      { kind: 'table', key: 'off', title: L('Indicators off target', 'مؤشرات دون المستهدف'), sub: L('Furthest from target first', 'الأبعد عن المستهدف أولًا'), empty: L('No updated indicators are below target.', 'لا مؤشرات محدّثة دون المستهدف.'),
        head: [L('Indicator', 'المؤشر'), L('Target', 'المستهدف'), L('Actual', 'الفعلي'), L('Achieved', 'الإنجاز'), L('Owner', 'المسؤول')],
        rows: offTarget.slice(0, 6).map(k => [str(k.name), targetText(k), unitText(k.face.actual, k.unit), `${Math.round(k.face.reached!)}%`, str(k.owner || k.ownerDept) || '—']) },
    ],
    deadlines: upcoming([
      ...inits.filter(i => i.stage !== 'Completed').map(i => ({ date: day(i.endDate), title: str(i.name), source: L('Initiative ends', 'نهاية مبادرة'), go: openAt('/strategy/initiatives', i.id), due: true })),
      ...goals.filter(g => g.stage !== 'Achieved').map(g => ({ date: day(g.endDate), title: str(g.title), source: L('Goal end date', 'تاريخ نهاية هدف'), go: openAt('/strategy/goals', g.id), due: true })),
    ], today),
    note: goals.length || inits.length || kpis.length ? null : L('No strategic goals, initiatives or indicators are recorded in the system yet. The figures appear here once Strategy enters them.', 'لا أهداف أو مبادرات أو مؤشرات مسجلة في النظام بعد. تظهر الأرقام هنا فور إدخالها من مكتب الاستراتيجية.'),
  };
}

const RESULT_AR: Record<string, string> = { Passed: 'ناجح', Resit: 'إعادة', Failed: 'راسب' };

export function buildTraining(read: Reader, ctx: DeptCtx): DeptData {
  const { today, fiscalYear } = ctx;
  const courses = read('training_courses', ['id', 'code', 'name', 'category', 'status', 'startDate', 'endDate', 'trainerName', 'softDeleted']).filter(live);
  const activeCourses = courses.filter(c => is(c.status, /^published$/i));
  const batches = read('training_batches', ['id', 'code', 'courseName', 'name', 'startDate', 'endDate', 'startTime', 'trainerName', 'status', 'capacity']).filter(b => !is(b.status, /cancel/i));
  const running = batches.filter(b => is(b.status, /^(open|full|running)$/i) && isDate(day(b.startDate)) && day(b.startDate) <= today && (day(b.endDate) || day(b.startDate)) >= today);
  const enr = read('training_enrollments', ['id', 'studentId', 'studentName', 'courseName', 'status', 'waitingFor', 'enrollDate']).filter(e => !is(e.status, /cancel|reject/i));
  // Staff come from HR and guests from Training's own list, so a trainee is anyone with an enrolment.
  const trainees = new Set(enr.map(e => str(e.studentId)));
  const completed = enr.filter(e => is(e.status, /complet|passed|certified/i));
  const certs = read('training_certificates', ['id', 'number', 'studentName', 'courseName', 'expiryDate', 'status']).filter(c => !is(c.status, /revoked|renewed/i));
  const expired = certs.filter(c => isDate(day(c.expiryDate)) && day(c.expiryDate) < today);
  const expiring = certs.filter(c => isDate(day(c.expiryDate)) && day(c.expiryDate) >= today && daysBetween(today, day(c.expiryDate)) <= 60);
  const week = batches.filter(s => is(s.status, /^(open|full|running)$/i) && isDate(day(s.startDate)) && day(s.startDate) >= today && daysBetween(today, day(s.startDate)) <= 7);
  const budgets = read('training_budgets', ['id', 'fiscalYear', 'planned', 'actual']).filter(b => num(b.fiscalYear) === fiscalYear);
  const planned = budgets.reduce((s, b) => s + num(b.planned), 0), actual = budgets.reduce((s, b) => s + num(b.actual), 0);
  const pending = enr.filter(e => is(e.status, /^(requested|manager approved)$/i) && !is(e.waitingFor, /^payment$/i));
  const results = unpack(read('training_assessment_results', ['id', 'studentName', 'status', 'date', 'marks', 'data'])).filter(r => day(r.date).startsWith(str(fiscalYear)));
  const byResult = (['Passed', 'Resit', 'Failed'] as const).map(name => [name, results.filter(r => r.status === name).length] as [string, number]).filter(([, n]) => n);
  const signing = results.filter(r => is(r.status, /waiting|pending|sign/i));

  const decisions: DeptDecision[] = pending.map(e => ({ key: 'en' + e.id, title: L(`Enrolment · ${str(e.courseName)}`, `تسجيل · ${str(e.courseName)}`), meta: [str(e.studentName), day(e.enrollDate)].filter(Boolean).join(' · '), date: day(e.enrollDate), late: false, go: 'training', action: REVIEW, tone: 'amb' as const }));
  return {
    dept: 'training', today, fiscalYear,
    title: L('Technical Training', 'التدريب الفني'),
    subtitle: L('Courses, sessions, trainees and certificates', 'الدورات والجلسات والمتدربون والشهادات'),
    kpis: enrich(ctx, [
      { key: 'courses', label: L('Courses', 'الدورات'), value: activeCourses.length, meta: L(`${courses.length} courses on record`, `${courses.length} دورة مسجلة`), color: '#005172' },
      { key: 'batches', label: L('Sessions running', 'جلسات جارية'), value: running.length, meta: L(`${batches.length} ${batches.length === 1 ? 'session' : 'sessions'} in total`, `${batches.length} جلسة إجمالًا`), color: '#4B471A' },
      { key: 'students', label: L('Trainees', 'المتدربون'), value: trainees.size, meta: L(`${enr.length} enrolments`, `${enr.length} تسجيلًا`), color: '#A85622' },
      { key: 'completion', label: L('Completion', 'الإتمام'), value: enr.length ? pctLabel(completed.length, enr.length) : null, meta: L(`${completed.length} completed`, `${completed.length} أتموا`), color: '#2F6B3A' },
      { key: 'certs', label: L('Certificates expiring', 'شهادات قاربت الانتهاء'), value: expiring.length, meta: expired.length ? L(`${expired.length} already expired · others within 60 days`, `${expired.length} منتهية · والباقي خلال 60 يومًا`) : L('Within the next 60 days', 'خلال 60 يومًا'), color: '#8E2A22', tone: expired.length ? 'red' : undefined },
      { key: 'sessions', label: L('Sessions this week', 'جلسات هذا الأسبوع'), value: week.length, meta: L('Starting in the next 7 days', 'تبدأ خلال 7 أيام'), color: '#9A6B0F' },
      { key: 'budget', label: L('Training budget used', 'ميزانية التدريب المستخدمة'), value: planned ? pctLabel(actual, planned) : null, meta: planned ? L(`AED ${money(actual)} of ${money(planned)}`, `${money(actual)} من ${money(planned)} درهم`) : L('No training budget set', 'لا ميزانية تدريب محددة'), color: '#5A5750' },
    ], {
      courses: { go: '/training/courses' },
      batches: { go: '/training/batches' },
      students: { go: '/training/students' },
      completion: { go: '/training/enrollments', better: 'up', raw: enr.length ? share(completed.length, enr.length) : null, of: { part: completed.length, whole: enr.length } },
      certs: { go: '/training/certificates' },
      sessions: { go: '/training/batches' },
      budget: { go: 'training-budget', raw: planned ? share(actual, planned) : null, yearly: true, of: { part: actual, whole: planned, limit: true } },
    }),
    alert: expired.length || expiring.length ? L(
      [expired.length ? `${expired.length} ${expired.length === 1 ? 'certificate has' : 'certificates have'} expired` : '', expiring.length ? `${expiring.length} ${expiring.length === 1 ? 'certificate expires' : 'certificates expire'} within 60 days` : ''].filter(Boolean).join(' · '),
      [expired.length ? `${expired.length} شهادة منتهية` : '', expiring.length ? `${expiring.length} شهادة تنتهي خلال 60 يومًا` : ''].filter(Boolean).join(' · ')) : null,
    decisions: sortDecisions(decisions),
    panels: [
      { kind: 'bars', key: 'by-course', title: L('Enrolments by course', 'التسجيلات حسب الدورة'), sub: L('All enrolments', 'كل التسجيلات'), empty: L('No enrolments are recorded yet.', 'لا تسجيلات بعد.'), go: 'training', rows: bars(countBy(enr, e => str(e.courseName))) },
      { kind: 'list', key: 'sessions', title: L('Sessions this week', 'جلسات هذا الأسبوع'), sub: L('Next 7 days', '7 أيام القادمة'), empty: L('No sessions in the next 7 days.', 'لا جلسات خلال 7 أيام.'), go: '/training/batches',
        items: week.sort((a, b) => day(a.startDate).localeCompare(day(b.startDate))).slice(0, 5).map(s => ({ key: str(s.id), title: str(s.courseName), meta: [str(s.code), str(s.startTime), str(s.trainerName)].filter(Boolean).join(' · '), pill: L(day(s.startDate), day(s.startDate)), tone: 'blu' as const })) },
      { kind: 'list', key: 'certs', title: L('Certificates expired or expiring', 'شهادات منتهية أو قاربت الانتهاء'), sub: L('Earliest expiry first', 'الأقرب انتهاءً أولًا'), empty: L('No certificates expire in the next 60 days.', 'لا شهادات تنتهي خلال 60 يومًا.'), go: '/training/certificates',
        items: [...expired, ...expiring].sort((a, b) => day(a.expiryDate).localeCompare(day(b.expiryDate))).slice(0, 5).map(c => ({ key: str(c.id), title: str(c.studentName), meta: [str(c.courseName), str(c.number)].filter(Boolean).join(' · '), pill: L(day(c.expiryDate), day(c.expiryDate)), tone: day(c.expiryDate) < today ? 'red' as const : 'amb' as const })) },
      { kind: 'cols', key: 'enr-month', title: L('Enrolments by month', 'التسجيلات حسب الشهر'), sub: L('Last 6 months', 'آخر 6 أشهر'), empty: L('No enrolments in the last 6 months.', 'لا تسجيلات في آخر 6 أشهر.'), legend: [L('Enrolments', 'تسجيلات')], cols: monthly(enr, ctx, r => day(r.enrollDate)) },
      { kind: 'bars', key: 'results', title: L('Assessment results', 'نتائج التقييم'), sub: L(`${fiscalYear} · ${signing.length} waiting for signature`, `${fiscalYear} · ${signing.length} بانتظار التوقيع`), empty: L('No assessment result this year.', 'لا نتائج تقييم هذه السنة.'), go: '/training/assessments', rows: bars(byResult, String, k => RESULT_AR[k] || k).map(r => ({ ...r, tone: r.label.en === 'Failed' ? 'red' as const : undefined })) },
    ],
    deadlines: upcoming([
      ...batches.map(b => ({ date: day(b.startDate), title: str(b.courseName), source: L('Session starts', 'بدء جلسة'), go: openAt('/training/batches', b.id) })),
      ...certs.map(c => ({ date: day(c.expiryDate), title: str(c.studentName), source: L('Certificate expires', 'انتهاء شهادة'), go: openAt('/training/certificates', c.id), due: true })),
    ], today),
    note: courses.length || enr.length ? null : L('No training courses or enrolments are recorded in the system yet. The figures appear here once Training enters them.', 'لا دورات أو تسجيلات تدريب في النظام بعد. تظهر الأرقام هنا فور إدخالها.'),
  };
}
