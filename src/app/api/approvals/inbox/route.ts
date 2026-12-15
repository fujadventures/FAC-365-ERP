import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb, queryAll } from '@/lib/db';
import { canApprovePurchase, canProcessPurchase } from '@/lib/finance-purchase-posting';
import { isFinanceManager, isFinanceOperator, isMainManager, money } from '@/lib/event-finance';
import { isHrAdmin } from '@/lib/hr-roles';
import { canApproveDepartmentWorkflow, hasOrganizationAccess, inDepartment, isMarketingManager, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { isFinanceStaff } from '@/lib/finance-access';
import { listBudgetTransfers } from '@/lib/budget-transfers';
import { budgetCodec, pettyCodec } from '@/lib/finance-datasets';

/**
 * The one place a person sees everything waiting on their decision.
 *
 * Every module already knows how to approve its own records; what was missing
 * was an answer to "what is on my desk?". Each block below therefore reuses
 * the predicate that the module's own action enforces, so the inbox can never
 * offer a decision the server would refuse - and never shows another
 * department's business.
 */

export const dynamic = 'force-dynamic';

type Actor = { username: string; name: string; role: string; dept: string };

export interface InboxItem {
  module: string;
  kind: string;
  id: string;
  title: string;
  amount: number | null;
  status: string;
  submittedBy: string;
  submittedAt: string;
  /** Where the decision is actually made, so the inbox never duplicates a form. */
  href: string;
  /** The record belongs to this account: the module will refuse their approval. */
  preparedByMe: boolean;
}

const short = (value: unknown) => String(value ?? '').slice(0, 120);

function row(
  module: string, kind: string, record: Record<string, unknown>, href: string,
  fields: { title?: string; amount?: unknown; status?: string; by?: string; at?: string } = {},
): InboxItem {
  const amount = fields.amount === undefined ? null : Number(fields.amount);
  return {
    module, kind,
    id: short(record.id),
    title: short(fields.title || record.title || record.subject || record.description || record.purpose || record.item || record.name || record.id),
    amount: Number.isFinite(amount as number) ? amount : null,
    status: short(fields.status || record.status),
    submittedBy: short(fields.by || record.createdBy || record.requestedBy || record.submittedBy || record.requester || record.empName),
    submittedAt: short(fields.at || record.createdDate || record.submittedDate || record.date || record.requestedAt || record.submittedAt),
    href,
    preparedByMe: false,
  };
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const user = auth.user as Actor;
  const actor = { username: auth.username, name: user?.name || '', role: user?.role || '', dept: user?.dept || '' };
  const admin = isSystemAdministrator(actor);
  const org = hasOrganizationAccess(actor);
  const db = await getDb();
  const items: InboxItem[] = [];
  const mine = (record: Record<string, unknown>) =>
    [record.createdBy, record.requestedBy, record.submittedBy, record.requester, record.employeeName]
      .some(value => normalizeAccess(value) === normalizeAccess(actor.username) || normalizeAccess(value) === normalizeAccess(actor.name));

  /* Events: Marketing reviews the event itself. */
  const marketingSeat = admin || isMarketingManager(actor);
  if (marketingSeat) {
    for (const event of queryAll(db, 'events')) {
      if (Number(event.softDeleted || 0)) continue;
      if (String(event.approvalStatus || '') !== 'Pending Review') continue;
      if (String(event.approvalStage || 'Marketing Review') !== 'Marketing Review') continue;
      const item = row('Events', 'Event approval', event, '/events/all', { title: short(event.title), amount: event.budget, by: short(event.eventManager || event.createdBy) });
      item.preparedByMe = mine(event);
      items.push(item);
    }
  }

  /* Event requests: a department asking for an event to be run. */
  if (admin || org || marketingSeat || inDepartment(actor, 'Events', 'Event Management')) {
    for (const request of queryAll(db, 'event_requests')) {
      if (!['Submitted', 'Under Review'].includes(String(request.status || ''))) continue;
      const item = row('Events', 'Event request', request, '/events/requests', { title: short(request.title), amount: request.estimatedBudget });
      item.preparedByMe = mine(request);
      items.push(item);
    }
  }

  /* Event money: the ceiling awaits the General Manager, advances move through
     Finance then the General Manager, and invoices wait on a verifier. */
  for (const allocation of queryAll(db, 'event_finance_allocations')) {
    if (String(allocation.status || '') !== 'Pending' || !isMainManager(actor)) continue;
    const event = queryAll(db, 'events').find(rowOf => String(rowOf.id) === String(allocation.eventId));
    const item = row('Event Finance', 'Budget release', {
      id: allocation.eventId, title: event?.title, createdBy: allocation.reviewedBy, createdDate: allocation.reviewDate,
    }, '/finance/event-finance', { amount: money(Number(allocation.amount)), status: 'Awaiting release' });
    items.push(item);
  }
  if (isFinanceManager(actor) || isMainManager(actor) || isFinanceOperator(actor) || admin) {
    for (const advance of queryAll(db, 'event_finance_advances')) {
      const status = String(advance.status || '');
      const wantsFinance = status === 'Requested' && (isFinanceManager(actor) || admin);
      const wantsManager = status === 'Verified' && (isMainManager(actor) || admin);
      if (!wantsFinance && !wantsManager) continue;
      const item = row('Event Finance', 'Cash advance', advance, '/finance/event-finance', {
        title: short(advance.purpose), amount: money(Number(advance.amount)),
        status: wantsFinance ? 'Awaiting Finance verification' : 'Awaiting General Manager approval',
      });
      item.preparedByMe = normalizeAccess(advance.requester) === normalizeAccess(actor.username);
      items.push(item);
    }
    for (const bill of queryAll(db, 'event_finance_bills')) {
      if (String(bill.status || '') !== 'Submitted') continue;
      if (!(isFinanceManager(actor) || inDepartment(actor, 'Finance', 'Accounting') || admin)) continue;
      const item = row('Event Finance', 'Invoice verification', bill, '/finance/event-finance', {
        title: short(bill.description), amount: money(Number(bill.amount)), status: 'Invoice awaiting verification',
      });
      item.preparedByMe = normalizeAccess(bill.uploadedBy) === normalizeAccess(actor.username);
      items.push(item);
    }
  }

  /* Purchasing: the manager's yes, then Finance placing the order. */
  for (const request of queryAll(db, 'purchase_requests')) {
    if (Number(request.isDeleted || 0)) continue;
    const status = String(request.status || '');
    const wantsManager = status === 'Pending Manager Approval' && canApprovePurchase(actor);
    const wantsFinance = status === 'Approved' && canProcessPurchase(actor);
    if (!wantsManager && !wantsFinance) continue;
    const item = row('Procurement', 'Purchase request', request, '/finance/purchases', {
      title: short(request.item || request.desc), amount: request.estCost,
      status: wantsManager ? 'Awaiting manager approval' : 'Approved, awaiting order',
    });
    item.preparedByMe = mine(request);
    items.push(item);
  }

  /* People: leave and service requests reach HR after the line manager. */
  const hrSeat = admin || isHrAdmin(actor) || inDepartment(actor, 'HR', 'Human Resources');
  if (hrSeat) {
    for (const leave of queryAll(db, 'leave_requests')) {
      if (String(leave.status || '') !== 'Pending') continue;
      const item = row('Human Resources', 'Leave request', leave, '/hr/leave', {
        title: `${short(leave.empName)} · ${short(leave.type)}`, status: 'Awaiting HR review', at: short(leave.appliedDate),
      });
      items.push(item);
    }
    for (const service of queryAll(db, 'hr_service_requests')) {
      if (String(service.status || '') !== 'Submitted') continue;
      items.push(row('Human Resources', 'Service request', service, '/hr/requests', { title: short(service.type), status: 'Awaiting HR' }));
    }
  }

  /* Projects: a change request waits on the project reviewer. */
  if (org || inDepartment(actor, 'Projects', 'Project Management', 'Finance', 'Accounting')) {
    for (const change of queryAll(db, 'project_change_requests')) {
      if (!['Pending', 'Submitted', 'Under Review'].includes(String(change.status || ''))) continue;
      const item = row('Projects', 'Change request', change, '/projects', { title: short(change.title), amount: change.proposedBudget });
      item.preparedByMe = mine(change);
      items.push(item);
    }
  }

  /* Finance. Each block mirrors the check the Finance action itself makes,
     so the item only appears for someone the server will let decide. */
  const same = (a: unknown, b: unknown) => !!String(a ?? '') && normalizeAccess(a) === normalizeAccess(b);
  const me = (value: unknown) => same(value, actor.username) || same(value, actor.name);
  /* Finance's own work queue goes to the Finance desk the pages show it to
     (Finance staff, or a system administrator), not to every account with
     organisation reach, which the server also accepts. */
  const financeStaff = isFinanceStaff(actor) && (admin || inDepartment(actor, 'Finance', 'Accounting'));
  const financeDecider = canProcessPurchase(actor);
  const q = (value: unknown) => '?q=' + encodeURIComponent(String(value ?? ''));

  /* Budget lines: a Draft becomes spendable once a different Finance manager signs it. */
  if (financeDecider) {
    for (const raw of queryAll(db, 'finance_budgets')) {
      if (Number(raw.isDeleted || 0)) continue;
      const budget = budgetCodec.fromRow(raw);
      if (budget.status !== 'Draft') continue;
      const item = row('Finance', 'Budget', { id: budget.id, createdBy: budget.createdBy, createdDate: budget.createdAt }, '/finance/budget' + q(budget.department), {
        title: `${short(budget.department)} · ${short(budget.fiscalYear)}${budget.description ? ' · ' + short(budget.description) : ''}`,
        amount: budget.totalAllocated, status: 'Awaiting Finance manager approval',
      });
      item.preparedByMe = me(budget.createdBy);
      items.push(item);
    }
  }

  /* Budget transfers: money moves once a Finance manager who did not ask approves. */
  if (financeDecider) {
    for (const transfer of listBudgetTransfers(db)) {
      if (transfer.status !== 'Pending') continue;
      const item = row('Finance', 'Budget transfer', { id: transfer.transferNo || transfer.id, createdBy: transfer.requestedBy, createdDate: transfer.requestedAt }, '/finance/budget' + q(transfer.fromDept), {
        title: `${short(transfer.fromDept)} to ${short(transfer.toDept)} · ${short(transfer.reason)}`,
        amount: transfer.amount, status: 'Awaiting Finance manager approval',
      });
      item.preparedByMe = me(transfer.requestedBy);
      items.push(item);
    }
  }

  /* Finance requests and procurement requisitions (the Requests and
     Procurement & LPO pages): the stages where Finance or a manager acts. */
  const workflow = queryAll(db, 'finance_workflow_records').flatMap(record => {
    try { return [{ kind: String(record.kind), data: JSON.parse(String(record.data)) as Record<string, unknown> }]; } catch { return []; }
  });
  const requestManager = org || (normalizeAccess(actor.role) === 'manager' && inDepartment(actor, 'Finance'));
  for (const { kind, data } of workflow) {
    const status = String(data.status || '');
    if (kind === 'requests') {
      const assignee = String(data.assignedTo || '');
      const step =
        status === 'Pending Manager Approval' && requestManager ? 'Awaiting manager approval'
        : !financeStaff ? ''
        : status === 'Submitted' ? 'Awaiting assignment in Finance'
        : status === 'Assigned' && me(assignee) ? 'Assigned to you for review'
        : status === 'Under Finance Review' && (!assignee || me(assignee)) ? 'Under your Finance review'
        : status === 'Approved' && !data.lpoNumber ? 'Approved, LPO to create'
        : status === 'LPO Created' ? 'LPO to upload'
        : status === 'Invoice Submitted' ? 'Invoice to review'
        : status === 'Invoice Under Review' ? 'Invoice awaiting approval'
        : status === 'Invoice Approved' ? 'Payment to process'
        : status === 'Payment Processing' ? 'Payment to confirm'
        : status === 'Payment Completed' ? 'Request to complete'
        : '';
      if (!step) continue;
      const item = row('Finance', 'Finance request', data, '/finance/requests' + q(data.id), {
        title: short(data.title || data.purpose), amount: Number(data.invoiceAmount || data.estimatedAmount) || undefined,
        status: step, by: short(data.submittedName || data.submittedBy), at: short(data.date),
      });
      item.preparedByMe = me(data.submittedBy);
      items.push(item);
    } else if (kind === 'procurement') {
      const step =
        status === 'Manager Approval' && String(data.mgrApproval || 'Pending') === 'Pending' && (org || canApproveDepartmentWorkflow(actor, data)) ? 'Awaiting manager approval'
        : !financeStaff ? ''
        : status === 'Finance Review' && String(data.finApproval || 'Pending') === 'Pending' ? 'Awaiting Finance review'
        : status === 'LPO Generated' ? 'Goods to confirm'
        : status === 'Goods Received' ? 'Invoice to submit'
        : status === 'Invoice Submitted' ? 'Invoice to verify'
        : status === 'Invoice Verified' ? 'Payment to record'
        : '';
      if (!step) continue;
      const items_ = Array.isArray(data.items) ? (data.items as { name?: string }[]).map(i => i?.name).filter(Boolean).join(', ') : '';
      const item = row('Finance', 'Purchase requisition', data, '/finance/procurement' + q(data.id), {
        title: short(items_ || data.justification || 'Purchase requisition'), amount: Number(data.lpoTotal || data.totalEstimated) || undefined,
        status: step, by: short(data.requesterName || data.requester), at: short(data.date),
      });
      item.preparedByMe = me(data.requester);
      items.push(item);
    }
  }

  /* Payables: supplier bills to post, payments needing a second Finance manager. */
  if (financeDecider) {
    const suppliers = new Map(queryAll(db, 'suppliers').map(s => [String(s.id), String(s.name || s.companyName || '')]));
    for (const bill of queryAll(db, 'supplier_invoices')) {
      if (String(bill.status || '') !== 'Submitted') continue;
      const item = row('Finance', 'Supplier bill', bill, '/finance/payables' + q(bill.invoiceNo), {
        title: `${short(bill.invoiceNo)} · ${short(suppliers.get(String(bill.supplierId)) || 'Supplier')}`,
        amount: bill.totalAmount, status: 'Awaiting approval and posting', at: short(bill.date),
      });
      item.preparedByMe = me(bill.createdBy);
      items.push(item);
    }
    for (const payment of queryAll(db, 'supplier_payments')) {
      if (String(payment.approvedBy || '') || ['Cancelled', 'Void', 'Voided', 'Allocated'].includes(String(payment.status || ''))) continue;
      const item = row('Finance', 'Supplier payment', payment, '/finance/payables' + q(payment.paymentNo), {
        title: `${short(payment.paymentNo)} · ${short(suppliers.get(String(payment.supplierId)) || 'Supplier')}`,
        amount: payment.amount, status: 'Awaiting second Finance manager', at: short(payment.date),
      });
      item.preparedByMe = me(payment.createdBy);
      items.push(item);
    }

    /* Petty cash expenses over the clerk's own authority. */
    for (const raw of queryAll(db, 'finance_petty_cash')) {
      if (Number(raw.isDeleted || 0)) continue;
      const entry = pettyCodec.fromRow(raw);
      if (entry.status !== 'Pending Approval') continue;
      const item = row('Finance', 'Petty cash expense', { id: entry.id, createdBy: entry.submittedBy, date: entry.date }, '/finance/pettycash' + q(entry.description), {
        title: short(entry.description), amount: entry.amount, status: 'Awaiting Finance manager approval',
      });
      item.preparedByMe = me(entry.submittedBy);
      items.push(item);
    }
  }

  /* Project budgets: Finance proposes, a Finance manager verifies, the General Manager releases. */
  if (financeStaff || isMainManager(actor)) {
    const allocations = new Map(queryAll(db, 'project_finance_allocations').map(a => [String(a.projectId), a]));
    for (const project of queryAll(db, 'projects')) {
      if (Number(project.isDeleted || 0)) continue;
      const allocation = allocations.get(String(project.id));
      const state = String(allocation?.status || '');
      if (allocation && String(allocation.settlementStatus || '') === 'Closed') continue;
      const step =
        state === 'Proposed' && isFinanceManager(actor) && !me(allocation?.verifiedBy) ? 'Proposed, awaiting Finance verification'
        : state === 'Verified' && isMainManager(actor) && !me(allocation?.releasedBy) ? 'Verified, awaiting release'
        : financeStaff && (state === 'Returned' || (!allocation && String(project.workflowStage || '').toLowerCase().includes('finance'))) ? 'Budget to propose'
        : '';
      if (!step) continue;
      items.push(row('Finance', 'Project budget', { id: project.id, createdDate: allocation?.createdDate || project.createdDate }, '/finance/project-budgets' + q(project.name), {
        title: short(project.name), amount: allocation ? Number(allocation.amount) / 100 : project.approvedBudget ?? project.estimatedBudget, status: step,
      }));
    }
  }

  /* VAT return: prepared in review, approved by a different Finance manager (same rule as the VAT page). */
  const vatManager = ['super admin', 'admin'].includes(String(actor.role).toLowerCase()) || (actor.dept === 'Finance' && String(actor.role).toLowerCase() === 'manager');
  if (vatManager) {
    for (const raw of queryAll(db, 'vat_workpapers')) {
      let paper: { id: string; periodStart: string; periodEnd: string; status: string; preparedBy: string; updatedAt: string };
      try { paper = JSON.parse(String(raw.data)); } catch { continue; }
      if (paper.status !== 'In Review') continue;
      const item = row('Finance', 'VAT return', { id: paper.id, createdBy: paper.preparedBy, date: paper.updatedAt }, '/finance/vat', {
        title: `VAT return ${short(paper.periodStart)} to ${short(paper.periodEnd)}`, status: 'Awaiting manager approval',
      });
      item.preparedByMe = me(paper.preparedBy);
      items.push(item);
    }
  }

  /* Work reports: the manager signs off what their team submitted. */
  for (const report of queryAll(db, 'work_reports')) {
    /* Same stages My Work Reports acts on: Administration reviews a submitted
       report, then the named manager approves one forwarded to them. */
    const status = String(report.status || '');
    const forManager = status === 'Pending Manager Approval' && normalizeAccess(report.managerUsername) === normalizeAccess(actor.username);
    const forReview = status === 'Submitted' && (org || normalizeAccess(report.managerUsername) === normalizeAccess(actor.username));
    if (!forManager && !forReview) continue;
    items.push(row('Work Reports', 'Work report', report, '/my-work-reports', {
      title: `${short(report.dept)} · ${short(report.periodKey)}`, status: forManager ? 'Awaiting your approval' : 'Awaiting review', at: short(report.submittedAt),
    }));
  }

  items.sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
  return NextResponse.json({ items, total: items.length, waitingOnMe: items.filter(item => !item.preparedByMe).length });
}
