'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { CHANNELS, day, feedbackStage, happyShare, HEAD, KINDS, kindOf, METER_CHANNELS, meterSince, REPLY_DAYS, SERVICES, text, type Rec } from '@/lib/services-rules';
import { suggest } from '../assets/parts';
import { PanelButtons, useAsk, Window } from '../events/useEvents';
import { gapText, percent } from '../marketing/useMarketing';
import { BoardView, dayText, Facts, plural, stampText, type Values } from '../projects/shared';
import { HOME, useServices } from './useServices';

/* Services · Complaints & Feedback (16-Services--complaints.html). A message from the Marketing inbox stays one record: it is only shown and answered here. */

const TONE: Record<string, Tone> = { New: 'at', Investigating: 'in', Replied: 'ok', Closed: 'nu', Late: 'cr' };
export const METER_FIELDS: FormField[] = [
  { name: 'channel', label: 'Channel', kind: 'select', options: METER_CHANNELS, required: true }, { name: 'service', label: 'Service', kind: 'select', options: SERVICES.map(s => s.name) }, { name: 'date', label: 'Date', kind: 'date', required: true },
  { name: 'happy', label: 'Happy faces', kind: 'number', required: true }, { name: 'neutral', label: 'Neutral faces', kind: 'number', required: true }, { name: 'unhappy', label: 'Unhappy faces', kind: 'number', required: true },
];

export default function ComplaintsV2() {
  const page = useServices();
  const { ask, node } = useAsk();
  const [meter, setMeter] = useState(false);
  const { data, today, year, month, save, people, person, operators, guides } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (f: Rec) => feedbackStage(f, today);
    const at = (...stages: string[]) => (f: Rec) => stages.includes(stage(f));
    const open = (f: Rec) => !at('Closed')(f);
    const act = (action: string) => (f: Rec, v?: Values) => save('complaints', { ...v, action, id: f.id });
    const title = (f: Rec) => text(f.description).split('\n')[0].slice(0, 90) || kindOf(f);
    const linked = (f: Rec) => !f.linkedId ? '' : f.linkedKind === 'Guide' ? guides.label(f.linkedId) : operators.label(f.linkedId);
    const fields: FormField[] = [
      { name: 'kind', label: 'Kind', kind: 'select', options: KINDS, required: true }, { name: 'name', label: 'Name', required: true }, { name: 'mobile', label: 'Mobile' }, { name: 'location', label: 'Site', render: suggest(page.siteNames.filter(name => name !== 'All sites')) }, { name: 'channel', label: 'Channel', kind: 'select', options: CHANNELS, required: true },
      { name: 'description', label: 'Details', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Photos', kind: 'file', wide: true },
    ];
    return {
      title: 'Complaints & Feedback', purpose: 'Services · complaints, suggestions and compliments from every channel, with a reply deadline and the fix', crumb: 'Complaints & Feedback', home: HOME, icon: 'msg', titleFirst: true, onRefresh: page.reload,
      idOf: f => text(f.id), detailRef: f => text(f.ref), detailTitle: title, statusOf: stage, statusTone: TONE, dateOf: f => day(f.submittedDate), searchText: f => [f.ref, f.name, f.description, f.location, f.channel].map(text).join(' '), listTitle: 'Feedback', emptyText: 'No feedback yet. Start with Log feedback.',
      note: 'Complaints from the Marketing inbox (Google, TripAdvisor, social) arrive here as the same record, so there is one complaint, not two.',
      columns: [
        { key: 'title', label: 'Feedback', value: title, clamp: true }, { key: 'ref', label: 'Ref', kind: 'ref' }, { key: 'kind', label: 'Kind', value: kindOf }, { key: 'name', label: 'From' }, { key: 'location', label: 'Site', value: f => text(f.location) || '—' }, { key: 'channel', label: 'Channel', value: f => text(f.channel) || '—' },
        { key: 'due', label: 'Reply due', kind: 'date', value: f => kindOf(f) === 'Complaint' && day(f.due) ? dayText(f.due) : '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const faces = meterSince(data.meter, today);
        const share = happyShare(faces);
        const complaints = list.filter(f => kindOf(f) === 'Complaint');
        const live = complaints.filter(open);
        const late = complaints.filter(at('Late')).length;
        const speed = data.services.find(s => s.id === 'complaint');
        const done = list.filter(f => kindOf(f) === 'Suggestion' && f.outcome === 'Done' && day(f.closedDate).startsWith(year)).length;
        const thanks = list.filter(f => kindOf(f) === 'Compliment' && day(f.submittedDate).startsWith(year));
        return [
          { label: 'Happiness meter', value: share === null ? '—' : percent(share, 1), note: share === null ? 'No reading in 30 days' : 'Happy faces · 30 days', tone: share === null ? 'nu' : share >= 0.9 ? 'ok' : 'at', icon: 'heart' },
          { label: 'Open complaints', value: String(live.length), note: live.length ? `${live.filter(f => day(f.submittedDate).startsWith(month)).length} from this month` : 'Nothing open', tone: live.length ? 'at' : 'ok', icon: 'msg', tab: 'Complaint' },
          { label: 'Late replies', value: String(late), note: late ? `Past ${REPLY_DAYS} working days` : 'None', tone: late ? 'cr' : 'ok', icon: 'alert', tab: 'Late' },
          { label: `Replied in ${speed?.target || REPLY_DAYS} days`, value: speed?.count ? percent(speed.onTime || 0, 1) : '—', note: 'Target 95%', tone: !speed?.count ? 'nu' : (speed.onTime || 0) >= 0.95 ? 'ok' : 'at', icon: 'clock' },
          { label: 'Suggestions done', value: String(done), note: 'This year', tone: done ? 'ok' : 'nu', icon: 'sparkle', tab: 'Suggestion' },
          { label: 'Compliments', value: String(thanks.length), note: thanks.length ? `${thanks.filter(f => f.passedTo).length} passed to staff` : 'None this year', tone: thanks.length ? 'ok' : 'nu', icon: 'star', tab: 'Compliment' },
        ];
      },
      tabs: [...KINDS.map(label => ({ label, match: (f: Rec) => kindOf(f) === label })), { label: 'Late', match: at('Late') }, { label: 'Closed', match: at('Closed') }], filters: [{ key: 'site', label: 'Site', value: f => text(f.location) || 'Not recorded' }, { key: 'channel', label: 'Channel', value: f => text(f.channel) || 'Not recorded' }],
      views: [{ label: 'Board', render: (list, openRow) => <BoardView rows={list} open={openRow} stages={['New', 'Investigating', 'Late', 'Replied', 'Closed']} stageOf={stage} face={f => ({ id: text(f.id), title: title(f), ref: text(f.ref), status: stage(f), tone: TONE[stage(f)], lines: [['Kind', kindOf(f)], ['From', text(f.name)], ...(kindOf(f) === 'Complaint' && day(f.due) ? [['Reply due', dayText(f.due)] as [string, string]] : [])] })} /> }],
      flow: ['New', 'Investigating', 'Reply sent', 'Closed'], flowStage: f => ({ Replied: 'Reply sent', Late: f.owner || f.assignedDept ? 'Investigating' : 'New' } as Record<string, string>)[stage(f)] || stage(f),
      extraButtons: [{ label: 'Happiness meter', icon: 'heart', run: () => { setMeter(true); return {}; } }], createLabel: 'Log feedback', onCreate: () => undefined,
      form: { title: 'Log feedback', submit: 'Save', flowNote: 'New → Investigating → Reply sent → Closed', sections: [{ legend: 'Feedback', fields }], hint: v => v.kind === 'Complaint' ? <p className="fnote">{`A complaint gets a reply in ${REPLY_DAYS} working days.`}</p> : null, onSubmit: v => save('complaints', { ...v, action: 'create' }) },
      edit: { title: 'Edit feedback', submit: 'Save changes', values: f => ({ kind: kindOf(f), name: text(f.name), mobile: text(f.mobile), location: text(f.location), channel: CHANNELS.includes(text(f.channel)) ? text(f.channel) : '', description: text(f.description), files: '' }), onSave: (f, v) => save('complaints', { ...v, action: 'update', id: f.id }) },
      canEdit: f => page.staff && !f.fromMarketing && open(f) && !f.repliedAt, onDelete: f => save('complaints', { action: 'delete', id: f.id }, 'Feedback deleted'),
      canDelete: f => f.fromMarketing ? 'This came from the Marketing inbox and stays there.' : !at('New')(f) ? 'Feedback somebody worked on stays in the register.' : page.mayChange(f) || `Only the person who logged it or the ${page.seatName(HEAD)} can delete it.`,
      actions: [
        { label: 'Reply', tone: 'primary', show: f => open(f) && !f.repliedAt, ask: { title: 'Reply', submit: 'Save reply', note: 'Send the answer on the same channel. The ERP keeps it and stops the reply clock.', fields: [{ name: 'reply', label: 'Reply', kind: 'textarea', required: true }] }, run: act('reply') },
        { label: 'Investigate', show: at('New', 'Late'), ask: { title: 'Investigate', submit: 'Start', initial: f => ({ owner: text(f.owner) || text(f.assignedDept), note: text(f.investigation) }), fields: [{ name: 'owner', label: 'Who looks into it?', kind: 'select', options: people, required: true }, { name: 'note', label: 'First step', kind: 'textarea', required: true }] }, run: act('investigate') },
        { label: 'Link to operator or guide', show: open, ask: { title: 'Link to operator or guide', submit: 'Link', fields: [{ name: 'kind', label: 'Operator or guide', kind: 'select', options: ['Operator', 'Guide'], required: true }, { name: 'link', label: 'Name', kind: 'select', optionsOf: v => v.kind === 'Guide' ? guides.all : v.kind ? operators.all : [], required: true }] }, run: (f, v = {}) => save('complaints', { action: 'link', id: f.id, kind: v.kind, linkId: v.kind === 'Guide' ? guides.id(v.link) : operators.id(v.link) }) },
        { label: 'Pass to staff', tone: 'primary', show: f => open(f) && kindOf(f) === 'Compliment', ask: { title: 'Pass to staff', submit: 'Pass on', note: 'The person gets the kind words as a notification.', fields: [{ name: 'person', label: 'Person', kind: 'select', options: people, required: true }] }, run: act('pass') },
        { label: 'Close', show: f => open(f) && (kindOf(f) !== 'Complaint' || !!f.repliedAt), ask: { title: 'Close', submit: 'Close', fields: f => [...(kindOf(f) === 'Suggestion' ? [{ name: 'outcome', label: 'Outcome', kind: 'select', options: ['Done', 'Not taken'], required: true } as FormField] : []), { name: 'note', label: 'What was fixed', kind: 'textarea' }] }, run: act('close') },
      ],
      ...page.extras<Rec>(),
      more: f => {
        const list: [string, unknown][] = [
          ['Full text', f.description], ['Mobile', f.mobile], ['Received', text(f.submittedDate).length > 10 ? stampText(f.submittedDate) : dayText(f.submittedDate)], ['Came from', f.fromMarketing ? `Marketing inbox${f.teamNote ? ` · asked: ${text(f.teamNote)}` : ''}` : ''], ['Linked to', linked(f) ? `${text(f.linkedKind)}: ${linked(f)}` : 'Nobody'],
          ['Looked into by', [f.owner || f.assignedDept, f.investigation].map(text).filter(Boolean).join(' · ')], ['Reply', f.response ? `${text(f.response)}${f.repliedAt ? ` · ${text(person(f.repliedBy))}, after ${gapText(f.submittedDate, f.repliedAt)}` : ''}` : 'Not sent yet'], ['Passed to', f.passedTo], ['Closed', at('Closed')(f) ? [day(f.closedDate) ? dayText(f.closedDate) : '', f.outcome, f.closeNote].map(text).filter(Boolean).join(' · ') : ''],
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, year, month, save, people, person, operators, guides]);

  const readings = [...data.meter].sort((a, b) => day(b.date).localeCompare(day(a.date))).slice(0, 30);
  const line = (m: Rec) => `${dayText(m.date)} · ${text(m.channel)}${m.service ? ` · ${text(m.service)}` : ''} · ${text(m.happy)} happy, ${text(m.neutral)} neutral, ${text(m.unhappy)} unhappy`;
  return (
    <ProtoV2 label="Complaints and feedback">
      <PageV2 config={config} rows={data.feedback} loading={page.loading} error={page.error || undefined} />
      {meter ? <Window title="Happiness meter" wide onClose={() => setMeter(false)}>
        <p className="fnote">Enter how many people pressed each face. The share of happy faces of the last 30 days shows on this page and in Service Performance.</p>
        {readings.length ? <Facts items={readings.map((m, i): [string, string] => [`${i + 1}. ${dayText(m.date)} · ${text(m.channel)}`, `${percent(happyShare([m]) || 0, 1)} happy · ${plural(['happy', 'neutral', 'unhappy'].reduce((n, key) => n + Number(m[key]), 0), 'answer')}${m.service ? ` · ${text(m.service)}` : ''} · ${text(m.by)}`])} /> : <p className="muted">No reading yet.</p>}
        <PanelButtons items={[
          { label: 'Add reading', run: () => { setMeter(false); ask({ title: 'Add a reading', submit: 'Save reading', fields: METER_FIELDS, initial: { date: today }, onSave: v => save('complaints', { ...v, action: 'meter' }) }); } },
          ...(readings.some(m => page.mayChange(m)) ? [{ label: 'Delete a reading', icon: 'trash' as const, run: () => { setMeter(false); const own = readings.filter(m => page.mayChange(m)); ask({ title: 'Delete a reading', submit: 'Delete', fields: [{ name: 'reading', label: 'Reading', kind: 'select', options: own.map((m, i) => `${i + 1}. ${line(m)}`), required: true }], onSave: v => save('complaints', { action: 'meter-delete', id: own[Number.parseInt(v.reading, 10) - 1]?.id }, 'Reading deleted') }); } }] : []),
        ]} />
      </Window> : null}
      {node}
    </ProtoV2>
  );
}
