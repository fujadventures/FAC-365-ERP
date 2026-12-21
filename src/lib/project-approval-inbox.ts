/*
 * One approval inbox for the Projects department (Projects V2, Phase 1):
 * project approvals and stage gates from the project workflow and change
 * requests waiting for a decision. Payment certificates and timesheets join in
 * Phase 2. Out-of-office cover uses the shared approval delegations.
 */

export type DueBucket = 'Overdue' | 'Today' | 'Within 4 days' | 'Later' | 'No due date';

const day = (s: string) => Date.parse(`${String(s).slice(0, 10)}T00:00:00Z`);

/** Which due bucket an item falls in, by Asia/Dubai calendar date. */
export function dueBucket(due: string | undefined | null, today: string): DueBucket {
  if (!due || !Number.isFinite(day(due))) return 'No due date';
  const diff = Math.round((day(due) - day(today)) / 86400000);
  if (diff < 0) return 'Overdue';
  if (diff === 0) return 'Today';
  if (diff <= 4) return 'Within 4 days';
  return 'Later';
}

export interface InboxItem {
  id: string; kind: 'Project' | 'Stage gate' | 'Change request'; ref: string; title: string; projectId: string; project: string;
  amount: number; requestedBy: string; status: 'Waiting for me' | 'With others' | 'Approved' | 'Returned';
  stage: string; approver: string; due: string; bucket: DueBucket; chain: string[]; onBehalfOf?: string;
}

interface ProjectLike {
  id: string; name?: string; code?: string; projectNumber?: string; workflowStage?: string; status?: string;
  currentApprover?: string; approverDueDate?: string; submittedBy?: string; submittedAt?: string;
  estimatedBudget?: number; approvedBudget?: number; budget?: number; returnedReason?: string; workflowHistory?: unknown;
}
export interface ChangeLike { id: string; projectId: string; status?: string; title?: string; reason?: string; requestedBy?: string; requestedAt?: string; costImpact?: number; amount?: number; ref?: string }

const APPROVAL = ['dept-manager', 'finance', 'strategic', 'final'];
const STAGE_NAME: Record<string, string> = { 'dept-manager': 'Department Manager', finance: 'Finance', strategic: 'Strategic', final: 'Final Approval', closure: 'Closure review' };

/**
 * Inbox rows. `mayAct(project, what)` says whether this user (or someone they stand
 * in for) may decide the item: a project approval stage, a closure gate or a change
 * request. The caller uses the same rules as the route that takes the decision.
 */
export function inboxItems(input: {
  projects: ProjectLike[]; changes: ChangeLike[]; today: string;
  mayAct: (p: ProjectLike, what: { kind: 'approval' | 'closure' | 'change'; change?: ChangeLike }) => { allowed: boolean; onBehalfOf?: string };
  approvedRecently?: (p: ProjectLike) => boolean;
}): InboxItem[] {
  const items: InboxItem[] = [];
  const byId = new Map(input.projects.map(p => [p.id, p]));
  for (const p of input.projects) {
    const stage = String(p.workflowStage || '');
    const ref = String(p.projectNumber || p.code || p.id);
    const amount = Number(p.estimatedBudget || p.approvedBudget || p.budget || 0);
    const base = { projectId: p.id, project: String(p.name || ref), ref, amount, requestedBy: String(p.submittedBy || ''), chain: ['Submitted', 'Department Manager', 'Finance', 'Strategic', 'Final Approval'] };
    if (APPROVAL.includes(stage) || stage === 'closure') {
      const who = input.mayAct(p, { kind: stage === 'closure' ? 'closure' : 'approval' });
      items.push({
        ...base, id: `prj:${p.id}`, kind: stage === 'closure' ? 'Stage gate' : 'Project', title: String(p.name || ref),
        status: who.allowed ? 'Waiting for me' : 'With others', stage: STAGE_NAME[stage] || stage,
        approver: String(p.currentApprover || STAGE_NAME[stage] || ''), due: String(p.approverDueDate || ''),
        bucket: dueBucket(p.approverDueDate, input.today), onBehalfOf: who.onBehalfOf,
      });
    } else if (stage === 'returned') {
      items.push({ ...base, id: `prj:${p.id}`, kind: 'Project', title: String(p.name || ref), status: 'Returned', stage: 'Returned', approver: '', due: '', bucket: 'No due date' });
    } else if (input.approvedRecently?.(p)) {
      items.push({ ...base, id: `prj:${p.id}`, kind: 'Project', title: String(p.name || ref), status: 'Approved', stage: 'Approved', approver: '', due: '', bucket: 'No due date' });
    }
  }
  for (const c of input.changes) {
    const p = byId.get(c.projectId);
    const st = String(c.status || '');
    const status: InboxItem['status'] | null = /pending|submitted|review/i.test(st) ? 'With others' : /approved/i.test(st) ? 'Approved' : /return|reject/i.test(st) ? 'Returned' : null;
    if (!status) continue;
    const who = p && status === 'With others' ? input.mayAct(p, { kind: 'change', change: c }) : { allowed: false };
    items.push({
      id: `chg:${c.id}`, kind: 'Change request', ref: String(c.ref || c.id), title: String(c.title || c.reason || 'Change request'),
      projectId: c.projectId, project: String(p?.name || c.projectId), amount: Number(c.costImpact ?? c.amount ?? 0),
      requestedBy: String(c.requestedBy || ''), status: who.allowed ? 'Waiting for me' : status, stage: 'Change review',
      approver: '', due: '', bucket: 'No due date', chain: ['Raised', 'Project Manager', 'Department Manager'],
    });
  }
  return items;
}
