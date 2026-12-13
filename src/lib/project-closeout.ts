import { createHash } from 'node:crypto';
import type { Database } from 'sql.js';
import { queryAll, queryById } from '@/lib/db';
import { projectFinanceLines, projectReconciledCosts } from '@/lib/project-finance';
import { parseProjectJson, projectMilestoneProgress, type ProjectMilestoneRecord, type ProjectTaskUpdate } from '@/lib/project-workspace';
import type { ProjectTask } from '@/types';
import type { ReportTable, ReportCell } from '@/lib/report-export';

type Row = Record<string, unknown>;
const text = (value: unknown) => String(value ?? '');
const amount = (value: unknown) => Math.round((Number(value) || 0) * 100) / 100;
const sum = (values: number[]) => amount(values.reduce((total, value) => total + value, 0));

export function closeoutFinance(db: Database, project: Row) {
  const id = text(project.id);
  const lines = projectFinanceLines(db, id).sort((a, b) => text(a.id).localeCompare(text(b.id)));
  const costs = projectReconciledCosts(db, id).filter(cost => !cost.voidedAt).sort((a, b) => a.id.localeCompare(b.id));
  const baseline = project.budgetBaseline ?? project.approvedBudget ?? null;
  const committed = sum(lines.map(line => amount(line.committed)));
  const total = sum([...lines.map(line => amount(line.actual)), ...costs.map(cost => cost.amount)]);
  const required = amount(baseline ?? project.estimatedBudget ?? project.budget) > 0 ||
    amount(project.actualFinalCost) > 0 || lines.length > 0 || costs.length > 0;
  const fingerprint = createHash('sha256').update(JSON.stringify({ baseline, lines, costs })).digest('hex');
  const signoff = parseProjectJson<{ fingerprint: string; by: string; at: string } | null>(
    queryById(db, 'project_workspace_records', 'finance-closeout:' + id)?.data, null,
  );
  return { lines, costs, baseline, committed, total, required, fingerprint,
    signoff: signoff?.fingerprint === fingerprint ? signoff : null };
}

export function buildProjectCloseout(db: Database, project: Row, saved = false): ReportTable {
  const id = text(project.id);
  const financial = closeoutFinance(db, project);
  const financeRows = financial.lines;
  const lposByRequest = new Map<string, Set<string>>();
  for (const lpo of queryAll(db, 'lpos').filter(row => !row.isDeleted)) {
    const fields = parseProjectJson<Row>(lpo.data, {});
    const requestId = text(fields?.requestId);
    const number = text(lpo.lpoNo || fields?.lpoNumber);
    if (!requestId || !number) continue;
    const numbers = lposByRequest.get(requestId) || new Set<string>();
    numbers.add(number);
    lposByRequest.set(requestId, numbers);
  }
  const allocations = new Map<string, number>();
  for (const row of queryAll(db, 'supplier_payment_allocations')) {
    const key = text(row.invoiceId);
    allocations.set(key, (allocations.get(key) || 0) + amount(row.amount));
  }
  const rows: ReportCell[][] = [];
  const entry = (section: string, name: unknown, status: unknown, detail: unknown) =>
    rows.push([section, text(name), text(status), text(detail)]);
  const tasks = queryAll(db, 'project_tasks').filter(row => row.projectId === id && !row.isDeleted);
  const workspace = queryAll(db, 'project_workspace_records').filter(row => row.projectId === id);
  const updates = workspace.filter(row => row.kind === 'task').flatMap(row => {
    const update = parseProjectJson<ProjectTaskUpdate | null>(row.data, null);
    return update ? [update] : [];
  });
  for (const task of tasks) {
    const update = updates.find(record => record.taskId === task.id);
    entry('Task', task.task || task.title, task.status, [
      task.assignee, task.dueDate && 'Due ' + text(task.dueDate), update?.startedAt && 'Started ' + update.startedAt.slice(0, 10),
      update?.completedAt && 'Completed ' + update.completedAt.slice(0, 10), amount(task.actualHrs) + ' h',
      update?.blocker && 'Blocker: ' + update.blocker,
    ].filter(Boolean).join(' · '));
  }
  for (const row of workspace.filter(row => row.kind === 'milestone')) {
    const milestone = parseProjectJson<ProjectMilestoneRecord | null>(row.data, null);
    if (!milestone) continue;
    const progress = projectMilestoneProgress(milestone, tasks as unknown as ProjectTask[], updates);
    entry('Milestone', milestone.name, progress.status, milestone.completedDate || milestone.dueDate);
  }
  const documents = db.exec('SELECT name, type, uploadedAt FROM project_workspace_files WHERE projectId = ? ORDER BY uploadedAt', [id]);
  for (const row of documents[0]?.values || []) entry('Evidence', row[0], row[1], row[2]);
  const currency = text(project.currency || 'AED');
  const money = (value: unknown) => currency + ' ' + amount(value).toLocaleString('en-AE', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  let unpaid = 0;
  for (const line of financeRows) {
    const invoice = line.actualInvoiceId ? queryById(db, 'supplier_invoices', text(line.actualInvoiceId)) : null;
    const balance = invoice && ['Approved', 'Partial', 'Overdue'].includes(text(invoice.status))
      ? Math.max(0, amount(amount(invoice.totalAmount) - (allocations.get(text(invoice.id)) || amount(invoice.paidAmount)))) : 0;
    unpaid += balance;
    const lpoNumbers = [...(lposByRequest.get(text(line.requestId)) || [])];
    entry('Purchase', [line.requestId, ...lpoNumbers, line.actualInvoiceNo].filter(Boolean).join(' / '),
      Number(line.committed) > 0 ? 'Open commitment' : invoice?.status || 'Posted',
      [line.description, money(Number(line.committed) || line.actual), balance > 0 && 'Unpaid ' + money(balance)].filter(Boolean).join(' · '));
  }
  for (const cost of financial.costs) entry(cost.category, cost.reference, money(cost.amount), cost.description);
  const reviews = queryAll(db, 'project_reviews').filter(row => row.projectId === id)
    .sort((a, b) => text(a.date).localeCompare(text(b.date)));
  const original = reviews.flatMap(row => [parseProjectJson<Row>(row.prevValue, {}), parseProjectJson<Row>(row.newValue, {})])
    .find(row => row.budgetBaseline != null)?.budgetBaseline;
  for (const row of queryAll(db, 'project_change_requests').filter(row => row.projectId === id && row.status === 'Approved')) {
    entry('Change', row.id, row.status, row.reason || row.description);
  }
  const summary = [
    { label: 'Approved budget', value: financial.baseline == null ? 'None recorded' : money(financial.baseline) },
    { label: 'Posted supplier costs', value: money(sum(financeRows.map(line => amount(line.actual)))) },
    { label: 'Finance-reconciled costs', value: money(sum(financial.costs.map(cost => cost.amount))) },
    { label: 'Recorded final cost', value: money(saved ? financial.total : project.actualFinalCost ?? financial.total) },
    { label: 'Open commitments', value: money(financial.committed) },
    { label: 'Unpaid posted invoices', value: money(unpaid) },
  ];
  if (original != null) summary.unshift({ label: 'Original approved budget', value: money(original) });
  if (financial.baseline != null) summary.push({
    label: 'Budget variance (positive is under budget)',
    value: money(amount(financial.baseline) - amount(saved ? financial.total : project.actualFinalCost ?? financial.total)),
  });
  return {
    title: 'Project Completion & Finance Report · ' + text(project.projectNumber || project.code || id),
    subtitle: saved ? 'Fujairah Adventures Centre · Final report · Version 1' : 'Fujairah Adventures Centre · Historical report from available records',
    headers: ['Section', 'Item or reference', 'Status or amount', 'Details'],
    rows,
    meta: [
      { label: 'Project', value: text(project.name) }, { label: 'Owner / department', value: [project.pm, project.dept].filter(Boolean).join(' / ') },
      { label: 'Team', value: Array.isArray(parseProjectJson(project.team, [])) ? parseProjectJson<string[]>(project.team, []).join(', ') : text(project.team) },
      { label: 'Planned dates', value: [project.startDate, project.endDate].filter(Boolean).join(' to ') },
      { label: 'Actual dates', value: [project.actualStartDate, project.actualEndDate].filter(Boolean).join(' to ') },
      { label: 'Hours recorded', value: String(sum(tasks.map(task => amount(task.actualHrs)))) },
      { label: 'Submitted for closure', value: reviews.filter(row => row.action === 'Submit Closure').at(-1)?.actor as string || '' },
      { label: 'Closure approved', value: [project.closureApprovedBy, text(project.closureApprovedAt).slice(0, 10)].filter(Boolean).join(' · ') },
      { label: 'Finance sign-off', value: financial.signoff
        ? financial.signoff.by + ' · ' + financial.signoff.at.slice(0, 10) : financial.required ? 'Not recorded' : 'Not applicable' },
    ],
    summary,
    notes: [
      ['Objective', project.objectives || project.desc], ['Outcome and handover', project.closureNote], ['Final deliverables', project.finalDeliverables],
      ['Acceptance evidence', project.acceptanceEvidence], ['Lessons learned', project.lessonsLearned],
      ['Outstanding issues', project.outstandingIssues], ['Sponsor sign-off', project.sponsorSignOff],
    ].filter(([, value]) => value).map(([label, value]) => label + ': ' + text(value)),
  };
}

