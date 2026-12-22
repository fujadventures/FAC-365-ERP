'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { num, REQUEST_TYPES, type Rec } from '@/lib/marketing-rules';
import { addDays, average, BoardView, dayText, iso, plural, type CardFace } from '../projects/shared';
import { agoDays, HOME, percent, REASON, text, useMarketing } from './useMarketing';

/* Marketing · Requests (09-Marketing--requests.html), over /api/marketing/requests. */

const TONE: Record<string, Tone> = { Draft: 'nu', Submitted: 'at', 'In progress': 'in', 'Waiting for feedback': 'at', Done: 'ok', Rejected: 'cr' };
const NAMES: Record<string, string> = { 'Under Review': 'Submitted', Approved: 'Submitted', 'In Progress': 'In progress', Assigned: 'In progress', Completed: 'Done' };
const stage = (r: Rec) => NAMES[text(r.status)] || text(r.status) || 'Submitted';
const open = (r: Rec) => ['Submitted', 'In progress', 'Waiting for feedback'].includes(stage(r));
const working = (r: Rec) => ['In progress', 'Waiting for feedback'].includes(stage(r));

export default function RequestsV2() {
  const page = useMarketing();
  const { data, today, manager, mayChange, person, save } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const fields: FormField[] = [
      { name: 'type', label: 'Type', kind: 'select', options: REQUEST_TYPES, required: true }, { name: 'title', label: 'Title', required: true },
      { name: 'requiredDate', label: 'Needed by', kind: 'date', required: true }, { name: 'sizes', label: 'Sizes' }, { name: 'dept', label: 'From department', kind: 'select', options: page.depts },
      { name: 'brief', label: 'Brief', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Files', kind: 'file', wide: true },
    ];
    const face = (r: Rec): CardFace => ({
      id: text(r.id), title: text(r.title), status: stage(r), tone: TONE[stage(r)] || 'nu',
      lines: [['Ref', text(r.ref || r.id)], ['From', text(r.dept) || '—'], ['Needed by', dayText(r.requiredDate, false)], ['Designer', text(r.assignedTo) ? person(r.assignedTo) : 'Not assigned']],
    });
    const late = (r: Rec) => open(r) && !!iso(r.requiredDate) && iso(r.requiredDate) < today;
    return {
      title: 'Marketing Requests', purpose: 'Marketing · design, photo, video and press work for other departments, with versions and feedback in one thread',
      crumb: 'Marketing Requests', home: HOME, icon: 'inbox', titleFirst: true, onRefresh: page.reload,
      idOf: r => text(r.id), detailRef: r => text(r.ref || r.id), detailTitle: r => text(r.title), statusOf: stage, statusTone: TONE, dateOf: r => iso(r.createdAt),
      searchText: r => [r.title, r.ref, r.dept, r.type, person(r.assignedTo), r.brief || r.purpose, stage(r)].join(' '),
      listTitle: 'Requests', emptyText: 'No requests yet. Add the first one with New marketing request.',
      columns: [
        { key: 'title', label: 'Request' }, { key: 'ref', label: 'Ref', kind: 'ref', value: r => text(r.ref || r.id) }, { key: 'dept', label: 'From' }, { key: 'type', label: 'Type' }, { key: 'requiredDate', label: 'Needed by', kind: 'date' },
        { key: 'assignedTo', label: 'Designer', kind: 'person', value: r => text(r.assignedTo) ? person(r.assignedTo) : 'Not assigned' }, { key: 'version', label: 'Version', value: r => num(r.version) ? `v${num(r.version)}` : '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const live = list.filter(open);
        const week = live.filter(r => iso(r.requiredDate) && iso(r.requiredDate) <= addDays(today, 7));
        const overdue = live.filter(late).length;
        const asked = list.filter(r => stage(r) === 'Waiting for feedback');
        const done = list.filter(r => stage(r) === 'Done');
        const dated = done.filter(r => iso(r.requiredDate));
        const onTime = dated.filter(r => iso(r.completedAt) <= iso(r.requiredDate)).length;
        const versions = done.map(r => num(r.version)).filter(Boolean);
        const load = new Map<string, number>();
        list.filter(working).forEach(r => { const who = person(r.assignedTo); load.set(who, (load.get(who) || 0) + 1); });
        const [busiest] = [...load].sort((a, b) => b[1] - a[1]);
        const last = (r: Rec) => text(data.files.find(f => f.recordId === r.id)?.uploadedAt) || r.acceptedAt;
        return [
          { label: 'Open requests', value: String(live.length), note: `${live.filter(r => stage(r) === 'Submitted').length} not accepted yet`, tone: 'in', icon: 'inbox' },
          { label: 'Due this week', value: String(week.length), note: overdue ? `${overdue} already late` : 'None late', tone: overdue ? 'cr' : week.length ? 'at' : 'ok', icon: 'cal' },
          { label: 'Waiting for feedback', value: String(asked.length), note: asked.length ? `Oldest ${plural(Math.max(...asked.map(r => agoDays(last(r), today))), 'day')}` : 'None waiting', tone: asked.length ? 'at' : 'ok', icon: 'msg', tab: 'Waiting for feedback' },
          { label: 'Done on time', value: percent(onTime, dated.length), note: 'Target 85%', tone: !dated.length ? 'nu' : onTime / dated.length >= 0.85 ? 'ok' : 'at', icon: 'check', tab: 'Done' },
          { label: 'Versions per job', value: versions.length ? average(versions).toFixed(1) : '—', note: 'Fewer is better', tone: 'nu', icon: 'layers' },
          { label: 'Team load', value: load.size ? `${average([...load.values()]).toFixed(1).replace(/\.0$/, '')} jobs` : '0 jobs', note: busiest ? `Each · busiest ${busiest[0]} with ${busiest[1]}` : 'No work in progress', tone: busiest && busiest[1] > 5 ? 'cr' : 'in', icon: 'users' },
        ];
      },
      tabs: ['Submitted', 'In progress', 'Waiting for feedback', 'Done'].map(label => ({ label, match: r => stage(r) === label })),
      filters: [{ key: 'dept', label: 'From', value: r => text(r.dept) }, { key: 'type', label: 'Type', value: r => text(r.type) }, { key: 'designer', label: 'Designer', value: r => text(r.assignedTo) ? person(r.assignedTo) : 'Not assigned' }],
      firstView: 'Board', viewOrder: ['Board', 'Table'],
      views: [{ label: 'Board', render: (list, show) => (
        <BoardView rows={list} open={show} stageOf={stage} face={face}
          stages={[...(list.some(r => stage(r) === 'Draft') ? ['Draft'] : []), 'Submitted', 'In progress', 'Waiting for feedback', 'Done', ...(list.some(r => stage(r) === 'Rejected') ? ['Rejected'] : [])]} />
      ) }],
      flow: ['Submitted', 'Accepted', 'In progress', 'Requester feedback', 'Done'], flowStage: r => stage(r) === 'Waiting for feedback' ? 'Requester feedback' : stage(r) === 'In progress' && !num(r.version) ? 'Accepted' : stage(r),
      createLabel: 'New marketing request', onCreate: () => undefined,
      form: { title: 'New marketing request', submit: 'Submit request', sections: [{ legend: 'Request', fields }], flowNote: 'Accepted → In progress → Requester feedback → Done',
        onSubmit: v => save('requests', { action: 'create', ...v }, 'Request sent'), onDraft: v => save('requests', { action: 'draft', ...v }, 'Saved as draft') },
      edit: { title: 'Edit request', submit: 'Save changes', sections: [{ legend: 'Request', fields }], values: r => ({ type: text(r.type), title: text(r.title), requiredDate: iso(r.requiredDate), sizes: text(r.sizes || r.deliverables), dept: text(r.dept), brief: text(r.brief || r.purpose) }),
        onSave: (r, v) => save('requests', { action: 'update', id: r.id, ...v }, 'Request saved') },
      canEdit: r => mayChange(r, r.assignedTo) && !['Done', 'Rejected'].includes(stage(r)), canDelete: r => !mayChange(r) ? false : stage(r) === 'Draft' || 'Only a draft can be deleted.', onDelete: r => save('requests', { action: 'delete', id: r.id }, 'Request deleted'),
      actions: [
        { label: 'Send request', tone: 'primary', show: r => stage(r) === 'Draft' && mayChange(r), run: r => save('requests', { action: 'submit', id: r.id }, 'Request sent') },
        { label: 'Accept', tone: 'primary', show: r => stage(r) === 'Submitted', ask: { title: 'Accept request', submit: 'Accept', fields: [{ name: 'assignedTo', label: 'Designer', kind: 'select', options: page.team, required: true }] },
          run: (r, v) => save('requests', { action: 'accept', id: r.id, assignedTo: v?.assignedTo }, 'Accepted') },
        { label: 'Upload version', show: r => working(r) && mayChange(r, r.assignedTo), ask: { title: 'Upload version', submit: 'Upload', fields: [{ name: 'files', label: 'File', kind: 'file', required: true }, { name: 'hours', label: 'Hours spent', kind: 'number' }] },
          run: (r, v) => save('requests', { action: 'version', id: r.id, ...v }, `Version ${num(r.version) + 1} uploaded`) },
        { label: 'Give feedback', show: r => stage(r) === 'Waiting for feedback' && mayChange(r, r.assignedTo), ask: { title: 'Give feedback', submit: 'Send feedback', fields: [{ name: 'feedback', label: 'What should change', kind: 'textarea', required: true }] },
          run: (r, v) => save('requests', { action: 'feedback', id: r.id, feedback: v?.feedback }, 'Feedback saved') },
        { label: 'Mark done', tone: 'primary', show: r => working(r) && num(r.version) > 0 && mayChange(r, r.assignedTo), run: r => save('requests', { action: 'finish', id: r.id }, 'Done') },
        { label: 'Reject', tone: 'danger', show: r => manager && open(r), ask: { title: 'Reject request', submit: 'Reject', fields: REASON }, run: (r, v) => save('requests', { action: 'reject', id: r.id, reason: v?.reason }, 'Rejected') },
      ],
      ...page.extras(),
      more: r => [
        ['Brief', text(r.brief || r.purpose) || '—'], ['Sizes', text(r.sizes || r.deliverables) || '—'], ['Asked by', person(r.requester)], ['Feedback', text(r.feedback) || '—'], ['Hours spent', num(r.hours) ? `${num(r.hours)} h` : '—'],
        ...(iso(r.completedAt) ? [['Done on', dayText(r.completedAt)] as [string, string]] : []), ...(text(r.decisionReason) ? [['Reason given', text(r.decisionReason)] as [string, string]] : []),
      ],
    };
  }, [page, data, today, manager, mayChange, person, save]);

  return <ProtoV2 label="Marketing requests"><PageV2 config={config} rows={data.requests} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
