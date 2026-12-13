import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, queryAll, queryById, saveDb, upsert } from '@/lib/db';
import { inDepartment, normalizeAccess } from '@/lib/access-policy';
import { isFinanceStaff } from '@/lib/finance-access';
import { projectFinanceLines, projectReconciledCosts } from '@/lib/project-finance';
import { closeoutFinance } from '@/lib/project-closeout';
import { bumpDataStamp } from '@/app/api/sync/store';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const canLink = isFinanceStaff(auth.user);
  if (!canLink && !inDepartment(auth.user, 'Projects', 'Project Management')) return NextResponse.json({ error: 'Project budget access is required.' }, { status: 403 });
  const db = await getDb();
  const projects = queryAll(db, 'projects').filter(project => !project.isDeleted).map(project => ({
    id: project.id, name: project.name, dept: project.dept, currency: project.currency || 'AED', status: project.status, workflowStage: project.workflowStage,
    baseline: project.budgetBaseline ?? null, estimated: project.estimatedBudget ?? project.budget ?? null,
  }));
  const projectId = req.nextUrl.searchParams.get('project');
  if (projectId && !projects.some(project => project.id === projectId)) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
  const purchases = canLink && projectId ? queryAll(db, 'finance_purchase_postings')
    .filter(posting => !posting.projectId && posting.action === 'Commitment')
    .map(posting => ({ id: posting.id, requestId: posting.requestId, description: posting.description, amount: posting.amount, department: posting.department })) : [];
  const selected = projectId ? queryById(db, 'projects', projectId) : null;
  const closeout = selected && canLink && selected.workflowStage === 'closure' ? closeoutFinance(db, selected) : null;
  return NextResponse.json({ projects, purchases, canLink, financeCloseout: closeout && {
    canSign: inDepartment(auth.user, 'Finance', 'Accounting'), required: closeout.required, committed: closeout.committed, total: closeout.total,
    fingerprint: closeout.fingerprint, signoff: closeout.signoff,
  }, lines: projectId ? projectFinanceLines(db, projectId) : [],
    costs: projectId ? projectReconciledCosts(db, projectId) : [] });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!isFinanceStaff(auth.user)) return NextResponse.json({ error: 'Finance access is required to link a purchase.' }, { status: 403 });
  const input = await req.json().catch(() => null);
  const db = await getDb();
  const project = queryById(db, 'projects', String(input?.projectId || ''));
  if (input?.action === 'sign-closeout') {
    if (!inDepartment(auth.user, 'Finance', 'Accounting')) return NextResponse.json({ error: 'Finance team sign-off is required.' }, { status: 403 });
    if (!project || project.isDeleted || project.workflowStage !== 'closure') {
      return NextResponse.json({ error: 'This project is not awaiting closure.' }, { status: 409 });
    }
    const finance = closeoutFinance(db, project);
    if (!finance.required || finance.committed > 0 || input.fingerprint !== finance.fingerprint) {
      return NextResponse.json({ error: 'Refresh the closeout and resolve open commitments before signing off.' }, { status: 409 });
    }
    if (finance.signoff) return NextResponse.json(finance.signoff);
    const id = 'finance-closeout:' + project.id;
    const prior = queryById(db, 'project_workspace_records', id);
    const signoff = { fingerprint: finance.fingerprint, by: auth.user.name || auth.username, at: new Date().toISOString() };
    db.run('BEGIN');
    try {
      if (!upsert(db, 'project_workspace_records', { id, kind: 'finance-closeout', recordId: project.id, projectId: project.id,
        data: signoff, version: Number(prior?.version || 0) + 1 }) ||
        !upsert(db, 'project_activity', { id: randomUUID(), projectId: project.id, user: signoff.by,
          action: 'Finance signed off project closeout', details: String(project.currency || 'AED') + ' ' + finance.total, date: signoff.at })) {
        throw new Error('Write failed');
      }
      db.run('COMMIT');
    } catch {
      db.run('ROLLBACK');
      return NextResponse.json({ error: 'Could not save Finance sign-off.' }, { status: 500 });
    }
    saveDb();
    bumpDataStamp('project_workspace_records', 'project_activity');
    return NextResponse.json(signoff);
  }
  if (input?.action === 'confirm-cost' || input?.action === 'void-cost') {
    if (!project || project.isDeleted || ['Completed', 'Cancelled'].includes(String(project.status))) return NextResponse.json({ error: 'Choose an open project.' }, { status: 409 });
    const costs = projectReconciledCosts(db, String(project.id));
    const stamp = new Date().toISOString();
    const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';
    const voiding = input.action === 'void-cost';
    const prior = voiding ? costs.find(cost => cost.id === input.id) : null;
    const reason = text(input.reason, 500);
    if (voiding && (!prior || prior.voidedAt || !reason)) return NextResponse.json({ error: 'Select an active cost and enter a reason.' }, { status: 400 });
    const reference = text(input.reference, 120);
    const description = text(input.description, 500);
    const category = input.category;
    const date = text(input.date, 10);
    const amount = Math.round(Number(input.amount) * 100) / 100;
    if (!voiding && (!reference || !description || !['Labor', 'Other'].includes(category) || !Number.isFinite(amount) || amount <= 0 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) {
      return NextResponse.json({ error: 'Enter a reference, description, date and positive cost.' }, { status: 400 });
    }
    const matchesReference = (candidate: unknown) => normalizeAccess(candidate) === normalizeAccess(reference);
    if (!voiding && (costs.some(cost => !cost.voidedAt && matchesReference(cost.reference)) || projectFinanceLines(db, String(project.id)).some(line =>
      matchesReference(line.requestId) || matchesReference(line.actualInvoiceNo)))) {
      return NextResponse.json({ error: 'This reference is already included in the project budget.' }, { status: 409 });
    }
    const record = prior ? { ...prior, voidedAt: stamp, voidedBy: auth.username, voidReason: reason } :
      { id: randomUUID(), reference, description, category, date, amount, confirmedBy: auth.username };
    db.run('BEGIN');
    try {
      if (!upsert(db, 'project_workspace_records', { id: 'reconciled-cost:' + record.id, kind: 'reconciled-cost', recordId: record.id,
        projectId: project.id, data: record, version: prior ? 2 : 1 }) ||
        !upsert(db, 'project_activity', { id: randomUUID(), projectId: project.id, user: auth.user.name || auth.username,
          action: voiding ? 'Voided reconciled cost' : 'Confirmed project cost', details: record.reference, date: stamp })) throw new Error('Write failed');
      db.run('COMMIT');
    } catch {
      db.run('ROLLBACK');
      return NextResponse.json({ error: 'Could not save the cost.' }, { status: 500 });
    }
    saveDb();
    bumpDataStamp('project_activity', 'project_workspace_records');
    return NextResponse.json(record);
  }
  const posting = queryById(db, 'finance_purchase_postings', String(input?.postingId || ''));
  if (!project || project.isDeleted || !posting || posting.action !== 'Commitment') return NextResponse.json({ error: 'Select a project and a Finance commitment.' }, { status: 400 });
  if (posting.projectId === project.id) return NextResponse.json({ ok: true });
  if (posting.projectId) return NextResponse.json({ error: 'This purchase already belongs to another project.' }, { status: 409 });
  if (projectReconciledCosts(db, String(project.id)).some(cost => !cost.voidedAt && [posting.requestId, posting.actualInvoiceNo].some(ref => normalizeAccess(ref) === normalizeAccess(cost.reference)))) {
    return NextResponse.json({ error: 'This reference is already included in reconciled costs.' }, { status: 409 });
  }
  if ((project.currency || 'AED') !== 'AED' || ['Completed', 'Cancelled'].includes(String(project.status))) {
    return NextResponse.json({ error: 'Choose an open project with AED as its currency.' }, { status: 409 });
  }
  db.run('UPDATE finance_purchase_postings SET projectId = ?, projectLinkedBy = ?, projectLinkedAt = ? WHERE id = ? AND (projectId IS NULL OR projectId = \'\')',
    [String(project.id), auth.username, new Date().toISOString(), String(posting.id)]);
  saveDb();
  bumpDataStamp('finance_purchase_postings');
  return NextResponse.json({ ok: true });
}

