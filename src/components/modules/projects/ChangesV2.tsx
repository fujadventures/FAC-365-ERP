'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { FormSection, PageConfig, Tone } from '@/components/proto-v2/types';
import { apiJson } from '@/lib/api-client';
import { act, average, CardsView, dayText, daysBetween, HOME, iso, money, plural, short, sum, todayIso, useProjects, type Prj, type Rec, type Values } from './shared';

/*
 * Projects · Change Requests (06-Projects--changes.html), over the existing
 * /api/projects/change-request. "In review" is stored as Pending. Every approved
 * change is a new baseline version of its project.
 */

export interface Change {
  id: string; projectId: string; type: string; title: string; description: string; requestedBy: string; requestedAt: string; impactRisk: string;
  proposedStartDate: string; proposedEndDate: string; proposedBudget: number; originalValues: string; newValues: string;
  status: string; decidedBy: string; decidedAt: string; decisionReason: string;
}
const EMPTY: Change[] = [];
const load = () => apiJson<Change[]>('/api/data?table=project_change_requests');

const TYPES = ['Scope', 'Schedule', 'Budget', 'Quality'];
const TONE: Record<string, Tone> = { Draft: 'nu', 'In review': 'at', Approved: 'ok', Rejected: 'cr' };
const read = (text: string): Rec => { try { return JSON.parse(text || '{}') || {}; } catch { return {}; } };
export const changeStage = (c: Change) => c.status === 'Pending' ? 'In review' : c.status;
/** Extra AED. Older requests hold the new total, so the budget they started from is taken off. */
export function costImpact(c: Change) {
  const next = read(c.newValues);
  if (next.costImpact !== undefined) return Number(next.costImpact) || 0;
  return Number(c.proposedBudget) > 0 ? Number(c.proposedBudget) - (Number(read(c.originalValues).budget) || 0) : 0;
}
export function timeImpact(c: Change) {
  const next = read(c.newValues);
  if (next.timeImpact !== undefined) return Number(next.timeImpact) || 0;
  const from = iso(read(c.originalValues).endDate);
  return from && c.proposedEndDate ? daysBetween(from, iso(c.proposedEndDate)) || 0 : 0;
}
const signed = (n: number, text: string) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${text}`;
export const costText = (n: number) => signed(n, money(Math.abs(n)));
const daysText = (n: number) => signed(n, plural(Math.abs(n), 'day'));
export const isLocked = (p: Prj) => ['true', '1'].includes(String(p.baselineLocked).toLowerCase());

/** The fields of a change request; the Budget and Schedule pages ask the same ones. */
export const CHANGE_FIELDS: FormSection['fields'] = [
  { name: 'type', label: 'Type', kind: 'select', options: TYPES, required: true },
  { name: 'title', label: 'Title', required: true, wide: true },
  { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true },
  { name: 'cost', label: 'Cost impact (AED)', kind: 'number', required: true },
  { name: 'days', label: 'Time impact (days)', kind: 'number', required: true },
  { name: 'risk', label: 'Risk if we say no', kind: 'textarea', wide: true },
];
export const changeBody = (v: Values): Rec => ({ type: v.type, title: v.title, description: v.reason, costImpact: Number(v.cost), timeImpact: Number(v.days), impactRisk: v.risk || '' });

export default function ChangesV2() {
  const page = useProjects(load, EMPTY);
  const { projects, projectLabel, openLabels, projectId, person, save, isMe, manager } = page;
  const today = todayIso();
  const year = today.slice(0, 4);
  const rows = useMemo(() => {
    const visible = new Set(projects.map(p => p.id));
    return page.data.filter(c => visible.has(c.projectId));
  }, [page.data, projects]);

  // CR-001 in the order they were raised; the stored id is a long machine code.
  const refs = useMemo(() => new Map([...page.data].sort((a, b) => String(a.requestedAt || '').localeCompare(String(b.requestedAt || '')) || a.id.localeCompare(b.id))
    .map((c, i) => [c.id, `CR-${String(i + 1).padStart(3, '0')}`])), [page.data]);

  const config = useMemo<PageConfig<Change>>(() => {
    const refOf = (c: Change) => refs.get(c.id) || c.id;
    const locked = openLabels.filter(label => projects.some(p => p.id === projectId(label) && isLocked(p)));
    const change = (c: Change, body: Rec, message: string) => save('change-request', { id: c.id, ...body }, message);
    const mayEdit = (c: Change) => c.status === 'Draft' && (manager || isMe(c.requestedBy));
    const mayDecide = (c: Change) => c.status === 'Pending' && manager && !isMe(c.requestedBy);
    const sections: FormSection[] = [{ legend: 'Change', fields: [
      { name: 'project', label: 'Project', kind: 'select', options: locked, required: true }, ...CHANGE_FIELDS, { name: 'files', label: 'Files', kind: 'file', wide: true },
    ] }];
    const raise = async (v: Values, draft: boolean) => {
      const project = projectId(v.project);
      const made = await act('change-request', { action: 'create', projectId: project, draft, ...changeBody(v) });
      if (made.error) return { error: made.error };
      const files = v.files && v.files !== '[]' ? await act('records', { action: 'attach', recordId: made.data?.id, projectId: project, files: v.files }) : {};
      await page.reload();
      return { message: files.error ? `Change saved, but the files were not: ${files.error}` : draft ? 'Saved as draft' : 'Change submitted for review' };
    };
    return {
      title: 'Change Requests',
      purpose: 'Projects · any change to scope, time or money against the approved baseline. Approved changes make a new baseline version',
      crumb: 'Change Requests', home: HOME, icon: 'refresh', titleFirst: true,
      idOf: c => c.id, detailRef: refOf, detailTitle: c => c.title, statusOf: c => c.status, stageOf: changeStage, statusTone: TONE, dateOf: c => iso(c.requestedAt),
      searchText: c => [c.title, refOf(c), projectLabel(c.projectId), c.type, person(c.requestedBy), changeStage(c)].join(' '),
      emptyText: locked.length ? 'No change requests yet. Raise the first one with Raise change request.' : 'No change requests yet. They start once a project has an approved baseline.', onRefresh: page.reload,
      columns: [
        { key: 'title', label: 'Change' }, { key: 'id', label: 'Ref', kind: 'ref', value: refOf }, { key: 'projectId', label: 'Project', value: c => projectLabel(c.projectId) }, { key: 'type', label: 'Type' },
        { key: 'cost', label: 'Cost impact', kind: 'num', value: c => costText(costImpact(c)) }, { key: 'time', label: 'Time impact', kind: 'num', value: c => daysText(timeImpact(c)) },
        { key: 'requestedBy', label: 'Raised by', kind: 'person', value: c => person(c.requestedBy) }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const review = list.filter(c => c.status === 'Pending');
        const approved = list.filter(c => c.status === 'Approved' && iso(c.decidedAt).startsWith(year));
        const rejected = list.filter(c => c.status === 'Rejected');
        const cost = sum(approved, costImpact);
        const time = sum(approved, timeImpact);
        const budget = sum(projects.filter(isLocked), p => Number(p.approvedBudget ?? p.budget));
        const speed = list.filter(c => ['Approved', 'Rejected'].includes(c.status) && c.decidedAt).map(c => Math.max(0, daysBetween(iso(c.requestedAt), iso(c.decidedAt))));
        const saved = sum(rejected, c => Math.max(0, costImpact(c)));
        const versions = projects.filter(isLocked).length + list.filter(c => c.status === 'Approved').length;
        return [
          { label: 'In review', value: String(review.length), note: review[0]?.title || 'Nothing waiting', tone: review.length ? 'at' : 'ok', icon: 'clock', tab: 'In review' },
          { label: `Approved cost added · ${year}`, value: approved.length ? short(cost) : '—', note: budget && approved.length ? `${(cost / budget * 100).toFixed(1)}% of portfolio` : 'No approved changes', tone: cost > 0 ? 'at' : 'ok', icon: 'coins', tab: 'Approved' },
          { label: `Time added · ${year}`, value: approved.length ? plural(time, 'day') : '—', note: `Across ${plural(new Set(approved.filter(c => timeImpact(c)).map(c => c.projectId)).size, 'project')}`, tone: time > 0 ? 'at' : 'ok', icon: 'cal' },
          { label: 'Rejected', value: String(rejected.length), note: saved ? `Saved ${short(saved)}` : 'None', tone: 'nu', icon: 'x', tab: 'Rejected' },
          { label: 'Average decision time', value: speed.length ? plural(Math.round(average(speed)), 'day') : '—', note: 'Target 7 days', tone: speed.length && average(speed) > 7 ? 'cr' : 'ok', icon: 'chart' },
          { label: 'Baseline versions', value: String(versions), note: 'Every version kept', tone: 'nu', icon: 'layers' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: c => changeStage(c) === label })),
      filters: [{ key: 'project', label: 'Project', value: c => projectLabel(c.projectId) }, { key: 'type', label: 'Type', value: c => c.type }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={c => ({ id: c.id, title: c.title, ref: projectLabel(c.projectId), status: changeStage(c), tone: TONE[changeStage(c)] || 'nu',
        lines: [['Type', c.type], ['Cost impact', costText(costImpact(c))], ['Time impact', daysText(timeImpact(c))], ['Raised by', person(c.requestedBy)]] })} /> }],
      flow: ['Raised', 'In review', 'Approved', 'Baseline updated'],
      flowStage: c => c.status === 'Approved' ? 'Baseline updated' : c.status === 'Pending' ? 'In review' : 'Raised',
      createLabel: 'Raise change request', onCreate: () => undefined,
      form: {
        title: 'Raise change request', sections, submit: 'Submit change', flowNote: 'Raised → Manager review → Baseline updated',
        hint: () => locked.length ? <p className="fnote">Use a minus sign when the change saves money or days. Enter 0 when nothing changes.</p>
          : <p className="fnote">No project has an approved baseline yet. Until final approval, edit the project directly.</p>,
        onSubmit: v => raise(v, false), onDraft: v => v.project && v.title ? raise(v, true) : { error: 'Choose the project and enter a title first.' },
      },
      edit: {
        title: 'Edit change request', submit: 'Save changes', sections: [{ legend: 'Change', fields: CHANGE_FIELDS }],
        values: c => ({ type: c.type, title: c.title, reason: c.description || '', cost: String(costImpact(c)), days: String(timeImpact(c)), risk: c.impactRisk || '' }),
        onSave: (c, v) => change(c, { action: 'update', ...changeBody(v) }, 'Change request saved'),
      },
      canEdit: mayEdit,
      actions: [
        { label: 'Submit', tone: 'primary', show: mayEdit, run: c => change(c, { action: 'submit' }, 'Change submitted for review') },
        { label: 'Approve', tone: 'primary', show: mayDecide, ask: { title: 'Approve this change', submit: 'Approve', note: 'The project budget and end date move at once, and Finance checks a new budget again.', fields: [{ name: 'reason', label: 'Comment (optional)', kind: 'textarea' }] },
          run: (c, v) => change(c, { action: 'decide', decision: 'Approved', reason: v?.reason || '' }, 'Change approved. The baseline is updated') },
        { label: 'Return', show: mayDecide, ask: { title: 'Return this change', submit: 'Return', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
          run: (c, v) => change(c, { action: 'decide', decision: 'Returned', reason: v?.reason }, 'Returned to the person who raised it') },
        { label: 'Reject', tone: 'danger', show: mayDecide, ask: { title: 'Reject this change', submit: 'Reject', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
          run: (c, v) => change(c, { action: 'decide', decision: 'Rejected', reason: v?.reason }, 'Change rejected') },
      ],
      ...page.extras<Change>(c => c.id, c => c.projectId),
      history: c => [
        ...(c.decidedAt ? [{ title: [c.status === 'Draft' ? 'Returned' : c.status, c.decisionReason].filter(Boolean).join(' · '), meta: `${person(c.decidedBy)} · ${dayText(c.decidedAt)}` }] : []),
        { title: 'Raised', meta: `${person(c.requestedBy)} · ${dayText(c.requestedAt)}` },
      ],
      more: c => {
        const from = read(c.originalValues);
        return [
          ['Reason', c.description || '—'], ['Risk if we say no', c.impactRisk || '—'], ['Raised', dayText(c.requestedAt)],
          ['Budget when raised', money(Number(from.budget) || 0)], ['End date when raised', dayText(from.endDate)],
          ...(c.decisionReason ? [['Decision note', c.decisionReason] as [string, string]] : []),
        ];
      },
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, today]);

  return <ProtoV2 label="Change Requests"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
