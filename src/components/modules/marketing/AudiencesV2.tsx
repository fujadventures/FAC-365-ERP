'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { AUDIENCE_SOURCES, contactsFrom, LANGUAGES, mayWrite, membersOf, PASTED_SOURCES, REFRESHES, RULE_HELP, TOPICS, type Rec } from '@/lib/marketing-rules';
import { downloadReportTable } from '@/lib/report-export';
import { CardsView, dayText, iso, plural, type Values } from '../projects/shared';
import { compact, HOME, percent, REASON, recent, text, useMarketing } from './useMarketing';

/* Marketing · Audiences & Consent (09-Marketing--audiences.html), over /api/marketing/audiences. */

const TONE: Record<string, Tone> = { Draft: 'nu', 'In approval': 'at', Live: 'ok', 'Needs review': 'cr' };
const stage = (a: Rec) => a.status === 'Pending Approval' ? 'In approval' : text(a.status) || 'Draft';
const ruleText = (a: Rec) => text(a.rules).replace(/\s*\n\s*/g, ' · ') || 'Everyone';

export default function AudiencesV2() {
  const page = useMarketing();
  const { data, today, mayChange, person, save, campaigns } = page;

  const config = useMemo<PageConfig<Rec>>(() => {
    const contacts = contactsFrom(data.leads, data.partners, data.contacts, data.consents);
    const members = new Map(data.audiences.map(a => [a.id, membersOf(a, contacts, today)]));
    const people = (a: Rec) => members.get(a.id) || [];
    const reachable = (a: Rec) => people(a).filter(c => mayWrite(c, a.topic));
    const share = (a: Rec) => people(a).length ? Math.round(reachable(a).length / people(a).length * 100) : 0;
    const unproven = contacts.filter(c => !c.proof && !c.unsubscribedAt);
    const left = contacts.filter(c => c.unsubscribedAt);
    const decides = (a: Rec) => stage(a) === 'In approval' && page.decides('Marketing Manager', a.createdBy, a.owner);
    const live = (a: Rec) => stage(a) === 'Live';
    const fields: FormField[] = [
      { name: 'name', label: 'Audience name', required: true }, { name: 'builtFrom', label: 'Built from', kind: 'select', options: AUDIENCE_SOURCES, required: true },
      { name: 'rules', label: 'Rules', kind: 'textarea', required: true, wide: true }, { name: 'language', label: 'Language', kind: 'select', options: LANGUAGES },
      { name: 'topic', label: 'Consent topic', kind: 'select', options: TOPICS, required: true }, { name: 'refresh', label: 'Refresh', kind: 'select', options: REFRESHES },
      { name: 'contacts', label: 'Contacts to add (email, name, phone, language)', kind: 'textarea', wide: true }, { name: 'proof', label: 'Proof of consent for these contacts', wide: true },
    ];
    const hint = (v: Values) => (
      <>
        <p className="fnote">{RULE_HELP}</p>
        <p className="fnote">{PASTED_SOURCES.includes(v.builtFrom) || !v.builtFrom ? 'Paste contacts for Website form, Survey and Imported file, one per line. Without proof of consent they stay blocked.' : `Contacts come from the saved ${v.builtFrom.toLowerCase()}. Nothing to paste.`}</p>
      </>
    );
    const exportList = async (a: Rec) => {
      const list = reachable(a);
      if (!list.length) return { error: 'Nobody in this audience has agreed to this topic yet.' };
      try {
        await downloadReportTable({ title: text(a.name), subtitle: `Only people who agreed to ${text(a.topic)}`, headers: ['Name', 'Email', 'Phone', 'Language'], rows: list.map(c => [c.name, c.email, c.phone, c.language]) }, 'xlsx', 'Marketing');
      } catch { return { error: 'The file could not be created. Please try again.' }; }
      return save('audiences', { action: 'exported', id: a.id }, `${plural(list.length, 'contact')} exported`);
    };
    return {
      title: 'Audiences & Consent', purpose: 'Marketing · saved groups of guests and contacts that campaigns send to, and who has agreed to hear from us',
      crumb: 'Audiences & Consent', home: HOME, icon: 'users', titleFirst: true, onRefresh: page.reload,
      notes: [{ tone: 'in', text: `Messages only go to people who agreed to that topic (offers, events, newsletter or business contact). Anyone who unsubscribes is removed from every audience at once.${unproven.length ? ` ${plural(unproven.length, 'contact')} without proof of consent ${unproven.length === 1 ? 'is' : 'are'} blocked.` : ''}` }],
      idOf: a => text(a.id), detailRef: a => text(a.ref || a.id), detailTitle: a => text(a.name), statusOf: stage, statusTone: TONE, dateOf: a => iso(a.createdAt),
      searchText: a => [a.name, a.ref, a.builtFrom, a.rules, a.topic, person(a.owner), stage(a)].join(' '),
      listTitle: 'Audiences', emptyText: 'No audiences yet. Build the first one with New audience.',
      columns: [
        { key: 'name', label: 'Audience' }, { key: 'builtFrom', label: 'Built from', value: a => [text(a.builtFrom), ruleText(a)].filter(Boolean).join(' · ').slice(0, 80) }, { key: 'people', label: 'People', kind: 'num', value: a => people(a).length.toLocaleString('en-US') },
        { key: 'canEmail', label: 'Can email', kind: 'progress', value: a => `${share(a)}%` }, { key: 'language', label: 'Language' }, { key: 'lastUsed', label: 'Last used', kind: 'date' },
        { key: 'owner', label: 'Owner', kind: 'person', value: a => person(a.owner) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: list => {
        const ready = contacts.filter(c => !c.unsubscribedAt && c.proof && c.topics.length).length;
        const month = left.filter(c => recent(c.unsubscribedAt, today)).length;
        const arabic = contacts.filter(c => c.language.includes('AR')).length;
        const spoken = contacts.filter(c => c.language).length;
        return [
          { label: 'Contacts', value: compact(contacts.length), note: 'Guests, schools, partners', tone: 'in', icon: 'users' },
          { label: 'Can email', value: percent(ready, contacts.length), note: 'Agreed to at least one topic', tone: contacts.length ? 'ok' : 'nu', icon: 'mail' },
          { label: 'Unsubscribed · 30 days', value: String(month), note: `${left.length} in total`, tone: month ? 'at' : 'ok', icon: 'x' },
          { label: 'Live audiences', value: String(list.filter(live).length), note: `${list.filter(a => stage(a) === 'In approval').length} in approval`, tone: 'ok', icon: 'target', tab: 'Live' },
          { label: 'Without proof of consent', value: String(unproven.length), note: unproven.length ? 'Blocked until proof is saved' : 'All proven', tone: unproven.length ? 'cr' : 'ok', icon: 'shield' },
          { label: 'Arabic speakers', value: percent(arabic, spoken), note: spoken ? `Of ${plural(spoken, 'contact')} with a language` : 'No language saved yet', tone: 'nu', icon: 'globe' },
        ];
      },
      tabs: [{ label: 'Live', match: live }, { label: 'Draft', match: a => stage(a) === 'Draft' }, { label: 'Needs review', match: a => ['Needs review', 'In approval'].includes(stage(a)) }],
      filters: [{ key: 'owner', label: 'Owner', value: a => person(a.owner) }, { key: 'language', label: 'Language', value: a => text(a.language) }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={a => ({
        id: text(a.id), title: text(a.name), ref: text(a.builtFrom), status: stage(a), tone: TONE[stage(a)] || 'nu', progress: share(a),
        lines: [['People', people(a).length.toLocaleString('en-US')], ['Can email', String(reachable(a).length)], ['Topic', text(a.topic) || '—'], ['Owner', person(a.owner)]],
      })} /> }],
      flow: ['Draft', 'Rules set', 'Marketing Manager', 'Live'], flowStage: a => stage(a) === 'In approval' ? 'Marketing Manager' : stage(a) === 'Needs review' ? 'Rules set' : stage(a),
      extraButtons: [
        { label: 'Unsubscribe list', icon: 'x', form: {
          title: 'Unsubscribe list', submit: 'Unsubscribe', sections: [{ legend: 'Add a person', fields: [{ name: 'email', label: 'Email', required: true, wide: true }] }],
          hint: () => <><p className="fnote">This person leaves every audience at once and only comes back with a new consent.</p>{left.length ? <p className="fnote">{left.slice(-20).reverse().map(c => `${c.email} (${dayText(c.unsubscribedAt)})`).join(', ')}{left.length > 20 ? ` and ${left.length - 20} more` : ''}</p> : null}</>,
          onSubmit: v => save('audiences', { action: 'unsubscribe', email: v.email }, 'Removed from every audience'),
        } },
        { label: 'Consent topics', icon: 'shield', form: {
          title: 'Consent topics', submit: 'Save consent', sections: [{ legend: 'One person', fields: [
            { name: 'email', label: 'Email', required: true }, { name: 'topic', label: 'Topic', kind: 'select', options: TOPICS, required: true },
            { name: 'answer', label: 'Answer', kind: 'select', options: ['Yes, may write', 'No, stop this topic'], required: true }, { name: 'proof', label: 'Where they agreed (needed for Yes)' },
          ] }],
          hint: () => <p className="fnote">{TOPICS.map(topic => `${topic}: ${contacts.filter(c => mayWrite(c, topic)).length}`).join(' · ')} may be written to.</p>,
          onSubmit: v => save('audiences', { action: 'consent', ...v }, 'Consent saved'),
        } },
      ],
      createLabel: 'New audience', onCreate: () => undefined,
      form: { title: 'New audience', submit: 'Send for approval', flowNote: 'Rules set → Marketing Manager → Live', sections: [{ legend: 'Audience', fields }], hint,
        onSubmit: v => save('audiences', { action: 'create', ...v }, 'Sent for approval'), onDraft: v => save('audiences', { action: 'draft', ...v }, 'Saved as draft') },
      edit: { title: 'Edit audience', submit: 'Save changes', sections: [{ legend: 'Audience', fields }], values: a => ({ name: text(a.name), builtFrom: text(a.builtFrom), rules: text(a.rules), language: text(a.language), topic: text(a.topic), refresh: text(a.refresh) }),
        onSave: (a, v) => save('audiences', { action: 'update', id: a.id, ...v }, 'Audience saved') },
      canEdit: a => mayChange(a), canDelete: a => !mayChange(a) ? false : stage(a) === 'Draft' || 'Only a draft can be deleted.', onDelete: a => save('audiences', { action: 'delete', id: a.id }, 'Audience deleted'),
      actions: [
        ...page.decisions('audiences', decides),
        { label: 'Send for approval', tone: 'primary', show: a => ['Draft', 'Needs review'].includes(stage(a)) && mayChange(a), run: a => save('audiences', { action: 'submit', id: a.id }, 'Sent for approval') },
        { label: 'Use in campaign', tone: 'primary', show: live, ask: { title: 'Use in campaign', submit: 'Use audience', fields: [{ name: 'campaign', label: 'Campaign', kind: 'select', options: page.campaignLabels(), required: true }] },
          run: (a, v) => save('audiences', { action: 'use', id: a.id, campaignId: campaigns.id(v?.campaign) }, 'Audience set on the campaign') },
        { label: 'Refresh now', run: a => save('audiences', { action: 'refresh', id: a.id }, 'Refreshed') },
        { label: 'Export', show: live, run: exportList },
        { label: 'Block', tone: 'danger', show: a => stage(a) !== 'Needs review' && mayChange(a), ask: { title: 'Block this audience', submit: 'Block', fields: REASON }, run: (a, v) => save('audiences', { action: 'block', id: a.id, reason: v?.reason }, 'Blocked') },
      ],
      ...page.extras(),
      more: a => [
        ['Rules', ruleText(a)], ['Consent topic', text(a.topic) || '—'], ['Consent by topic', TOPICS.map(topic => `${topic} ${people(a).filter(c => mayWrite(c, topic)).length}`).join(' · ')],
        ['Refreshes', text(a.refresh) || '—'], ['Last refreshed', dayText(a.refreshedAt)], ['Without proof', String(people(a).filter(c => !c.proof).length)],
        ...(text(a.approvedBy) ? [['Approved by', text(a.approvedBy)] as [string, string]] : []), ...(text(a.decisionReason) ? [['Reason given', text(a.decisionReason)] as [string, string]] : []),
      ],
    };
  }, [page, data, today, mayChange, person, save, campaigns]);

  return <ProtoV2 label="Audiences and consent"><PageV2 config={config} rows={data.audiences} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
