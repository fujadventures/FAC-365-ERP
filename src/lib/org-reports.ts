import type { Database as SqlJsDatabase } from 'sql.js';
import type { Delegation } from '@/lib/approval-engine';
import type { Account } from '@/lib/exploration-server';
import { tableRows } from '@/lib/marketing-server';
import { decisionDays, type Ledger } from '@/lib/org-ledger';
import { departmentBudgets, requestRows, same } from '@/lib/org-records';
import { day, delegationStage, departmentName, levelText, num, ORG_DEPARTMENTS, requestDue, requestFace, serviceOpen, serviceStage, text } from '@/lib/org-rules';
import type { Row } from '@/lib/project-records';
import type { DepartmentRow } from '@/lib/org-server';

/* The reports of the Reports page. Each one is a table made from the registers as they stand now. */

export interface ReportContext { db: SqlJsDatabase; today: string; accounts: Account[]; ledger: Ledger; departments: DepartmentRow[]; /** One department, for its manager. */ only: string; services: Row[]; delegations: Delegation[] }
export interface OrgReport { title: string; subtitle: string; headers: string[]; rows: (string | number)[][] }
type Builder = (ctx: ReportContext) => OrgReport;
const back = (today: string, days: number) => new Date(Date.parse(today) - days * 86400000).toISOString().slice(0, 10);
const percent = (part: number, whole: number) => whole > 0 ? `${Math.round(part / whole * 100)}%` : '';
const one = (value: unknown) => value === null || value === undefined ? '' : Math.round(num(value) * 10) / 10;
const list = (title: string, headers: string[], rows: (ctx: ReportContext) => (string | number)[][]): Builder => ctx => ({ title, subtitle: `${ctx.only || 'All departments'}, ${ctx.today}`, headers, rows: rows(ctx) });
/** The rows of a table that belong to the reader's department. */
const own = (ctx: ReportContext, table: string, dept: (row: Row) => unknown): Row[] => tableRows(ctx.db, table).filter(row => !ctx.only || departmentName(dept(row)) === ctx.only);

export const REPORT_BUILDERS: Record<string, Builder> = {
  summary: list('General Manager summary', ['Department', 'Head', 'Status', 'Why', 'Budget (AED)', 'Used', 'KPIs on target', 'Approvals waiting', 'Requests late', 'Open risks'], ctx => ctx.departments.map(d => [
    d.name, text(d.head) || 'Not set', d.status, (d.why as string[]).join(', '), num(d.budget), d.budgetUsed === null ? 'No budget' : percent(num(d.budgetUsed), 1), num(d.kpis) ? `${d.onTarget} / ${d.kpis}` : 'No reading', num(d.waiting), num(d.late), num(d.risks),
  ])),
  budget: list('Budget vs actual', ['Department', 'Line', 'Budget (AED)', 'Committed (AED)', 'Spent (AED)', 'Available (AED)', 'Used', 'Year-end forecast (AED)', 'Status'], ctx => departmentBudgets(ctx.db, ctx.today).filter(row => !ctx.only || row.department === ctx.only).flatMap(row => [
    [row.department, 'Total', row.budget, row.committed, row.spent, row.available, percent(row.committed + row.spent, row.budget), row.forecast, row.budget > 0 ? row.status : 'No budget'],
    ...row.lines.map(line => [row.department, line.line, line.budget, line.committed, line.spent, Math.round((line.budget - line.committed - line.spent) * 100) / 100, percent(line.committed + line.spent, line.budget), '', '']),
  ])),
  approvals: list('Approval times', ['Department', 'Decided, 30 days', 'Average working days', 'Waiting now', 'Longest wait (working days)', 'Moved up, 30 days'], ctx => [...new Set([...ORG_DEPARTMENTS.map(d => d.name), ...ctx.ledger.rows.map(row => text(row.dept))])].filter(name => name && (!ctx.only || name === ctx.only)).map(name => {
    const speed = decisionDays(ctx.ledger.rows, back(ctx.today, 30), name);
    const open = ctx.ledger.live.filter(item => item.dept === name);
    return [name, speed.count, one(speed.average), open.length, open.length ? Math.max(...open.map(item => item.days)) : '', ctx.ledger.rows.filter(row => row.dept === name && row.raised && text(row.raisedAt) >= back(ctx.today, 30)).length];
  })),
  services: list('Service levels', ['Service', 'Department', 'Service level', 'Asked, 30 days', 'Done', 'Done on time', 'Rating', 'Status'], ctx => ctx.services.filter(s => (serviceOpen(s) || num(s.asked)) && !s.link && (!ctx.only || s.dept === ctx.only)).map(s => [
    text(s.name), text(s.dept), levelText(s), num(s.asked), num(s.done), s.met === null ? '' : percent(num(s.met), 1), one(s.rating), serviceStage(s),
  ])),
  delegations: list('Delegations', ['Away', 'Department', 'Delegate', 'From', 'To', 'Covers', 'Limit (AED)', 'Status', 'Items decided'], ctx => ctx.delegations.flatMap(d => {
    const away = ctx.accounts.find(user => same(user.username, d.delegator));
    if (ctx.only && departmentName(away?.dept) !== ctx.only) return [];
    const decided = ctx.ledger.rows.filter(row => row.byDelegate && same(row.decidedBy, d.delegate) && Array.isArray(row.holders) && row.holders.some(holder => same(holder, d.delegator)) && day(row.endedAt) >= d.startDate && day(row.endedAt) <= d.endDate).length;
    return [[away?.name || d.delegator, departmentName(away?.dept), ctx.accounts.find(user => same(user.username, d.delegate))?.name || d.delegate, d.startDate, d.endDate, d.covers, d.limit ?? '', delegationStage(d, ctx.today), decided]];
  })),
  headcount: list('Headcount', ['Department', 'People', 'Active', 'On leave today', 'Joined this year'], ctx => {
    const people = own(ctx, 'employees', row => row.dept);
    const away = new Set(tableRows(ctx.db, 'leave_requests').filter(leave => leave.status === 'Approved' && day(leave.from) <= ctx.today && day(leave.to) >= ctx.today).map(leave => text(leave.empId)));
    return [...new Set(people.map(row => departmentName(row.dept) || 'Not set'))].sort().map(name => {
      const team = people.filter(row => (departmentName(row.dept) || 'Not set') === name);
      return [name, team.length, team.filter(row => /^active$/i.test(text(row.status) || 'active')).length, team.filter(row => away.has(text(row.id))).length, team.filter(row => (day(row.joinDate) || day(row.join)).startsWith(ctx.today.slice(0, 4))).length];
    });
  }),
  employees: list('Employees', ['Name', 'Department', 'Role', 'Status', 'Employee ID'], ctx => own(ctx, 'employees', r => r.dept).map(r => [text(r.name), departmentName(r.dept), text(r.role), text(r.status), text(r.employeeId) || text(r.id)])),
  assets: list('Assets', ['Asset', 'Category', 'Department', 'Status', 'Value (AED)', 'Location'], ctx => own(ctx, 'assets', r => r.dept).map(r => [text(r.name), text(r.cat), departmentName(r.dept), text(r.status), num(r.value), text(r.location)])),
  projects: list('Projects', ['Project', 'Department', 'Lead', 'Status', 'Progress', 'Budget (AED)'], ctx => own(ctx, 'projects', r => r.dept).map(r => [text(r.name), departmentName(r.dept), text(r.lead) || text(r.pm), text(r.status), `${num(r.progress)}%`, num(r.budget)])),
  lpos: list('Purchase orders', ['LPO', 'Department', 'Supplier', 'Date', 'Status', 'Payment', 'Amount (AED)'], ctx => own(ctx, 'lpos', r => r.dept).map(r => [text(r.lpoNo) || text(r.id), departmentName(r.dept), text(r.supplier), day(r.date), text(r.status), text(r.paymentStatus), num(r.amount)])),
  requests: list('Requests', ['Request', 'Title', 'Service', 'From', 'To', 'Asked on', 'Due', 'Status'], ctx => requestRows(ctx.db).filter(r => r.status !== 'Draft' && (!ctx.only || [r.targetDept, r.submittedDept].some(dept => departmentName(dept) === ctx.only))).map(r => [
    text(r.id), text(r.title), text(r.serviceName) || text(r.category), departmentName(r.submittedDept), departmentName(r.targetDept), day(r.sentAt) || day(r.date) || day(r.submittedDate), requestDue(r), requestFace(r, ctx.today),
  ])),
  training: list('Courses', ['Course', 'Category', 'Trainer', 'Status', 'Enrolled', 'Places'], ctx => ctx.only && ctx.only !== 'Training' ? [] : tableRows(ctx.db, 'training_courses').filter(r => !r.softDeleted).map(r => [text(r.name), text(r.category), text(r.trainerName), text(r.status), num(r.enrolledCount), num(r.capacity)])),
  permits: list('Permits', ['Permit', 'Type', 'Company', 'Status', 'Ends'], ctx => ctx.only && ctx.only !== 'Services' ? [] : tableRows(ctx.db, 'permits').map(r => [text(r.permitNo) || text(r.id), text(r.type), text(r.company), text(r.status), day(r.expiryDate)])),
  campaigns: list('Campaigns', ['Campaign', 'Status', 'Budget (AED)', 'Spent (AED)', 'Start', 'End'], ctx => ctx.only && ctx.only !== 'Marketing' ? [] : tableRows(ctx.db, 'campaigns').map(r => [text(r.name), text(r.status), num(r.budget), num(r.spent), day(r.startDate), day(r.endDate)])),
};
