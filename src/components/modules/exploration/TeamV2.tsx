'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { AID_LEVELS, CERT_SOON, certUntil, day, fieldHours, GRADES, hasRope, isLeader, listOf, memberStage, notCleared, PEOPLE_PER_LEADER, peopleOf, ROLES, ROPE_LEVELS, text, type Rec } from '@/lib/exploration-rules';
import { Window } from '../events/useEvents';
import { callPhone } from '../destination/useDestination';
import { CardsView, dayText, HeatView, sum, type Values } from '../projects/shared';
import { choices, HOME, useExploration } from './useExploration';

/* Exploration · Team & Guides (12-Exploration--team.html): who may go into the field, and who may lead. */

const TONE: Record<string, Tone> = { Available: 'ok', 'On mission': 'in', 'Certificate expiring': 'at', 'Not cleared': 'cr' };
const OUTSIDE = 'Somebody from outside';
const CERTIFICATE: FormField[] = [
  { name: 'firstAid', label: 'First aid level', kind: 'select', options: AID_LEVELS, required: true }, { name: 'aidUntil', label: 'Certificate expiry', kind: 'date' }, { name: 'ropeLevel', label: 'Rope / cave level', kind: 'select', options: ROPE_LEVELS }, { name: 'ropeUntil', label: 'Rope / cave expiry', kind: 'date' },
  { name: 'files', label: 'Certificate copy', kind: 'file', wide: true },
];

export default function TeamV2() {
  const page = useExploration();
  const [matrix, setMatrix] = useState(false);
  const { data, today, year, now, save, head, isMe } = page;

  const away = useMemo(() => new Set(data.teams.filter(t => t.status === 'Out').flatMap(t => listOf(t.memberIds))), [data.teams]);
  const rows = useMemo(() => data.members.filter(m => m.active !== false).sort((a, b) => text(a.name).localeCompare(text(b.name))), [data.members]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (m: Rec) => memberStage(m, today, away.has(text(m.id)));
    const until = (m: Rec, on: unknown) => day(on) ? ` · until ${dayText(on)}` : '';
    const aid = (m: Rec) => !text(m.firstAid) ? 'Not recorded' : m.firstAid === 'None' ? 'None' : `${text(m.firstAid)}${until(m, m.aidUntil)}`;
    const rope = (m: Rec) => hasRope(m) ? `${text(m.ropeLevel)}${until(m, m.ropeUntil)}` : 'None';
    const missionsOf = (m: Rec) => data.missions.filter(x => peopleOf(x).includes(text(m.id)) && day(x.startDate).startsWith(year) && !['Planning', 'In approval', 'Cancelled'].includes(text(x.status))).length;
    const hours = (m: Rec) => Math.round(sum(data.teams.filter(t => listOf(t.memberIds).includes(text(m.id)) && day(t.startedAt).startsWith(year)), t => fieldHours(t, now)));
    const booked = (m: Rec) => data.training.filter(t => t.empId === m.id);
    const mine = (m: Rec) => head || isMe(m.name);
    const staff = choices(data.employees.filter(e => !data.members.some(m => m.id === e.id && m.listed)), e => text(e.name));
    const courses = choices(data.courses, c => text(c.name));
    const act = (action: string, message?: string) => (m: Rec, v?: Values) => save('team', { ...v, action, id: m.id }, message);
    return {
      title: 'Team & Guides', purpose: 'Exploration · who may go into the field, and who may lead', crumb: 'Team & Guides', home: HOME, icon: 'users', titleFirst: true, onRefresh: page.reload,
      note: 'A mission cannot be approved if any member is not cleared, or if the leader does not hold the level the route needs. Certificates come from the Training department.',
      idOf: m => text(m.id), detailRef: m => m.outside ? 'From outside' : text(m.id), detailTitle: m => text(m.name), statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: m => [m.name, m.role, m.firstAid, m.ropeLevel, m.phone].map(text).join(' '), listTitle: 'Team', emptyText: 'Nobody is in the team yet. Start with Add member.',
      columns: [
        { key: 'name', label: 'Member', kind: 'person' }, { key: 'role', label: 'Role', value: m => text(m.role) || 'Not set' }, { key: 'firstAid', label: 'First aid', value: aid }, { key: 'ropeLevel', label: 'Rope / cave', value: rope },
        { key: 'missionCount', label: `Missions · ${year}`, kind: 'num', value: m => String(missionsOf(m)) }, { key: 'hours', label: 'Hours in field', kind: 'num', value: m => String(hours(m)) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const leaders = list.filter(isLeader).length;
        const blocked = list.filter(m => stage(m) === 'Not cleared');
        const ending = list.filter(m => stage(m) === 'Certificate expiring');
        const cleared = list.length - blocked.length;
        const ratio = cleared ? Math.round(list.filter(m => isLeader(m) && !notCleared(m, today)).length / cleared * PEOPLE_PER_LEADER * 10) / 10 : 0;
        const seats = list.filter(m => booked(m).length).length;
        return [
          { label: 'Team', value: String(list.length), note: `${leaders} may lead`, tone: 'in', icon: 'users' },
          { label: 'Cleared for field', value: list.length ? `${cleared} of ${list.length}` : '—', note: blocked.length ? `${blocked.length} not cleared` : 'Everybody is cleared', tone: !list.length ? 'nu' : blocked.length ? 'at' : 'ok', icon: 'check' },
          { label: `Certificates ending · ${CERT_SOON} days`, value: String(ending.length), note: ending[0] ? `${text(ending[0].name)}, ${dayText(certUntil(ending[0]), false)}` : 'None', tone: ending.length ? 'at' : 'ok', icon: 'clock', tab: 'Certificate expiring' },
          { label: 'Not cleared', value: String(blocked.length), note: blocked[0] ? text(blocked[0].name) : 'None', tone: blocked.length ? 'cr' : 'ok', icon: 'alert', tab: 'Not cleared' },
          { label: 'Leaders per 8 people', value: cleared ? String(ratio) : '—', note: `Rule 1 : ${PEOPLE_PER_LEADER}`, tone: !cleared ? 'nu' : ratio >= 1 ? 'ok' : 'cr', icon: 'award' },
          { label: 'Training booked', value: String(seats), note: 'In the Training department', tone: seats ? 'in' : 'nu', icon: 'book' },
        ];
      },
      tabs: [...['Leader', 'Guide', 'Medic'].map(label => ({ label, match: (m: Rec) => m.role === label })), ...['Certificate expiring', 'Not cleared'].map(label => ({ label, match: (m: Rec) => stage(m) === label }))],
      filters: [{ key: 'role', label: 'Role', value: m => text(m.role) || 'Not set' }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={m => ({ id: text(m.id), title: text(m.name), ref: text(m.role) || 'Role not set', status: stage(m), tone: TONE[stage(m)], lines: [['First aid', aid(m)], ['Rope / cave', rope(m)], ['May lead', text(m.canLead) ? `Up to ${text(m.canLead)}` : 'No'], ['Hours in field', String(hours(m))]] })} /> }],
      flow: ['Added', 'Certificates checked', 'Cleared'], flowStage: m => m.clearedAt ? 'Cleared' : 'Added',
      extraButtons: [{ label: 'Skills matrix', icon: 'grid', ...(rows.length ? {} : { disabledReason: 'Nobody is in the team yet.' }), run: () => { setMatrix(true); return {}; } }],
      createLabel: 'Add member', onCreate: () => undefined,
      form: { title: 'Add member', submit: 'Save member', flowNote: 'Added → Certificates checked → Cleared', sections: [
        { legend: 'Person', fields: [{ name: 'person', label: 'Name', kind: 'select', options: [...staff.all, OUTSIDE], required: true }, { name: 'outsideName', label: 'Name of the person from outside' }, { name: 'role', label: 'Role', kind: 'select', options: ROLES, required: true }, { name: 'phone', label: 'Phone' }] },
        { legend: 'Certificates', fields: CERTIFICATE },
      ], hint: v => <p className="fnote">{v.person === OUTSIDE ? 'Write the name above. This does not make a login or an HR record.' : 'A first aid certificate that Training issued is read by itself and needs no copy.'}</p>,
        onSubmit: v => v.person === OUTSIDE && !text(v.outsideName) ? Promise.resolve({ error: 'Write the name of the person from outside.' }) : save('team', { ...v, action: 'create', empId: v.person === OUTSIDE ? '' : staff.id(v.person) }) },
      edit: { title: 'Edit member', submit: 'Save changes', sections: [{ legend: 'Person', fields: [{ name: 'role', label: 'Role', kind: 'select', options: ROLES, required: true }, { name: 'phone', label: 'Phone' }] }], values: m => ({ role: text(m.role), phone: text(m.phone) }), onSave: (m, v) => save('team', { ...v, action: 'update', id: m.id }, m.role && m.role !== v.role ? 'Saved. A new role must be cleared again.' : 'Member saved') },
      canEdit: mine,
      onDelete: m => save('team', { action: 'delete', id: m.id }, 'Taken out of the team'), canDelete: m => !head ? 'Only the Exploration Manager can take a person out.' : !m.listed && !m.outside ? 'This person belongs to the department in HR.' : true,
      actions: [
        { label: 'Clear', tone: 'primary', show: m => head && !m.clearedAt, ask: { title: 'Clear for the field', submit: 'Clear', note: 'Open the certificate copy in Documents and check it first.', fields: m => ['Leader', 'Guide'].includes(text(m.role)) ? [{ name: 'canLead', label: 'Hardest route this person may lead', kind: 'select', options: ['May not lead', ...GRADES], required: true }] : [] }, run: act('clear') },
        { label: 'Upload certificate', show: mine, ask: { title: 'Upload certificate', submit: 'Save certificate', note: 'The manager checks it and clears the person again.', fields: CERTIFICATE, initial: m => ({ firstAid: text(m.firstAid), aidUntil: day(m.aidUntil), ropeLevel: text(m.ropeLevel) || 'None', ropeUntil: day(m.ropeUntil) }) }, run: act('certificate') },
        { label: 'Book training', show: m => !m.outside && mine(m) && courses.all.length > 0, ask: { title: 'Book training', submit: 'Send to Training', note: 'The request goes to the Training department.', fields: [{ name: 'course', label: 'Course', kind: 'select', options: courses.all, required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: (m, v = {}) => page.saveAt('/api/training/enrolments', { action: isMe(m.name) ? 'request' : 'nominate', studentId: m.id, courseId: courses.id(v.course), reason: v.reason }, 'Sent to Training') },
        { label: 'Call', show: m => !!text(m.phone), run: m => callPhone(m.phone, text(m.name)) },
      ],
      ...page.extras<Rec>(),
      more: m => {
        const why = notCleared(m, today);
        const next = booked(m)[0];
        const list: [string, unknown][] = [
          ['Can lead', text(m.canLead) ? `Up to ${text(m.canLead)}` : 'No'], ['Why not cleared', why ? `${text(m.name)} ${why}` : ''], ['First aid', `${aid(m)}${m.aidFrom === 'Training' ? ' · from Training' : ''}`], ['Rope / cave', `${rope(m)}${m.ropeFrom === 'Training' ? ' · from Training' : ''}`],
          ['Cleared', m.clearedAt ? `${dayText(m.clearedAt)} by ${text(m.clearedBy)}` : ''], ['Next training', next ? [text(next.course), day(next.session) ? dayText(next.session) : text(next.session), text(next.status)].filter(Boolean).join(' · ') : 'None booked'], ['Phone', m.phone],
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, year, now, save, head, isMe, away, rows.length]);

  const cell = (level: string, until: unknown) => { const none = !level || level === 'None'; const ended = !none && day(until) < today; return { text: none ? '—' : level, tone: (none ? '' : ended ? 'cr' : 'ok') as Tone | '', title: none ? 'None' : `${level}, ${ended ? 'ended' : 'until'} ${dayText(until)}` }; };
  return (
    <ProtoV2 label="Team and guides">
      <PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />
      {matrix ? <Window title="Skills matrix" wide onClose={() => setMatrix(false)}>
        <HeatView columns={['First aid', 'Rope / cave', 'May lead', 'Cleared']} rows={rows.map(m => ({ id: text(m.id), label: text(m.name), cells: [
          cell(text(m.firstAid), m.aidUntil), cell(text(m.ropeLevel), m.ropeUntil), { text: text(m.canLead) || '—', tone: m.canLead ? 'ok' : '', title: m.canLead ? `Routes up to ${text(m.canLead)}` : 'May not lead' }, { text: notCleared(m, today) ? 'No' : 'Yes', tone: notCleared(m, today) ? 'cr' : 'ok', title: notCleared(m, today) || 'Cleared' },
        ] }))} />
      </Window> : null}
    </ProtoV2>
  );
}
