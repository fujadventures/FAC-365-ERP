'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiFetch } from '@/lib/api-client';
import { ISSUE_KINDS, LEVELS, parseList, residualScore, reviewOverdue, type Decision, type ProjectRiskRow, type ResponseAction } from '@/lib/project-risks';
import { HOME, aed, dayText, isMe, notesFrom, useProjectsV2 } from './shared';

/*
 * Projects · Risks & Issues in the approved design (06-Projects--risks.html).
 * Register in project_risks; every change goes through /api/projects/risks
 * (role, expected status, one activity line). Score = likelihood × impact,
 * 15 or more is high. Projects that break a health rule get an "Auto" issue.
 */

type Risk = ProjectRiskRow & { project: string };
const TONE: Record<string, Tone> = { Open: 'at', Watching: 'in', Escalated: 'cr', Closed: 'ok' };
const FLOW = ['Raised', 'Owner plan', 'Watching', 'Closed'];
const API = '/api/projects/risks';
const scoreTone = (s: number): Tone => (s >= 15 ? 'cr' : s >= 9 ? 'at' : 'ok');

/** Score before and after the plan, and the plan's actions (approved mock B4). */
function ScoreAndPlan({ r, canAct, send }: { r: Risk; canAct: boolean; send: (action: string, fields: Record<string, unknown>) => Promise<unknown> }) {
  const [text, setText] = useState('');
  const [due, setDue] = useState('');
  const after = residualScore(r);
  const actions = parseList<ResponseAction>(r.responses);
  const open = r.status !== 'Closed' && canAct;
  return (
    <section className="pj-sec" aria-label="Score and plan">
      <div className="pj-sc2">
        <div><small>Before plan</small><b>{r.score ?? 0}</b><small>{r.likelihood} × {r.impact}</small></div>
        <div><small>After plan</small><b>{after ?? '—'}</b><small>{after == null ? 'Not set yet' : `${r.residualLikelihood} × ${r.residualImpact}`}</small></div>
      </div>
      <h4 style={{ marginTop: 14 }}>Plan actions</h4>
      {actions.length ? (
        <div className="tw"><table className="t"><thead><tr><th>Action</th><th>Owner</th><th>Due</th><th>Status</th></tr></thead><tbody>
          {actions.map(a => (
            <tr key={a.id}><td>{a.text}</td><td>{a.owner}</td><td>{dayText(a.due)}</td>
              <td>{open ? (
                <select aria-label={`Status of ${a.text}`} value={a.status} onChange={e => void send('response-status', { responseId: a.id, status: e.target.value })}>
                  {['Open', 'In progress', 'Done'].map(s => <option key={s}>{s}</option>)}
                </select>
              ) : <span className={`pill ${a.status === 'Done' ? 'ok' : 'in'}`}>{a.status}</span>}</td></tr>
          ))}
        </tbody></table></div>
      ) : <p className="muted">No plan actions yet.</p>}
      {open ? (
        <div className="pj-add">
          <input aria-label="New plan action" placeholder="Add a plan action" value={text} onChange={e => setText(e.target.value)} />
          <input aria-label="Due date for the plan action" type="date" value={due} onChange={e => setDue(e.target.value)} style={{ flex: '0 0 150px' }} />
          <button className="btn btn-secondary btn-xs" disabled={!text.trim() || !due} onClick={() => { void send('add-response', { text, due }); setText(''); setDue(''); }}><Icon name="plus" size={15} />Add</button>
        </div>
      ) : null}
    </section>
  );
}

export default function RisksV2() {
  const { user, today, projects, tasks, staff, post, notice, setNotice } = useProjectsV2();
  const [rows, setRows] = useState<Risk[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(API);
      const d = await r.json().catch(() => null);
      if (!r.ok) { setNotice({ text: d?.error || 'Could not load risks and issues.', tone: 'cr' }); return; }
      setRows(d.risks);
    } catch { setNotice({ text: 'Could not reach the server.', tone: 'cr' }); }
    finally { setLoading(false); }
  }, [setNotice]);
  useEffect(() => { void load(); }, [load]);

  const act = useCallback(async (r: Risk, action: string, fields: Record<string, unknown> = {}, done?: string) => {
    const res = await post(API, { action, id: r.id, expected: r.status, fields }, done);
    if (res) await load();
    return res;
  }, [post, load]);

  const canAct = useCallback((r: Risk) => {
    const p = projects.find(x => x.id === r.projectId);
    return staff || isMe(user, r.owner) || isMe(user, p?.pm);
  }, [projects, staff, user]);
  const myProjects = useMemo(() => projects.filter(p => staff || isMe(user, p.pm) || String(p.team || '').toLowerCase().includes(String(user?.name || '~').toLowerCase())), [projects, staff, user]);
  const taskTitle = useCallback((id: string) => { const t = tasks.find(x => x.id === id); return String(t?.title || t?.task || id); }, [tasks]);

  const config = useMemo<PageConfig<Risk>>(() => ({
    title: 'Risks & Issues',
    purpose: 'Projects · risks that may happen and issues that already did, each with a score, owner and plan',
    crumb: 'Risks & Issues',
    home: HOME,
    reportSection: 'Projects',
    icon: 'alert',
    titleFirst: true,
    idOf: r => r.id,
    detailRef: r => String(r.ref || r.id),
    detailTitle: r => r.title,
    statusOf: r => r.status,
    statusTone: TONE,
    flow: FLOW,
    flowAt: r => (r.status === 'Closed' ? 'Closed' : r.status === 'Watching' ? 'Watching' : r.plan ? 'Owner plan' : 'Raised'),
    searchText: r => [r.title, r.ref, r.project, r.owner, r.plan].join(' '),
    listTitle: 'Risks and issues',
    emptyText: 'No risks or issues recorded. Use Add risk or issue.',
    dateOf: r => String(r.createdAt || ''),
    columns: [
      { key: 'title', label: 'Item', value: r => `${r.title}${r.sourceRule ? ' · Auto' : ''}` },
      { key: 'type', label: 'Type' },
      { key: 'project', label: 'Project' },
      { key: 'score', label: 'Score', kind: 'num', value: r => String(r.score ?? 0) },
      { key: 'owner', label: 'Owner', kind: 'person', value: r => String(r.owner || '—') },
      { key: 'reviewDate', label: 'Review', kind: 'date', value: r => dayText(r.reviewDate) },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    kpis: list => {
      const open = list.filter(r => r.status !== 'Closed');
      const risks = open.filter(r => r.type === 'Risk');
      const issues = open.filter(r => r.type === 'Issue');
      const high = open.filter(r => Number(r.score) >= 15);
      const late = open.filter(r => reviewOverdue(r, today));
      const month = today.slice(0, 7);
      const closed = list.filter(r => r.status === 'Closed' && parseList<Decision>(r.decisions).some(d => String(d.when).startsWith(month) && /^Closed|^Happened/.test(d.text)));
      const decisions = list.reduce((s, r) => s + parseList<Decision>(r.decisions).length, 0);
      return [
        { label: 'Open risks', value: String(risks.length), note: risks.length ? `${risks.filter(r => r.status === 'Watching').length} being watched` : 'No open risks', tone: 'at', icon: 'alert', tab: 'Risk' },
        { label: 'Open issues', value: String(issues.length), note: issues.filter(r => r.sourceRule).length ? `${issues.filter(r => r.sourceRule).length} raised by health rules` : 'Already happened', tone: issues.length ? 'cr' : 'ok', icon: 'flag', tab: 'Issue' },
        { label: 'High score (15+)', value: String(high.length), note: high[0] ? high[0].title : 'None high', tone: high.length ? 'cr' : 'ok', icon: 'target' },
        { label: 'Reviews overdue', value: String(late.length), note: late[0] ? `${late[0].title} · ${dayText(late[0].reviewDate)}` : 'All reviews on time', tone: late.length ? 'cr' : 'ok', icon: 'clock' },
        { label: 'Closed this month', value: String(closed.length), note: 'Closed or became issues', tone: 'ok', icon: 'check', tab: 'Closed' },
        { label: 'Decisions logged', value: String(decisions), note: 'Across all items', tone: 'nu', icon: 'book' },
      ];
    },
    panels: list => {
      const open = list.filter(r => r.status !== 'Closed');
      const top = open.slice().sort((a, b) => Number(b.score) - Number(a.score)).slice(0, 6);
      const byProject = new Map<string, number>();
      for (const r of open) byProject.set(r.project, (byProject.get(r.project) || 0) + 1);
      return (
        <>
          <article className="pn">
            <header className="ph"><span className="pic"><Icon name="alert" size={19} /></span><div><h3>Highest scores</h3><p>Likelihood × impact, 25 at most</p></div></header>
            {top.length ? top.map(r => (
              <div className="hbar" key={r.id}><span>{r.title}</span><div><i className={scoreTone(Number(r.score))} style={{ width: `${Math.max(4, (Number(r.score) / 25) * 100)}%` }} /></div><b>{r.score}</b></div>
            )) : <p className="muted">No open risks or issues.</p>}
          </article>
          {byProject.size ? (
            <BarsPanel title="Open items by project" sub="Risks and issues still open" icon="layers"
              items={[...byProject].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, value]) => ({ label, value, tone: 'at' as Tone }))} />
          ) : <article className="pn"><header className="ph"><span className="pic"><Icon name="layers" size={19} /></span><div><h3>Open items by project</h3><p>Risks and issues still open</p></div></header><p className="muted">Nothing open.</p></article>}
        </>
      );
    },
    tabs: [
      { label: 'Risk', match: r => r.type === 'Risk' && r.status !== 'Closed' },
      { label: 'Issue', match: r => r.type === 'Issue' && r.status !== 'Closed' },
      { label: 'Escalated', match: r => r.status === 'Escalated' },
      { label: 'Closed', match: r => r.status === 'Closed' },
    ],
    filters: [
      { key: 'project', label: 'Project', value: r => r.project },
      { key: 'owner', label: 'Owner', value: r => String(r.owner || '—') },
    ],
    views: [
      { label: 'Table' },
      { label: 'Heatmap', render: (list, open) => {
        const live = list.filter(r => r.status !== 'Closed');
        const lv = ['High', 'Medium', 'Low'];
        const imp = ['Low', 'Medium', 'High'];
        return (
          <div className="pj-hm" style={{ gridTemplateColumns: '110px repeat(3, 1fr)' }} role="grid" aria-label="Likelihood by impact">
            <span /> {imp.map(i => <span key={i} style={{ justifyContent: 'center' }}>Impact {i}</span>)}
            {lv.map(l => [
              <span key={l}>Likelihood {l === 'High' ? 'High or happened' : l}</span>,
              ...imp.map(i => {
                const cell = live.filter(r => (l === 'High' ? ['High', 'Happened'].includes(String(r.likelihood)) : r.likelihood === l) && r.impact === i);
                const s = (l === 'High' ? 5 : l === 'Medium' ? 3 : 1) * (i === 'High' ? 5 : i === 'Medium' ? 3 : 1);
                return (
                  <button key={l + i} className={scoreTone(s)} aria-label={`${cell.length} items, score ${s}`} disabled={!cell.length} onClick={() => cell[0] && open(cell[0])}>
                    <b>{cell.length}</b><small>Score {s}</small>{cell.slice(0, 2).map(r => <small key={r.id}>{r.title}</small>)}
                  </button>
                );
              }),
            ])}
          </div>
        );
      } },
    ],
    more: r => [
      ['Impact', String(r.impact || '—')],
      ['Likelihood', String(r.likelihood || '—')],
      ['Plan', String(r.plan || '—')],
      ['Decision log', parseList<Decision>(r.decisions).map(d => `${dayText(d.when)} · ${d.who}: ${d.text}`).join(' | ') || '—'],
      ['Cost impact', r.costImpact != null ? aed(Number(r.costImpact)) : '—'],
      ['Delay', r.delayDays != null ? `${r.delayDays} days` : '—'],
      ['Expected resolution', dayText(r.resolutionDate)],
      ['Linked tasks', String(r.linkedTaskIds || '').split(',').filter(Boolean).map(taskTitle).join(', ') || '—'],
      ...(r.sourceRiskId ? [['Raised from', rows.find(x => x.id === r.sourceRiskId)?.ref || r.sourceRiskId] as [string, string]] : []),
      ...(r.sourceRule ? [['Raised by', `Health rule (${r.sourceRule})`] as [string, string]] : []),
    ],
    drawerExtra: r => <ScoreAndPlan r={r} canAct={canAct(r)} send={(action, fields) => act(r, action, fields, 'Saved')} />,
    actions: [
      { label: 'Update plan', tone: 'primary', show: r => r.status !== 'Closed' && canAct(r),
        ask: { title: 'Update plan', submit: 'Save plan',
          fields: [
            { name: 'plan', label: 'Plan', kind: 'textarea', required: true },
            { name: 'reviewDate', label: 'Review date', kind: 'date', required: true },
            { name: 'likelihood', label: 'Likelihood', kind: 'select', options: [...LEVELS] },
            { name: 'impact', label: 'Impact', kind: 'select', options: ['Low', 'Medium', 'High'] },
            { name: 'costImpact', label: 'Cost impact (AED)', kind: 'money' },
            { name: 'delayDays', label: 'Delay (days)', kind: 'number' },
            { name: 'resolutionDate', label: 'Expected resolution', kind: 'date' },
          ],
          initial: r => ({ plan: String(r.plan || ''), reviewDate: String(r.reviewDate || ''), likelihood: String(r.likelihood || ''), impact: String(r.impact || ''),
            costImpact: r.costImpact == null ? '' : String(r.costImpact), delayDays: r.delayDays == null ? '' : String(r.delayDays), resolutionDate: String(r.resolutionDate || '') }) },
        run: (r, v) => void act(r, 'update-plan', v || {}, 'Plan saved') },
      { label: 'Set score after plan', show: r => r.status !== 'Closed' && canAct(r),
        ask: { title: 'Score after the plan', submit: 'Save',
          fields: [
            { name: 'residualLikelihood', label: 'Likelihood after plan', kind: 'select', options: [...LEVELS], required: true },
            { name: 'residualImpact', label: 'Impact after plan', kind: 'select', options: ['Low', 'Medium', 'High'], required: true },
          ] },
        run: (r, v) => void act(r, 'set-residual', v || {}, 'Score after plan saved') },
      { label: 'Risk happened', show: r => r.type === 'Risk' && r.status !== 'Closed' && canAct(r),
        ask: { title: 'The risk happened', submit: 'Turn into issue', note: 'The risk closes and a linked issue opens with the real cost and delay.',
          fields: [{ name: 'cost', label: 'Actual cost (AED)', kind: 'money' }, { name: 'days', label: 'Actual delay (days)', kind: 'number' }] },
        run: (r, v) => void act(r, 'occurred', { cost: v?.cost ?? '', days: v?.days ?? '' }, 'Issue opened from the risk') },
      { label: 'Escalate', tone: 'danger', show: r => !['Closed', 'Escalated'].includes(r.status) && canAct(r),
        ask: { title: 'Escalate', submit: 'Escalate', fields: [{ name: 'reason', label: 'Why escalate?', kind: 'textarea', required: true }] },
        run: (r, v) => void act(r, 'escalate', { reason: v?.reason }, 'Escalated') },
      { label: 'Log decision', show: r => r.status !== 'Closed' && canAct(r),
        ask: { title: 'Log decision', submit: 'Log', fields: [{ name: 'text', label: 'Decision', kind: 'textarea', required: true }] },
        run: (r, v) => void act(r, 'log-decision', { text: v?.text }, 'Decision logged') },
      { label: 'Link task', show: r => r.status !== 'Closed' && canAct(r) && tasks.some(t => t.projectId === r.projectId),
        ask: { title: 'Link a task', submit: 'Link', note: 'Pick a task of the same project.',
          fields: [{ name: 'taskTitle', label: 'Task', kind: 'select', required: true,
            options: [...new Set(tasks.filter(t => myProjects.some(p => p.id === t.projectId)).map(t => `${String(t.title || t.task)} · ${projects.find(p => p.id === t.projectId)?.name ?? ''}`))] }] },
        run: (r, v) => {
          const t = tasks.find(x => x.projectId === r.projectId && `${String(x.title || x.task)} · ${projects.find(p => p.id === x.projectId)?.name ?? ''}` === v?.taskTitle);
          if (t) void act(r, 'link-task', { taskId: t.id }, 'Task linked');
          else setNotice({ text: 'That task belongs to another project. Pick a task of this project.', tone: 'at' });
        } },
      { label: 'Close', show: r => r.status !== 'Closed' && canAct(r),
        ask: { title: 'Close', submit: 'Close', fields: [{ name: 'reason', label: 'Why is it closed?', kind: 'textarea', required: true }] },
        run: (r, v) => void act(r, 'close', { reason: v?.reason }, 'Closed') },
      { label: 'Reopen', show: r => r.status === 'Closed' && canAct(r), run: r => void act(r, 'reopen', {}, 'Reopened') },
    ],
    canEdit: () => false,
    canDelete: () => 'Risks and issues are kept for the record. Close them instead.',
    history: r => parseList<Decision>(r.decisions).slice().reverse().map(d => ({ title: d.text, meta: `${d.who} · ${dayText(d.when)}` })),
    notes: notesFrom(notice),
    createLabel: 'Add risk or issue',
    ...(myProjects.length ? {
      onCreate: () => {},
      form: {
        title: 'Add risk or issue',
        submit: 'Add',
        flowNote: 'Score = likelihood × impact (Low 1, Medium 3, High 5). 15 or more is high.',
        sections: [{ legend: 'Item', fields: [
          { name: 'type', label: 'Type', kind: 'select' as const, options: ['Risk', 'Issue'], required: true },
          { name: 'project', label: 'Project', kind: 'select' as const, options: myProjects.map(p => p.name), required: true },
          { name: 'title', label: 'Title', required: true, wide: true },
          { name: 'kind', label: 'Kind', kind: 'select' as const, options: [...ISSUE_KINDS] },
          { name: 'likelihood', label: 'Likelihood (risks)', kind: 'select' as const, options: ['Low', 'Medium', 'High'] },
          { name: 'impact', label: 'Impact', kind: 'select' as const, options: ['Low', 'Medium', 'High'], required: true },
          { name: 'owner', label: 'Owner', },
          { name: 'reviewDate', label: 'Review date', kind: 'date' as const },
          { name: 'plan', label: 'Plan', kind: 'textarea' as const, wide: true },
        ] }],
        onSubmit: (v: Record<string, string>) => {
          const p = myProjects.find(x => x.name === v.project);
          if (!p) { setNotice({ text: 'Pick a project you work on.', tone: 'cr' }); return; }
          const title = v.kind ? `${v.title} (${v.kind})` : v.title;
          void post(API, { action: 'create', fields: { ...v, title, projectId: p.id, likelihood: v.type === 'Issue' ? 'Happened' : v.likelihood || 'Medium' } }, 'Added').then(r => { if (r) void load(); });
        },
      },
    } : {}),
    onRefresh: load,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, myProjects, projects, tasks, notice, today, canAct]);

  return (
    <ProtoV2 label="Risks & Issues" theme="projects">
      <PageV2 config={config} rows={rows} loading={loading} />
    </ProtoV2>
  );
}
