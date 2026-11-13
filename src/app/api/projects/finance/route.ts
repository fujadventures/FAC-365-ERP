import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, queryAll, queryById, saveDb } from '@/lib/db';
import { inDepartment, isSystemAdministrator } from '@/lib/access-policy';
import { isFinanceStaff } from '@/lib/finance-access';
import { bumpDataStamp } from '@/app/api/sync/store';
import { writeAudit } from '@/lib/audit-store';
import { cents, int, isFinanceManager, isMainManager, money, selectRows } from '@/lib/event-finance';
import { projectFinanceSnapshot } from '@/lib/project-finance';

type DB = Awaited<ReturnType<typeof getDb>>;

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const clean = (value: unknown) => typeof value === 'string' ? value.trim() : '';

const actions = {
  allocate: 'Project budget proposed by Finance',
  verify: 'Project budget verified by Finance',
  release: 'Project budget released — start approved',
  return: 'Project budget returned for revision',
  linkLpo: 'LPO linked to the project',
  unlinkLpo: 'LPO unlinked from the project',
  close: 'Project closed financially by Finance',
} as const;

class ActionError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function requireAction(condition: unknown, error: string, status = 409): asserts condition {
  if (!condition) throw new ActionError(error, status);
}

function amount(value: unknown) {
  const raw = String(value ?? '');
  requireAction(/^\d{1,10}(\.\d{1,2})?$/.test(raw) && cents(raw) > 0, 'Enter a positive AED amount with up to two decimals.', 400);
  return cents(raw);
}

function readProject(db: DB, projectId: string) {
  const project = queryById(db, 'projects', projectId);
  return project && !project.isDeleted ? project : null;
}

/** An LPO may serve one module only, so it is never counted twice. */
function linkedElsewhere(db: DB, lpoKey: string) {
  return selectRows(db, 'SELECT eventId FROM event_finance_lpos WHERE lpoKey = ?', [lpoKey]).length > 0;
}

function canSee(user: Parameters<typeof isFinanceStaff>[0]) {
  return isFinanceStaff(user) || inDepartment(user, 'Projects', 'Project Management');
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const actor = { ...auth.user, username: auth.username };
  if (!canSee(auth.user)) return fail('Project budget access is required.', 403);
  const db = await getDb();
  const projectId = clean(req.nextUrl.searchParams.get('project'));
  const snapshot = projectFinanceSnapshot(db);
  const projects = queryAll(db, 'projects').filter(row => !row.isDeleted).map(row => {
    const detail = snapshot.detail(String(row.id));
    return {
      id: row.id, name: row.name, dept: row.dept, status: row.status, currency: row.currency || 'AED',
      workflowStage: row.workflowStage, budget: Number(row.approvedBudget ?? row.estimatedBudget ?? row.budget ?? 0),
      /* Finance reads this list to find the projects waiting on it, so each row
         carries where its own budget stands instead of making Finance open all
         of them one by one. */
      allocation: detail.allocation
        ? { status: detail.allocation.status, amount: money(detail.allocation.amount), settlementStatus: detail.allocation.settlementStatus }
        : null,
      awaitingFinance: !detail.allocation && String(row.workflowStage || '').toLowerCase().includes('finance'),
      blockers: detail.settlement.blockers,
    };
  });
  if (!projectId) return NextResponse.json({ projects, roles: roles(actor) });
  const project = projects.find(row => row.id === projectId);
  if (!project) return fail('Project not found.', 404);

  const detail = snapshot.detail(projectId);
  return NextResponse.json({
    projects, project, roles: roles(actor),
    allocation: detail.allocation, history: detail.history, totals: detail.totals,
    settlement: detail.settlement,
    // Display rows leave as AED; the engine keeps working in cents.
    lpos: detail.lpos.map(order => ({ ...order, actual: money(order.actual), committed: money(order.committed) })),
    lines: detail.lines, costs: detail.costs,
    budgets: snapshot.budgets.filter(budget => budget.status === 'Active' || budget.id === detail.allocation?.budgetId)
      .map(budget => ({
        id: budget.id, label: [budget.department, budget.fiscalYear, budget.fiscalMonth || 'Annual', budget.description].filter(Boolean).join(' · '),
        unallocated: money(cents(budget.remainingAmount) - snapshot.held(budget.id, projectId)),
      })),
    availableLpos: snapshot.orders.filter(order => !snapshot.links.some(link => link.lpoKey === order.key) && !linkedElsewhere(db, order.key)),
  });
}

function roles(actor: { role?: string; dept?: string; username?: string; name?: string }) {
  return {
    financeStaff: isFinanceStaff(actor),
    financeManager: isFinanceManager(actor),
    mainManager: isMainManager(actor),
  };
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
  } catch { return fail('Invalid request body.', 400); }

  const action = clean(body.action) as keyof typeof actions;
  if (!Object.hasOwn(actions, action)) return fail('Unknown action.');
  const projectId = clean(body.projectId);
  const operationId = clean(body.operationId);
  if (!/^[a-f0-9-]{36}$/i.test(operationId)) return fail('Missing operation reference.', 400);
  const auditId = 'project-finance:' + operationId;

  const db = await getDb();
  const project = readProject(db, projectId);
  if (!project) return fail('Project not found.', 404);
  const { user, username } = auth;
  const actor = { ...user, username };
  const allowed = action === 'allocate' || action === 'linkLpo' || action === 'unlinkLpo' ? isFinanceStaff(user)
    : action === 'verify' || action === 'close' ? isFinanceManager(actor)
    : action === 'release' ? isMainManager(actor)
    : isFinanceManager(actor) || isMainManager(actor);
  if (!allowed) return fail('You cannot perform this project finance action.', 403);

  const prior = queryById(db, 'project_activity', auditId);
  if (prior) return prior.projectId === projectId && prior.action === action && prior.user === username
    ? NextResponse.json({ ok: true }) : fail('Operation reference already used.', 409);

  const reason = clean(body.reason).slice(0, 500);
  const projectName = String(project.name || projectId);
  db.run('BEGIN');
  try {
    // Every balance is read inside the transaction, so two simultaneous
    // allocations cannot both pass the same budget check.
    const snapshot = projectFinanceSnapshot(db);
    const detail = snapshot.detail(projectId);
    const allocation = detail.allocation;
    requireAction(action === 'close' || allocation?.settlementStatus !== 'Closed', 'The project is financially closed.');
    const closedProject = ['Completed', 'Cancelled'].includes(String(project.status || ''));
    const isAed = (String(project.currency || 'AED')) === 'AED';

    /** The ceiling must still fit the Finance bucket it was drawn from. */
    const fitsBudget = (budgetId: string, value: number) => {
      const budget = snapshot.budgets.find(row => row.id === budgetId && row.status === 'Active');
      requireAction(budget, 'Select an active Finance budget.', 400);
      requireAction(Math.max(0, value - snapshot.charged(projectId, budget.id)) <=
        cents(budget.remainingAmount) - snapshot.held(budget.id, projectId),
      'This Finance budget has insufficient unallocated funds.');
    };
    const revision = detail.history.at(-1);

    if (action === 'allocate') {
      requireAction(isAed, 'Project budgets are held in AED.', 409);
      requireAction(!closedProject, 'Choose an open project.', 409);
      const value = amount(body.amount);
      requireAction(value >= cents(detail.totals.actual) + cents(detail.totals.committed),
        'The ceiling cannot be below the spend and commitments already recorded.', 400);
      fitsBudget(clean(body.budgetId), value);
      const remarks = clean(body.remarks).slice(0, 500);
      db.run('INSERT INTO project_finance_allocations (projectId, budgetId, amount, status, remarks) VALUES (?, ?, ?, ?, ?) ' +
        "ON CONFLICT(projectId) DO UPDATE SET budgetId = excluded.budgetId, amount = excluded.amount, status = 'Proposed', " +
        "remarks = excluded.remarks, verifiedBy = '', verifiedDate = '', releasedBy = '', releasedDate = ''",
      [projectId, clean(body.budgetId), value, 'Proposed', remarks]);
      const revisionNo = detail.history.reduce((max, row) => Math.max(max, int(row.revisionNo)), 0) + 1;
      db.run('INSERT INTO project_finance_allocation_versions (id, projectId, revisionNo, budgetId, amount, status, remarks, createdBy, createdDate) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [randomUUID(), projectId, revisionNo, clean(body.budgetId), value, 'Proposed', remarks, username, new Date().toISOString()]);
    } else if (action === 'verify' || action === 'release' || action === 'return') {
      requireAction(allocation, 'Finance must propose a budget before it can be decided.');
      const now = new Date().toISOString();
      if (action === 'verify') {
        requireAction(allocation.status === 'Proposed', 'Only a proposed budget can be verified by Finance.');
        requireAction(!allocation.verifiedBy || allocation.verifiedBy !== username || isSystemAdministrator(actor),
          'Another Finance manager must verify this budget.', 403);
        fitsBudget(allocation.budgetId, int(allocation.amount));
        db.run("UPDATE project_finance_allocations SET status = 'Verified', verifiedBy = ?, verifiedDate = ? WHERE projectId = ?",
          [username, now, projectId]);
        if (revision) db.run("UPDATE project_finance_allocation_versions SET status = 'Verified', verifiedBy = ? WHERE id = ?", [username, revision.id]);
      } else if (action === 'release') {
        requireAction(allocation.status === 'Verified', 'Finance must verify the budget before it can be released.');
        requireAction(!allocation.releasedBy || allocation.releasedBy !== username || isSystemAdministrator(actor),
          'Another approver must release a budget you verified.', 403);
        fitsBudget(allocation.budgetId, int(allocation.amount));
        db.run("UPDATE project_finance_allocations SET status = 'Released', releasedBy = ?, releasedDate = ? WHERE projectId = ?",
          [username, now, projectId]);
        if (revision) db.run("UPDATE project_finance_allocation_versions SET status = 'Released', releasedBy = ? WHERE id = ?", [username, revision.id]);
      } else {
        requireAction(['Proposed', 'Verified'].includes(String(allocation.status)), 'This budget does not await a Finance decision.');
        requireAction(reason, 'Enter the reason for returning this budget.', 400);
        db.run("UPDATE project_finance_allocations SET status = 'Returned', verifiedBy = '', verifiedDate = '', releasedBy = '', releasedDate = '' WHERE projectId = ?",
          [projectId]);
        if (revision) db.run("UPDATE project_finance_allocation_versions SET status = 'Returned', reason = ? WHERE id = ?", [reason, revision.id]);
      }
    } else if (action === 'linkLpo' || action === 'unlinkLpo') {
      requireAction(isAed, 'Project budgets are held in AED.', 409);
      const order = snapshot.orders.find(row => row.key === clean(body.lpoKey));
      requireAction(order, 'Select an LPO.', 400);
      if (action === 'linkLpo') {
        requireAction(allocation?.status === 'Released', 'Finance must release the project budget before an LPO is linked.');
        requireAction(!snapshot.links.some(link => link.lpoKey === order.key), 'This LPO is already linked to a project.');
        requireAction(!linkedElsewhere(db, order.key), 'This LPO already belongs to an event.');
        requireAction(order.actual + order.committed <= cents(detail.totals.available),
          'The LPO exceeds the available project budget.');
        db.run('INSERT INTO project_finance_lpos VALUES (?, ?, ?, ?)', [order.key, projectId, username, new Date().toISOString()]);
      } else {
        requireAction(reason, 'Enter the reason for unlinking this LPO.', 400);
        requireAction(snapshot.links.some(link => link.lpoKey === order.key && link.projectId === projectId),
          'This LPO is not linked to the project.');
        db.run('DELETE FROM project_finance_lpos WHERE lpoKey = ? AND projectId = ?', [order.key, projectId]);
      }
    } else {
      requireAction(allocation?.status === 'Released', 'Finance must release the project budget before it can be closed.');
      requireAction(!detail.settlement.closed, 'This project is already financially closed.');
      requireAction(!detail.settlement.blockers.length, 'Settlement is incomplete: ' + detail.settlement.blockers.join('; ') + '.');
      db.run("UPDATE project_finance_allocations SET settlementStatus = 'Closed', closedBy = ?, closedDate = ? WHERE projectId = ?",
        [username, new Date().toISOString(), projectId]);
    }

    db.run('INSERT INTO project_activity (id, projectId, user, action, details, date) VALUES (?, ?, ?, ?, ?, ?)',
      [auditId, projectId, username, action, [projectName, actions[action], reason && 'Reason: ' + reason].filter(Boolean).join(' · '),
        new Date().toISOString()]);
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    if (error instanceof ActionError) return fail(error.message, error.status);
    console.error('[projects/finance] update failed', error);
    return fail('The project finance update could not be saved.', 500);
  }

  saveDb();
  bumpDataStamp('project_activity', 'projects');
  await writeAudit({
    action: `project.finance_${action}`,
    actor: username,
    module: 'projects',
    target: projectId,
    details: `${actions[action]}${reason ? ` (${reason})` : ''}`,
    ip: req.headers.get('x-forwarded-for') || '',
  });
  return NextResponse.json({ ok: true });
}
