'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, RowAction, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { APPROVAL_STAGE_IDS, availableActions, currentStageId, PROJECT_ROLE_LABELS, projectRolesForUser, STAGE_LABELS } from '@/lib/project-workflow';
import { changeStage, costImpact, costText, type Change } from './ChangesV2';
import { average, dayText, daysBetween, HOME, iso, isProjectsStaff, money, plural, reviewBody, short, stampText, sum, todayIso, useProjects, type Prj, type Rec } from './shared';

/*
 * Projects · Approvals (06-Projects--approvals.html).
 * One inbox over the existing decision routes: the project approval chain, stage
 * gates, change requests, project requests and timesheets. Each decision is made
 * by that record's own API, which checks who may take it. Payments are decided
 * in Finance, so they are not listed here.
 */

interface Item {
  id: string; title: string; type: string; projectId: string; project: string; amount: number; amountText: string; by: string;
  stage: 'Waiting for me' | 'With others' | 'Approved' | 'Returned' | 'Rejected'; with: string; since: string; decidedAt: string; decidedBy: string; reason: string;
  can: string[]; route: string; body: (decision: string, reason: string) => Rec; facts: [string, string][];
}
interface Review { id: string; projectId: string; stageName: string; action: string; actor: string; reason: string; comment: string; date: string }
interface Data { queue: { project: Prj; actions: string[] }[]; changes: Change[]; requests: Rec[]; timesheets: Rec[]; reviews: Review[] }
const EMPTY: Data = { queue: [], changes: [], requests: [], timesheets: [], reviews: [] };
const loadQueue = async (): Promise<Data> => ({ ...EMPTY, queue: await apiJson<Data['queue']>('/api/projects/review') });
const loadAll = async (): Promise<Data> => {
  const [queue, changes, requests, time, reviews] = await Promise.all([
    apiJson<Data['queue']>('/api/projects/review'), apiJson<Change[]>('/api/data?table=project_change_requests'),
    apiJson<{ requests: Rec[] }>('/api/projects/requests'), apiJson<{ timesheets: Rec[] }>('/api/projects/timesheets'),
    apiJson<Review[]>('/api/data?table=project_reviews'),
  ]);
  return { queue, changes, requests: requests.requests, timesheets: time.timesheets, reviews };
};

const TONE: Record<string, Tone> = { 'Waiting for me': 'at', 'With others': 'in', Approved: 'ok', Returned: 'nu', Rejected: 'cr' };
const DECIDED: Record<string, Item['stage']> = {
  Approve: 'Approved', Return: 'Returned', 'Request Clarification': 'Returned', Reject: 'Rejected', 'Approve Closure': 'Approved', 'Return Closure': 'Returned',
  'Approve Budget Increase': 'Approved', 'Reject Budget Increase': 'Rejected',
};
const REASON: FormField[] = [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }];
const text = (value: unknown) => String(value ?? '');

export default function ApprovalsV2() {
  const { currentUser } = useERP();
  const staff = isProjectsStaff(currentUser);
  const page = useProjects(staff ? loadAll : loadQueue, EMPTY);
  const { data, projects, projectLabel, person, people, save, isMe, manager, runs } = page;
  const today = todayIso();

  const rows = useMemo<Item[]>(() => {
    const items: Item[] = [];
    const visible = new Set(projects.map(p => p.id));
    const actor = { name: currentUser?.name || '', username: currentUser?.username || '', role: currentUser?.role || '', dept: currentUser?.dept || '', roles: projectRolesForUser(currentUser || {}) };
    const base = { decidedAt: '', decidedBy: '', reason: '', with: '', can: [] as string[], facts: [] as Item['facts'] };
    const sinceOf = (p: Prj) => { const steps = p.workflowHistory as unknown; const list = typeof steps === 'string' ? (() => { try { return JSON.parse(steps); } catch { return []; } })() : steps; return Array.isArray(list) && list.length ? text(list[list.length - 1].date) : text(p.submittedAt); };
    const fromProject = (p: Prj, type: string, can: string[], name: string, amount: number, actions: Record<string, string>): Item => ({
      ...base, id: `${type}:${p.id}`, title: name, type, projectId: p.id, project: p.name, amount, amountText: money(amount), by: text(p.submittedBy || p.pm),
      stage: can.length ? 'Waiting for me' : 'With others', with: STAGE_LABELS[currentStageId(p)] || PROJECT_ROLE_LABELS[p.currentApprover as keyof typeof PROJECT_ROLE_LABELS] || '', since: sinceOf(p), can,
      route: 'review', body: (decision, reason) => reviewBody(p, actions[decision] || decision, { reason, comment: reason, ...(decision === 'Delegate' ? { delegateTo: reason, reason: '', comment: '' } : {}) }),
      facts: [['Stage', STAGE_LABELS[currentStageId(p)] || '—'], ['Department', p.dept || '—'], ['Project manager', person(p.pm)], ['Objectives', p.objectives || '—'], ['Funding source', p.fundingSource || '—'], ['Strategic goal', p.strategicAlignment || '—'],
        ['Dates', `${dayText(p.startDate)} to ${dayText(p.endDate)}`], ['Decide by', dayText(p.approverDueDate)]],
    });
    const cost = (p: Prj) => Number(p.estimatedBudget ?? p.budget) || 0;

    // The server's own queue says what this person may decide; it includes IT projects waiting for them.
    data.queue.forEach(({ project, actions }) => items.push(fromProject(project, 'Project approval', [...actions.filter(a => ['Approve', 'Return', 'Reject'].includes(a)), 'Delegate'], project.name, cost(project), {})));
    const queued = new Set(data.queue.map(entry => entry.project.id));
    projects.forEach(p => {
      const stage = currentStageId(p);
      const may = availableActions({ project: p, actor }) as string[];
      if (APPROVAL_STAGE_IDS.includes(stage) && !queued.has(p.id) && p.status !== 'On Hold') items.push(fromProject(p, 'Project approval', [], p.name, cost(p), {}));
      if (stage === 'closure') items.push(fromProject(p, 'Stage gate', may.includes('Approve Closure') ? ['Approve', 'Return'] : [], `Close ${p.name}`, Number(p.approvedBudget ?? cost(p)), { Approve: 'Approve Closure', Return: 'Return Closure' }));
      if (p.pendingBudgetIncrease) items.push(fromProject(p, 'Stage gate', may.includes('Approve Budget Increase') ? ['Approve', 'Reject'] : [], `Budget increase for ${p.name}`, Number(p.pendingBudgetIncrease) || 0, { Approve: 'Approve Budget Increase', Reject: 'Reject Budget Increase' }));
    });

    data.changes.filter(c => visible.has(c.projectId)).forEach(c => {
      const stage = changeStage(c);
      if (stage === 'Draft' && !c.decidedAt) return;
      const mine = stage === 'In review' && manager && !isMe(c.requestedBy);
      items.push({ ...base, id: c.id, title: c.title, type: 'Change request', projectId: c.projectId, project: projectLabel(c.projectId), amount: costImpact(c), amountText: costText(costImpact(c)), by: c.requestedBy,
        stage: stage === 'In review' ? mine ? 'Waiting for me' : 'With others' : stage === 'Approved' ? 'Approved' : stage === 'Rejected' ? 'Rejected' : 'Returned', with: 'Manager', since: c.requestedAt,
        decidedAt: c.decidedAt || '', decidedBy: c.decidedBy, reason: c.decisionReason, can: mine ? ['Approve', 'Return', 'Reject'] : [], route: 'change-request',
        body: (decision, reason) => ({ action: 'decide', id: c.id, decision: { Approve: 'Approved', Return: 'Returned', Reject: 'Rejected' }[decision], reason }),
        facts: [['Change type', c.type], ['Reason', c.description || '—'], ['Risk if we say no', c.impactRisk || '—']] });
    });
    data.requests.filter(r => ['In approval', 'Approved', 'Rejected'].includes(text(r.status))).forEach(r => {
      const mine = r.status === 'In approval' && manager && (!isMe(r.requestedBy) || currentUser?.role === 'Super Admin');
      items.push({ ...base, id: text(r.id), title: text(r.title), type: 'Project request', projectId: text(r.projectId), project: '—', amount: Number(r.estimate) || 0, amountText: money(Number(r.estimate) || 0), by: text(r.requestedBy),
        stage: r.status === 'In approval' ? mine ? 'Waiting for me' : 'With others' : r.status as Item['stage'], with: 'Manager', since: text(r.submittedAt), decidedAt: text(r.decidedAt), decidedBy: text(r.decidedBy), reason: text(r.decisionReason),
        can: mine ? ['Approve', 'Reject'] : [], route: 'requests', body: (decision, reason) => ({ action: decision.toLowerCase(), id: r.id, reason }),
        facts: [['Ref', text(r.ref)], ['Department', text(r.dept) || '—'], ['Score', `${Number(r.totalScore) || 0} / 100`], ['Expected benefit', text(r.benefit) || '—']] });
    });
    data.timesheets.filter(s => ['Submitted', 'Approved', 'Rejected'].includes(text(s.status)) && visible.has(text(s.projectId))).forEach(s => {
      const mine = s.status === 'Submitted' && runs(s.projectId) && !isMe(s.person);
      items.push({ ...base, id: text(s.id), title: `Timesheet of ${person(s.person)}, week of ${dayText(s.weekStart, false)}`, type: 'Timesheet', projectId: text(s.projectId), project: projectLabel(s.projectId), amount: 0, amountText: `${Number(s.hours) || 0} h`, by: text(s.person),
        stage: s.status === 'Submitted' ? mine ? 'Waiting for me' : 'With others' : s.status === 'Approved' ? 'Approved' : 'Returned', with: 'Project manager', since: text(s.updatedAt || s.createdAt || s.weekStart),
        decidedAt: text(s.approvedAt), decidedBy: text(s.approvedBy), reason: text(s.reason), can: mine ? ['Approve', 'Return'] : [], route: 'timesheets',
        body: (decision, reason) => ({ action: decision === 'Approve' ? 'approve' : 'reject', id: s.id, reason }), facts: [['What was done', text(s.description) || '—']] });
    });
    // Decisions already taken in the approval chain, with the time each step took.
    const last = new Map<string, string>();
    [...data.reviews].sort((a, b) => text(a.date).localeCompare(text(b.date))).forEach(r => {
      const since = last.get(r.projectId) || r.date;
      last.set(r.projectId, r.date);
      const project = projects.find(p => p.id === r.projectId);
      if (!DECIDED[r.action] || !project) return;
      const gate = r.action.includes('Closure') || r.action.includes('Budget');
      items.push({ ...base, id: r.id, title: gate ? `${r.action.split(' ').slice(1).join(' ')} of ${project.name}` : `${project.name} · ${r.stageName}`, type: gate ? 'Stage gate' : 'Project approval', projectId: r.projectId, project: projectLabel(r.projectId),
        amount: cost(project), amountText: money(cost(project)), by: text(project.submittedBy || project.pm), stage: DECIDED[r.action], since, decidedAt: r.date, decidedBy: r.actor, reason: r.reason || r.comment, route: '', body: () => ({}), facts: [['Stage', r.stageName || '—']] });
    });
    const rank = ['Waiting for me', 'With others'];
    return items.sort((a, b) => Number(rank.includes(b.stage)) - Number(rank.includes(a.stage)) || rank.indexOf(a.stage) - rank.indexOf(b.stage)
      || (rank.includes(a.stage) ? a.since.localeCompare(b.since) : b.decidedAt.localeCompare(a.decidedAt)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, currentUser]);

  const config = useMemo<PageConfig<Item>>(() => {
    const month = today.slice(0, 7);
    const act = (decision: string, message: string, extra: Partial<RowAction<Item>>): RowAction<Item> => ({
      label: decision, show: r => r.can.includes(decision), run: (r, v) => save(r.route, r.body(decision, v?.reason || v?.person || ''), message), ...extra,
    });
    return {
      title: 'Approvals',
      purpose: 'Projects · project approvals, stage gates, change requests, payments and timesheets waiting for a decision',
      crumb: 'Approvals', home: HOME, icon: 'checks', titleFirst: true,
      idOf: r => r.id, detailRef: r => r.type, detailTitle: r => r.title, statusOf: r => r.stage, statusTone: TONE, dateOf: r => iso(r.decidedAt || r.since),
      searchText: r => [r.title, r.type, r.project, person(r.by), r.stage, r.with].join(' '),
      listTitle: 'Waiting', emptyText: 'Nothing is waiting for a decision.', onRefresh: page.reload,
      columns: [
        { key: 'title', label: 'Item' }, { key: 'type', label: 'Type' }, { key: 'project', label: 'Project' }, { key: 'amount', label: 'Amount', kind: 'num', value: r => r.amountText },
        { key: 'by', label: 'Requested by', kind: 'person', value: r => person(r.by) }, { key: 'stage', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const mine = list.filter(r => r.stage === 'Waiting for me');
        const others = list.filter(r => r.stage === 'With others');
        const approved = list.filter(r => r.stage === 'Approved' && iso(r.decidedAt).startsWith(month));
        // A project passes several stages in a month; its money counts once.
        const approvedOnce = [...new Map(approved.map(r => [r.type === 'Project approval' ? r.projectId : r.id, r])).values()];
        const returned = list.filter(r => r.stage === 'Returned');
        const oldest = Math.max(0, ...mine.filter(r => r.since).map(r => daysBetween(iso(r.since), today)));
        const holders = [...new Set(others.map(r => r.with).filter(Boolean))];
        const speed = list.filter(r => r.decidedAt && r.since).map(r => Math.max(0, (Date.parse(r.decidedAt) - Date.parse(r.since)) / 86400000)).filter(Number.isFinite);
        const value = sum([...mine, ...others], r => r.amount);
        return [
          { label: 'Waiting for me', value: String(mine.length), note: mine.length ? `Oldest ${plural(oldest, 'day')}` : 'Nothing waiting', tone: mine.length ? 'at' : 'ok', icon: 'inbox', tab: 'Waiting for me' },
          { label: 'With others', value: String(others.length), note: holders.length === 1 ? `At ${holders[0]}` : others.length ? `At ${holders.length} approvers` : 'None', tone: 'in', icon: 'users', tab: 'With others' },
          { label: 'Approved this month', value: String(approved.length), note: approved.length ? short(sum(approvedOnce, r => r.amount)) : 'None yet', tone: 'ok', icon: 'check', tab: 'Approved' },
          { label: 'Returned', value: String(returned.length), note: returned[0]?.reason || 'None returned', tone: returned.length ? 'cr' : 'ok', icon: 'undo', tab: 'Returned' },
          { label: 'Average time', value: speed.length ? `${average(speed).toFixed(1)} days` : '—', note: 'Target 3 days', tone: speed.length && average(speed) > 3 ? 'cr' : 'ok', icon: 'clock' },
          { label: 'Value waiting', value: mine.length + others.length ? short(value) : '—', note: `${plural(mine.length + others.length, 'item')} open`, tone: 'nu', icon: 'coins' },
        ];
      },
      tabs: [
        { label: 'Waiting for me', match: r => r.stage === 'Waiting for me' }, { label: 'With others', match: r => r.stage === 'With others' },
        { label: 'Approved', match: r => r.stage === 'Approved' }, { label: 'Returned', match: r => ['Returned', 'Rejected'].includes(r.stage) },
      ],
      firstTab: 'Waiting for me',
      filters: [
        { key: 'type', label: 'Type', value: r => r.type }, { key: 'project', label: 'Project', value: r => r.project },
        { key: 'amount', label: 'Amount', value: r => r.amount >= 1e6 ? 'AED 1M and above' : r.amount >= 1e5 ? 'AED 100K to 1M' : 'Under AED 100K', options: ['Under AED 100K', 'AED 100K to 1M', 'AED 1M and above'] },
      ],
      actions: [
        act('Approve', 'Approved', { tone: 'primary', ask: { title: 'Approve', submit: 'Approve', fields: [{ name: 'reason', label: 'Comment (optional)', kind: 'textarea' }] } }),
        act('Return', 'Returned', { ask: { title: 'Return', submit: 'Return', fields: REASON } }),
        act('Reject', 'Rejected', { tone: 'danger', ask: { title: 'Reject', submit: 'Reject', fields: REASON } }),
        act('Delegate', 'Delegated', { ask: { title: 'Delegate this approval', submit: 'Delegate', note: 'That person can decide it only if they hold the same approver role.', fields: [{ name: 'person', label: 'Delegate to', kind: 'select', options: people, required: true }] } }),
      ],
      documents: page.extras<Item>(r => r.type === 'Project approval' ? r.projectId : r.id, r => r.projectId).documents,
      history: r => [
        ...(r.decidedAt ? [{ title: [r.stage, r.reason].filter(Boolean).join(' · '), meta: `${person(r.decidedBy)} · ${stampText(r.decidedAt)}` }] : []),
        ...(r.since ? [{ title: r.stage === 'With others' && r.with ? `Waiting at ${r.with}` : 'Sent for a decision', meta: `${person(r.by)} · ${stampText(r.since)}` }] : []),
      ],
      more: r => [...r.facts, ...(r.reason ? [['Decision note', r.reason] as [string, string]] : [])],
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, today, staff]);

  return <ProtoV2 label="Approvals"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
