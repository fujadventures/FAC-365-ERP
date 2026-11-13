import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import { getDb, queryById, upsert, saveDb } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { budgetCodec } from '@/lib/finance-datasets';
import { isBudgetPlanRow, type BudgetPlan } from '@/lib/budget-plan';
import type { FinanceBudget } from '@/types';

/**
 * POST — a Finance manager approves or returns a budget line.
 *
 * Budgets are created as `Draft` unless a Finance manager creates them, and
 * they only become spendable (`Active`) once a second Finance manager signs
 * them off. The preparer can never approve their own line.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!canProcessPurchase(auth.user)) {
    return NextResponse.json({ error: 'Only a Finance manager can approve budgets.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const id = String(body.id || '');
    const action = String(body.action || 'approve');
    if (!id) return NextResponse.json({ error: 'Budget id is required' }, { status: 400 });
    if (action !== 'approve' && action !== 'reject') {
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
    }

    const db = await getDb();
    const row = queryById(db, 'finance_budgets', id);
    if (!row) return NextResponse.json({ error: 'Budget not found' }, { status: 404 });

    const budget = budgetCodec.fromRow(row) as FinanceBudget;
    if (budget.status !== 'Draft') {
      return NextResponse.json({ error: `This budget is already ${budget.status}.` }, { status: 409 });
    }

    const preparer = String(budget.createdBy || '').toLowerCase();
    if (action === 'approve' && preparer && preparer === auth.username.toLowerCase()) {
      return NextResponse.json(
        { error: 'Segregation of duties: a budget must be approved by a different Finance manager than the one who prepared it.' },
        { status: 403 },
      );
    }

    const approved = action === 'approve';
    const updated: FinanceBudget = {
      ...budget,
      status: approved ? 'Active' : 'Rejected',
      approvedBy: approved ? auth.username : '',
      approvedAt: approved ? new Date().toISOString() : '',
    };

    /* A department plan signed off here is the same record the department sees:
       its own chain closes too, instead of the register saying Active while
       Budget Management still shows the plan as waiting. */
    const payload = budgetCodec.toRow(updated) as Record<string, unknown>;
    if (isBudgetPlanRow(row)) {
      const plan = JSON.parse(String(payload.data)) as BudgetPlan & Record<string, unknown>;
      plan.status = approved ? 'Approved' : 'Rejected';
      plan.updatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
      plan.approvalLog = [...(Array.isArray(plan.approvalLog) ? plan.approvalLog : []), {
        step: 'Finance', approver: auth.username, action: approved ? 'Approved' : 'Rejected',
        comment: String(body.comment || ''), date: plan.updatedAt,
      }];
      payload.data = JSON.stringify(plan);
    }

    upsert(db, 'finance_budgets', payload);
    saveDb();
    bumpDataStamp('finance_budgets');
    return NextResponse.json({ success: true, budget: updated });
  } catch {
    return NextResponse.json({ error: 'Budget approval failed' }, { status: 400 });
  }
}
