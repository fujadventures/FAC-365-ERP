import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { queryAll, queryById } from '@/lib/db';
import {
  canRun, clean, logActivity, openProject, projectCommand, projectRead, putRow, refuse, saveFiles, visibleProjects, type Row,
} from '@/lib/project-records';

/*
 * Project cost lines (06-Projects--budget.html). A line holds its budget, the
 * committed LPO amount, what was paid and the retention kept back. These are the
 * project's own control figures: Finance still owns LPOs, invoices and postings.
 */

const PROJECT_FIELDS = [
  'id', 'name', 'code', 'projectNumber', 'dept', 'category', 'pm', 'status', 'workflowStage', 'startDate', 'endDate', 'baselineStartDate', 'baselineEndDate',
  'budget', 'estimatedBudget', 'approvedBudget', 'budgetBaseline', 'baselineLocked', 'spent', 'actualBudget', 'actualFinalCost', 'progress', 'completion',
];

const cents = (n: number) => Math.round(n * 100) / 100;
const amountField = (value: unknown, label: string) => {
  const n = value === '' || value === undefined ? NaN : Number(value);
  return Number.isFinite(n) && n > 0 && n <= 1e10 ? cents(n) : refuse(`Enter the ${label}.`);
};
const percent = (value: unknown, allowed: number[], label: string) => {
  const n = Number(value || 0);
  return allowed.includes(n) ? n : refuse(`Choose a valid ${label}.`);
};
/** Lines entered before this page existed have no budget, committed or paid column. */
function shape(row: Row) {
  const total = Number(row.total) || 0;
  const paid = row.paidAmount != null ? Number(row.paidAmount) : row.paymentStatus === 'Paid' ? total : 0;
  return {
    ...row,
    budget: Number(row.budget ?? total) || 0,
    committed: row.committed != null ? Number(row.committed) : row.poRef ? total : 0,
    paid,
    retentionHeld: row.retentionReleased ? 0 : cents(paid * (Number(row.retentionPct) || 0) / 100),
  };
}
/** The old costing fields, kept in step so every other screen reads the same line. */
const costing = (budget: number, vatPct: number) => ({
  budget, qty: 1, uom: 'Lump Sum', unitPrice: budget, discountPct: 0, discountAmount: 0, subtotal: budget, taxable: budget,
  vatPct, vatAmount: cents(budget * vatPct / 100), total: cents(budget * (1 + vatPct / 100)),
});

export async function GET(req: NextRequest) {
  return projectRead(req, db => {
    const visible = visibleProjects(db);
    // Only the columns the page needs.
    const pick = (row: Row, keys: string[]) => Object.fromEntries(keys.map(key => [key, row[key]]));
    return {
      costs: queryAll(db, 'project_costs')
        .filter(row => visible.has(String(row.projectId)) && !['Rejected', 'Cancelled'].includes(String(row.approvalStatus))).map(shape),
      projects: queryAll(db, 'projects').filter(row => visible.has(String(row.id))).map(row => pick(row, PROJECT_FIELDS)),
      tasks: queryAll(db, 'project_tasks').filter(row => visible.has(String(row.projectId)) && !row.isDeleted)
        .map(row => pick(row, ['id', 'projectId', 'status', 'progress', 'estimatedHrs', 'isSubtask', 'parentTaskId'])),
    };
  });
}

export async function POST(req: NextRequest) {
  return projectCommand(req, 'projects-costs', cmd => {
    const { db, body, action, username, now } = cmd;
    const stamps = ['project_costs', 'project_activity'];

    if (action === 'create') {
      const project = openProject(db, body.projectId);
      if (!canRun(cmd, project)) refuse('Only the project manager can add cost lines.', 403);
      const description = clean(body.description, 300) || refuse('Enter the description.');
      const budget = amountField(body.budget, 'budget');
      const id = 'PC-' + randomUUID();
      putRow(db, 'project_costs', {
        id, projectId: project.id, description, category: clean(body.category, 100) || refuse('Choose a category.'),
        ...costing(budget, percent(body.vatPct, [0, 5], 'VAT rate')), supplier: clean(body.supplier, 200),
        retentionPct: percent(body.retentionPct, [0, 5, 10], 'retention'), committed: 0, paidAmount: 0, retentionReleased: 0,
        poRef: '', invoiceRef: '', paymentStatus: 'Unpaid', approvalStatus: 'Draft', enteredBy: username, createdAt: now, updatedAt: now,
      });
      saveFiles(cmd, body.files, id, String(project.id));
      logActivity(cmd, project.id, 'Added cost line', `${description} · AED ${budget}`);
      return { target: id, details: `${description} · AED ${budget}`, stamps, body: { id } };
    }

    const id = clean(body.id, 140);
    const row = queryById(db, 'project_costs', id);
    if (!row) return refuse('Cost line not found.', 404);
    const project = openProject(db, row.projectId);
    if (!canRun(cmd, project)) refuse('Only the project manager can change cost lines.', 403);
    const line = shape(row);
    const save = (patch: Row, label: string, note: string) => {
      putRow(db, 'project_costs', { id, ...patch, updatedAt: now });
      logActivity(cmd, project.id, label, `${row.description}: ${note}`);
      return { target: id, details: note, stamps };
    };

    if (action === 'update') {
      const budget = body.budget === undefined ? line.budget : amountField(body.budget, 'budget');
      if (budget !== line.budget && line.committed > 0) refuse('Money is already committed on this line. Raise a change request to move its budget.', 409);
      const vatPct = body.vatPct === undefined ? Number(row.vatPct) || 0 : percent(body.vatPct, [0, 5], 'VAT rate');
      return save({
        description: body.description === undefined ? row.description : clean(body.description, 300) || refuse('Enter the description.'),
        ...(body.category !== undefined ? { category: clean(body.category, 100) || row.category } : {}),
        ...(body.supplier !== undefined ? { supplier: clean(body.supplier, 200) } : {}),
        ...(body.retentionPct !== undefined ? { retentionPct: percent(body.retentionPct, [0, 5, 10], 'retention') } : {}),
        ...(budget !== line.budget || vatPct !== (Number(row.vatPct) || 0) ? costing(budget, vatPct) : {}),
      }, 'Updated cost line', 'Details updated');
    }
    if (action === 'lpo') {
      const poRef = clean(body.poRef, 60) || refuse('Enter the LPO number.');
      const amount = amountField(body.amount, 'LPO amount');
      if (amount < line.paid) refuse('The LPO amount cannot be below what is already paid.');
      return save({ poRef, committed: amount, paidAmount: line.paid, supplier: clean(body.supplier, 200) || row.supplier }, 'LPO recorded', `${poRef} · AED ${amount}`);
    }
    if (action === 'invoice') {
      if (!line.committed) refuse('Record the LPO first.', 409);
      const invoiceRef = clean(body.invoiceRef, 60) || refuse('Enter the invoice number.');
      if (String(row.invoiceRef || '').split(', ').includes(invoiceRef)) refuse('This invoice is already recorded.', 409);
      const amount = amountField(body.amount, 'invoice amount');
      const paid = cents(line.paid + amount);
      if (paid > line.committed) refuse(`This is above the LPO. AED ${(line.committed - line.paid).toLocaleString('en-US')} is left on it.`);
      return save({ invoiceRef: [row.invoiceRef, invoiceRef].filter(Boolean).join(', '), paidAmount: paid, committed: line.committed,
        paymentStatus: paid >= line.committed ? 'Paid' : 'Partially Paid' }, 'Invoice recorded', `${invoiceRef} · AED ${amount}`);
    }
    if (action === 'release') {
      if (!line.retentionHeld) refuse('No retention is held on this line.', 409);
      return save({ retentionReleased: 1 }, 'Retention released', `AED ${line.retentionHeld}`);
    }
    return refuse('Unknown action.');
  });
}
