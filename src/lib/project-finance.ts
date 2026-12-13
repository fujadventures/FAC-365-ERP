import { getDb, queryAll, queryById, tableColumns } from '@/lib/db';
import { normalizeAccess } from '@/lib/access-policy';
import { budgetCodec } from '@/lib/finance-datasets';
import { cents, eventLpos, int, money, selectRows } from '@/lib/event-finance';
import { parseProjectJson } from '@/lib/project-workspace';
import type { ProjectBudgetGate } from '@/lib/project-workflow';

export interface ProjectReconciledCost {
  id: string; reference: string; category: 'Labor' | 'Other'; description: string; amount: number; date: string;
  confirmedBy: string; voidedAt?: string; voidedBy?: string; voidReason?: string;
}

export function projectReconciledCosts(db: Awaited<ReturnType<typeof getDb>>, projectId: string) {
  return queryAll(db, 'project_workspace_records').filter(row => row.kind === 'reconciled-cost' && row.projectId === projectId)
    .flatMap(row => { const cost = parseProjectJson<ProjectReconciledCost | null>(row.data, null); return cost ? [cost] : []; });
}

export function projectFinanceLines(db: Awaited<ReturnType<typeof getDb>>, projectId: string) {
  // The postings ledger belongs to Finance and may not exist in every database.
  if (!tableColumns(db, 'finance_purchase_postings').includes('budgetId')) return [];
  const result = db.exec(`
    SELECT p.id, p.requestId, p.budgetId, p.description, p.date, p.amount, p.actualInvoiceNo, p.actualInvoiceId, p.actualDate,
      CASE WHEN p.actualInvoiceId IS NULL THEN p.amount ELSE 0 END AS committed,
      CASE WHEN i.status IN ('Approved', 'Partial', 'Paid', 'Overdue') THEN COALESCE(p.actualAmount, 0) ELSE 0 END AS actual
    FROM finance_purchase_postings p
    LEFT JOIN supplier_invoices i ON i.id = p.actualInvoiceId
    WHERE p.projectId = ? AND p.action = 'Commitment'
    ORDER BY p.date DESC
  `, [projectId]);
  return result.flatMap(group => group.values.map(values => Object.fromEntries(group.columns.map((column, index) => [column, values[index]]))));
}

/* ── Finance gate: check the budget, verify it, then authorise the start ───── */

export type ProjectAllocationStatus = 'Proposed' | 'Verified' | 'Released' | 'Returned';

export interface ProjectAllocation {
  projectId: string; budgetId: string; amount: number; status: ProjectAllocationStatus; remarks: string;
  verifiedBy: string; verifiedDate: string; releasedBy: string; releasedDate: string;
  settlementStatus: 'Open' | 'Closed'; closedBy: string; closedDate: string;
}

export interface ProjectAllocationVersion {
  id: string; projectId: string; revisionNo: number; budgetId: string; amount: number;
  status: ProjectAllocationStatus; remarks: string; reason: string; createdBy: string; createdDate: string;
  verifiedBy: string; releasedBy: string; releasedDate: string;
}

export interface ProjectFinanceTotals {
  /** The Finance ceiling in AED; 0 until an allocation exists. */
  ceiling: number;
  actual: number;
  committed: number;
  available: number;
  status: ProjectAllocationStatus | '';
  released: boolean;
  closed: boolean;
}

export interface ProjectSettlement {
  closed: boolean; closedBy: string; closedDate: string;
  actualLpo: number; actualPurchases: number; actualCosts: number; totalActual: number;
  openCommitments: number; unpostedLpos: number; unpaidLpos: number; blockers: string[];
}

export function projectFinanceSnapshot(db: Awaited<ReturnType<typeof getDb>>) {
  const allocations = selectRows<ProjectAllocation>(db, 'SELECT * FROM project_finance_allocations');
  const versions = selectRows<ProjectAllocationVersion>(db, 'SELECT * FROM project_finance_allocation_versions');
  const links = selectRows<{ lpoKey: string; projectId: string }>(db, 'SELECT * FROM project_finance_lpos');
  // The LPO resolver in event finance is module-agnostic: it reads the same ledger.
  const orders = eventLpos(db);
  const budgets = queryAll(db, 'finance_budgets').filter(row => !row.isDeleted).map(budgetCodec.fromRow);

  /** Purchase postings already charged against this project's parent budget. */
  function charged(projectId: string, budgetId: string) {
    return projectFinanceLines(db, projectId)
      .reduce((sum, line) => sum + (String(line.budgetId || '') === budgetId ? cents(line.amount) : 0), 0);
  }

  function detail(projectId: string) {
    const allocation = allocations.find(row => row.projectId === projectId);
    const history = versions.filter(row => row.projectId === projectId).sort((a, b) => a.revisionNo - b.revisionNo);
    const lines = projectFinanceLines(db, projectId);
    const costs = projectReconciledCosts(db, projectId);
    const linked = links.filter(row => row.projectId === projectId).map(row => row.lpoKey);
    // A posting already linked to the project counts once, never also as an LPO.
    const postedRefs = new Set(lines.map(line => normalizeAccess(line.requestId)));
    const lpos = orders.filter(order => linked.includes(order.key) && !postedRefs.has(normalizeAccess(order.requestId)));
    const actualCents = lines.reduce((sum, line) => sum + cents(line.actual), 0)
      + lpos.reduce((sum, order) => sum + order.actual, 0)
      + costs.reduce((sum, cost) => sum + (cost.voidedAt ? 0 : cents(cost.amount)), 0);
    const committedCents = lines.reduce((sum, line) => sum + cents(line.committed), 0)
      + lpos.reduce((sum, order) => sum + order.committed, 0);
    const ceilingCents = int(allocation?.amount);
    const totals: ProjectFinanceTotals = {
      ceiling: money(ceilingCents), actual: money(actualCents), committed: money(committedCents),
      available: money(ceilingCents - actualCents - committedCents),
      status: allocation ? String(allocation.status) as ProjectAllocationStatus : '',
      released: allocation?.status === 'Released', closed: allocation?.settlementStatus === 'Closed',
    };
    const paidStatuses = ['Paid', 'Payment Completed', 'Completed'];
    const settlement: ProjectSettlement = {
      closed: totals.closed, closedBy: String(allocation?.closedBy || ''), closedDate: String(allocation?.closedDate || ''),
      actualLpo: money(lpos.reduce((sum, order) => sum + order.actual, 0)),
      actualPurchases: money(lines.reduce((sum, line) => sum + cents(line.actual), 0)),
      actualCosts: money(costs.reduce((sum, cost) => sum + (cost.voidedAt ? 0 : cents(cost.amount)), 0)),
      totalActual: money(actualCents),
      openCommitments: lines.filter(line => cents(line.committed) > 0).length,
      unpostedLpos: lpos.filter(order => !order.actual && order.committed > 0).length,
      unpaidLpos: lpos.filter(order => !paidStatuses.includes(String(order.paymentStatus))).length,
      blockers: [],
    };
    if (settlement.openCommitments) settlement.blockers.push(`${settlement.openCommitments} Finance purchase commitment(s) are still open`);
    if (settlement.unpostedLpos) settlement.blockers.push(`${settlement.unpostedLpos} LPO(s) have no supplier invoice recorded`);
    if (settlement.unpaidLpos) settlement.blockers.push(`${settlement.unpaidLpos} LPO(s) remain unpaid`);
    return { allocation, history, lines, costs, lpos, totals, settlement };
  }

  /** Funds a proposed or released project ceiling still keeps away from Budget Management. */
  function held(budgetId: string, exceptProject = '') {
    return allocations.filter(row => row.budgetId === budgetId && row.projectId !== exceptProject)
      .reduce((sum, row) => sum + Math.max(0, int(row.amount) - charged(row.projectId, budgetId)), 0);
  }

  return { allocations, versions, links, budgets, orders, detail, held, charged };
}

/**
 * The money answer the workflow needs: has Finance checked this project against a
 * real budget, verified it, and released it? Never optimistic — an unknown project
 * or a missing allocation both report blockers.
 */
export function projectBudgetGate(db: Awaited<ReturnType<typeof getDb>>, projectId: string, requested = NaN): ProjectBudgetGate {
  const snapshot = projectFinanceSnapshot(db);
  const detail = snapshot.detail(projectId);
  const allocation = detail.allocation;
  const blockers: string[] = [];
  if (!allocation) blockers.push('Finance has not allocated a Finance budget to this project.');
  else if (allocation.status === 'Proposed') blockers.push('The allocated budget still awaits verification by Finance.');
  else if (allocation.status === 'Verified') blockers.push('The verified budget awaits the Finance release that authorises the project to start.');
  else if (allocation.status === 'Returned') blockers.push('Finance returned this budget for revision.');

  const requestedBudget = Number.isFinite(requested) ? requested : (() => {
    const project = queryById(db, 'projects', projectId);
    return Number(project?.approvedBudget ?? project?.estimatedBudget ?? project?.budget ?? 0);
  })();
  if (allocation && detail.totals.released && detail.totals.ceiling + 0.005 < requestedBudget) {
    blockers.push(`The released ceiling of AED ${detail.totals.ceiling.toLocaleString()} is below the approved project budget of AED ${requestedBudget.toLocaleString()}.`);
  }
  if (allocation && detail.totals.available < 0) {
    blockers.push(`Commitments and posted costs of AED ${(detail.totals.actual + detail.totals.committed).toLocaleString()} exceed the released ceiling.`);
  }
  if (detail.totals.closed) blockers.push('The project is financially closed.');
  return { released: !!allocation && allocation.status === 'Released' && !blockers.length,
    ceiling: detail.totals.ceiling, requested: requestedBudget, blockers };
}
