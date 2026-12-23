'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { BUDGET_CHAIN, LINES, num, visitorsBetween, WAITING, workDone, workRunning, type LineMoney, type Rec } from '@/lib/destination-rules';
import { PanelButtons, useAsk } from '../events/useEvents';
import { percent, text } from '../marketing/useMarketing';
import { dayText, Facts, iso, money, Panel, sum, type Values } from '../projects/shared';
import { HOME, useDestination } from './useDestination';

/* Destinations · Budget & Costs (11-Destinations--budget.html). */

const TONE: Record<string, Tone> = { 'On track': 'ok', 'Near limit': 'at', 'Over budget': 'cr' };
const ALL = 'All sites';

export default function BudgetV2() {
  const page = useDestination();
  const { ask, node } = useAsk();
  const { data, today, year, save, sites, supervisor, isMe } = page;

  const config = useMemo<PageConfig<LineMoney>>(() => {
    const site = (l: { destId?: unknown }) => l.destId ? sites.label(l.destId) || 'Removed site' : ALL;
    const changesOf = (l: LineMoney) => data.budgetChanges.filter(c => c.line === l.line && text(c.destId) === l.destId);
    const here = (l: LineMoney, line: unknown, destId: unknown) => line === l.line && (text(destId) === l.destId || (!l.destId && !data.lines.some(x => x.line === line && x.destId === text(destId))));
    const fields: FormField[] = [{ name: 'line', label: 'Budget line', kind: 'select', options: LINES, required: true }, { name: 'site', label: 'Site', kind: 'select', options: [ALL, ...data.sites.map(s => sites.label(s.id))], required: true }, { name: 'amount', label: 'Amount to add (AED)', kind: 'money', required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }, { name: 'files', label: 'Document', kind: 'file', wide: true }];
    const destId = (v: Values) => v.site === ALL ? '' : sites.id(v.site);
    const planned = sum(data.lines, l => l.approved);
    const room = Math.max(0, data.financeBudget - planned);
    const hint = (v: Values) => <p className="fnote">{data.financeBudget ? `Finance has given ${money(data.financeBudget)} for ${year}. ${money(room)} is not on a line yet.` : `Finance has not set a budget for the Destination department for ${year} yet.`}{num(v.amount) > room ? ' This request needs more money from Finance first.' : ''}</p>;
    const base = page.extras();
    return {
      title: 'Budget & Costs', purpose: 'Destinations · what each budget line has, has promised and has spent', crumb: 'Budget & Costs', home: HOME, icon: 'wallet', titleFirst: true, onRefresh: page.reload,
      idOf: l => l.id, detailRef: l => `Budget ${year}`, detailTitle: l => `${l.line} · ${site(l)}`, statusOf: l => l.status, statusTone: TONE, dateOf: () => undefined,
      searchText: l => `${l.line} ${site(l)}`, listTitle: 'Budget lines', emptyText: 'No budget line yet. Start with Request budget change.',
      columns: [
        { key: 'line', label: 'Budget line' }, { key: 'site', label: 'Site', value: site }, { key: 'approved', label: 'Approved', kind: 'money' }, { key: 'committed', label: 'Committed', kind: 'money' }, { key: 'spent', label: 'Spent', kind: 'money' },
        { key: 'used', label: 'Used', kind: 'progress', value: l => String(Math.round(l.used * 100)) }, { key: 'forecast', label: 'Forecast', value: l => `${money(l.forecast)}${l.forecast > l.approved ? ' · over' : ''}` }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const [approved, spent, committed] = [sum(list, l => l.approved), sum(list, l => l.spent), sum(list, l => l.committed)];
        const tight = list.filter(l => l.status !== 'On track');
        const people = visitorsBetween(data.counts, `${year}-01-01`, today);
        const paid = data.fines.filter(f => f.status === 'Paid' && iso(f.paymentDate).startsWith(year));
        return [
          { label: `Budget ${year}`, value: money(approved), note: data.financeBudget ? `${money(data.financeBudget)} from Finance` : 'No budget from Finance yet', tone: approved ? 'in' : 'nu', icon: 'wallet' },
          { label: 'Spent', value: money(spent), note: approved ? `${percent(spent, approved)} of budget` : 'No budget yet', tone: approved && spent > approved ? 'cr' : 'ok', icon: 'coins' },
          { label: 'Committed', value: money(committed), note: 'Approved, not paid yet', tone: committed ? 'at' : 'nu', icon: 'lock' },
          { label: 'Over or near limit', value: String(tight.length), note: tight.slice(0, 2).map(l => l.line).join(', ') || 'All on track', tone: tight.some(l => l.status === 'Over budget') ? 'cr' : tight.length ? 'at' : 'ok', icon: 'alert', tab: 'Near limit' },
          { label: 'Cost per visitor', value: people && page.staff ? `AED ${(spent / people).toFixed(2)}` : '—', note: people ? `${people.toLocaleString('en-US')} visitors in ${year}` : 'Needs gate counts', tone: 'nu', icon: 'users' },
          { label: 'Fines collected', value: page.staff ? money(sum(paid, f => num(f.paidAmount) || num(f.amount))) : '—', note: `${paid.length} paid in ${year}`, tone: paid.length ? 'ok' : 'nu', icon: 'flag' },
        ];
      },
      tabs: Object.keys(TONE).map(label => ({ label, match: (l: LineMoney) => l.status === label })), filters: [{ key: 'site', label: 'Site', value: site }],
      panelColumns: 1,
      ...(data.budgetChanges.some(c => [WAITING, 'Returned'].includes(text(c.status))) ? { panels: () => {
        const open = data.budgetChanges.filter(c => [WAITING, 'Returned'].includes(text(c.status)));
        const mine = open.filter(c => isMe(c.createdBy));
        const label = (c: Rec) => `${text(c.id)} · ${text(c.line)}, ${money(num(c.amount))}`;
        return <Panel title="Open budget changes" sub="Asked for and not applied yet" icon="coins"><>
          <Facts items={open.map(c => [`${label(c)} · ${site(c)}`, c.status === 'Returned' ? `Returned: ${text(c.decisionReason)}` : `Waiting for the ${page.seatName(c.waitingFor)}`])} />
          <PanelButtons items={[
            ...mine.filter(c => c.status === 'Returned').slice(0, 3).map(c => ({ label: `Change ${text(c.id)} and send again`, run: () => ask({ title: `Change ${text(c.id)}`, submit: 'Send again', fields, initial: { line: text(c.line), site: site(c), amount: text(c.amount), reason: text(c.reason) }, onSave: v => save('budget', { ...v, action: 'resend', id: c.id, destId: destId(v) }, 'Sent again') }) })),
            ...(mine.length ? [{ label: 'Take a request back', run: () => ask({ title: 'Take a request back', submit: 'Take back', fields: [{ name: 'change', label: 'Request', kind: 'select', options: mine.map(label), required: true }], onSave: v => save('budget', { action: 'withdraw', id: v.change.split(' · ')[0] }, 'Request taken back') }) }] : []),
          ]} />
        </></Panel>;
      } } : {}),
      flow: ['Requested', 'Department head', 'Finance review', 'GM approval', 'Applied'],
      flowStage: l => { const c = [...changesOf(l)].reverse()[0]; return !c ? '' : c.status === 'Applied' ? 'Applied' : c.status === WAITING ? ['Department head', 'Finance review', 'GM approval'][BUDGET_CHAIN.indexOf(text(c.waitingFor))] : 'Requested'; },
      ...(page.staff ? {
        createLabel: 'Request budget change', onCreate: () => undefined,
        form: { title: 'Budget change', submit: 'Send for approval', flowNote: 'Requested → Department head → Finance review → GM approval → Applied', sections: [{ legend: 'Change', fields }], hint, onSubmit: v => save('budget', { ...v, action: 'request', destId: destId(v) }) },
      } : {}),
      actions: [
        { label: 'Request change', tone: 'primary', show: () => page.staff, ask: { title: 'Request change', submit: 'Send for approval', fields: fields.filter(f => !['line', 'site'].includes(f.name)) }, run: (l, v) => save('budget', { ...v, action: 'request', line: l.line, destId: l.destId }) },
        { label: 'Record a cost', show: () => supervisor, ask: { title: 'Record a cost', submit: 'Save cost', note: 'For small costs that did not go through a job or an order.', initial: () => ({ date: today }), fields: [{ name: 'description', label: 'What was bought?', required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'receiptNo', label: 'Receipt number', required: true }, { name: 'date', label: 'Date', kind: 'date', required: true }, { name: 'files', label: 'Receipt', kind: 'file' }] }, run: (l, v) => save('budget', { ...v, action: 'cost', line: l.line, destId: l.destId }, 'Cost saved') },
      ],
      documents: l => [l.id, ...changesOf(l).map(c => c.id), ...data.costs.filter(c => here(l, c.category, c.destId)).map(c => c.id)].flatMap(id => base.documents({ id })),
      history: l => [...changesOf(l).map(c => c.id), ...data.costs.filter(c => here(l, c.category, c.destId)).map(c => c.id)].flatMap(id => base.history({ id })),
      comments: l => base.comments({ id: l.id }), ...(page.staff ? { onComment: (l: LineMoney, words: string) => base.onComment({ id: l.id }, words), onAttach: (l: LineMoney, files: string) => base.onAttach({ id: l.id }, files) } : {}),
      more: l => [
        ['Free', money(Math.max(0, l.free))],
        ...data.works.filter(w => here(l, w.line, w.destId) && (workRunning(w) || workDone(w)) && (num(w.approvedCost) || num(w.actualCost))).slice(-6).map((w): [string, string] => [text(w.scopeOfWork), `${money(num(w.paidAmount) || num(w.actualCost) || num(w.approvedCost))} · ${text(w.status)}${w.finance ? ` · ${text(w.finance)}` : ''}`]),
        ...data.costs.filter(c => here(l, c.category, c.destId)).slice(-6).map((c): [string, string] => [text(c.description), `${money(num(c.amount))} · ${dayText(c.date)}`]),
        ...changesOf(l).slice(-4).map((c): [string, string] => [`Change ${text(c.id)}`, `${money(num(c.amount))} · ${text(c.status)}`]),
      ],
    };
  }, [page, data, today, year, save, sites, supervisor, isMe, ask]);

  return <ProtoV2 label="Budget and costs"><PageV2 config={config} rows={data.lines} loading={page.loading} error={page.error || undefined} />{node}</ProtoV2>;
}
