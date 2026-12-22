'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { Bars, dayText, HeatView, HOME, iso, monthName, Panel, plural, todayIso, useProjects, type Values } from './shared';

/* Projects · Risks & Issues (06-Projects--risks.html), over /api/projects/risks. */

interface Risk {
  id: string; ref: string; projectId: string; type: string; title: string; likelihood: string; impact: string; score: number; owner: string; plan: string;
  reviewDate: string; status: string; createdDate: string; closedDate: string; resolution: string; decisions: { by: string; date: string; note: string }[];
}
const EMPTY: Risk[] = [];
const load = () => apiJson<{ risks: Risk[] }>('/api/projects/risks').then(r => r.risks);

const LEVELS = ['Low', 'Medium', 'High'];
const POINTS: Record<string, number> = { Low: 1, Medium: 3, High: 5 };
const TONE: Record<string, Tone> = { Open: 'in', Watching: 'at', Escalated: 'cr', Closed: 'ok' };
const scoreTone = (score: number): Tone => score >= 15 ? 'cr' : score >= 9 ? 'at' : 'ok';
const PLAN: FormField[] = [
  { name: 'plan', label: 'Plan', kind: 'textarea', required: true, wide: true },
  { name: 'reviewDate', label: 'Review date', kind: 'date', required: true },
];

export default function RisksV2() {
  const page = useProjects(load, EMPTY);
  const { projectLabel, openLabels, projectId, person, people, save, isMe, runs } = page;
  const today = todayIso();
  const month = today.slice(0, 7);

  const config = useMemo<PageConfig<Risk>>(() => {
    const live = (r: Risk) => r.status !== 'Closed';
    const mayEdit = (r: Risk) => live(r) && (runs(r.projectId) || isMe(r.owner));
    const fields = (v: Values) => ({ type: v.type, projectId: projectId(v.project), title: v.title, likelihood: v.likelihood, impact: v.impact, owner: v.owner, plan: v.plan, reviewDate: v.reviewDate, files: v.files });
    const sections = [{ legend: 'Risk or issue', fields: [
      { name: 'type', label: 'Type', kind: 'select' as const, options: ['Risk', 'Issue', 'Decision'], required: true },
      { name: 'project', label: 'Project', kind: 'select' as const, options: openLabels, required: true },
      { name: 'title', label: 'Title', required: true, wide: true },
      { name: 'likelihood', label: 'Likelihood', kind: 'select' as const, options: LEVELS, required: true },
      { name: 'impact', label: 'Impact', kind: 'select' as const, options: LEVELS, required: true },
      { name: 'owner', label: 'Owner', kind: 'select' as const, options: people, required: true },
      ...PLAN,
      { name: 'files', label: 'Files', kind: 'file' as const, wide: true },
    ] }];
    return {
      title: 'Risks & Issues',
      purpose: 'Projects · risks that may happen and issues that already did, each with a score, owner and plan',
      crumb: 'Risks & Issues', home: HOME, icon: 'alert', titleFirst: true,
      idOf: r => r.id, detailRef: r => r.ref, detailTitle: r => r.title, statusOf: r => r.status, statusTone: TONE, dateOf: r => iso(r.createdDate),
      searchText: r => [r.title, r.ref, r.type, projectLabel(r.projectId), person(r.owner), r.plan, r.status].join(' '),
      listTitle: 'Risks and issues', emptyText: 'No risks or issues yet. Add the first one with Add risk or issue.', onRefresh: page.reload,
      columns: [
        { key: 'title', label: 'Item' }, { key: 'type', label: 'Type' },
        { key: 'projectId', label: 'Project', value: r => projectLabel(r.projectId) },
        { key: 'score', label: 'Score', kind: 'num', value: r => r.type === 'Decision' ? '—' : String(r.score) },
        { key: 'owner', label: 'Owner', kind: 'person', value: r => person(r.owner) },
        { key: 'reviewDate', label: 'Review', kind: 'date' }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const open = list.filter(live);
        const risks = open.filter(r => r.type === 'Risk');
        const issues = open.filter(r => r.type === 'Issue');
        const high = open.filter(r => r.score >= 15).length;
        const late = open.filter(r => r.reviewDate && iso(r.reviewDate) < today).length;
        const closed = list.filter(r => !live(r) && r.type !== 'Decision' && iso(r.closedDate).startsWith(month)).length;
        const quarter = `${today.slice(0, 4)}-${String(Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
        const decisions = list.flatMap(r => r.decisions || []).filter(d => iso(d.date) >= quarter).length;
        const escalated = risks.filter(r => r.status === 'Escalated').length;
        return [
          { label: 'Open risks', value: String(risks.length), note: `${escalated} escalated`, tone: escalated ? 'cr' : 'in', icon: 'shield', tab: 'Risk' },
          { label: 'Open issues', value: String(issues.length), note: issues[0]?.title || 'None open', tone: issues.length ? 'at' : 'ok', icon: 'alert', tab: 'Issue' },
          { label: 'High score (15+)', value: String(high), note: 'Review every week', tone: high ? 'cr' : 'ok', icon: 'flag' },
          { label: 'Reviews overdue', value: String(late), note: late ? 'Update the plan' : 'All reviews on time', tone: late ? 'cr' : 'ok', icon: 'clock' },
          { label: 'Closed this month', value: String(closed), note: monthName(), tone: 'ok', icon: 'check', tab: 'Closed' },
          { label: 'Decisions logged', value: String(decisions), note: 'This quarter', tone: 'nu', icon: 'clip' },
        ];
      },
      tabs: [
        { label: 'Risk', match: r => r.type === 'Risk' }, { label: 'Issue', match: r => r.type === 'Issue' },
        { label: 'Escalated', match: r => r.status === 'Escalated' }, { label: 'Closed', match: r => r.status === 'Closed' },
      ],
      filters: [{ key: 'project', label: 'Project', value: r => projectLabel(r.projectId) }, { key: 'owner', label: 'Owner', value: r => person(r.owner) }],
      panels: list => {
        const open = list.filter(live);
        const top = [...open].sort((a, b) => b.score - a.score).slice(0, 5);
        const counts = new Map<string, number>();
        open.forEach(r => counts.set(projectLabel(r.projectId), (counts.get(projectLabel(r.projectId)) || 0) + 1));
        const ranked = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 6);
        return <>
          <Panel title="Highest scores" sub="Likelihood × impact, out of 25" icon="flag" empty={!top.length && 'No open risks or issues.'}>
            <Bars items={top.map(r => ({ key: r.id, label: r.title, share: r.score / 25, text: String(r.score), tone: scoreTone(r.score) }))} />
          </Panel>
          <Panel title="Open items by project" sub="Risks and issues" icon="layers" empty={!ranked.length && 'No open items.'}>
            <Bars items={ranked.map(([label, count]) => ({ label, share: count / ranked[0][1], text: String(count), tone: 'in' }))} />
          </Panel>
        </>;
      },
      views: [{ label: 'Heatmap', render: (list, open) => {
        const items = list.filter(r => live(r) && r.type !== 'Decision');
        return <HeatView columns={LEVELS.map(level => `${level} impact`)} rows={[...LEVELS].reverse().map(likelihood => ({ id: likelihood, label: `${likelihood} likelihood`, cells: LEVELS.map(impact => {
          const here = items.filter(r => r.likelihood === likelihood && r.impact === impact).sort((a, b) => a.title.localeCompare(b.title));
          return { text: here.length ? plural(here.length, 'item') : '—', tone: here.length ? scoreTone(POINTS[likelihood] * POINTS[impact]) : '' as const,
            title: here.map(r => r.title).join(', ') || 'Nothing here', open: here.length ? () => open(here[0]) : undefined };
        }) }))} />;
      } }],
      flow: ['Raised', 'Owner plan', 'Watching', 'Closed'],
      flowStage: r => r.status === 'Closed' ? 'Closed' : r.status === 'Watching' ? 'Watching' : 'Owner plan',
      createLabel: 'Add risk or issue', onCreate: () => undefined,
      form: {
        title: 'Add risk or issue', sections, submit: 'Save', flowNote: 'Raised → Owner plan → Watching → Closed',
        hint: v => v.likelihood && v.impact && v.type !== 'Decision'
          ? <p className="fnote">Score: {POINTS[v.type === 'Issue' ? 'High' : v.likelihood] * POINTS[v.impact]} out of 25{v.type === 'Issue' ? '. An issue already happened, so its likelihood counts as High.' : ''}</p> : null,
        onSubmit: v => save('risks', { action: 'create', ...fields(v) }, 'Saved'),
      },
      edit: {
        title: 'Edit item', submit: 'Save changes', sections,
        values: r => ({ type: r.type, project: projectLabel(r.projectId), title: r.title, likelihood: r.likelihood, impact: r.impact, owner: person(r.owner), plan: r.plan || '', reviewDate: iso(r.reviewDate) }),
        onSave: (r, v) => save('risks', { action: 'update', id: r.id, ...fields(v), ...(v.owner === person(r.owner) ? { owner: r.owner } : {}) }, 'Saved'),
      },
      canEdit: mayEdit,
      actions: [
        { label: 'Update plan', show: mayEdit, ask: { title: 'Update plan', submit: 'Save plan', fields: PLAN, initial: r => ({ plan: r.plan || '', reviewDate: iso(r.reviewDate) }) },
          run: (r, v) => save('risks', { action: 'plan', id: r.id, ...v }, 'Plan updated') },
        { label: 'Escalate', show: r => mayEdit(r) && r.status !== 'Escalated', ask: { title: 'Escalate', submit: 'Escalate', fields: [{ name: 'reason', label: 'Why it needs attention', kind: 'textarea', required: true }] },
          run: (r, v) => save('risks', { action: 'escalate', id: r.id, reason: v?.reason }, 'Escalated') },
        { label: 'Log decision', show: mayEdit, ask: { title: 'Log decision', submit: 'Save decision', fields: [{ name: 'note', label: 'What was decided', kind: 'textarea', required: true }] },
          run: (r, v) => save('risks', { action: 'decision', id: r.id, note: v?.note }, 'Decision logged') },
        { label: 'Close', tone: 'primary', show: mayEdit, ask: { title: 'Close this item', submit: 'Close item', fields: [{ name: 'resolution', label: 'How it ended', kind: 'textarea', required: true }] },
          run: (r, v) => save('risks', { action: 'close', id: r.id, resolution: v?.resolution }, 'Closed') },
      ],
      ...page.extras<Risk>(r => r.id, r => r.projectId),
      more: r => [
        ['Likelihood', r.likelihood || '—'], ['Impact', r.impact || '—'], ['Plan', r.plan || '—'], ['Raised', dayText(r.createdDate)],
        ...(r.status === 'Closed' ? [['Closed', dayText(r.closedDate)], ['How it ended', r.resolution || '—']] as [string, string][] : []),
        ...(r.decisions || []).map((d): [string, string] => [`Decision · ${dayText(d.date)}`, `${d.note} (${person(d.by)})`]),
      ],
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, today]);

  return <ProtoV2 label="Risks & Issues"><PageV2 config={config} rows={page.data} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
