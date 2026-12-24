'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { CHARGED, CHECK_RULES, day, KIT_KINDS, kitNextCheck, kitProblem, kitStage, listOf, num, ROPE_YEARS, ropeEnds, text, WAITING, type Rec } from '@/lib/exploration-rules';
import { PanelButtons, useAsk } from '../events/useEvents';
import { REASON } from '../marketing/useMarketing';
import { CardsView, dayText, Facts, money, Panel, type Values } from '../projects/shared';
import { HOME, useExploration } from './useExploration';

/* Exploration · Kit & Devices (12-Exploration--kit.html): what is ready, what is out, and what must be checked. */

const TONE: Record<string, Tone> = { Ready: 'ok', 'Out on mission': 'in', 'Check due': 'at', Retired: 'cr' };
const FIELDS: FormField[] = [{ name: 'name', label: 'Name', required: true }, { name: 'kind', label: 'Kind', kind: 'select', options: KIT_KINDS, required: true }, { name: 'bought', label: 'Bought', kind: 'date' }, { name: 'every', label: 'Check every', kind: 'select', options: CHECK_RULES, required: true }, { name: 'serial', label: 'Serial number' }];

export default function KitV2() {
  const page = useExploration();
  const { ask, node } = useAsk();
  const { data, today, year, save, kit, missions, missionOf, head, isMe } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (k: Rec) => kitStage(k, today);
    const next = (k: Rec) => stage(k) === 'Retired' ? '—' : kitNextCheck(k) ? `${dayText(kitNextCheck(k))}${kitNextCheck(k) < today ? ' · overdue' : ''}` : text(k.every);
    const usable = data.missions.filter(m => ['Approved', 'In the field'].includes(text(m.status)));
    const planned = data.missions.filter(m => ['Planning', 'In approval', 'Approved'].includes(text(m.status)));
    const items = data.kit.filter(k => stage(k) !== 'Retired');
    const act = (action: string, message?: string) => (k: Rec, v?: Values) => save('kit', { ...v, action, id: k.id }, message);
    const missing = (k: Rec) => !!k.missionId && ['Debrief', 'Completed', 'Cancelled'].includes(text(missionOf(k.missionId)?.status));
    const open = data.equipment.filter(e => [WAITING, 'Returned'].includes(text(e.status)));
    const label = (e: Rec) => `${text(e.id)} · ${text(e.name)} × ${num(e.quantity)}`;
    return {
      title: 'Kit & Devices', purpose: 'Exploration · everything a team carries, checked before it goes out', crumb: 'Kit & Devices', home: HOME, icon: 'box', titleFirst: true, onRefresh: page.reload,
      idOf: k => text(k.id), detailRef: k => text(k.id), detailTitle: k => text(k.name), statusOf: stage, statusTone: TONE, dateOf: k => day(k.lastCheck), searchText: k => [k.name, k.id, k.kind, k.serial, k.missionId].map(text).join(' '), listTitle: 'Kit', emptyText: 'No item yet. Start with Add item.',
      columns: [
        { key: 'name', label: 'Item' }, { key: 'id', label: 'Tag', kind: 'ref' }, { key: 'kind', label: 'Kind' }, { key: 'with', label: 'With', value: k => text(k.missionId) || (stage(k) === 'Retired' ? '—' : 'Store') },
        { key: 'lastCheck', label: 'Last check', kind: 'date', value: k => day(k.lastCheck) ? dayText(k.lastCheck) : 'Never' }, { key: 'next', label: 'Next check', value: next }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const count = (name: string) => list.filter(k => stage(k) === name).length;
        const devices = list.filter(k => k.kind === 'Satellite device' && stage(k) !== 'Retired');
        const charged = devices.filter(k => num(k.battery) >= CHARGED).length;
        const lost = list.filter(missing);
        const retired = list.filter(k => day(k.retiredAt).startsWith(year)).length;
        return [
          { label: 'Items', value: String(list.length - count('Retired')), note: `${count('Ready')} ready`, tone: 'in', icon: 'box' },
          { label: 'Out now', value: String(count('Out on mission')), note: count('Out on mission') ? 'With teams' : 'All in the store', tone: count('Out on mission') ? 'in' : 'nu', icon: 'truck', tab: 'Out on mission' },
          { label: 'Check due', value: String(count('Check due')), note: count('Check due') ? 'Cannot go out yet' : 'All checked', tone: count('Check due') ? 'at' : 'ok', icon: 'tool', tab: 'Check due' },
          { label: 'Devices charged', value: devices.length ? `${charged} of ${devices.length}` : '—', note: devices.length ? `At ${CHARGED}% or more` : 'No satellite device yet', tone: !devices.length ? 'nu' : charged === devices.length ? 'ok' : 'at', icon: 'cpu' },
          { label: 'Missing after mission', value: String(lost.length), note: lost[0] ? text(lost[0].name) : 'Everything came back', tone: lost.length ? 'cr' : 'ok', icon: 'alert' },
          { label: `Retired · ${year}`, value: String(retired), note: `Ropes after ${ROPE_YEARS} years`, tone: 'nu', icon: 'trash', tab: 'Retired' },
        ];
      },
      tabs: Object.keys(TONE).map(name => ({ label: name, match: (k: Rec) => stage(k) === name })), filters: [{ key: 'kind', label: 'Kind', value: k => text(k.kind) }],
      views: [{ label: 'Cards', render: (rows, openRow) => <CardsView rows={rows} open={openRow} face={k => ({ id: text(k.id), title: text(k.name), ref: text(k.id), status: stage(k), tone: TONE[stage(k)], lines: [['Kind', text(k.kind)], ['With', text(k.missionId) || 'Store'], ['Next check', next(k)], ...(k.kind === 'Satellite device' ? [['Battery', `${num(k.battery)}%`] as [string, string]] : [])] })} /> }],
      panelColumns: 1,
      ...(open.length ? { panels: () => <Panel title="Equipment asked for" sub="Waiting for a decision" icon="cart"><>
        <Facts items={open.map(e => [`${label(e)} · ${money(num(e.amount))}`, e.status === 'Returned' ? `Returned: ${text(e.decisionReason)}` : `Waiting for ${page.seatName(e.waitingFor)}`])} />
        <PanelButtons items={open.some(e => isMe(e.createdBy)) ? [{ label: 'Take a request back', icon: 'undo', run: () => ask({ title: 'Take a request back', submit: 'Take back', fields: [{ name: 'request', label: 'Request', kind: 'select', options: open.filter(e => isMe(e.createdBy)).map(label), required: true }], onSave: v => save('kit', { action: 'withdraw', id: v.request.split(' · ')[0] }, 'Request taken back') }) }] : []} />
      </></Panel> } : {}),
      flow: ['In store', 'Checked', 'Issued to mission', 'Returned'], flowStage: k => stage(k) === 'Retired' ? '' : k.missionId ? 'Issued to mission' : stage(k) === 'Ready' ? 'Checked' : k.returnedAt ? 'Returned' : 'In store',
      extraButtons: [
        { label: 'Ask for equipment', icon: 'cart', form: { title: 'Ask for equipment', submit: 'Send for approval', flowNote: `${page.seatName('Exploration Manager')} → Finance → Purchase request`, sections: [{ legend: 'Equipment', fields: [{ name: 'name', label: 'What is needed?', required: true }, { name: 'quantity', label: 'Quantity', kind: 'number', required: true }, { name: 'amount', label: 'Total cost (AED)', kind: 'money', required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Quotation', kind: 'file', wide: true }] }], onSubmit: v => save('kit', { ...v, action: 'request' }) } },
        { label: 'Kit list for a mission', icon: 'list', ...(planned.length && items.length ? {} : { disabledReason: planned.length ? 'Add an item first.' : 'No planned mission needs a kit list.' }), form: {
          title: 'Kit list for a mission', submit: 'Save kit list', sections: [{ legend: 'Kit list', fields: [{ name: 'mission', label: 'Mission', kind: 'select', options: planned.map(m => missions.label(m.id)), required: true, wide: true }, { name: 'kit', label: 'Items to take', kind: 'select', multiple: true, options: items.map(k => kit.label(k.id)), required: true, wide: true }] }],
          onValue: (name, v) => { const m = name === 'mission' && missionOf(missions.id(v.mission)); return m ? { kit: kit.labels(m.kitIds) } : {} as Values; }, onSubmit: v => save('missions', { action: 'kit', id: missions.id(v.mission), kitIds: kit.ids(v.kit) }),
        } },
      ],
      createLabel: 'Add item', onCreate: () => undefined,
      form: { title: 'Add item', submit: 'Save item', sections: [{ legend: 'Item', fields: FIELDS }], hint: v => <p className="fnote">{v.kind === 'Rope' ? `Enter the day it was bought. A rope is retired after ${ROPE_YEARS} years or after a big fall.` : 'Record its first check afterwards to make it ready.'}</p>, onSubmit: v => save('kit', { ...v, action: 'create' }) },
      edit: { title: 'Edit item', submit: 'Save changes', sections: [{ legend: 'Item', fields: FIELDS }], values: k => ({ name: text(k.name), kind: text(k.kind), bought: day(k.bought), every: text(k.every), serial: text(k.serial) }), onSave: (k, v) => save('kit', { ...v, action: 'update', id: k.id }, 'Item saved') },
      canEdit: k => stage(k) !== 'Retired',
      onDelete: k => save('kit', { action: 'delete', id: k.id }, 'Item deleted'),
      canDelete: k => !head ? 'Only the Exploration Manager can delete an item.' : k.missionId || data.kitChecks.some(c => c.kitId === k.id) || data.missions.some(m => m.deviceId === k.id || listOf(m.kitIds).includes(text(k.id))) ? 'This item has records. Retire it instead.' : true,
      actions: [
        { label: 'Record check', tone: 'primary', show: k => stage(k) !== 'Retired', ask: { title: 'Record check', submit: 'Save check', fields: k => [{ name: 'result', label: 'Result', kind: 'select', options: ['Passed', 'Failed'], required: true }, ...(k.kind === 'Satellite device' ? [{ name: 'battery', label: 'Battery (%)', kind: 'number', required: true } as FormField] : []), ...(k.kind === 'Rope' ? [{ name: 'fall', label: 'Did it hold a big fall?', kind: 'select', options: ['No', 'Yes'], required: true } as FormField] : []), { name: 'note', label: 'Note', kind: 'textarea' }] }, run: act('check') },
        { label: 'Issue', tone: 'primary', show: k => stage(k) === 'Ready' && usable.length > 0, ask: { title: 'Issue to a mission', submit: 'Issue', fields: [{ name: 'mission', label: 'Mission', kind: 'select', options: usable.map(m => missions.label(m.id)), required: true }] }, run: (k, v = {}) => save('kit', { action: 'issue', id: k.id, missionId: missions.id(v.mission) }) },
        { label: 'Return', show: k => !!k.missionId, ask: { title: 'Return to the store', submit: 'Return', fields: [{ name: 'state', label: 'State', kind: 'select', options: ['Good', 'Damaged'], required: true }] }, run: act('bring-back') },
        { label: 'Retire', tone: 'danger', show: k => stage(k) !== 'Retired' && !k.missionId, ask: { title: 'Retire item', submit: 'Retire', note: 'A retired item cannot be used again.', fields: REASON }, run: act('retire', 'Item retired') },
      ],
      ...page.extras<Rec>(),
      more: k => {
        const list: [string, unknown][] = [
          ['Rule', k.kind === 'Rope' ? `Retire after a big fall or ${ROPE_YEARS} years${ropeEnds(k) ? `, on ${dayText(ropeEnds(k))}` : ''}` : k.kind === 'Satellite device' ? `Goes out with ${CHARGED}% battery or more` : `Check: ${text(k.every).toLowerCase()}`], ['Bought', day(k.bought) ? dayText(k.bought) : 'Not recorded'], ['Serial number', k.serial], ['Battery', k.kind === 'Satellite device' && k.lastCheck ? `${num(k.battery)}%` : ''],
          ['Why it cannot go out', stage(k) === 'Check due' ? kitProblem(k, today) || 'needs its check before the next mission' : ''], ['Issued to', k.missionId ? `${text(k.issuedTo)} · ${dayText(k.issuedAt)}` : ''], ['Retired', k.retiredAt ? `${dayText(k.retiredAt)} · ${text(k.retiredReason)}` : ''],
          ...data.kitChecks.filter(c => c.kitId === k.id).slice(-4).reverse().map((c): [string, unknown] => [`Check ${dayText(c.date)}`, [text(c.result), text(c.by), text(c.note)].filter(Boolean).join(' · ')]),
        ];
        return list.filter(([, value]) => text(value)).map(([name, value]): [string, string] => [name, text(value)]);
      },
    };
  }, [page, data, today, year, save, kit, missions, missionOf, head, isMe, ask]);

  return <ProtoV2 label="Kit and devices"><PageV2 config={config} rows={data.kit} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
