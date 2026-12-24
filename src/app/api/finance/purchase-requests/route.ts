import { NextRequest, NextResponse } from 'next/server';
import { bumpDataStamp } from '@/app/api/sync/store';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, saveDb, upsert } from '@/lib/db';
import { dubaiDate } from '@/lib/department-kpis';
import { eventBudgetHold } from '@/lib/event-finance';
import { budgetCodec, purchaseCodec } from '@/lib/finance-datasets';
import { rows } from '@/lib/finance-store';
import { getSettings, meetsApproverRole, pickApprover } from '@/lib/approval-engine';
import { isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { canApprovePurchase, canProcessPurchase, financePurchaseInvoicePrefix, purchaseTransitions, selectFinanceBudget } from '@/lib/finance-purchase-posting';
import type { BudgetHistoryEntry, FinanceBudget, PurchaseRequest } from '@/types';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  if (auth.user.dept !== 'Finance' && !canProcessPurchase(auth.user)) {
    return NextResponse.json({ error: 'Finance access is required.' }, { status: 403 });
  }
  const db = await getDb();
  const open = rows<BudgetHistoryEntry>(db, 'finance_purchase_postings')
    .filter(entry => entry.action === 'Commitment' && !entry.actualInvoiceId);
  const drafts = new Set(rows<{ status: string; reference?: string }>(db, 'supplier_invoices')
    .filter(invoice => invoice.status !== 'Cancelled').map(invoice => invoice.reference));
  const entries = rows<Record<string, unknown>>(db, 'purchase_requests')
    .filter(row => row.status === 'Received' && !row.isDeleted && purchaseCodec.owns?.(row));
  const choices = entries.flatMap(row => {
    const commitment = open.find(entry => entry.requestId === row.id);
    if (!commitment || drafts.has(financePurchaseInvoicePrefix + String(row.id))) return [];
    const request = purchaseCodec.fromRow(row);
    return [{ id: request.id, itemName: request.itemName, department: request.department, amount: commitment.amount }];
  });
  return NextResponse.json(choices);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  let body: { id?: string; status?: PurchaseRequest['status'] };
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Invalid purchase request.' }, { status: 400 }); }
  if (!body?.id || !body.status) return NextResponse.json({ error: 'Request and status are required.' }, { status: 400 });

  const { id, status } = body;

  // Role check, honouring out of office (B4b): a delegate may use the absent
  // approver's authority. Checked before the record is read (see below).
  const needsApprover = status === 'Approved' || status === 'Rejected';
  const needsProcessor = status === 'Ordered' || status === 'Received';
  const me = { ...auth.user, username: auth.username };
  const pick = needsApprover || needsProcessor
    ? await pickApprover(me, p => needsApprover ? canApprovePurchase(p) : canProcessPurchase(p), [], { module: 'Procurement', id })
    : { profile: me, onBehalfOf: null };
  if (!pick) return NextResponse.json({ error: 'Your role cannot perform this purchase action.' }, { status: 403 });

  // Read the amount limits before the record: no await may sit between reading
  // the purchase and writing it, or concurrent retries would race.
  const amountLimits = status === 'Approved' ? (await getSettings()).amountLimits : [];
  const db = await getDb();
  const stored = rows<Record<string, unknown>>(db, 'purchase_requests')
    .find(row => row.id === id && !row.isDeleted && purchaseCodec.owns?.(row));
  if (!stored) return NextResponse.json({ error: 'Purchase request is not yet saved on the server. Refresh and try again.' }, { status: 404 });
  const request = purchaseCodec.fromRow(stored);
  // A delegate may not decide the purchase of the person they cover for.
  if (pick.onBehalfOf && normalizeAccess(request.requestedBy) && [pick.onBehalfOf, pick.profile.name].map(normalizeAccess).includes(normalizeAccess(request.requestedBy))) {
    return NextResponse.json({ error: 'This purchase was raised by the person you are covering for. Another manager must decide it.' }, { status: 403 });
  }
  // No self-approval (Dec 2026): the person who raised the purchase cannot approve or reject it.
  if ((status === 'Approved' || status === 'Rejected') && !isSystemAdministrator(auth.user) &&
    [auth.username, auth.user.name].map(normalizeAccess).includes(normalizeAccess(request.requestedBy))) {
    return NextResponse.json({ error: 'You cannot approve your own purchase request. It needs another manager.' }, { status: 403 });
  }
  // Amount limits set in Administration → Reminder rules (none until FAC sets them).
  if (status === 'Approved') {
    const limit = amountLimits
      .filter(l => /^(procurement|purchas)/i.test(l.module) && Number(request.totalCost) > l.amount)
      .sort((a, b) => b.amount - a.amount)[0];
    if (limit && !meetsApproverRole(pick.profile, limit.approverRole)) {
      return NextResponse.json({ error: `Purchases above AED ${limit.amount.toLocaleString('en')} need approval by ${limit.approverRole}.` }, { status: 403 });
    }
  }
  if (status === 'Pending Manager Approval' && !canApprovePurchase(auth.user) &&
    request.requestedBy !== auth.user.name && request.requestedBy !== auth.username) {
    return NextResponse.json({ error: 'Only the requester or a manager can submit this purchase.' }, { status: 403 });
  }

  const history = rows<BudgetHistoryEntry>(db, 'finance_purchase_postings').find(entry => entry.requestId === id);
  if (request.status === status) {
    const currentBudget = history && rows<Record<string, unknown>>(db, 'finance_budgets')
      .find(row => row.id === history.budgetId && !row.isDeleted);
    return NextResponse.json({ request, history, budget: currentBudget ? budgetCodec.fromRow(currentBudget) : undefined });
  }
  if (!purchaseTransitions[request.status]?.includes(status)) {
    return NextResponse.json({ error: 'The request status has changed. Refresh before continuing.' }, { status: 409 });
  }

  let budget: FinanceBudget | undefined;
  let entry: BudgetHistoryEntry | undefined;
  if (status === 'Approved') {
    if (history || request.budgetId) return NextResponse.json({ error: 'This purchase already has a budget posting. Reconcile it before approving.' }, { status: 409 });
    if (!Number.isFinite(request.totalCost) || request.totalCost <= 0) {
      return NextResponse.json({ error: 'This purchase needs a positive, valid amount.' }, { status: 400 });
    }
    const date = dubaiDate();
    try {
      budget = selectFinanceBudget(rows<Record<string, unknown>>(db, 'finance_budgets')
        .filter(row => !row.isDeleted && budgetCodec.owns?.(row)).map(budgetCodec.fromRow), request.department, date);
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'No matching budget.' }, { status: 409 });
    }

    budget.purchasePostingVersion = (budget.purchasePostingVersion || 0) + 1;
    const committed = Math.round(((budget.pendingAmount || 0) + request.totalCost) * 100) / 100;
    const available = Math.round((budget.totalAllocated - budget.usedAmount - committed) * 100) / 100;
    if (available < eventBudgetHold(db, budget.id)) return NextResponse.json({ error: 'This budget has insufficient available funds for the commitment.' }, { status: 409 });
    budget.pendingAmount = committed;
    budget.remainingAmount = available;
    request.budgetId = budget.id;
    request.budgetFiscalYear = budget.fiscalYear;
    request.budgetFiscalMonth = budget.fiscalMonth;
    request.approvedBy = auth.user.name || auth.username;
    request.approvedDate = date;
    entry = {
      id: 'purchase:' + id, budgetId: budget.id, date, requestId: id,
      amount: request.totalCost, department: request.department, action: 'Commitment',
      description: 'Purchase commitment: ' + request.itemName, approvedBy: request.approvedBy,
    };
  }

  request.status = status;
  db.run('BEGIN');
  try {
    if (budget && !upsert(db, 'finance_budgets', budgetCodec.toRow(budget))) throw new Error('Budget write failed');
    if (entry && !upsert(db, 'finance_purchase_postings', { ...entry })) throw new Error('Posting history write failed');
    if (!upsert(db, 'purchase_requests', purchaseCodec.toRow(request))) throw new Error('Purchase write failed');
    db.run('COMMIT');
  } catch {
    db.run('ROLLBACK');
    return NextResponse.json({ error: 'The purchase change could not be saved.' }, { status: 500 });
  }

  saveDb();
  bumpDataStamp('purchase_requests', ...(entry ? ['finance_budgets', 'finance_purchase_postings'] : []));
  return NextResponse.json({ request, budget, history: entry, posted: !!entry });
}
