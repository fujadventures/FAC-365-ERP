'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { navigateTo } from '@/lib/erp-routes';
import { COVER_ALL, COVER_MONEY, COVERS, num, text, type Rec } from '@/lib/org-rules';
import { downloadReportTable } from '@/lib/report-export';
import { useRouteSegment } from '@/lib/use-module-view';
import { addDays, dayText, daysBetween, MonthView, money, plural, type Values } from '../projects/shared';
import { facts, HOME, listOf, useOrganization } from './useOrganization';

/* Organization · Out of Office & Delegation (01-Organization--delegations.html). */

const TONE: Record<string, Tone> = { Active: 'ok', Planned: 'in', 'Waiting acceptance': 'at', Ended: 'nu', 'No delegate': 'cr' };
const KINDS = ['Planned leave', 'Sick leave', 'Business trip'];

export default function DelegationsV2() {
  const page = useOrganization('delegations');
  const wants = useRouteSegment('delegations').params.get('new');
  const { data, today, year, person, people, accountOf, isMe, send } = page;
  const wide = page.org || data.hr;
  const rows = useMemo(() => listOf(data.delegations), [data]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const at = (...stages: string[]) => (d: Rec) => stages.includes(text(d.status));
    const roleOf = (who: unknown) => { const user = accountOf(who); return user ? [text(user.dept), text(user.role)].filter(Boolean).join(' · ') : '—'; };
    const covers = (d: Rec) => at('No delegate')(d) ? '—' : d.covers === COVER_MONEY && d.limit !== null ? `Money items up to ${money(num(d.limit))}` : `${text(d.covers) || COVER_ALL}${num(d.limit) ? `, money up to ${money(num(d.limit))}` : ''}`;
    const mayManage = (d: Rec) => wide || isMe(d.delegator);
    const items = (d: Rec) => listOf(data.handled).filter(row => text(row.decidedBy) && text(row.decidedBy).toLowerCase() === text(d.delegate).toLowerCase() && Array.isArray(row.holders) && row.holders.some(holder => text(holder).toLowerCase() === text(d.delegator).toLowerCase()) && text(row.endedAt).slice(0, 10) >= text(d.startDate) && text(row.endedAt).slice(0, 10) <= text(d.endDate)).length;
    const who = (except: unknown): string[] => people.all.filter(name => people.id(name).toLowerCase() !== text(except).toLowerCase());
    const coverFields = (except: (v: Values) => unknown): FormField[] => [
      { name: 'delegate', label: 'Delegate', kind: 'select', optionsOf: v => who(except(v)), required: true }, { name: 'covers', label: 'Covers', kind: 'select', options: COVERS, required: true }, { name: 'limit', label: 'Limit (AED)', kind: 'money' }, { name: 'message', label: 'Message to requesters', kind: 'textarea', wide: true },
    ];
    const dates: FormField[] = [{ name: 'startDate', label: 'From', kind: 'date', required: true }, { name: 'endDate', label: 'To', kind: 'date', required: true }];
    const kind: FormField = { name: 'kind', label: 'Kind', kind: 'select', options: KINDS };
    const away = (v: Values) => wide && v.delegator ? people.id(v.delegator) : page.username;
    const store = (v: Values, more: Rec = {}, message = 'Saved. The delegate must accept first') => send('/api/approvals/delegations', 'POST', { ...v, delegate: people.id(v.delegate), delegator: away(v), ...more }, message);
    const values = (d: Rec): Values => ({ startDate: text(d.startDate) < today ? today : text(d.startDate), endDate: text(d.endDate), delegate: people.label(d.delegate), covers: text(d.covers), limit: d.limit === null || d.limit === undefined ? '' : text(d.limit), message: text(d.message), kind: text(d.kind) });
    const change = (d: Rec, v: Values) => store({ ...values(d), ...v }, { delegator: text(d.delegator), replaces: d.id, leaveId: d.leaveId, delegate: v.delegate ? people.id(v.delegate) : d.delegate });
    const report = async () => {
      if (!rows.length) return { error: 'There is nothing to report yet.' };
      await downloadReportTable({ title: 'Delegation report', subtitle: `Organization · ${dayText(today)}`, orientation: 'landscape', headers: ['Person', 'Role', 'From', 'To', 'Delegate', 'Covers', 'Kind', 'Status', 'Items decided'], rows: rows.map(d => [person(d.delegator), roleOf(d.delegator), dayText(d.startDate), dayText(d.endDate), d.delegate ? person(d.delegate) : '—', covers(d), text(d.kind) || '—', text(d.status), String(items(d))]) }, 'pdf', 'Organization');
      return { message: 'Report downloaded' };
    };
    return {
      title: 'Out of Office & Delegation', purpose: 'Organization · who decides for whom while someone is away, with limits and dates. Approved leave asks for a delegate by itself', crumb: 'Out of Office & Delegation', home: HOME, icon: 'users', titleFirst: true, onRefresh: page.reload,
      idOf: d => text(d.id), detailRef: d => `${dayText(d.startDate)} to ${dayText(d.endDate)}`, detailTitle: d => person(d.delegator), statusOf: d => text(d.status), statusTone: TONE, dateOf: d => text(d.startDate), searchText: d => [person(d.delegator), person(d.delegate), roleOf(d.delegator), covers(d), d.kind].map(text).join(' '),
      listTitle: 'Delegations', emptyText: 'Nobody has set out of office yet.', note: 'A delegate can never approve something they asked for themselves. Items above the delegate’s limit go to the next person in the chain.',
      notes: [{ text: 'Never delegated: letters and signatures, budgets, petty cash, fixed assets, period closing, VAT and payroll.' }],
      columns: [
        { key: 'delegator', label: 'Person', kind: 'person', value: d => person(d.delegator) }, { key: 'role', label: 'Role', value: d => roleOf(d.delegator) }, { key: 'startDate', label: 'From', kind: 'date', value: d => dayText(d.startDate) }, { key: 'endDate', label: 'To', kind: 'date', value: d => dayText(d.endDate) },
        { key: 'delegate', label: 'Delegate', kind: 'person', value: d => d.delegate ? person(d.delegate) : '—' }, { key: 'covers', label: 'Covers', value: covers }, { key: 'kind', label: 'Kind', value: d => text(d.kind) || '—' }, { key: 'status', label: 'Status', kind: 'status', value: d => text(d.status) },
      ],
      kpis: list => {
        const count = (stage: string) => list.filter(at(stage)).length;
        const next = list.filter(at('Planned')).filter(d => text(d.startDate) <= addDays(today, 30)).length;
        const none = count('No delegate');
        const handled = listOf(data.handled).length;
        const over = listOf(data.overLimit).length;
        return [
          { label: 'Active now', value: String(count('Active')), note: count('Active') ? 'Somebody else decides' : 'Nobody is away', tone: 'ok', icon: 'users', tab: 'Active' },
          { label: 'Planned', value: String(count('Planned')), note: `${next} in the next 30 days`, tone: count('Planned') ? 'in' : 'ok', icon: 'cal', tab: 'Planned' },
          { label: 'Waiting acceptance', value: String(count('Waiting acceptance')), note: count('Waiting acceptance') ? 'The delegate must accept' : 'None', tone: count('Waiting acceptance') ? 'at' : 'ok', icon: 'bell', tab: 'Waiting acceptance' },
          { label: 'Approvers away with no delegate', value: String(none), note: none ? 'Approved leave' : 'None', tone: none ? 'cr' : 'ok', icon: 'alert', tab: 'No delegate' },
          { label: `Items handled by delegates · ${year}`, value: String(handled), note: handled ? 'Decided for somebody' : 'None yet', tone: 'ok', icon: 'checks' },
          { label: 'Over-limit sent up', value: String(over), note: 'To the next person', tone: over ? 'at' : 'ok', icon: 'right' },
        ];
      },
      tabs: ['Active', 'Planned', 'Waiting acceptance', 'Ended', 'No delegate'].map(label => ({ label, match: at(label) })), filters: [{ key: 'dept', label: 'Department', value: d => text(accountOf(d.delegator)?.dept) }],
      views: [{ label: 'Calendar', render: (list, open) => <MonthView items={list.flatMap(d => Array.from({ length: Math.min(92, daysBetween(text(d.startDate), text(d.endDate)) + 1) }, (_, i) => ({ id: `${d.id}-${i}`, date: addDays(text(d.startDate), i), title: `${person(d.delegator)}${d.delegate ? ` → ${person(d.delegate)}` : ': no delegate'}`, tone: TONE[text(d.status)] || 'nu', open: () => open(d) })))} /> }],
      flow: d => at('No delegate')(d) ? [] : ['Set', 'Delegate accepts', 'Active', 'Ended'], flowStage: d => ({ 'Waiting acceptance': 'Delegate accepts', Planned: 'Active' } as Record<string, string>)[text(d.status)] || text(d.status),
      extraButtons: [{ label: 'Delegation report', icon: 'file', run: report }], createLabel: 'Set out of office', onCreate: () => undefined,
      start: wants ? { key: `new-${wants}`, form: { startDate: today, covers: COVER_ALL }, done: () => navigateTo('/delegations', true) } : undefined,
      form: {
        title: 'Set out of office', submit: 'Save', flowNote: 'Set → Delegate accepts → Active → Ended',
        sections: [{ legend: 'Delegation', fields: [...(wide ? [{ name: 'delegator', label: 'Who is away (empty: you)', kind: 'select' as const, options: people.all }] : []), ...dates, ...coverFields(away), kind] }],
        hint: v => v.covers === COVER_MONEY && !v.limit ? <p className="fnote">Enter the limit: above it, the item goes to the next person in the chain.</p> : null, onSubmit: v => store(v),
      },
      edit: { title: 'Edit delegation', submit: 'Save', sections: [{ legend: 'Delegation', fields: [...dates, ...coverFields(() => ''), kind] }], values, onSave: change }, canEdit: d => mayManage(d) && at('Active', 'Planned', 'Waiting acceptance')(d),
      actions: [
        { label: 'Accept', tone: 'primary', show: d => at('Waiting acceptance')(d) && isMe(d.delegate), run: d => send('/api/approvals/delegations', 'PATCH', { id: d.id, action: 'accept' }, 'Accepted') },
        { label: 'Set delegate', tone: 'primary', show: d => at('No delegate')(d) && mayManage(d), ask: { title: 'Set delegate', submit: 'Save', fields: d => coverFields(() => d.delegator), initial: () => ({ covers: COVER_ALL }) }, run: (d, v = {}) => store({ ...v, startDate: text(d.startDate) < today ? today : text(d.startDate), endDate: text(d.endDate) }, { delegator: d.delegator, leaveId: d.leaveId, kind: d.kind }) },
        { label: 'Change delegate', show: d => mayManage(d) && at('Active', 'Planned', 'Waiting acceptance')(d), ask: { title: 'Change delegate', submit: 'Save', note: 'The new delegate must accept before deciding anything.', fields: d => [{ name: 'delegate', label: 'Delegate', kind: 'select', options: who(d.delegator).filter(name => people.id(name).toLowerCase() !== text(d.delegate).toLowerCase()), required: true }] }, run: (d, v = {}) => change(d, v) },
        { label: 'End now', tone: 'danger', show: d => (mayManage(d) || isMe(d.delegate)) && at('Active', 'Planned', 'Waiting acceptance')(d), ask: { title: 'End now', submit: 'End now', note: 'New and waiting items go back to the person at once.', fields: [] }, run: d => send(`/api/approvals/delegations?id=${encodeURIComponent(text(d.id))}`, 'DELETE', {}, 'Ended') },
      ],
      ...page.extras<Rec>('delegations'),
      more: d => facts([
        ['Limit', at('No delegate')(d) ? '' : num(d.limit) ? `${money(num(d.limit))} · above goes to the next person` : 'No limit'], ['Made from', d.leaveId ? 'HR leave' : text(d.createdBy).toLowerCase() === text(d.delegator).toLowerCase() ? 'Set by the person' : `Set by ${person(d.createdBy)}`], ['Message to requesters', d.message], ['Note', d.reason],
        ['Accepted', d.acceptedAt ? dayText(d.acceptedAt) : at('No delegate')(d) ? '' : 'Not yet'], ['Ended early', d.revokedAt ? dayText(d.revokedAt) : ''], ['Items decided', at('No delegate')(d) ? '' : plural(items(d), 'item')], ['Why it is here', at('No delegate')(d) ? 'This person decides approvals and has approved leave, but nobody covers.' : ''],
      ]),
    };
  }, [page, data, rows, today, year, person, people, accountOf, isMe, send, wide, wants]);

  return <ProtoV2 label="Out of office and delegation"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
