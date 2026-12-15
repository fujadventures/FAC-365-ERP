import type { Database } from 'sql.js';
import { queryAll, queryById, upsert } from '@/lib/db';
import { budgetCodec } from '@/lib/finance-datasets';
import { isBudgetPlanRow } from '@/lib/budget-plan';
import { eventBudgetHold } from '@/lib/event-finance';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import { canApproveDepartmentWorkflow, inDepartment, hasOrganizationAccess } from '@/lib/access-policy';
import { issueDocumentNumber } from '@/lib/document-number';
import type { FinanceBudget } from '@/types';

/*
 * Budget transfers (audit ENT-02). Money moves between two Active budgets of
 * the same year only after a Finance manager who did not ask for it approves.
 * The only database change is the new budget_transfers table below; nothing in
 * an existing table changes shape.
 */

export type Actor = { username: string; name?: string; role?: string; dept?: string };
export interface BudgetTransfer {
  id: string; transferNo: string; fromBudgetId: string; toBudgetId: string; fromDept: string; toDept: string;
  fiscalYear: number; amount: number; reason: string; status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
  requestedBy: string; requestedAt: string; decidedBy: string; decidedAt: string; decisionNote: string;
}

const money = (n: number) => Math.round(n * 100) / 100;

export function ensureBudgetTransfers(db: Database) {
  db.run(`CREATE TABLE IF NOT EXISTS budget_transfers (
    id TEXT PRIMARY KEY, transferNo TEXT, fromBudgetId TEXT, toBudgetId TEXT, fromDept TEXT, toDept TEXT,
    fiscalYear INTEGER, amount REAL, reason TEXT, status TEXT, requestedBy TEXT, requestedAt TEXT,
    decidedBy TEXT, decidedAt TEXT, decisionNote TEXT
  )`);
}

/** Reads only: before the first transfer the table does not exist and the list is empty. */
export function listBudgetTransfers(db: Database): BudgetTransfer[] {
  return (queryAll(db, 'budget_transfers') as unknown as BudgetTransfer[])
    .map(t => ({ ...t, amount: Number(t.amount), fiscalYear: Number(t.fiscalYear) }))
    .sort((a, b) => String(b.requestedAt).localeCompare(String(a.requestedAt)));
}

const isFinance = (actor: Actor) => hasOrganizationAccess(actor) || inDepartment(actor, 'Finance', 'Accounting');

export function canSeeTransfer(actor: Actor, t: Pick<BudgetTransfer, 'fromDept' | 'toDept' | 'requestedBy'>) {
  return isFinance(actor) || t.requestedBy === actor.username || inDepartment(actor, t.fromDept) || inDepartment(actor, t.toDept);
}

function loadBudget(db: Database, id: string) {
  const row = queryById(db, 'finance_budgets', id);
  if (!row || Number(row.isDeleted || 0)) throw new Error('Budget not found.');
  if (isBudgetPlanRow(row)) throw new Error('This budget is a department plan. Change the plan\'s lines instead of transferring.');
  return { row, budget: budgetCodec.fromRow(row) as FinanceBudget };
}

function available(db: Database, budget: FinanceBudget) {
  return money(Number(budget.remainingAmount || 0) - eventBudgetHold(db, budget.id));
}

function checkPair(db: Database, fromId: string, toId: string, amount: number) {
  if (!fromId || !toId || fromId === toId) throw new Error('Choose two different budgets.');
  const from = loadBudget(db, fromId), to = loadBudget(db, toId);
  if (from.budget.status !== 'Active' || to.budget.status !== 'Active') throw new Error('Both budgets must be Active.');
  if (Number(from.budget.fiscalYear) !== Number(to.budget.fiscalYear)) throw new Error('Both budgets must be in the same year.');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter an amount above zero.');
  const left = available(db, from.budget);
  if (amount > left + 0.001) throw new Error(`The ${from.budget.department} budget has only AED ${left.toFixed(2)} free to move.`);
  return { from, to };
}

export function requestBudgetTransfer(db: Database, actor: Actor, input: { fromBudgetId: string; toBudgetId: string; amount: number; reason: string }) {
  ensureBudgetTransfers(db);
  const amount = money(Number(input.amount));
  const reason = String(input.reason || '').trim();
  const { from, to } = checkPair(db, String(input.fromBudgetId), String(input.toBudgetId), amount);
  if (!isFinance(actor) && !canApproveDepartmentWorkflow(actor, { dept: from.budget.department }))
    throw new Error('Only Finance or the manager of the budget giving the money can ask for a transfer.');
  if (!reason) throw new Error('Give the reason for the transfer.');
  const id = 'BTR-' + crypto.randomUUID();
  const now = new Date().toISOString();
  const transfer: BudgetTransfer = {
    id, transferNo: issueDocumentNumber(db, 'BT', now.slice(0, 10), 'budget-transfer:' + id),
    fromBudgetId: from.budget.id, toBudgetId: to.budget.id, fromDept: from.budget.department, toDept: to.budget.department,
    fiscalYear: Number(from.budget.fiscalYear), amount, reason, status: 'Pending',
    requestedBy: actor.username, requestedAt: now, decidedBy: '', decidedAt: '', decisionNote: '',
  };
  if (!upsert(db, 'budget_transfers', transfer as unknown as Record<string, unknown>)) throw new Error('The transfer could not be saved.');
  return transfer;
}

/** Caller owns the SQL transaction. */
export function decideBudgetTransfer(db: Database, actor: Actor, id: string, action: 'approve' | 'reject' | 'cancel', note = '') {
  ensureBudgetTransfers(db);
  const transfer = listBudgetTransfers(db).find(t => t.id === id);
  if (!transfer) throw new Error('Transfer not found.');
  if (transfer.status !== 'Pending') throw new Error(`This transfer is already ${transfer.status.toLowerCase()}.`);
  const now = new Date().toISOString();
  if (action === 'cancel') {
    if (transfer.requestedBy !== actor.username) throw new Error('Only the person who asked can withdraw a transfer.');
    db.run('UPDATE budget_transfers SET status=?,decidedBy=?,decidedAt=? WHERE id=?', ['Cancelled', actor.username, now, id]);
    return { ...transfer, status: 'Cancelled' as const };
  }
  if (!canProcessPurchase(actor)) throw new Error('Only a Finance manager can decide a budget transfer.');
  if (transfer.requestedBy === actor.username) throw new Error('A different Finance manager must decide a transfer you asked for.');
  if (action === 'reject') {
    if (!note.trim()) throw new Error('Give a reason for rejecting.');
    db.run('UPDATE budget_transfers SET status=?,decidedBy=?,decidedAt=?,decisionNote=? WHERE id=?', ['Rejected', actor.username, now, note.trim(), id]);
    return { ...transfer, status: 'Rejected' as const };
  }
  const { from, to } = checkPair(db, transfer.fromBudgetId, transfer.toBudgetId, transfer.amount);
  const budgets: FinanceBudget[] = [];
  for (const [side, delta] of [[from, -transfer.amount], [to, transfer.amount]] as const) {
    const budget: FinanceBudget = {
      ...side.budget,
      totalAllocated: money(Number(side.budget.totalAllocated || 0) + delta),
      remainingAmount: money(Number(side.budget.remainingAmount || 0) + delta),
      // The same guard a purchase posting uses: an older browser copy can no longer write the old amount back.
      purchasePostingVersion: Number(side.budget.purchasePostingVersion || 0) + 1,
    };
    if (!upsert(db, 'finance_budgets', { ...side.row, ...budgetCodec.toRow(budget) })) throw new Error('A budget could not be updated.');
    budgets.push(budget);
  }
  db.run('UPDATE budget_transfers SET status=?,decidedBy=?,decidedAt=?,decisionNote=? WHERE id=?', ['Approved', actor.username, now, note.trim(), id]);
  return { ...transfer, status: 'Approved' as const, budgets };
}

/** Active line budgets a transfer can use. Free money is shown only for budgets this person may already see. */
export function transferTargets(db: Database, actor: Actor) {
  return queryAll(db, 'finance_budgets')
    .filter(row => !Number(row.isDeleted || 0) && !isBudgetPlanRow(row))
    .map(row => budgetCodec.fromRow(row) as FinanceBudget)
    .filter(b => b.status === 'Active')
    .map(b => {
      const own = isFinance(actor) || inDepartment(actor, b.department);
      return { id: b.id, department: b.department, description: b.description || '', fiscalYear: Number(b.fiscalYear), own, free: own ? available(db, b) : null };
    });
}
