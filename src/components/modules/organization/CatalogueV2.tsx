'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { APPROVALS, fieldsOf, levelText, num, serviceOpen, serviceStage, text, WHO, type Rec } from '@/lib/org-rules';
import { fieldsText } from '@/lib/request-form';
import { CardsView, goto, plural, stampText, sum, type Values } from '../projects/shared';
import { decisionActions, facts, HOME, listOf, useOrganization } from './useOrganization';

/* Organization · Service Catalogue (01-Organization--catalogue.html). */

const TONE: Record<string, Tone> = { Live: 'ok', 'Under review': 'at', Draft: 'nu', Retired: 'nu' };
export const askFor = (s: Rec) => goto(s.link ? text(s.link) : `/requests?service=${encodeURIComponent(text(s.id))}`);

export default function CatalogueV2() {
  const page = useOrganization('catalogue');
  const { data, save, people, person, waitsFor } = page;
  const rows = useMemo(() => listOf(data.services), [data]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const at = (...stages: string[]) => (s: Rec) => stages.includes(serviceStage(s));
    const heads = (s: Rec) => page.org || (page.manager && s.dept === data.dept);
    const team = page.org || !!data.dept;
    const own = (s: Rec) => heads(s) || page.isMe(s.createdBy);
    const met = (s: Rec) => s.met === null || s.met === undefined ? '—' : String(Math.round(num(s.met) * 100));
    const target = 0.9;
    const act = (action: string) => (s: Rec, v: Values = {}) => save('services', { ...v, action, id: s.id });
    const level: FormField = { name: 'level', label: 'Service level (working days)', kind: 'number', required: true };
    const fields: FormField[] = [
      { name: 'name', label: 'Name', required: true }, { name: 'dept', label: 'Department', kind: 'select', options: page.org ? [...data.departments, 'Management'] : [data.dept], required: true }, { name: 'who', label: 'Who can ask', kind: 'select', options: WHO, required: true },
      { name: 'approval', label: 'Approval', kind: 'select', options: APPROVALS, required: true }, level, { name: 'doneBy', label: 'Done by', kind: 'select', optionsOf: v => people.all.filter(name => !v.dept || data.people.find(user => user.id === people.id(name))?.dept === v.dept) },
      { name: 'fields', label: 'Form fields (comma between two, * for a must)', required: true, wide: true },
    ];
    const pack = (v: Values): Rec => ({ ...v, doneBy: people.id(v.doneBy) });
    const values = (s: Rec): Values => ({ name: text(s.name), dept: text(s.dept), who: text(s.who), approval: text(s.approval), level: s.level === null || s.level === undefined ? '' : text(s.level), doneBy: people.label(s.doneBy), fields: fieldsText(s) });
    return {
      title: 'Service Catalogue', purpose: 'Organization · one list of every service departments give each other, with who can ask, who approves and how fast', crumb: 'Service Catalogue', home: HOME, icon: 'grid', titleFirst: true, onRefresh: page.reload,
      idOf: s => text(s.id), detailRef: s => text(s.id), detailTitle: s => text(s.name), statusOf: serviceStage, statusTone: TONE, dateOf: () => undefined, searchText: s => [s.name, s.dept, s.id, s.who, s.approval, s.fields].map(text).join(' '), listTitle: 'Services', emptyText: 'No service yet. Start with Add service.',
      columns: [
        { key: 'name', label: 'Service', clamp: true }, { key: 'dept', label: 'Department' }, { key: 'who', label: 'Who can ask' }, { key: 'approval', label: 'Approval', value: s => s.link ? 'On its own form' : text(s.approval) }, { key: 'level', label: 'Service level', value: s => s.link ? 'On its own form' : levelText(s) },
        { key: 'met', label: 'Met', kind: 'progress', value: met }, { key: 'asked', label: 'Asked · 30 days', kind: 'num', value: s => s.link ? '—' : String(num(s.asked)) }, { key: 'status', label: 'Status', kind: 'status', value: serviceStage },
      ],
      kpis: list => {
        const live = list.filter(serviceOpen);
        const measured = live.filter(s => num(s.done));
        const done = sum(measured, s => num(s.done));
        const share = done ? sum(measured, s => num(s.met) * num(s.done)) / done : null;
        const worst = [...measured].sort((a, b) => num(a.met) - num(b.met))[0];
        const rated = sum(live, s => num(s.ratings));
        const rating = rated ? sum(live, s => num(s.rating) * num(s.ratings)) / rated : null;
        return [
          { label: 'Services', value: String(live.length), note: plural(new Set(live.map(s => s.dept)).size, 'department'), tone: 'ok', icon: 'grid', tab: 'Live' },
          { label: 'Asked · 30 days', value: String(sum(live, s => num(s.asked))), note: 'Requests sent', tone: 'ok', icon: 'inbox' },
          { label: 'Service level met', value: share === null ? '—' : `${Math.round(share * 100)}%`, note: share === null ? 'Nothing finished yet' : 'Target 90%', tone: share === null ? 'nu' : share >= target ? 'ok' : 'at', icon: 'clock' },
          { label: 'Worst', value: worst ? `${met(worst)}%` : '—', note: worst ? text(worst.name) : 'Nothing finished yet', tone: !worst ? 'nu' : num(worst.met) >= target ? 'ok' : 'at', icon: 'alert' },
          { label: 'Rating', value: rating === null ? '—' : `${rating.toFixed(1)} / 5`, note: rating === null ? 'Not rated yet' : 'After each request', tone: rating === null ? 'nu' : 'ok', icon: 'star' },
          { label: 'No approval needed', value: String(live.filter(s => !s.link && s.approval === APPROVALS[0]).length), note: 'Faster', tone: 'ok', icon: 'check' },
        ];
      },
      tabs: [...['Live', 'Under review', 'Draft'].map(label => ({ label, match: at(label) })), ...(rows.some(at('Retired')) ? [{ label: 'Retired', match: at('Retired') }] : [])], filters: [{ key: 'dept', label: 'Department', value: s => text(s.dept) }], viewOrder: ['Cards', 'Table'],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={s => ({ id: text(s.id), title: text(s.name), ref: text(s.dept), status: serviceStage(s), tone: TONE[serviceStage(s)], ...(met(s) === '—' ? {} : { progress: Number(met(s)) }), lines: s.link ? [['Who can ask', text(s.who)], ['Form', 'Has its own form']] : [['Who can ask', text(s.who)], ['Approval', text(s.approval)], ['Service level', levelText(s)], ['Asked · 30 days', String(num(s.asked))]] })} /> }],
      flow: s => s.link ? [] : ['Draft', 'Department head', 'Strategy (service level)', 'Live'], flowStage: s => s.waitingFor ? s.waitingFor === 'Strategy' ? 'Strategy (service level)' : 'Department head' : serviceStage(s),
      ...(team ? { createLabel: 'Add service', onCreate: () => undefined, form: {
        title: 'Add service', submit: 'Send for approval', flowNote: 'Draft → Department head → Strategy (service level) → Live', sections: [{ legend: 'Service', fields }], hint: v => fieldsOf(v).length ? <p className="fnote">{`The request form will ask for: ${fieldsOf(v).join(', ')}.`}</p> : null,
        onSubmit: v => save('services', { ...pack(v), action: 'send' }, 'Sent for approval'), onDraft: v => save('services', { ...pack(v), action: 'save' }, 'Saved as draft'),
      } } : {}),
      edit: { title: 'Edit service', submit: 'Save changes', values, sections: [{ legend: 'Service', fields: fields.map(field => field.name === 'level' ? { ...field, required: false } : field) }], onSave: (s, v) => save('services', { ...pack(v), action: 'save', id: s.id }, 'Saved') },
      canEdit: s => !s.waitingFor && s.status !== 'Retired' && (s.live ? heads(s) : own(s)), onDelete: s => save('services', { action: 'delete', id: s.id }, 'Draft deleted'), canDelete: s => s.live ? heads(s) ? 'A live service is retired, not deleted.' : false : !s.waitingFor && own(s),
      actions: [
        { label: 'Ask for this', tone: 'primary', show: s => serviceOpen(s) && !waitsFor(s.id)?.mine && (s.who !== WHO[1] || page.manager || page.org), run: s => askFor(s) },
        { label: 'Send for approval', tone: 'primary', show: s => serviceStage(s) === 'Draft' && own(s), ask: { title: 'Send for approval', submit: 'Send', note: 'The department head checks it, then Strategy checks the service level.', fields: [level], initial: s => ({ level: values(s).level }) }, run: (s, v = {}) => save('services', { ...pack({ ...values(s), ...v }), action: 'send', id: s.id }, 'Sent for approval') },
        { label: 'Change service level', show: s => heads(s) && serviceOpen(s) && !s.waitingFor && !s.link, ask: { title: 'Change service level', submit: 'Send to Strategy', note: 'The present level counts until Strategy says yes. 0 means the same day.', fields: [level, { name: 'reason', label: 'Reason', kind: 'textarea' }], initial: s => ({ level: values(s).level }) }, run: act('level') },
        { label: 'Retire', tone: 'danger', show: s => heads(s) && serviceOpen(s) && !s.waitingFor, ask: { title: 'Retire', submit: 'Retire', note: 'Nobody can ask for it any more. Open requests go on.', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: act('retire') },
        { label: 'Open again', show: s => heads(s) && s.status === 'Retired', run: s => act('restore')(s) },
        ...decisionActions<Rec>(s => !!waitsFor(s.id)?.mine, (s, action, reason) => save('services', { action, id: s.id, reason }, `${action === 'approve' ? 'Approved' : action === 'return' ? 'Returned' : 'Rejected'}`)),
      ],
      ...page.extras<Rec>('services'),
      more: s => {
        const wait = waitsFor(s.id);
        return facts([
          ['Form fields', s.link ? 'It has its own form in the ERP' : fieldsText(s) || 'Title, date and details'], ['Done by', s.doneBy ? person(s.doneBy) : `${text(s.dept)} team`], ['Rating', num(s.ratings) ? `${num(s.rating).toFixed(1)} of 5 · ${plural(num(s.ratings), 'answer')}` : 'Not rated yet'], ['Finished on time', num(s.done) ? `${met(s)}% of ${num(s.done)}` : ''],
          ['New service level asked', s.newLevel === undefined || s.newLevel === null ? '' : levelText({ level: s.newLevel })], ['Waits for', wait ? `${wait.step}: ${wait.holders}` : ''], ['Asked on', wait ? stampText(wait.since) : ''], ['Added by', s.seeded ? 'From the old request form' : s.createdBy ? person(s.createdBy) : ''], ['Note', s.note],
        ]);
      },
    };
  }, [page, data, rows, save, people, person, waitsFor]);

  return <ProtoV2 label="Service catalogue"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
