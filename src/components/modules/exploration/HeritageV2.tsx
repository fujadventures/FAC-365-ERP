'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { CONDITIONS, day, FIND_TYPES, gotWorse, listOf, num, text, THREATS, type Rec } from '@/lib/exploration-rules';
import { PlaceMap } from '../destination/useDestination';
import { plural, CardsView, dayText, type Values } from '../projects/shared';
import { choices, fileHref, HOME, isPhoto, useExploration } from './useExploration';

/* Exploration · Heritage Finds (12-Exploration--heritage.html). The exact place is sent only to the Exploration team. */

const TONE: Record<string, Tone> = { Recorded: 'in', Verified: 'ok', 'Needs protection': 'cr', 'Reported to authority': 'at' };
const CONDITION: Record<string, Tone> = { Good: 'ok', Weathered: 'at', Damaged: 'cr' };
const CHECK: FormField[] = [
  { name: 'condition', label: 'Condition now', kind: 'select', options: CONDITIONS, required: true }, { name: 'threats', label: 'Threats', kind: 'select', multiple: true, options: THREATS, required: true }, { name: 'note', label: 'What changed? (no exact place here)', kind: 'textarea' }, { name: 'files', label: 'Photos', kind: 'file' },
];

export default function HeritageV2() {
  const page = useExploration();
  const { data, today, year, save, head, places, people } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const status = (f: Rec) => text(f.status) || 'Recorded';
    const threats = (f: Rec) => listOf(f.threats);
    const checksOf = (f: Rec) => data.findChecks.filter(c => c.findId === f.id);
    const steps = (f: Rec) => data.protections.filter(p => p.findId === f.id);
    const names = choices(data.finds, f => `${text(f.id)} · ${text(f.name)}`);
    const act = (action: string, message?: string) => (f: Rec, v?: Values) => save('heritage', { ...v, action, id: f.id }, message);
    const fields = (first: boolean): FormField[] => [
      { name: 'title', label: 'Title', required: true }, { name: 'type', label: 'Type', kind: 'select', options: FIND_TYPES, required: true }, { name: 'place', label: 'Place (area only, for example Wadi Saham)', required: true },
      ...(first || places ? [{ name: 'gps', label: first ? 'GPS location (latitude, longitude)' : 'GPS location, if it changed', required: first } as FormField] : []),
      { name: 'description', label: 'Description (English)', kind: 'textarea', required: true, wide: true }, { name: 'descriptionAr', label: 'Description (Arabic)', kind: 'textarea', wide: true }, { name: 'condition', label: 'Condition', kind: 'select', options: CONDITIONS, required: true },
      { name: 'threats', label: 'Threats', kind: 'select', multiple: true, options: THREATS, required: true }, { name: 'files', label: first ? 'Photos' : 'More photos', kind: 'file', required: first, wide: true },
    ];
    const photo = (f: Rec) => { const file = page.filesOf(f.id).find(isPhoto); return file ? `${fileHref(file.id)}&show` : undefined; };
    const spotText = (f: Rec) => places ? num(f.latitude) || num(f.longitude) ? `${num(f.latitude)}, ${num(f.longitude)}` : 'Not recorded yet' : 'Shown only to the Exploration team';
    return {
      title: 'Heritage Finds', purpose: 'Exploration · petroglyphs and old structures found in the field, and how they are protected', crumb: 'Heritage Finds', home: HOME, icon: 'image', titleFirst: true, onRefresh: page.reload,
      note: 'Exact locations of finds are shown only to the Exploration team, so they cannot be found and damaged.',
      idOf: f => text(f.id), detailRef: f => text(f.id), detailTitle: f => text(f.name), statusOf: status, statusTone: TONE, dateOf: f => day(f.discoveredAt), searchText: f => [f.name, f.id, f.type, f.place, f.condition, ...threats(f)].map(text).join(' '),
      listTitle: 'Finds', emptyText: 'No find recorded yet. Start with Record find.',
      columns: [
        { key: 'name', label: 'Find' }, { key: 'id', label: 'Ref', kind: 'ref' }, { key: 'type', label: 'Type' }, { key: 'place', label: 'Place' }, { key: 'condition', label: 'Condition', kind: 'status', tone: f => CONDITION[text(f.condition)] || 'nu' }, { key: 'threat', label: 'Main threat', value: f => threats(f)[0] || '—' },
        { key: 'priority', label: 'Priority', kind: 'status', value: f => text(f.priority) || '—', tone: f => f.priority === 'High' ? 'cr' : f.priority === 'Medium' ? 'at' : 'nu' }, { key: 'status', label: 'Status', kind: 'status', value: status },
      ],
      kpis: list => {
        const need = list.filter(f => status(f) === 'Needs protection');
        const checked = list.filter(f => day(f.lastCheck).startsWith(year)).length;
        const worse = list.filter(f => gotWorse(f, data.findChecks));
        const reported = list.filter(f => status(f) === 'Reported to authority').length;
        const fresh = list.filter(f => day(f.discoveredAt).startsWith(year)).length;
        return [
          { label: 'Finds recorded', value: String(list.length), note: plural(list.filter(f => f.type === 'Petroglyph').length, 'petroglyph'), tone: 'in', icon: 'image' },
          { label: 'Need protection', value: String(need.length), note: need[0] ? text(need[0].name) : 'None now', tone: need.length ? 'cr' : 'ok', icon: 'shield', tab: 'Needs protection' },
          { label: 'Checked this year', value: list.length ? `${checked} of ${list.length}` : '—', note: checked < list.length ? `${list.length - checked} still to check` : 'Condition check', tone: !list.length ? 'nu' : checked === list.length ? 'ok' : 'at', icon: 'check' },
          { label: 'Got worse since last check', value: String(worse.length), note: worse[0] ? text(worse[0].name) : 'None', tone: worse.length ? 'cr' : 'ok', icon: 'alert' },
          { label: 'Reported to authority', value: String(reported), note: 'By letter from Administration', tone: reported ? 'at' : 'nu', icon: 'send', tab: 'Reported to authority' },
          { label: 'New this year', value: String(fresh), note: fresh ? 'Found on missions' : 'None yet', tone: 'in', icon: 'plus' },
        ];
      },
      tabs: [...['Petroglyph', 'Structure'].map(label => ({ label, match: (f: Rec) => f.type === label })), ...['Needs protection', 'Reported to authority'].map(label => ({ label, match: (f: Rec) => status(f) === label })), { label: 'High', match: f => f.priority === 'High' }],
      filters: [{ key: 'place', label: 'Place', value: f => text(f.place) }, { key: 'condition', label: 'Condition', value: f => text(f.condition) }],
      firstView: 'Cards', viewOrder: ['Cards', 'Map', 'Table'],
      views: [
        { label: 'Cards', render: (rows, open) => <CardsView rows={rows} open={open} face={f => ({ id: text(f.id), title: text(f.name), ref: text(f.id), image: photo(f), status: status(f), tone: TONE[status(f)] || 'nu', lines: [['Type', text(f.type)], ['Place', text(f.place)], ['Condition', text(f.condition)], ['Threats', threats(f).join(', ') || '—'], ['Priority', text(f.priority) || '—']] })} /> },
        { label: 'Map', render: (rows, open) => places ? <PlaceMap help="Add the GPS location with Edit." points={rows.map(f => ({ id: text(f.id), site: { id: f.id, name: f.name, latitude: f.latitude, longitude: f.longitude }, label: text(f.id), note: `${text(f.name)}, ${text(f.condition)}`, tone: TONE[status(f)] || 'nu', open: () => open(f) }))} /> : <div className="empty"><b>The map is for the Exploration team only</b><p>Exact places are hidden so nobody can find and damage them.</p></div> },
      ],
      flow: ['Recorded', 'Verified', 'Condition check', 'Protection action', 'Reported to authority'], flowStage: f => ({ 'Needs protection': 'Protection action', Verified: checksOf(f).length ? 'Condition check' : 'Verified' } as Record<string, string>)[status(f)] || status(f),
      extraButtons: [{ label: 'Condition check', icon: 'check', ...(data.finds.length ? {} : { disabledReason: 'No find is recorded yet.' }), form: { title: 'Condition check', submit: 'Save check', sections: [{ legend: 'Check', fields: [{ name: 'find', label: 'Find', kind: 'select', options: names.all, required: true, wide: true }, ...CHECK] }], onValue: (name, v) => { const f = name === 'find' && data.finds.find(item => item.id === names.id(v.find)); return f ? { threats: threats(f).join(', ') } : {} as Values; }, onSubmit: v => save('heritage', { ...v, action: 'check', id: names.id(v.find) }) } }],
      createLabel: 'Record find', onCreate: () => undefined,
      form: { title: 'Record find', submit: 'Save find', flowNote: 'Recorded → Verified → Condition check → Protection action → Reported to authority', sections: [{ legend: 'Find', fields: fields(true) }], hint: () => <p className="fnote">Write the exact place in GPS location only. The place is also taken out of the photos.</p>, onSubmit: v => save('heritage', { ...v, action: 'create' }) },
      edit: { title: 'Edit find', submit: 'Save changes', sections: [{ legend: 'Find', fields: fields(false) }], values: f => ({ title: text(f.name), type: text(f.type), place: text(f.place), gps: '', description: text(f.description), descriptionAr: text(f.descriptionAr), condition: text(f.condition), threats: threats(f).join(', '), files: '' }), onSave: (f, v) => save('heritage', { ...v, action: 'update', id: f.id }, 'Find saved') },
      canEdit: f => page.mayChange(f),
      onDelete: f => save('heritage', { action: 'delete', id: f.id }, 'Find deleted'), canDelete: f => status(f) !== 'Recorded' ? 'A verified find stays in the register.' : head || 'Only the Exploration Manager can delete a find.',
      actions: [
        { label: 'Verify', tone: 'primary', show: f => status(f) === 'Recorded' && !page.isMe(f.createdBy), run: act('verify', 'Find verified') },
        { label: 'Condition check', tone: 'primary', show: f => status(f) !== 'Recorded', ask: { title: 'Condition check', submit: 'Save check', fields: CHECK, initial: f => ({ threats: threats(f).join(', ') }) }, run: act('check') },
        { label: 'Add protection action', show: f => status(f) !== 'Recorded', ask: { title: 'Add protection action', submit: 'Add action', fields: [{ name: 'text', label: 'What will be done?', kind: 'textarea', required: true }, { name: 'owner', label: 'Who does it?', kind: 'select', options: people, required: true }, { name: 'due', label: 'Due date', kind: 'date', required: true }] }, run: act('protect') },
        { label: 'Mark action done', show: f => steps(f).some(p => !p.doneAt), ask: { title: 'Mark action done', submit: 'Done', fields: f => [{ name: 'step', label: 'Action', kind: 'select', options: choices(steps(f).filter(p => !p.doneAt), p => text(p.text)).all, required: true }] }, run: (f, v = {}) => save('heritage', { action: 'action-done', id: choices(steps(f).filter(p => !p.doneAt), p => text(p.text)).id(v.step) }) },
        { label: 'Report to authority', show: f => !['Recorded', 'Reported to authority'].includes(status(f)), ask: { title: 'Report to authority', submit: 'Prepare letter', note: 'Administration gets a draft letter in Outgoing with this find, its condition and your message. The exact place is not written in it.', fields: [{ name: 'recipient', label: 'Authority', required: true }, { name: 'message', label: 'What do you ask for?', kind: 'textarea', required: true }] }, run: act('report') },
      ],
      ...page.extras<Rec>(),
      more: f => {
        const list: [string, unknown][] = [
          ['GPS', spotText(f)], ['Threats', threats(f).join(', ')], ['Description', f.description], ['Description in Arabic', f.descriptionAr], ['Record language', f.descriptionAr ? 'English and Arabic' : 'English'], ['Recorded by', `${text(f.researcher) || '—'} · ${dayText(f.discoveredAt)}`], ['Verified by', f.verifiedAt ? `${text(f.verifiedBy)} · ${dayText(f.verifiedAt)}` : ''],
          ['Reported to', f.reportedTo ? `${text(f.reportedTo)} · ${text(f.letterNo)} · ${dayText(f.reportedAt)}` : ''], ['Age', f.eraEstimate], ['Size', f.dimensions], ['Rock', f.material],
          ...steps(f).map((p): [string, unknown] => ['Protection', `${text(p.text)} · ${text(p.owner)} · ${p.doneAt ? `done ${dayText(p.doneAt)}` : `by ${dayText(p.due)}${text(p.due) < today ? ', late' : ''}`}`]),
          ...checksOf(f).slice(-4).reverse().map((c): [string, unknown] => [`Check ${dayText(c.date)}`, `${text(c.condition)}${c.worse ? `, was ${text(c.before)}` : ''} · ${text(c.by)}${c.note ? ` · ${text(c.note)}` : ''}`]),
        ];
        return list.filter(([, value]) => text(value)).map(([label, value]): [string, string] => [label, text(value)]);
      },
    };
  }, [page, data, today, year, save, head, places, people]);

  const rows = useMemo(() => { const order = ['High', 'Medium', 'Low']; return [...data.finds].sort((a, b) => order.indexOf(text(a.priority)) - order.indexOf(text(b.priority)) || text(b.discoveredAt).localeCompare(text(a.discoveredAt))); }, [data.finds]);
  return <ProtoV2 label="Heritage finds"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
