'use client';

import { useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormSection, PageConfig, Tone } from '@/components/proto-v2/types';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { DEPARTMENTS } from './PortfolioV2';
import {
  average, Bars, CardsView, dayText, daysBetween, Facts, goto, HOME, iso, money, Panel, plural, short, sum, todayIso, useProjects, type Values,
} from './shared';

/* Projects · Project Requests (06-Projects--requests.html), over /api/projects/requests. */

interface Req {
  id: string; ref: string; title: string; description: string; benefit: string; dept: string; requestedBy: string; estimate: number; months: number; teamNeeded: string;
  fitScore: number; valueScore: number; riskScore: number; urgencyScore: number; totalScore: number; scored: boolean; rank: number;
  submittedAt: string; createdDate: string; status: string; decidedAt: string; decidedBy: string; decisionReason: string; projectId: string;
}
const EMPTY: Req[] = [];
const load = () => apiJson<{ requests: Req[] }>('/api/projects/requests').then(r => r.requests);

const TONE: Record<string, Tone> = { Draft: 'nu', Scoring: 'in', 'In approval': 'at', Approved: 'ok', Parked: 'nu', Rejected: 'cr' };
const OPEN = ['Draft', 'Scoring', 'In approval'];
const PASS = 60;
const QUESTIONS: ['fitScore' | 'valueScore' | 'riskScore' | 'urgencyScore', string, string][] = [
  ['fitScore', 'Strategic fit', `Does it serve a ${Number(todayIso().slice(0, 4)) + 1} goal?`],
  ['valueScore', 'Value', 'Visitors, income or safety it brings'],
  ['riskScore', 'Risk', 'Higher score means lower risk'],
  ['urgencyScore', 'Urgency', 'What happens if we wait a year'],
];
const SECTIONS: FormSection[] = [
  { legend: 'Idea', fields: [
    { name: 'title', label: 'Title', required: true, wide: true },
    { name: 'dept', label: 'Department', kind: 'select', options: DEPARTMENTS, required: true },
    { name: 'description', label: 'Problem it solves', kind: 'textarea', required: true, wide: true },
    { name: 'benefit', label: 'Expected benefit', kind: 'textarea', required: true, wide: true },
  ] },
  { legend: 'Estimate', fields: [
    { name: 'estimate', label: 'Estimated cost (AED)', kind: 'money', required: true },
    { name: 'months', label: 'Time needed (months)', kind: 'number', required: true },
    { name: 'teamNeeded', label: 'Team needed', wide: true },
    { name: 'files', label: 'Business case', kind: 'file', wide: true },
  ] },
];
const fields = (v: Values) => ({
  title: v.title, dept: v.dept, description: v.description, benefit: v.benefit, estimate: v.estimate, months: v.months, teamNeeded: v.teamNeeded, files: v.files,
});

export default function RequestsV2() {
  const { deptBudgets } = useERP();
  const page = useProjects(load, EMPTY);
  const { person, save, manager, isMe } = page;
  const [rules, setRules] = useState(false);
  const today = todayIso();
  const year = today.slice(0, 4);
  const budgets = (deptBudgets || []).filter(b => b.department === 'Projects' && String(b.fiscalYear) === year && b.status === 'Active');
  const left = budgets.length ? sum(budgets, b => Number(b.remainingAmount)) : null;

  const config = useMemo<PageConfig<Req>>(() => {
    const score = (r: Req) => r.scored ? `${r.totalScore} / 100` : '—';
    const mayEdit = (r: Req) => ['Draft', 'Scoring'].includes(r.status) && (manager || isMe(r.requestedBy));
    return {
      title: 'Project Requests',
      purpose: 'Projects · new project ideas with a business case. Each is scored the same way, then the best go for approval',
      crumb: 'Project Requests', home: HOME, icon: 'inbox', titleFirst: true,
      idOf: r => r.id, detailRef: r => r.ref, detailTitle: r => r.title, statusOf: r => r.status, statusTone: TONE, dateOf: r => iso(r.submittedAt || r.createdDate),
      searchText: r => [r.title, r.ref, person(r.requestedBy), r.dept, r.status, r.description].join(' '),
      listTitle: 'Requests', emptyText: 'No requests yet. Raise the first idea with New request.', onRefresh: page.reload,
      columns: [
        { key: 'title', label: 'Request' },
        { key: 'ref', label: 'Ref', kind: 'ref' },
        { key: 'requestedBy', label: 'Requested by', kind: 'person', value: r => person(r.requestedBy) },
        { key: 'dept', label: 'Department' },
        { key: 'estimate', label: 'Estimate', kind: 'money' },
        { key: 'totalScore', label: 'Score', kind: 'num', value: score },
        { key: 'rank', label: 'Rank', kind: 'num', value: r => r.rank ? String(r.rank) : '—' },
        { key: 'submittedAt', label: 'Submitted', kind: 'date' },
        { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const of = (status: string) => list.filter(r => r.status === status);
        const open = list.filter(r => OPEN.includes(r.status));
        const scored = open.filter(r => r.scored);
        const mean = Math.round(average(scored.map(r => r.totalScore)));
        const waiting = of('In approval').sort((a, b) => String(a.submittedAt).localeCompare(String(b.submittedAt)));
        const approved = of('Approved').filter(r => iso(r.decidedAt).startsWith(year));
        return [
          { label: 'Open requests', value: String(open.length), note: `${of('Scoring').length} in scoring`, tone: 'in', icon: 'inbox', tab: 'All' },
          { label: 'Asked for', value: open.length ? short(sum(open, r => Number(r.estimate))) : '—', note: left === null ? `No ${year} budget set yet` : `Budget left ${short(left)}`, tone: 'at', icon: 'coins' },
          { label: 'Average score', value: scored.length ? `${mean} / 100` : '—', note: `Pass mark ${PASS}`, tone: !scored.length ? 'nu' : mean >= PASS ? 'ok' : 'at', icon: 'star' },
          { label: 'Waiting approval', value: String(waiting.length), note: waiting[0] ? `${waiting[0].title} · ${plural(Math.max(0, daysBetween(iso(waiting[0].submittedAt), today)), 'day')}` : 'Nothing waiting', tone: waiting.length ? 'at' : 'ok', icon: 'clock', tab: 'In approval' },
          { label: 'Approved this year', value: String(approved.length), note: approved.length ? short(sum(approved, r => Number(r.estimate))) : 'None yet', tone: 'ok', icon: 'check', tab: 'Approved' },
          { label: 'Parked', value: String(of('Parked').length), note: 'Wait for next budget', tone: 'nu', icon: 'history', tab: 'Parked' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: r => r.status === label })),
      filters: [{ key: 'dept', label: 'Department', value: r => r.dept }, { key: 'by', label: 'Requested by', value: r => person(r.requestedBy) }],
      notes: rules ? [{ text: `Each question gets 0 to 25 points, so the best score is 100 and the pass mark is ${PASS}. Requests are ranked by score. A manager scores, and a request must be scored before it can go for approval.` }] : [],
      panels: list => {
        const asked = list.filter(r => OPEN.includes(r.status)).sort((a, b) => Number(b.estimate) - Number(a.estimate)).slice(0, 5);
        const top = Math.max(1, left || 0, ...asked.map(r => Number(r.estimate)));
        return <>
          <Panel title="How a request is scored" sub="Same 4 questions for every idea, 25 points each" icon="star">
            <Facts items={QUESTIONS.map(([, label, help]) => [label, help])} />
          </Panel>
          <Panel title="Asked for vs money left" sub={`Open requests · Projects budget ${year}`} icon="coins" empty={!asked.length && left === null && 'No open requests, and no Projects budget set for this year.'}>
            <Bars items={[
              ...asked.map(r => ({ key: r.id, label: r.title, share: Number(r.estimate) / top, text: short(Number(r.estimate)), tone: 'in' as Tone })),
              ...(left === null ? [] : [{ key: 'left', label: 'Budget left', share: Math.max(0, left) / top, text: short(left), tone: 'ok' as Tone }]),
            ]} />
          </Panel>
        </>;
      },
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={r => ({
        id: r.id, title: r.title, ref: r.ref, status: r.status, tone: TONE[r.status] || 'nu',
        lines: [['Requested by', person(r.requestedBy)], ['Department', r.dept || '—'], ['Estimate', money(Number(r.estimate))], ['Score', score(r)]],
      })} /> }],
      flow: ['Draft', 'Scoring', 'In approval', 'Approved'],
      createLabel: 'New request', onCreate: () => undefined,
      extraButtons: [{ label: 'Scoring rules', icon: 'info', run: () => setRules(on => !on) }],
      form: {
        title: 'New request', sections: SECTIONS, submit: 'Send for scoring',
        flowNote: 'Draft → Scoring → Department Manager → Finance → Strategic → Final Approval → Becomes a project',
        onDraft: v => save('requests', { action: 'create', ...fields(v) }, 'Saved as draft'),
        onSubmit: v => save('requests', { action: 'create', send: true, ...fields(v) }, 'Sent for scoring'),
      },
      edit: {
        title: 'Edit request', submit: 'Save changes', sections: SECTIONS,
        values: r => ({ title: r.title, dept: r.dept || '', description: r.description || '', benefit: r.benefit || '', estimate: String(r.estimate ?? ''), months: String(r.months || ''), teamNeeded: r.teamNeeded || '' }),
        onSave: (r, v) => save('requests', { action: 'update', id: r.id, ...fields(v) }, 'Request saved'),
      },
      canEdit: mayEdit,
      actions: [
        { label: 'Send for scoring', tone: 'primary', show: r => r.status === 'Draft' && mayEdit(r), run: r => save('requests', { action: 'send', id: r.id }, 'Sent for scoring') },
        { label: 'Score', show: r => r.status === 'Scoring' && manager,
          ask: { title: 'Score this request', submit: 'Save score', note: '0 to 25 points for each question. For risk, a higher score means a lower risk.',
            initial: r => r.scored ? Object.fromEntries(QUESTIONS.map(([key]) => [key, String(r[key])])) : {},
            fields: QUESTIONS.map(([name, label]) => ({ name, label: `${label} (0 to 25)`, kind: 'number', required: true })) },
          run: (r, v) => save('requests', { action: 'score', id: r.id, ...v }, 'Score saved') },
        { label: 'Send for approval', tone: 'primary', show: r => r.status === 'Scoring' && r.scored && mayEdit(r), run: r => save('requests', { action: 'submit', id: r.id }, 'Sent for approval') },
        { label: 'Approve', tone: 'primary', show: r => r.status === 'In approval' && manager, run: r => save('requests', { action: 'approve', id: r.id }, 'Approved. It is now a draft project') },
        { label: 'Park', show: r => ['Scoring', 'In approval'].includes(r.status) && manager,
          ask: { title: 'Park this request', submit: 'Park', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
          run: (r, v) => save('requests', { action: 'park', id: r.id, reason: v?.reason }, 'Request parked') },
        { label: 'Bring back', show: r => r.status === 'Parked' && manager, run: r => save('requests', { action: 'unpark', id: r.id }, 'Back in scoring') },
        { label: 'Reject', tone: 'danger', show: r => ['Scoring', 'In approval'].includes(r.status) && manager,
          ask: { title: 'Reject this request', submit: 'Reject', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
          run: (r, v) => save('requests', { action: 'reject', id: r.id, reason: v?.reason }, 'Request rejected') },
        { label: 'Open project', show: r => !!r.projectId, run: r => goto('/projects/workspace?project=' + encodeURIComponent(r.projectId)) },
      ],
      ...page.extras<Req>(r => r.id, r => r.projectId || ''),
      more: r => [
        ['Problem it solves', r.description || '—'], ['Expected benefit', r.benefit || '—'],
        ['Time needed', Number(r.months) ? plural(Number(r.months), 'month') : '—'], ['Team needed', r.teamNeeded || '—'],
        ...QUESTIONS.map(([key, label]): [string, string] => [label, r.scored ? `${r[key]} / 25` : '—']),
        ...(r.decidedBy ? [['Decided by', `${person(r.decidedBy)} · ${dayText(r.decidedAt)}`] as [string, string]] : []),
        ...(r.decisionReason ? [['Reason', r.decisionReason] as [string, string]] : []),
      ],
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, rules, today, left]);

  return <ProtoV2 label="Project Requests"><PageV2 config={config} rows={page.data} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
