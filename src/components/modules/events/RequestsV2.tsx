'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { num, requestStage, type Rec } from '@/lib/events-rules';
import { percent, REASON, text } from '../marketing/useMarketing';
import { average, dayText, daysBetween, goto, iso, plural, short, sum, type Values } from '../projects/shared';
import { HOME, useEvents } from './useEvents';

/* Events · Event Requests (10-Events--requests.html). Any department proposes; the Marketing Manager decides. */

const TONE: Record<string, Tone> = { Draft: 'nu', Submitted: 'at', 'Under review': 'in', Approved: 'ok', Returned: 'nu', Rejected: 'cr' };
const waiting = (r: Rec) => ['Submitted', 'Under review'].includes(requestStage(r));

export default function RequestsV2() {
  const page = useEvents();
  const { data, today, year, month, save, sign, person, staff, isMe, decides } = page;
  const rows = useMemo(() => [...data.requests].sort((a, b) => text(b.submittedAt || b.createdDate).localeCompare(text(a.submittedAt || a.createdDate))), [data.requests]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const by = (r: Rec) => person(r.requestedBy || r.createdBy);
    const mine = (r: Rec) => isMe(r.createdBy) || isMe(r.requestedBy);
    const mayEdit = (r: Rec) => ['Draft', 'Returned'].includes(requestStage(r)) && (mine(r) || page.manager);
    const mayDecide = (r: Rec) => waiting(r) && !mine(r) && decides('Marketing Manager', r.createdBy, r.requestedBy);
    const fields: FormField[] = [
      { name: 'title', label: 'Title', required: true, wide: true }, { name: 'dept', label: 'Department', kind: 'select', options: staff ? page.depts : [page.dept].filter(Boolean), required: true }, { name: 'date', label: 'Proposed date', kind: 'date', required: true },
      { name: 'people', label: 'People expected', kind: 'number', required: true }, { name: 'cost', label: 'Estimated cost (AED)', kind: 'money', required: true }, { name: 'purpose', label: 'Purpose', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Attachments', kind: 'file', wide: true },
    ];
    const decide = (r: Rec, decision: string, message: string, v?: Values) => sign('approve', { table: 'event_requests', id: r.id, decision, comments: v?.reason || '', eventTitle: r.title }, message);
    const send = (action: string, message: string) => (v: Values) => save('requests', { action, ...v }, message);
    return {
      title: 'Event Requests', purpose: staff ? 'Events · ideas and proposals from every department' : 'Events · propose an event and follow the decision', crumb: 'Event Requests', home: HOME, icon: 'inbox', titleFirst: true, onRefresh: page.reload,
      idOf: r => text(r.id), detailRef: r => text(r.requestNo || r.id), detailTitle: r => text(r.title), statusOf: requestStage, statusTone: TONE, dateOf: r => iso(r.preferredDate),
      searchText: r => [r.title, r.requestNo, by(r), r.dept, r.description].join(' '), listTitle: 'Event proposals', emptyText: 'No proposals yet. Start with New proposal.',
      columns: [
        { key: 'title', label: 'Proposal' }, { key: 'requestNo', label: 'Reference', kind: 'ref' }, { key: 'from', label: 'From', kind: 'person', value: by }, { key: 'dept', label: 'Department' }, { key: 'date', label: 'Proposed date', value: r => dayText(r.preferredDate) },
        { key: 'people', label: 'People', kind: 'num', value: r => num(r.expectedAttendees).toLocaleString('en-US') }, { key: 'estimatedBudget', label: 'Estimated cost', kind: 'money' }, { key: 'status', label: 'Status', kind: 'status', value: requestStage },
      ],
      kpis: list => {
        const fresh = list.filter(r => iso(r.submittedAt).startsWith(month));
        const review = list.filter(r => requestStage(r) === 'Under review');
        const passed = list.filter(r => requestStage(r) === 'Approved' && iso(r.reviewedDate || r.submittedAt).startsWith(year));
        const speed = list.filter(r => r.submittedAt && r.reviewedDate).map(r => daysBetween(iso(r.submittedAt), iso(r.reviewedDate))).filter(n => n >= 0);
        const open = list.filter(waiting);
        const others = list.filter(r => !/^events?( management)?$/i.test(text(r.dept)));
        return [
          { label: 'New proposals', value: String(fresh.length), note: 'This month', tone: fresh.length ? 'in' : 'nu', icon: 'inbox' },
          { label: 'Under review', value: String(review.length), note: review[0] ? text(review[0].title) : 'None', tone: review.length ? 'at' : 'nu', icon: 'search', tab: 'Under review' },
          { label: 'Approved this year', value: String(passed.length), note: passed.length ? `${percent(passed.filter(r => r.convertedEventId).length, passed.length)} became events` : 'None yet', tone: passed.length ? 'ok' : 'nu', icon: 'check', tab: 'Approved' },
          { label: 'Average decision', value: speed.length ? plural(Math.round(average(speed)), 'day') : '—', note: 'Target 5 days', tone: !speed.length ? 'nu' : average(speed) > 5 ? 'cr' : 'ok', icon: 'clock' },
          { label: 'Estimated cost waiting', value: short(sum(open, r => num(r.estimatedBudget))), note: plural(open.length, 'proposal'), tone: open.length ? 'at' : 'nu', icon: 'wallet' },
          { label: 'From other departments', value: percent(others.length, list.length), note: [...new Set(others.map(r => text(r.dept)).filter(Boolean))].slice(0, 3).join(', ') || 'None yet', tone: 'in', icon: 'org' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: r => requestStage(r) === label })),
      filters: [{ key: 'dept', label: 'Department', value: r => text(r.dept) }, { key: 'from', label: 'From', value: by }],
      flow: ['Draft', 'Submitted', 'Under review', 'Approved', 'Event created'], flowStage: r => r.convertedEventId ? 'Event created' : requestStage(r) === 'Returned' ? 'Draft' : requestStage(r),
      createLabel: 'New proposal', onCreate: () => undefined,
      form: {
        title: 'New proposal', submit: 'Submit proposal', sections: [{ legend: 'Proposal', fields }], flowNote: 'Draft → Submitted → Under review → Approved → Event created', onSubmit: send('create', 'Proposal sent to the Marketing Manager'), onDraft: send('draft', 'Saved as draft'),
        hint: v => { const same = v.date ? data.events.filter(e => iso(e.startDate) <= v.date && (iso(e.endDate) || iso(e.startDate)) >= v.date) : []; return v.date && v.date < today ? <p className="fnote">This date has passed.</p> : same.length ? <p className="fnote">On this day there is already: {same.map(e => text(e.title)).join(', ')}.</p> : null; },
      },
      edit: { title: 'Edit proposal', submit: 'Save changes', values: r => ({ title: text(r.title), dept: text(r.dept), date: iso(r.preferredDate), people: num(r.expectedAttendees) ? text(r.expectedAttendees) : '', cost: num(r.estimatedBudget) ? text(r.estimatedBudget) : '', purpose: text(r.description), files: '' }), onSave: (r, v) => save('requests', { action: 'update', id: r.id, ...v }, 'Proposal saved') },
      canEdit: mayEdit, canDelete: r => mine(r) || page.manager ? requestStage(r) === 'Draft' || 'Only a draft can be deleted.' : false, onDelete: r => save('requests', { action: 'delete', id: r.id }, 'Proposal deleted'),
      actions: [
        { label: 'Submit', tone: 'primary', show: mayEdit, run: r => save('requests', { action: 'submit', id: r.id }, 'Proposal sent to the Marketing Manager') },
        { label: 'Approve', tone: 'primary', show: mayDecide, run: r => decide(r, 'Approved', 'Proposal approved') },
        { label: 'Create event', tone: 'primary', show: r => staff && r.status === 'Approved' && !r.convertedEventId, run: r => save('requests', { action: 'convert', id: r.id }, 'Event created. Complete it on All Events') },
        { label: 'Open event', show: r => staff && !!r.convertedEventId, run: r => goto(`/events/workspace?event=${encodeURIComponent(text(r.convertedEventId))}`) },
        { label: 'Start review', show: r => staff && requestStage(r) === 'Submitted', run: r => save('requests', { action: 'review', id: r.id }, 'Under review') },
        { label: 'Return', show: mayDecide, ask: { title: 'Return for changes', submit: 'Return', fields: REASON }, run: (r, v) => decide(r, 'Returned for Revision', 'Returned', v) },
        { label: 'Reject', tone: 'danger', show: mayDecide, ask: { title: 'Reject proposal', submit: 'Reject', fields: REASON }, run: (r, v) => decide(r, 'Rejected', 'Rejected', v) },
      ],
      ...page.extras(undefined, 'requests'),
      more: r => [['Purpose', text(r.description) || '—'], ['Decision note', text(r.comments) || '—'], ...(r.reviewedBy ? [['Decided by', `${person(r.reviewedBy)} · ${dayText(r.reviewedDate)}`] as [string, string]] : [])],
    };
  }, [page, data, today, year, month, save, sign, person, staff, isMe, decides]);

  return <ProtoV2 label="Event requests"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
