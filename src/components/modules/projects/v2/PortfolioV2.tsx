'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { PageConfig } from '@/components/proto-v2/types';
import { navigateTo } from '@/lib/erp-routes';
import { portfolioEvm } from '@/lib/project-evm';
import { projectWorkspaceUrl } from '@/components/projects/ProjectWorkspacePanels';
import {
  HOME, PROJECT_TONE, aed, aedShort, budgetOf, dayText, isMe, listOf, notesFrom, projectStatus, reviewBody, useProjectsV2,
  type ProjectRow,
} from './shared';

/*
 * Projects · Projects & Portfolio in the approved design (06-Projects--portfolio.html).
 * Real projects from the shared register; earned value from project-evm.ts.
 * Status changes go through /api/projects/review (approval chain) only.
 */

const FLOW = ['Request', 'Department Manager', 'Finance', 'Strategic', 'Final Approval', 'Planning', 'Execution', 'Closure'];
const FLOW_AT: Record<string, string> = {
  draft: 'Request', returned: 'Request', 'dept-manager': 'Department Manager', finance: 'Finance', strategic: 'Strategic', final: 'Final Approval',
  approved: 'Planning', planned: 'Planning', 'in-progress': 'Execution', closure: 'Closure', completed: 'Closure',
};
const OPEN = (s: string) => !['Closed', 'Draft'].includes(s);
const fmt2 = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : '—');

export default function PortfolioV2({ initialTab }: { initialTab?: string }) {
  const { user, today, projects, tasks, evm, workspace, staff, post, notice } = useProjectsV2();
  const status = (p: ProjectRow) => projectStatus(p, evm.get(p.id), today);
  const cpi = (p: ProjectRow) => { const m = evm.get(p.id); return m && m.bac > 0 && m.ac > 0 ? m.cpi : NaN; };
  const spi = (p: ProjectRow) => { const m = evm.get(p.id); return m && m.bac > 0 && m.pv > 0 ? m.spi : NaN; };
  const progress = (p: ProjectRow) => Math.round(evm.get(p.id)?.progress ?? Number(p.completion || p.progress || 0));
  const mine = (p: ProjectRow) => isMe(user, p.pm) || isMe(user, p.owner) || listOf(p.team).some(t => isMe(user, t));
  const goal = (p: ProjectRow) => String(p.strategicRef || p.strategicAlignment || '').split('\n')[0].trim() || 'Not linked';
  const openCount = useMemo(() => {
    const milestones = workspace?.milestones ?? [];
    return (p: ProjectRow) => {
      const overdueTasks = tasks.filter(t => t.projectId === p.id && t.dueDate && String(t.dueDate) < today && !['Done', 'Completed'].includes(String(t.status))).length;
      const lateMilestones = milestones.filter(m => m.projectId === p.id && m.dueDate && m.dueDate < today && m.status !== 'Completed').length;
      return { overdueTasks, lateMilestones };
    };
  }, [tasks, workspace, today]);
  const templates = workspace?.templates ?? [];

  const config = useMemo<PageConfig<ProjectRow>>(() => ({
    title: 'Projects & Portfolio',
    purpose: 'Projects · every project with phase, progress, money and health in one list. "Mine" shows the ones I manage or work on',
    crumb: 'Projects & Portfolio',
    home: HOME,
    reportSection: 'Projects',
    icon: 'layers',
    titleFirst: true,
    initialTab,
    idOf: p => p.id,
    detailRef: p => String(p.projectNumber || p.code || p.id),
    detailTitle: p => p.name,
    statusOf: status,
    statusTone: PROJECT_TONE,
    flow: FLOW,
    flowAt: p => FLOW_AT[String(p.workflowStage || 'draft')] ?? 'Request',
    searchText: p => [p.name, p.code, p.projectNumber, p.pm, p.dept, goal(p)].join(' '),
    listTitle: 'Projects',
    emptyText: 'No projects yet. Use New project request to start one.',
    dateOf: p => String(p.startDate || ''),
    columns: [
      { key: 'name', label: 'Project' },
      { key: 'pm', label: 'Manager', kind: 'person', value: p => String(p.pm || '—') },
      { key: 'progress', label: 'Progress', kind: 'progress', value: p => `${progress(p)}%` },
      { key: 'budget', label: 'Budget', kind: 'money', value: p => (budgetOf(p) ? aed(budgetOf(p)) : '—') },
      { key: 'cpi', label: 'CPI', value: p => fmt2(cpi(p)) },
      { key: 'spi', label: 'SPI', value: p => fmt2(spi(p)) },
      { key: 'endDate', label: 'Finish', kind: 'date', value: p => dayText(p.endDate) },
      { key: 'status', label: 'Status', kind: 'status', value: status },
    ],
    kpis: list => {
      const active = list.filter(p => OPEN(status(p)) && status(p) !== 'In approval');
      const waiting = list.filter(p => status(p) === 'In approval').length;
      const budget = active.reduce((s, p) => s + budgetOf(p), 0);
      const spent = active.reduce((s, p) => s + (evm.get(p.id)?.ac ?? 0), 0);
      const pf = portfolioEvm(active.map(p => evm.get(p.id)!).filter(m => m && m.bac > 0));
      const delayed = list.filter(p => status(p) === 'Delayed');
      const month = today.slice(0, 7);
      const ms = (workspace?.milestones ?? []).filter(m => String(m.dueDate || '').startsWith(month) && list.some(p => p.id === m.projectId));
      const msDone = ms.filter(m => m.status === 'Completed').length;
      const hasEv = pf.bac > 0 && pf.ac > 0;
      return [
        { label: 'Active projects', value: String(active.length), note: waiting ? `${waiting} more waiting approval` : 'None waiting approval', tone: 'ok', icon: 'layers', tab: 'On track' },
        { label: 'Portfolio budget', value: budget ? aedShort(budget) : '—', note: budget ? `${aedShort(spent)} spent` : 'No budget on active projects', tone: 'ok', icon: 'wallet' },
        { label: 'Cost health (CPI)', value: hasEv ? fmt2(pf.cpi) : '—', note: hasEv ? 'Under 1.00 means over cost' : 'Needs costs on active projects', tone: hasEv && pf.cpi < 1 ? 'at' : 'ok', icon: 'db' },
        { label: 'Time health (SPI)', value: pf.bac > 0 && pf.pv > 0 ? fmt2(pf.spi) : '—', note: 'Under 1.00 means late', tone: pf.pv > 0 && pf.spi < 1 ? 'at' : 'ok', icon: 'clock' },
        { label: 'Delayed', value: String(delayed.length), note: delayed[0] ? `${delayed[0].name}` : 'Nothing past its finish date', tone: delayed.length ? 'cr' : 'ok', icon: 'alert', tab: 'Delayed' },
        { label: 'Milestones this month', value: ms.length ? `${msDone} of ${ms.length}` : '—', note: ms.length ? `${ms.length - msDone} still open` : 'No milestones due this month', tone: 'ok', icon: 'flag' },
      ];
    },
    panels: list => {
      const live = list.filter(p => ['On track', 'At risk', 'Delayed'].includes(status(p)) && Number.isFinite(spi(p)));
      const byGoal = new Map<string, number>();
      for (const p of list.filter(x => OPEN(status(x)))) byGoal.set(goal(p), (byGoal.get(goal(p)) || 0) + budgetOf(p) / 1000);
      return (
        <>
          <article className="pn">
            <header className="ph"><span className="pic"><Icon name="target" size={19} /></span><div><h3>Cost and time health</h3><p>Earned value: 1.00 is on plan</p></div></header>
            {live.length ? live.slice(0, 6).map(p => {
              const worst = Math.min(Number.isFinite(cpi(p)) ? cpi(p) : 9, spi(p));
              const tone = worst < 0.85 ? 'cr' : worst < 0.95 ? 'at' : 'ok';
              return (
                <div className="hbar" key={p.id}>
                  <span>{p.name} · CPI {fmt2(cpi(p))} · SPI {fmt2(spi(p))}</span>
                  <div><i className={tone} style={{ width: `${Math.max(4, Math.min(100, Math.round(worst * 100)))}%` }} /></div>
                  <b>{Math.round(Math.min(1, worst) * 100)}%</b>
                </div>
              );
            }) : <p className="muted">Health shows once projects in execution have a budget and dates.</p>}
          </article>
          {byGoal.size ? (
            <BarsPanel title="Budget by strategic goal" sub="AED thousand" icon="chart"
              items={[...byGoal].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value: Math.round(value) }))} />
          ) : (
            <article className="pn"><header className="ph"><span className="pic"><Icon name="chart" size={19} /></span><div><h3>Budget by strategic goal</h3><p>AED thousand</p></div></header><p className="muted">No open projects with a budget yet.</p></article>
          )}
        </>
      );
    },
    tabs: [
      { label: 'Mine', match: mine },
      ...['In approval', 'Planning', 'On track', 'At risk', 'Delayed', 'Closed'].map(s => ({ label: s, match: (p: ProjectRow) => status(p) === s })),
    ],
    filters: [
      { key: 'pm', label: 'Manager', value: p => String(p.pm || '—') },
      { key: 'phase', label: 'Phase', value: p => FLOW_AT[String(p.workflowStage || 'draft')] ?? 'Request' },
      { key: 'goal', label: 'Strategic goal', value: goal },
    ],
    views: [
      { label: 'Table' },
      { label: 'Cards', render: (rows, open) => rows.length ? (
        <div className="ccg">
          {rows.map(p => (
            <div className="cc" key={p.id} role="button" tabIndex={0} onClick={() => open(p)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(p); } }}>
              <div className="ccb">
                <div className="kt"><b>{p.name}</b><span className={`pill ${PROJECT_TONE[status(p)] || 'nu'}`}>{status(p)}</span></div>
                <div className="ccm"><span>{String(p.pm || 'No manager')}</span><span>{progress(p)}% done</span><span>{budgetOf(p) ? aedShort(budgetOf(p)) : 'No budget'}</span><span>Finish {dayText(p.endDate)}</span></div>
              </div>
            </div>
          ))}
        </div>
      ) : <div className="empty"><b>No projects match</b></div> },
      { label: 'Timeline', render: (rows, open) => {
        const dated = rows.filter(p => p.startDate && p.endDate);
        if (!dated.length) return <div className="empty"><b>No projects with start and finish dates</b></div>;
        const t0 = Math.min(...dated.map(p => Date.parse(String(p.startDate))));
        const t1 = Math.max(...dated.map(p => Date.parse(String(p.endDate))));
        const span = Math.max(1, t1 - t0);
        const months = Array.from({ length: 6 }, (_, i) => new Date(t0 + (span * i) / 6).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' }));
        return (
          <div className="pj-gw">
            <div className="pj-gh">Project</div><div className="pj-wk">{months.map(m => <i key={m}>{m}</i>)}</div>
            {dated.map(p => {
              const left = ((Date.parse(String(p.startDate)) - t0) / span) * 100;
              const width = Math.max(1, ((Date.parse(String(p.endDate)) - Date.parse(String(p.startDate))) / span) * 100);
              const tone = status(p) === 'Delayed' ? 'cr' : status(p) === 'Closed' ? 'ok' : '';
              return [
                <div key={p.id + 'l'} className="pj-gl" role="button" tabIndex={0} onClick={() => open(p)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(p); } }}>{p.name}</div>,
                <div key={p.id + 't'} className="pj-gt"><span className={`pj-gb ${tone}`} style={{ left: `${left}%`, width: `${width}%` }} title={`${dayText(p.startDate)} to ${dayText(p.endDate)}`} onClick={() => open(p)} /></div>,
              ];
            })}
          </div>
        );
      } },
    ],
    more: p => {
      const m = evm.get(p.id);
      const o = openCount(p);
      return [
        ['Phase', FLOW_AT[String(p.workflowStage || 'draft')] ?? 'Request'],
        ['Code', String(p.projectNumber || p.code || '—')],
        ['Approval chain', String(p.workflowStage || '') ? `${FLOW_AT[String(p.workflowStage)] ?? p.workflowStage}${p.currentApprover ? ' · ' + p.currentApprover : ''}` : 'Not in the approval flow'],
        ['Spent so far', m && m.ac ? aed(m.ac) : '—'],
        ['Forecast at finish (EAC)', m && m.bac > 0 && m.ac > 0 ? aed(m.eac) : '—'],
        ['Strategic goal', goal(p)],
        ['Tasks past due', String(o.overdueTasks)],
        ['Milestones past due', String(o.lateMilestones)],
        ['Department', String(p.dept || '—')],
        ['Sponsor', String(p.sponsor || '—')],
      ];
    },
    actions: [
      { label: 'Submit for approval', tone: 'primary', show: p => ['draft', 'returned'].includes(String(p.workflowStage || 'draft')) && (isMe(user, p.pm) || staff),
        run: p => void post('/api/projects/review', reviewBody(p, p.workflowStage === 'returned' ? 'Resubmit' : 'Submit'), 'Sent for approval') },
      { label: 'Open workspace', run: p => navigateTo('/projects/projects?project=' + encodeURIComponent(p.id)) },
      { label: 'Put on hold', show: p => ['approved', 'planned', 'in-progress'].includes(String(p.workflowStage)) && (isMe(user, p.pm) || staff) && p.status !== 'On Hold',
        ask: { title: 'Put on hold', submit: 'Put on hold', fields: [{ name: 'reason', label: 'Why is the project paused?', kind: 'textarea', required: true }] },
        run: (p, v) => void post('/api/projects/review', reviewBody(p, 'Hold', { reason: v?.reason || '' }), 'Project put on hold') },
      { label: 'Close project', tone: 'danger', show: p => p.workflowStage === 'in-progress' && (isMe(user, p.pm) || staff),
        ask: { title: 'Close project', submit: 'Send for closure', note: 'All tasks and milestones must be done. Closure goes to the final approver.',
          fields: [
            { name: 'comment', label: 'Outcome and handover', kind: 'textarea', required: true },
            { name: 'lessonsLearned', label: 'Lessons learned', kind: 'textarea' },
          ] },
        run: (p, v) => void post('/api/projects/review', reviewBody(p, 'Submit Closure', { comment: v?.comment || '', evidence: { lessonsLearned: v?.lessonsLearned || '' } }), 'Sent for closure') },
    ],
    canEdit: () => false,
    canDelete: () => 'Projects are kept for the record. Cancel them through the approval flow.',
    history: p => {
      try {
        const h = typeof p.workflowHistory === 'string' ? JSON.parse(p.workflowHistory) : p.workflowHistory;
        return (Array.isArray(h) ? h : []).slice().reverse().map((s: Record<string, unknown>) => ({ title: `${s.action} · ${s.stageName || s.stage || ''}`, meta: `${s.actor || ''} · ${String(s.date || '').slice(0, 16).replace('T', ' ')}${s.reason ? ' · ' + s.reason : ''}` }));
      } catch { return []; }
    },
    notes: notesFrom(notice),
    createLabel: 'New project request',
    extraButtons: [{
      label: 'Copy from template', icon: 'file',
      ...(templates.length ? { preset: { template: templates[0].name } } : { disabledReason: 'No project templates saved yet. Save one from a project workspace.' }),
    }],
    onCreate: () => {},
    form: {
      title: 'New project request',
      submit: 'Save draft',
      flowNote: 'Saved as a draft you manage. Use Submit for approval when the brief is complete.',
      sections: [
        { legend: 'Project', fields: [
          { name: 'name', label: 'Project name', required: true, wide: true },
          { name: 'category', label: 'Category', kind: 'select', options: ['Infrastructure', 'Visitor facility', 'Trail', 'Marine', 'Digital', 'Event', 'Other'] },
          { name: 'department', label: 'Department', kind: 'select', options: [String(user?.dept || 'Projects')] },
          { name: 'pm', label: 'Project manager', kind: 'select', options: [String(user?.name || user?.username || '')] },
          { name: 'sponsor', label: 'Sponsor' },
          { name: 'priority', label: 'Priority', kind: 'select', options: ['Low', 'Medium', 'High', 'Critical'] },
          ...(templates.length ? [{ name: 'template', label: 'Start from template', kind: 'select' as const, options: templates.map(t => t.name) }] : []),
        ] },
        { legend: 'Business case', fields: [
          { name: 'objectives', label: 'Objectives', kind: 'textarea', required: true, wide: true },
          { name: 'justification', label: 'Business justification', kind: 'textarea', required: true, wide: true },
          { name: 'scope', label: 'Scope', kind: 'textarea', required: true, wide: true },
          { name: 'successCriteria', label: 'Success criteria', kind: 'textarea', required: true, wide: true },
          { name: 'deliverables', label: 'Deliverables', kind: 'textarea', wide: true },
          { name: 'risks', label: 'Risks and mitigation', kind: 'textarea', wide: true },
          { name: 'strategicAlignment', label: 'Strategic goal', required: true },
        ] },
        { legend: 'Time and money', fields: [
          { name: 'startDate', label: 'Start date', kind: 'date', required: true },
          { name: 'endDate', label: 'End date', kind: 'date', required: true },
          { name: 'estimatedBudget', label: 'Estimated budget (AED)', kind: 'money', required: true },
          { name: 'fundingSource', label: 'Funding source' },
        ] },
      ],
      onSubmit: v => {
        const tpl = templates.find(t => t.name === v.template)?.data ?? {};
        const merged = { ...tpl, ...Object.fromEntries(Object.entries(v).filter(([, x]) => String(x).trim() !== '')) };
        void post(projectWorkspaceUrl, {
          kind: 'owned-project', ...merged, strategicRef: merged.strategicAlignment, estimatedBudget: Number(merged.estimatedBudget || 0),
        }, 'Draft project saved. Open it and use Submit for approval when ready.');
      },
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [projects, tasks, evm, workspace, user, staff, notice, initialTab, today]);

  return (
    <ProtoV2 label="Projects & Portfolio" theme="projects">
      <PageV2 config={config} rows={projects} />
    </ProtoV2>
  );
}
