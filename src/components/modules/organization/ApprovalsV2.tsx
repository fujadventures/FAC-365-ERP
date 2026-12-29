'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { openApprovalRules } from '@/lib/approval-ui';
import type { Decision } from '@/lib/approval-inbox';
import { day, DECISION_TARGET_DAYS, num, text, type Rec } from '@/lib/org-rules';
import { ticks } from '../assets/parts';
import { PanelButtons, useAsk, Window } from '../events/useEvents';
import { CardsView, dayText, Facts, goto, money, plural, stampText, sum, type Saved } from '../projects/shared';
import { OfficeProvider } from '../administration/desk/useOffice';
import { useFromAdministration } from './FromAdministration';
import { facts, HOME, listOf, useOrganization } from './useOrganization';

/* Organization · Approvals Inbox (01-Organization--approvals-inbox.html). One list of every decision; the owning module's own rules take it. */

const MINE = 'Waiting for me';
const LENT = 'Delegated to me';
const RAISED = 'Escalated';
const OTHERS = 'Waiting for others';
const BACK = ['Returned', 'Rejected', 'Withdrawn'];
const TONE: Record<string, Tone> = { [MINE]: 'at', [LENT]: 'in', [RAISED]: 'cr', [OTHERS]: 'nu', Approved: 'ok', Returned: 'at', Rejected: 'cr', Withdrawn: 'nu', 'Result not recorded': 'nu' };
const FLOW = ['Submitted', 'Department Manager', 'Finance', 'General Manager', 'Done'];
interface Row { id: string; refId: string; code: string; title: string; kind: string; module: string; dept: string; by: string; amount: number | null; days: number; at: string; face: string; decide?: Decision; raw: Rec }

const rowOf = (raw: Rec, face: string): Row => ({
  id: face === text(raw.result) && raw.id ? text(raw.id) : text(raw.key), refId: text(raw.refId || raw.id), code: text(raw.code || raw.refId || raw.id), title: text(raw.title), kind: text(raw.kind), module: text(raw.module), dept: text(raw.dept), by: text(raw.by || raw.submittedBy),
  amount: raw.amount === null || raw.amount === undefined ? null : num(raw.amount), days: num(raw.days), at: text(raw.since || raw.submittedAt), face, decide: raw.decide as Decision | undefined, raw,
});
const sizeOf = (r: Row) => r.amount === null ? 'No amount' : r.amount < 5000 ? 'Under AED 5,000' : r.amount <= 50000 ? 'AED 5,000 to 50,000' : 'Above AED 50,000';
const daysText = (n: number) => n < 1 ? 'Today' : plural(Math.round(n), 'day');

export default function ApprovalsV2() {
  return <OfficeProvider><Approvals /></OfficeProvider>;
}
function Approvals() {
  const fromAdministration = useFromAdministration();
  const page = useOrganization('approvals');
  const { ask, node } = useAsk();
  const [rules, setRules] = useState(false);
  const { data, send, person, settings } = page;
  const rows = useMemo<Row[]>(() => [
    // What this account prepared itself waits for somebody else.
    ...listOf(data.mine).map(item => rowOf(item, item.preparedByMe ? OTHERS : item.onBehalfOf || item.reassignedBy ? LENT : MINE)),
    ...listOf(data.raised).map(item => rowOf(item, RAISED)), ...listOf(data.others).map(item => rowOf(item, OTHERS)), ...listOf(data.decided).map(item => rowOf(item, text(item.result))),
  ], [data]);

  const config = useMemo<PageConfig<Row>>(() => {
    const limit = num(settings.bulkLimit);
    const own = (r: Row) => [MINE, LENT].includes(r.face);
    const live = (r: Row) => own(r) || [RAISED, OTHERS].includes(r.face);
    const holders = (r: Row) => (Array.isArray(r.raw.holders) ? r.raw.holders as unknown[] : []).map(person);
    const why = (r: Row) => (r.raw.raised as { why?: string } | null)?.why || text(r.raw.raised);
    const waiting = (r: Row) => !live(r) ? `${daysText(r.days)} to decide` : r.face === OTHERS && holders(r)[0] ? `${daysText(r.days)} at ${holders(r)[0]}` : `${daysText(r.days)}${why(r) ? ' · escalated' : ''}`;
    const decide = (r: Row, how: 'approve' | 'back' | 'reject', reason = ''): Promise<Saved> => {
      const d = r.decide!;
      return send(d.url, d.method || 'POST', { ...d[how], ...(reason ? { [d.reasonKey || 'reason']: reason } : {}) }, how === 'approve' ? 'Approved' : how === 'back' ? 'Returned' : 'Rejected');
    };
    const small = (r: Row) => own(r) && !!r.decide && r.amount !== null && r.amount < limit;
    const many = async (list: Row[]): Promise<Saved> => {
      if (!list.length) return { error: 'Choose at least one item.' };
      if (new Set(list.map(r => `${r.module}|${r.kind}`)).size > 1) return { error: 'Choose items of the same type.' };
      const failed: string[] = [];
      for (const r of list) { const result = await decide(r, 'approve'); if (result.error) failed.push(`${r.title}: ${result.error}`); }
      return failed.length ? { error: `${list.length - failed.length} approved. Not approved: ${failed.join(' ')}` } : { message: `${plural(list.length, 'item')} approved` };
    };
    const kindOf = (r: Row) => `${r.kind} · ${r.module}`;
    const smallOnes = rows.filter(small);
    const reason = (label: string) => ({ title: label, submit: label, fields: [{ name: 'reason', label: 'Reason', kind: 'textarea' as const, required: true }] });
    const escalation = data.escalationDays;
    const speed = data.speed as { mine: { average: number | null; count: number }; all: { average: number | null; count: number } } | undefined;
    return {
      title: 'Approvals Inbox', purpose: 'Organization · every decision waiting on you, from every department. You open it here and decide in the module that owns it', crumb: 'Approvals Inbox', home: HOME, icon: 'inbox', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: r => r.code, detailTitle: r => r.title, statusOf: r => r.face, statusTone: TONE, dateOf: r => day(r.at), searchText: r => [r.title, r.refId, r.code, r.dept, r.kind, r.module, person(r.by)].join(' '), listTitle: 'Decisions', emptyText: 'Nothing waits for a decision.',
      note: `${escalation ? `An item with no decision for ${plural(num(escalation), 'working day')} moves up to the next person in the chain.` : 'Items do not move up by themselves, because no number of days is set.'} Approving many at once is only allowed for the same type and small amounts.`,
      columns: [
        { key: 'title', label: 'Item', clamp: true }, { key: 'code', label: 'Ref', kind: 'ref' }, { key: 'dept', label: 'Department' }, { key: 'by', label: 'From', kind: 'person', value: r => person(r.by) }, { key: 'kind', label: 'Type' },
        { key: 'amount', label: 'Amount', kind: 'money', value: r => r.amount === null ? '—' : money(r.amount) }, { key: 'days', label: 'Waiting', value: waiting }, { key: 'face', label: 'Status', kind: 'status', value: r => r.face },
      ],
      kpis: list => {
        const mine = list.filter(r => r.face === MINE);
        const lent = list.filter(r => r.face === LENT);
        const up = list.filter(r => r.face === RAISED);
        const value = sum([...mine, ...lent], r => r.amount || 0);
        const pace = speed?.mine.average ?? null;
        const lenders = [...new Set(lent.map(r => person(r.raw.onBehalfOf || r.raw.reassignedBy)))];
        return [
          { label: 'Waiting for me', value: String(mine.length), note: mine.length ? `Oldest ${daysText(Math.max(...mine.map(r => r.days))).toLowerCase()}` : 'Nothing waits', tone: mine.length ? 'at' : 'ok', icon: 'inbox', tab: MINE },
          { label: 'Escalated to me', value: String(up.length), note: escalation ? `No decision for ${plural(num(escalation), 'day')}` : 'Not switched on', tone: up.length ? 'cr' : 'ok', icon: 'right', tab: RAISED },
          { label: 'Delegated to me', value: String(lent.length), note: lent.length ? `From ${lenders.join(', ')}` : 'None', tone: lent.length ? 'in' : 'ok', icon: 'users', tab: LENT },
          { label: 'Value waiting', value: money(value), note: `${plural([...mine, ...lent].filter(r => r.amount).length, 'item')} with an amount`, tone: value ? 'at' : 'ok', icon: 'wallet' },
          { label: 'Average decision time', value: pace === null ? '—' : `${pace.toFixed(1)} days`, note: pace === null ? 'No decision in 30 days' : `Target ${DECISION_TARGET_DAYS} days`, tone: pace === null ? 'nu' : pace <= DECISION_TARGET_DAYS ? 'ok' : 'at', icon: 'clock' },
          { label: 'Decided this month', value: String(num(data.decidedThisMonth)), note: 'By you', tone: 'ok', icon: 'check', tab: 'Approved' },
        ];
      },
      noAllTab: true, tabs: [...[MINE, LENT, RAISED, OTHERS, 'Approved'].map(label => ({ label, match: (r: Row) => r.face === label })), { label: 'Returned or rejected', match: r => BACK.includes(r.face) }, ...(rows.some(r => r.face === 'Result not recorded') ? [{ label: 'Closed', match: (r: Row) => r.face === 'Result not recorded' }] : [])],
      filters: [{ key: 'dept', label: 'Department', value: r => r.dept }, { key: 'kind', label: 'Type', value: r => r.kind }, { key: 'size', label: 'Amount', value: sizeOf, options: ['No amount', 'Under AED 5,000', 'AED 5,000 to 50,000', 'Above AED 50,000'] }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={r => ({ id: r.id, title: r.title, ref: r.code, status: r.face, tone: TONE[r.face] || 'nu', lines: [['Department', r.dept || '—'], ['From', person(r.by)], ['Type', r.kind], ['Amount', r.amount === null ? '—' : money(r.amount)], ['Waiting', waiting(r)]] })} /> }],
      flow: FLOW, flowStage: r => !live(r) ? 'Done' : /general manager|main manager|director|final/i.test(text(r.raw.status)) ? FLOW[3] : /finance/i.test(text(r.raw.status)) ? FLOW[2] : FLOW[1],
      extraButtons: [
        {
          label: `Approve selected (same type, under ${money(limit)})`, icon: 'checks', disabledReason: smallOnes.length ? undefined : `Nothing under ${money(limit)} waits for you.`,
          form: {
            title: 'Approve several items', submit: 'Approve all', sections: [{ legend: 'Items', fields: [
              { name: 'kind', label: 'Type', kind: 'select', options: [...new Set(smallOnes.map(kindOf))], required: true, wide: true },
              { name: 'items', label: 'Items', required: true, wide: true, render: field => field.values.kind ? ticks(smallOnes.filter(r => kindOf(r) === field.values.kind).map(r => ({ key: r.id, label: `${r.title} · ${money(r.amount || 0)} · ${person(r.by)}` })))(field) : <p className="muted">Choose the type first.</p> },
            ] }],
            onValue: name => name === 'kind' ? { items: '' } : ({} as Record<string, string>),
            onSubmit: v => { const chosen = JSON.parse(v.items || '[]') as string[]; return many(smallOnes.filter(r => kindOf(r) === v.kind && chosen.includes(r.id))); },
          },
        },
        { label: 'Out of office', icon: 'users', run: () => goto('/delegations?new=1') },
        ...(page.org ? [{ label: 'Approval rules', icon: 'settings' as const, run: () => setRules(true) }] : []),
      ],
      bulkActions: [{ label: 'Approve', icon: 'check', tone: 'primary', applies: small, run: many }],
      actions: [
        { label: 'Open in module', show: r => !!r.raw.href, run: r => goto(text(r.raw.href)) },
        { label: 'Reassign', show: r => !!r.decide && (r.face === MINE || r.face === RAISED), ask: { title: 'Reassign', submit: 'Reassign', note: 'The person decides this one item in your place. It stays in the record.', fields: r => [{ name: 'to', label: 'Give it to', kind: 'select', options: page.people.all.filter(name => !page.isMe(page.people.id(name)) && page.people.id(name) !== r.by && name !== r.by), required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true }] }, run: (r, v = {}) => send('/api/org/reassign', 'POST', { key: text(r.raw.key), to: page.people.id(v.to), reason: v.reason }, `Given to ${v.to}`) },
        { label: 'Reject', tone: 'danger', show: r => own(r) && !!r.decide?.reject, ask: reason('Reject'), run: (r, v = {}) => decide(r, 'reject', v.reason) },
        { label: 'Return', show: r => own(r) && !!r.decide?.back, ask: reason('Return'), run: (r, v = {}) => decide(r, 'back', v.reason) },
        { label: 'Approve', tone: 'primary', show: r => own(r) && !!r.decide, ask: { title: 'Approve', submit: 'Approve', fields: [{ name: 'reason', label: 'Note', kind: 'textarea' }] }, run: (r, v = {}) => decide(r, 'approve', v.reason) },
      ],
      ...page.extras<Row>(r => r.module !== 'Organization' ? 'approvals' : r.kind === 'Request' ? 'requests' : r.kind === 'Service' ? 'services' : 'transfers', r => r.module === 'Organization' ? r.refId : text(r.raw.key)),
      more: r => facts([
        ['Decide in', r.module], ['Step', r.raw.status], ['Asked on', r.at ? stampText(r.at) : ''], ['Waits for', live(r) ? holders(r).join(', ') || (r.face === OTHERS ? 'Nobody can decide this yet' : '') : ''], ['You decide for', person(r.raw.onBehalfOf) === '—' ? '' : person(r.raw.onBehalfOf)], ['Given by', r.raw.reassignedBy ? person(r.raw.reassignedBy) : ''],
        ['Moved up', why(r) === 'limit' ? 'It is above what the delegate may decide' : why(r) ? 'Nobody decided in time' : ''], ['Decided by', live(r) ? '' : person(r.raw.decidedBy)], ['Decided on', live(r) ? '' : stampText(r.raw.endedAt)], ['As a delegate', r.raw.byDelegate ? 'Yes' : ''],
        ['Attachments', r.module === 'Organization' ? '' : `In ${r.module}, with the record`], ['How to decide', own(r) && !r.decide ? 'This one needs more than a yes or no. Open it in its module.' : ''],
      ]),
    };
  }, [page, data, rows, send, person, settings]);

  return (
    <ProtoV2 label="Approvals inbox">
      <PageV2 config={fromAdministration ? { ...config, panels: fromAdministration, panelColumns: 1 } : config} rows={rows} loading={page.loading} error={page.error || undefined} />
      {rules ? <Window title="Approval rules" onClose={() => setRules(false)}>
        <Facts items={[['Approve many at once', `Same type, each under ${money(num(settings.bulkLimit))}`], ['Moves up after', data.escalationDays ? plural(num(data.escalationDays), 'working day') : 'Never'], ['Target', `${DECISION_TARGET_DAYS} working days for one decision`]]} />
        <PanelButtons items={[
          { label: 'Change the amount', icon: 'edit', run: () => { setRules(false); ask({ title: 'Approve many at once', submit: 'Save', initial: { bulkLimit: text(settings.bulkLimit) }, fields: [{ name: 'bulkLimit', label: 'Each item under (AED)', kind: 'money', required: true }], onSave: v => page.save('settings', { action: 'save', bulkLimit: v.bulkLimit }, 'Rule saved') }); } },
          { label: 'Reminders and moving up', icon: 'bell', run: () => { setRules(false); openApprovalRules(); } },
        ]} />
      </Window> : null}
      {node}
    </ProtoV2>
  );
}
