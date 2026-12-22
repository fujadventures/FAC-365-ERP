'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormSection, PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { portfolioEvm } from '@/lib/project-evm';
import { projectHealth, projectMetrics } from '@/lib/project-health';
import { availableActions, projectRolesForUser, STAGE_LABELS, submissionReadiness } from '@/lib/project-workflow';
import type { ProjectTemplate } from '@/lib/project-workspace';
import type { ProjectTask } from '@/types';
import { useERP } from '@/context/ERPContext';
import {
  act, Bars, CardsView, CLOSE_FIELDS, CLOSE_NOTE, closeBody, CLOSED, dayText, goto, historyOf, HOME, iso, mayClose, money, Panel, PRIORITIES, reviewBody, short, stampText, sum, TimelineView,
  todayIso, toneOfRatio, useProjects, type CardFace, type Prj, type Rec, type Values,
} from './shared';

/*
 * Projects · Projects & Portfolio (06-Projects--portfolio.html).
 * The real `projects` register without IT projects. CPI and SPI are the existing
 * earned-value calculation; a figure with nothing behind it shows "—".
 * Someone from another department sees only the projects they manage (`own`).
 */

interface Data { tasks: ProjectTask[]; costs: Rec[]; milestones: Rec[]; templates: ProjectTemplate[]; settings: Record<string, string> }
const EMPTY: Data = { tasks: [], costs: [], milestones: [], templates: [], settings: {} };
const loadSettings = () => apiJson<{ settings: Record<string, string> }>('/api/settings/public').then(r => r.settings || {});
const loadAll = async (): Promise<Data> => {
  const [tasks, costs, milestones, workspace, settings] = await Promise.all([
    apiJson<ProjectTask[]>('/api/data?table=project_tasks'), apiJson<{ costs: Rec[] }>('/api/projects/costs'),
    apiJson<{ milestones: Rec[] }>('/api/projects/milestones'), apiJson<{ templates: ProjectTemplate[] }>('/api/projects/workspace'), loadSettings(),
  ]);
  return { tasks, costs: costs.costs, milestones: milestones.milestones, templates: workspace.templates || [], settings };
};
const loadOwn = async (): Promise<Data> => {
  const [workspace, settings] = await Promise.all([apiJson<{ tasks: ProjectTask[] }>('/api/projects/workspace?mine=1'), loadSettings()]);
  return { ...EMPTY, tasks: workspace.tasks, settings };
};

const CATEGORIES = ['Infrastructure', 'Digital', 'Tourism product', 'Facilities'];
export const GOALS = ['Visitor growth', 'Safety', 'Digital services', 'Staff welfare', 'Visitor experience'];
export const DEPARTMENTS = ['Projects', 'Destinations', 'Events', 'Exploration', 'Marketing', 'Training', 'Strategy', 'Finance', 'HR', 'Administration'];
const FUNDING = ['Department budget', 'Capital fund', 'Grant'];
const TONE: Record<string, Tone> = { 'On track': 'ok', 'At risk': 'at', Delayed: 'cr', Planning: 'nu', 'In approval': 'in', 'On hold': 'at', Closed: 'nu' };
const COPIED = ['category', 'priority', 'objectives', 'justification', 'scope', 'successCriteria', 'deliverables', 'risks', 'strategicGoal', 'fundingSource'];
const STAGE_STEP: Record<string, string> = {
  draft: 'Request', returned: 'Request', rejected: 'Request', 'dept-manager': 'Department Manager', finance: 'Finance', strategic: 'Strategic',
  final: 'Final Approval', approved: 'Planning', planned: 'Planning', 'in-progress': 'Execution', closure: 'Closure', completed: 'Closure',
};
const budgetOf = (p: Prj) => Number(p.approvedBudget ?? p.budgetBaseline ?? p.estimatedBudget ?? p.budget ?? 0) || 0;
const goalOf = (p: Prj) => String(p.strategicRef || p.strategicAlignment || '').trim();
const isOpenStage = (p: Prj) => ['draft', 'returned', 'rejected'].includes(p.workflowStage || 'draft') && !CLOSED.includes(p.status);

export default function PortfolioV2({ own = false }: { own?: boolean }) {
  const { currentUser } = useERP();
  const page = useProjects(own ? loadOwn : loadAll, EMPTY);
  const { data, projects, projectLabel, person, people, save, isMe, staff, runs } = page;
  const today = todayIso();
  const atRisk = Number(data.settings.projectAtRiskPct) || 10;

  const config = useMemo<PageConfig<Prj>>(() => {
    const metrics = new Map(projects.map(p => [p.id, projectMetrics(p, data.tasks, data.costs, today)]));
    const m = (p: Prj) => metrics.get(p.id)!;
    const health = (p: Prj) => projectHealth(p, m(p), atRisk, today);
    const cpi = (p: Prj) => m(p).ac > 0 ? m(p).cpi.toFixed(2) : '—';
    const spi = (p: Prj) => m(p).pv > 0 && !['In approval', 'Planning'].includes(health(p)) ? m(p).spi.toFixed(2) : '—';
    const running = (p: Prj) => !['Closed', 'In approval'].includes(health(p));
    const team = (p: Prj): string[] => Array.isArray(p.team) ? p.team : String(p.team || '').split(',').map(name => name.trim());
    const mine = (p: Prj) => [p.pm, p.lead, ...team(p)].some(isMe) || data.tasks.some(t => t.projectId === p.id && isMe(t.assignee));
    const actor = { name: currentUser?.name || '', username: currentUser?.username || '', role: currentUser?.role || '', dept: currentUser?.dept || '', roles: projectRolesForUser(currentUser || {}) };
    const may = (p: Prj, action: string) => (availableActions({ project: p, actor }) as string[]).includes(action);
    const step = (p: Prj, action: string, message: string, extra: Rec = {}) => save('review', reviewBody(p, action, extra), message);
    const phase = (p: Prj) => STAGE_LABELS[p.workflowStage || 'draft'] || p.status;
    const notes = page.extras<Prj>(p => p.id, p => p.id);
    const face = (p: Prj): CardFace => ({
      id: p.id, title: p.name, ref: p.code || p.projectNumber, status: health(p), tone: TONE[health(p)], progress: m(p).progress,
      lines: [['Manager', person(p.pm)], ['Budget', money(budgetOf(p))], ['CPI / SPI', `${cpi(p)} / ${spi(p)}`], ['Finish', dayText(p.endDate)]],
    });
    const copies = new Map<string, Values>([
      ...data.templates.map((t): [string, Values] => [t.name, t.data]),
      ...projects.map((p): [string, Values] => [`Project: ${projectLabel(p.id)}`, { ...(p as unknown as Values), strategicGoal: goalOf(p) }]),
    ]);

    const values = (p: Prj): Values => ({
      name: p.name, category: p.category || '', dept: p.dept || '', pm: p.pm ? person(p.pm) : '', sponsor: String((p as unknown as Rec).sponsor || ''), priority: p.priority || '',
      objectives: p.objectives || '', justification: p.justification || '', scope: p.scope || '', successCriteria: p.successCriteria || '',
      deliverables: p.deliverables || '', risks: p.risks || '', strategicGoal: goalOf(p), startDate: iso(p.startDate), endDate: iso(p.endDate),
      budget: String(p.estimatedBudget ?? p.budget ?? ''), fundingSource: p.fundingSource || '',
    });
    const fields = (v: Values): Rec => {
      const rest: Rec = { ...v };
      delete rest.template;
      delete rest.copying;
      if (staff) return rest;
      // A manager from another department saves through the owner's route.
      return { ...rest, kind: 'owned-project', estimatedBudget: v.budget, strategicAlignment: v.strategicGoal, costType: v.fundingSource === 'Capital fund' ? 'Capital' : 'Operating',
        budgetBreakdown: JSON.stringify([{ id: 'BB-1', category: 'Project', amount: Number(v.budget) || 0 }]) };
    };
    const create = (v: Values) => staff ? act('register', { action: 'create', ...fields(v) }) : act('workspace', fields(v));
    const project: FormSection = { legend: 'Project', fields: [
      { name: 'name', label: 'Project name', required: true, wide: true },
      ...(staff ? [
        { name: 'category', label: 'Category', kind: 'select' as const, options: CATEGORIES, required: true },
        { name: 'dept', label: 'Department', kind: 'select' as const, options: DEPARTMENTS, required: true },
        { name: 'pm', label: 'Project manager', kind: 'select' as const, options: people, required: true },
        { name: 'sponsor', label: 'Sponsor', kind: 'select' as const, options: people, required: true },
        { name: 'priority', label: 'Priority', kind: 'select' as const, options: PRIORITIES, required: true },
      ] : []),
    ] };
    const reasons: FormSection = { legend: 'Case', fields: [
      { name: 'objectives', label: 'Objectives', kind: 'textarea', required: true, wide: true },
      { name: 'justification', label: 'Business justification', kind: 'textarea', required: true, wide: true },
      { name: 'scope', label: 'Scope', kind: 'textarea', required: true, wide: true },
      { name: 'successCriteria', label: 'Success criteria', kind: 'textarea', required: true, wide: true },
      // The approval chain refuses a project without these two, so the form asks for them.
      { name: 'deliverables', label: 'Deliverables', kind: 'textarea', required: true, wide: true },
      { name: 'risks', label: 'Risks and how we handle them', kind: 'textarea', required: true, wide: true },
      { name: 'strategicGoal', label: 'Strategic goal', kind: 'select', options: GOALS, required: true },
    ] };
    const plan: FormSection = { legend: 'Time and money', fields: [
      { name: 'startDate', label: 'Start date', kind: 'date', required: true },
      { name: 'endDate', label: 'End date', kind: 'date', required: true },
      { name: 'budget', label: 'Estimated budget (AED)', kind: 'money', required: true },
      { name: 'fundingSource', label: 'Funding source', kind: 'select', options: FUNDING, required: true },
    ] };
    const files = staff ? [{ name: 'files', label: 'Business case', kind: 'file' as const, wide: true }] : [];

    return {
      title: 'Projects & Portfolio',
      purpose: 'Projects · every project with phase, progress, money and health in one list. "Mine" shows the ones I manage or work on',
      crumb: 'Projects & Portfolio', home: HOME, icon: 'layers', titleFirst: true,
      idOf: p => p.id, detailRef: p => p.code || p.projectNumber || p.id, detailTitle: p => p.name,
      statusOf: p => p.status, stageOf: health, statusTone: TONE, dateOf: p => iso(p.startDate),
      searchText: p => [p.name, p.code, p.projectNumber, person(p.pm), health(p), p.desc, p.category, goalOf(p)].join(' '),
      listTitle: 'Projects', onRefresh: page.reload,
      emptyText: own ? 'You do not manage a project yet.' : 'No projects yet. Raise the first one with New project request.',
      firstTab: own ? 'Mine' : undefined,
      columns: [
        { key: 'name', label: 'Project' },
        { key: 'pm', label: 'Manager', kind: 'person', value: p => person(p.pm) },
        { key: 'progress', label: 'Progress', kind: 'progress', value: p => `${m(p).progress}%` },
        { key: 'budget', label: 'Budget', kind: 'money', value: p => money(budgetOf(p)) },
        { key: 'cpi', label: 'CPI', kind: 'num', value: cpi },
        { key: 'spi', label: 'SPI', kind: 'num', value: spi },
        { key: 'endDate', label: 'Finish', kind: 'date' },
        { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const active = list.filter(running);
        const waiting = list.filter(p => health(p) === 'In approval').length;
        const all = portfolioEvm(active.map(m));
        const budget = sum(active, budgetOf);
        const delayed = list.filter(p => health(p) === 'Delayed');
        const ids = new Set(list.map(p => p.id));
        const due = data.milestones.filter(x => ids.has(String(x.projectId)) && iso(x.forecastDate || x.baselineDate).startsWith(today.slice(0, 7)));
        const done = due.filter(x => x.status === 'Done').length;
        return [
          { label: 'Active projects', value: String(active.length), note: waiting ? `${waiting} more waiting approval` : `${list.length} in total`, tone: 'in', icon: 'brief', tab: 'All' },
          { label: 'Portfolio budget', value: active.length ? short(budget) : '—', note: `${short(all.ac)} spent`, tone: budget && all.ac > budget ? 'cr' : 'ok', icon: 'wallet' },
          { label: 'Cost health (CPI)', value: all.ac > 0 ? all.cpi.toFixed(2) : '—', note: all.ac > 0 ? 'Under 1.00 means over cost' : 'No payments recorded yet', tone: all.ac > 0 ? toneOfRatio(all.cpi) : 'nu', icon: 'coins' },
          { label: 'Time health (SPI)', value: all.pv > 0 ? all.spi.toFixed(2) : '—', note: all.pv > 0 ? 'Under 1.00 means late' : 'No running plan yet', tone: all.pv > 0 ? toneOfRatio(all.spi) : 'nu', icon: 'clock' },
          { label: 'Delayed', value: String(delayed.length), note: delayed[0]?.name || 'Nothing late', tone: delayed.length ? 'cr' : 'ok', icon: 'alert', tab: 'Delayed' },
          { label: 'Milestones this month', value: due.length ? `${done} of ${due.length}` : '0', note: due.length ? `${due.length - done} still open` : 'None due this month', tone: due.length > done ? 'at' : 'ok', icon: 'flag' },
        ];
      },
      tabs: [
        { label: 'Mine', match: mine },
        ...['In approval', 'Planning', 'On track', 'At risk', 'Delayed', 'Closed'].map(label => ({ label, match: (p: Prj) => health(p) === label })),
      ],
      filters: [
        { key: 'manager', label: 'Manager', value: p => person(p.pm) },
        { key: 'phase', label: 'Phase', value: phase },
        { key: 'goal', label: 'Strategic goal', value: goalOf },
      ],
      panels: list => {
        const active = list.filter(running);
        const measured = active.filter(p => m(p).pv > 0 && health(p) !== 'Planning').sort((a, b) => m(a).spi - m(b).spi).slice(0, 6);
        const goals = new Map<string, number>();
        active.forEach(p => goals.set(goalOf(p) || 'Not linked', (goals.get(goalOf(p) || 'Not linked') || 0) + budgetOf(p)));
        const ranked = [...goals].sort((a, b) => b[1] - a[1]).slice(0, 6);
        return <>
          <Panel title="Cost and time health" sub="Earned value: 1.00 is on plan" icon="chart" empty={!measured.length && 'Health appears once a running project has dates, a budget and tasks.'}>
            <Bars items={measured.map(p => ({ key: p.id, label: `${p.name} · CPI ${cpi(p)} · SPI ${spi(p)}`, share: m(p).spi, text: m(p).spi.toFixed(2), tone: toneOfRatio(m(p).spi) }))} />
          </Panel>
          <Panel title="Budget by strategic goal" sub="Active projects" icon="target" empty={!ranked.length && 'No active projects yet.'}>
            <Bars items={ranked.map(([label, amount]) => ({ label, share: amount / Math.max(1, ranked[0][1]), text: short(amount), tone: 'in' }))} />
          </Panel>
        </>;
      },
      views: [
        { label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={face} /> },
        { label: 'Timeline', render: (list, open) => <TimelineView legend="The dark part of a bar is the work done. The dashed line is today."
          rows={list.map(p => ({ id: p.id, label: p.name, sub: `${dayText(p.startDate)} to ${dayText(p.endDate)}`, start: iso(p.startDate), end: iso(p.endDate), tone: TONE[health(p)], progress: m(p).progress, open: () => open(p) }))} /> },
      ],
      flow: ['Request', 'Department Manager', 'Finance', 'Strategic', 'Final Approval', 'Planning', 'Execution', 'Closure'],
      flowStage: p => STAGE_STEP[p.workflowStage || 'draft'] || 'Execution',
      createLabel: 'New project request', onCreate: () => undefined,
      extraButtons: [{ label: 'Copy from template', icon: 'clip', preset: { copying: 'yes' }, disabledReason: copies.size ? undefined : 'Nothing to copy yet: there are no templates or projects.' }],
      form: {
        title: 'New project request', submit: 'Save and submit for approval',
        sections: [project, reasons, { ...plan, fields: [...plan.fields, { name: 'template', label: 'Start from template', kind: 'select', options: ['Blank', ...copies.keys()] }, ...files] }],
        flowNote: 'Request → Department Manager → Finance → Strategic → Final Approval → Planning → Execution → Closure',
        hint: v => v.copying && !v.template ? <p className="fnote">Choose what to copy under Start from template. It fills only the fields you left empty.</p> : null,
        onValue: (name, v) => {
          const source = name === 'template' ? copies.get(v.template) : undefined;
          return source ? Object.fromEntries(COPIED.filter(key => !v[key] && source[key]).map(key => [key, String(source[key])])) : {};
        },
        onDraft: async v => { const made = await create(v); if (!made.error) await page.reload(); return { error: made.error, message: 'Saved as draft' }; },
        onSubmit: async v => {
          const made = await create(v);
          if (made.error) return { error: made.error };
          const sent = await act('review', { projectId: made.data?.id, action: 'Submit', expectedStage: 'draft', expectedStatus: 'Draft', expectedHistoryLength: 0 });
          await page.reload();
          // The project exists now, so the form closes either way: a second try would create it twice.
          return { message: sent.error ? `Saved as draft, not submitted: ${sent.error}` : 'Submitted to the Department Manager' };
        },
      },
      edit: {
        title: 'Edit project', submit: 'Save changes', sections: [project, reasons, { ...plan, fields: [...plan.fields, ...files] }], values,
        onSave: (p, v) => {
          const body = fields(v);
          if (v.pm === person(p.pm)) delete body.pm;
          return staff ? save('register', { ...body, action: 'update', id: p.id }, 'Project saved') : save('workspace', { ...body, id: p.id }, 'Project saved');
        },
      },
      canEdit: p => !CLOSED.includes(p.status) && (staff ? runs(p.id) : isMe(p.pm) && isOpenStage(p)),
      actions: [
        { label: 'Open workspace', tone: 'primary', show: () => staff, run: p => goto('/projects/workspace?project=' + encodeURIComponent(p.id)) },
        { label: 'Submit for approval', show: p => isOpenStage(p) && (isMe(p.pm) || may(p, 'Submit') || may(p, 'Resubmit')), run: p => {
          const missing = submissionReadiness(p);
          if (missing.length) return { message: `Use Edit to fill in: ${missing.join(', ')}` };
          return step(p, (p.workflowStage || 'draft') === 'draft' ? 'Submit' : 'Resubmit', 'Submitted for approval');
        } },
        { label: 'Start planning', show: p => p.workflowStage === 'approved' && (isMe(p.pm) || may(p, 'Start Planning')), run: p => step(p, 'Start Planning', 'Planning started') },
        { label: 'Start work', show: p => p.workflowStage === 'planned' && (isMe(p.pm) || may(p, 'Start Execution')), run: p => step(p, 'Start Execution', 'The project is running') },
        { label: 'Resume', show: p => may(p, 'Resume'), run: p => step(p, 'Resume', 'The project is running again') },
        { label: 'Put on hold', show: p => running(p) && may(p, 'Hold'),
          ask: { title: 'Put on hold', submit: 'Put on hold', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
          run: (p, v) => step(p, 'Hold', 'Project put on hold', { reason: v?.reason }) },
        { label: 'Close project', show: p => mayClose(p) && (isMe(p.pm) || may(p, 'Submit Closure')),
          ask: { title: 'Close project', submit: 'Send for closure', note: CLOSE_NOTE, initial: p => ({ finalDeliverables: p.finalDeliverables || p.deliverables || '' }), fields: CLOSE_FIELDS },
          run: (p, v = {}) => save('review', closeBody(p, v), 'Sent for closure') },
      ],
      ...(staff ? notes : {}),
      history: p => [
        ...historyOf(p).slice().reverse().map(h => ({ title: [h.action, h.stageName, h.reason || h.comment].filter(Boolean).join(' · '), meta: `${person(h.actor)} · ${stampText(h.date)}` })),
        ...notes.history(p),
      ],
      more: p => [
        ['Department', p.dept || '—'], ['Phase', phase(p)], ['Priority', p.priority || '—'], ['Sponsor', String((p as unknown as Rec).sponsor || '—')], ['Category', p.category || '—'],
        ['Start', dayText(p.startDate)], ['Strategic goal', goalOf(p) || '—'], ['Funding source', p.fundingSource || '—'],
        ['Actual cost', money(m(p).ac)], ['Forecast at finish', m(p).ac > 0 ? money(m(p).eac) : '—'],
        ['Objectives', p.objectives || '—'], ['Scope', p.scope || '—'], ['Success criteria', p.successCriteria || '—'],
      ],
    };
  // `page` changes only when its data does.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, currentUser, today, atRisk, own]);

  return <ProtoV2 label="Projects & Portfolio"><PageV2 key={own ? 'mine' : 'all'} config={config} rows={projects} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
