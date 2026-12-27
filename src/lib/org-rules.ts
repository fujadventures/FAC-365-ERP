/*
 * The rules of the Organization pages, with nothing but plain values in and
 * out: what a delegate may decide, where a request stands, how much of a budget
 * is used and how a department is doing. The server and the screens share them.
 */

export type Rec = Record<string, unknown>;
export const text = (value: unknown) => String(value ?? '').trim();
export const num = (value: unknown) => { const n = Number(value); return Number.isFinite(n) ? n : 0; };
export const day = (value: unknown) => /^\d{4}-\d{2}-\d{2}/.test(text(value)) ? text(value).slice(0, 10) : '';
const cents = (value: number) => Math.round(value * 100) / 100;

/* ── Settings ──────────────────────────────────────────────────────────── */

export interface OrgSettings { bulkLimit: number; warnAt: number; stopAt: number; transferLimit: number; watchAt: number }
/** The values of the approved design. */
export const ORG_SETTINGS: OrgSettings = { bulkLimit: 5000, warnAt: 90, stopAt: 100, transferLimit: 20000, watchAt: 80 };
export const DECISION_TARGET_DAYS = 2;

/* ── Delegation ────────────────────────────────────────────────────────── */

export const COVER_ALL = 'All approvals';
export const COVER_MONEY = 'Money items up to a limit';
export const COVER_LEAVE = 'Leave only';
export const COVER_NO_MONEY = 'No money items';
export const COVERS = [COVER_ALL, COVER_MONEY, COVER_LEAVE, COVER_NO_MONEY];

export interface CoverScope { covers: string; limit: number | null }
export interface CoverItem { money: boolean; amount: number | null; leave?: boolean }
export const coversEverything = (scope: CoverScope) => scope.covers === COVER_ALL && scope.limit === null;

/** Whether a delegate with this scope may decide this item. An unknown amount is never inside a limit. */
export function covered(scope: CoverScope, item: CoverItem): boolean {
  const inside = scope.limit === null || (item.amount !== null && item.amount <= scope.limit);
  if (scope.covers === COVER_LEAVE) return !!item.leave;
  if (scope.covers === COVER_NO_MONEY) return !item.money;
  if (scope.covers === COVER_MONEY) return item.money && scope.limit !== null && inside;
  return scope.covers === COVER_ALL && (!item.money || inside);
}

export type DelegationStage = 'Waiting acceptance' | 'Planned' | 'Active' | 'Ended';
export function delegationStage(d: { startDate: string; endDate: string; acceptedAt?: string | null; revokedAt?: string | null }, today: string): DelegationStage {
  if (d.revokedAt || d.endDate < today) return 'Ended';
  if (!d.acceptedAt) return 'Waiting acceptance';
  return d.startDate > today ? 'Planned' : 'Active';
}

/* ── Requests ──────────────────────────────────────────────────────────── */

export const MANAGER = 'Manager';
export const DEPT_HEAD = 'Department head';
export const STRATEGY_STEP = 'Strategy';
export const FINANCE_STEP = 'Finance';
export const GM_STEP = 'General Manager';
export const WHO = ['All staff', 'Managers'];
export const APPROVALS = ['None', MANAGER, 'Manager → department head'];
export const chainOf = (approval: unknown): string[] => approval === APPROVALS[2] ? [MANAGER, DEPT_HEAD] : approval === MANAGER ? [MANAGER] : [];

export type RequestStage = 'Draft' | 'Waiting approval' | 'In progress' | 'Waiting for requester' | 'Done' | 'Rejected' | 'Withdrawn';
const REQUEST_STAGES: Record<string, RequestStage> = {
  Draft: 'Draft', Submitted: 'Waiting approval', 'Pending Department Approval': 'Waiting approval', 'Pending Final Approval': 'Waiting approval', 'Pending Additional Approval': 'Waiting approval', 'Pending Manager Approval': 'Waiting approval',
  'On Hold': 'Waiting for requester', 'Returned for Correction': 'Waiting for requester', 'Returned by Manager': 'Waiting for requester',
  Completed: 'Done', Closed: 'Done', Paid: 'Done', 'Payment Completed': 'Done', Rejected: 'Rejected', Withdrawn: 'Withdrawn', Cancelled: 'Withdrawn',
};
/** The old screens knew more than twenty states; the page shows these. Anything unknown is being worked on. */
export const requestStage = (r: Rec): RequestStage => REQUEST_STAGES[text(r.status)] || 'In progress';
export const requestOpen = (r: Rec) => ['Waiting approval', 'In progress', 'Waiting for requester'].includes(requestStage(r));
export const requestDue = (r: Rec) => day(r.dueDate) || day(r.slaDeadline);
/** Late once the due day has passed. While the requester owes an answer the clock stands still. */
export const requestLate = (r: Rec, today: string) => ['Waiting approval', 'In progress'].includes(requestStage(r)) && !!requestDue(r) && requestDue(r) < today;
export const requestDoneOn = (r: Rec) => day(r.doneAt) || day(r.closedAt) || day(r.resolvedDate) || day(r.completedDate);
export const requestOnTime = (r: Rec) => requestStage(r) === 'Done' && !!requestDoneOn(r) && !!requestDue(r) ? requestDoneOn(r) <= requestDue(r) : null;
/** What the page shows: a late request says so. */
export const requestFace = (r: Rec, today: string) => requestLate(r, today) ? 'Late' : requestStage(r);
/** Requests that belong to another screen: money documents stay with Finance, letters with Administration. */
export const requestOwner = (r: Rec): '' | 'finance' | 'letters' =>
  text(r.notes).includes('LINKED_LETTER:') ? 'letters' : r.serviceId ? '' : /LPO|invoice|payment|purchase|petty cash|budget/i.test(`${text(r.category)} ${text(r.requestType)}`) || !!r.lpoNumber ? 'finance' : '';

export const fieldsOf = (service: Rec) => [...new Set(text(service.fields).split(',').map(item => item.trim()).filter(Boolean))].slice(0, 12);
export const levelText = (service: Rec) => service.level === null || service.level === undefined || service.level === '' ? 'Not set' : num(service.level) === 0 ? 'Same day' : `${num(service.level)} working day${num(service.level) === 1 ? '' : 's'}`;
export const serviceStage = (s: Rec) => s.status === 'Draft' ? 'Draft' : s.status === 'Retired' ? 'Retired' : s.waitingFor ? 'Under review' : 'Live';
/** Staff can go on asking for a live service while a change of it is being checked. */
export const serviceOpen = (s: Rec) => !!s.live && s.status !== 'Retired';

export interface ServiceFigures { asked: number; done: number; met: number | null; rating: number | null; ratings: number }
export function serviceFigures(requests: Rec[], serviceId: string, from: string): ServiceFigures {
  const own = requests.filter(r => r.serviceId === serviceId);
  const judged = own.map(requestOnTime).filter((value): value is boolean => value !== null);
  const rated = own.map(r => num(r.rating)).filter(value => value > 0);
  return {
    asked: own.filter(r => requestStage(r) !== 'Draft' && day(r.sentAt || r.date) >= from).length, done: judged.length, met: judged.length ? judged.filter(Boolean).length / judged.length : null,
    rating: rated.length ? rated.reduce((sum, value) => sum + value, 0) / rated.length : null, ratings: rated.length,
  };
}

/* ── Budget ────────────────────────────────────────────────────────────── */

export interface BudgetLine { id: string; department: string; line: string; year: string; budget: number; committed: number; spent: number; status: string }
export interface BudgetFigures { budget: number; committed: number; spent: number; available: number; used: number; forecast: number; status: 'On track' | 'Watch' | 'Over budget' }

export function budgetFigures(line: { budget: number; committed: number; spent: number }, shareOfYear: number, settings: Pick<OrgSettings, 'warnAt' | 'stopAt'> = ORG_SETTINGS): BudgetFigures {
  const taken = cents(line.committed + line.spent);
  const used = line.budget > 0 ? taken / line.budget : taken > 0 ? Infinity : 0;
  return {
    budget: line.budget, committed: line.committed, spent: line.spent, available: cents(line.budget - taken), used,
    // The money already promised is paid at least; the spending so far goes on at the same speed.
    forecast: cents(Math.max(taken, shareOfYear > 0 ? line.spent / Math.min(1, shareOfYear) : 0)),
    status: used * 100 > settings.stopAt ? 'Over budget' : used * 100 >= settings.warnAt ? 'Watch' : 'On track',
  };
}
export const shareOfYear = (today: string) => {
  const start = Date.parse(`${today.slice(0, 4)}-01-01T00:00:00Z`);
  const end = Date.parse(`${num(today.slice(0, 4)) + 1}-01-01T00:00:00Z`);
  return Math.min(1, Math.max(1 / 365, (Date.parse(`${today}T00:00:00Z`) + 86400000 - start) / (end - start)));
};
/** Money that stays inside a department and is small needs Finance only. */
export const transferChain = (sameDepartment: boolean, amount: number, settings: Pick<OrgSettings, 'transferLimit'> = ORG_SETTINGS) =>
  sameDepartment && amount <= settings.transferLimit ? [FINANCE_STEP] : [FINANCE_STEP, GM_STEP];

/* ── Departments ───────────────────────────────────────────────────────── */

export interface OrgDepartment { name: string; aliases: string[]; href: string; module: string }
const dept = (name: string, module: string, href: string, ...aliases: string[]): OrgDepartment => ({ name, module, href, aliases: [name, ...aliases] });
export const ORG_DEPARTMENTS: OrgDepartment[] = [
  dept('Administration', 'administration', '/administration'), dept('Human Resources', 'hr', '/hr', 'HR'), dept('IT', 'it', '/it', 'Information Technology', 'IT Support'),
  dept('Finance', 'finance', '/finance', 'Accounting', 'Procurement', 'Event Finance'), dept('Projects', 'projects', '/projects', 'Project Management'), dept('Marketing', 'marketing', '/marketing', 'Media', 'Designers', 'Photographers'),
  dept('Events', 'events', '/events', 'Event Management'), dept('Destinations', 'destination', '/destination', 'Destination', 'Rangers'), dept('Assets', 'assets', '/assets', 'Asset Management'),
  dept('Training', 'training', '/training', 'Adventure Training'), dept('Exploration', 'exploration', '/exploration'), dept('Strategy', 'strategy', '/strategy'), dept('Services', 'services', '/services', 'Permits', 'Services Portal'),
];
const plain = (value: unknown) => text(value).toLowerCase().replace(/\s+/g, ' ');
export const departmentOf = (name: unknown): OrgDepartment | undefined =>
  ORG_DEPARTMENTS.find(d => d.module === plain(name) || d.aliases.some(alias => plain(alias) === plain(name)));
export const departmentName = (name: unknown) => departmentOf(name)?.name || text(name);

export interface DepartmentFacts { budgetUsed: number | null; kpis: number; onTarget: number; late: number }
/** Worked out, never typed. Without a budget or a KPI with a reading that part says nothing. */
export function departmentStatus(facts: DepartmentFacts, settings: Pick<OrgSettings, 'watchAt'> = ORG_SETTINGS): { status: 'On track' | 'Watch' | 'At risk'; why: string[] } {
  const why: string[] = [];
  if (facts.budgetUsed !== null && facts.budgetUsed > 1) why.push('Over budget');
  if (facts.kpis > 0 && facts.onTarget * 2 < facts.kpis) why.push('Under half of the KPIs on target');
  if (why.length) return { status: 'At risk', why };
  if (facts.budgetUsed !== null && facts.budgetUsed * 100 > settings.watchAt) why.push(`Budget above ${settings.watchAt}%`);
  if (facts.late > 0) why.push(`${facts.late} request${facts.late === 1 ? '' : 's'} late`);
  return why.length ? { status: 'Watch', why } : { status: 'On track', why: ['Budget, KPIs and requests are in order'] };
}

/* ── Reports ───────────────────────────────────────────────────────────── */

export const REPORT_GROUPS = ['Summary', 'Money', 'Approvals', 'Service', 'People'];
export const SCHEDULES = ['On demand', 'Weekly', 'Monthly'];
export const REPORT_TYPES: { id: string; name: string; group: string; about: string; schedule: string }[] = [
  { id: 'summary', name: 'General Manager summary', group: 'Summary', about: 'Money, KPIs, approvals and risks on one page', schedule: 'Weekly' },
  { id: 'budget', name: 'Budget vs actual', group: 'Money', about: 'Budget, committed, spent and available for each department', schedule: 'Monthly' },
  { id: 'approvals', name: 'Approval times', group: 'Approvals', about: 'How long each department takes to decide', schedule: 'Monthly' },
  { id: 'services', name: 'Service levels', group: 'Service', about: 'Requests done on time, by service', schedule: 'Monthly' },
  { id: 'delegations', name: 'Delegations', group: 'Approvals', about: 'Who decided for whom', schedule: 'On demand' },
  { id: 'headcount', name: 'Headcount', group: 'People', about: 'People by department, from HR', schedule: 'Monthly' },
  { id: 'employees', name: 'Employees', group: 'People', about: 'Everybody by department, role and status', schedule: 'On demand' },
  { id: 'assets', name: 'Assets', group: 'Summary', about: 'Equipment by category, department and status', schedule: 'On demand' },
  { id: 'projects', name: 'Projects', group: 'Summary', about: 'Projects by department, status and progress', schedule: 'On demand' },
  { id: 'lpos', name: 'Purchase orders', group: 'Money', about: 'LPOs by department, supplier and status', schedule: 'On demand' },
  { id: 'requests', name: 'Requests', group: 'Service', about: 'Requests by department, service and status', schedule: 'On demand' },
  { id: 'training', name: 'Courses', group: 'People', about: 'Courses and how many people are enrolled', schedule: 'On demand' },
  { id: 'permits', name: 'Permits', group: 'Service', about: 'Permits by type, holder and end date', schedule: 'On demand' },
  { id: 'campaigns', name: 'Campaigns', group: 'Money', about: 'Marketing campaigns, budget and spending', schedule: 'On demand' },
];
/** When a report runs by itself again. */
export function nextRun(schedule: unknown, last: string, since: string): string {
  const step = schedule === 'Weekly' ? 7 : schedule === 'Monthly' ? 30 : 0;
  if (!step) return '';
  const from = last || since;
  if (!from) return '';
  if (step === 30) { const d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); }
  return new Date(Date.parse(`${from}T00:00:00Z`) + step * 86400000).toISOString().slice(0, 10);
}
