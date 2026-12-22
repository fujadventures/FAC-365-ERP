'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { BUDGET_LINES, campaignReserve, moneyStage, num, type Rec } from '@/lib/marketing-rules';
import { Bars, CardsView, dayText, iso, money, Panel, plural, short, sum, type Values } from '../projects/shared';
import { HOME, percent, REASON, text, useMarketing } from './useMarketing';

/* Marketing · Spend & Budget (09-Marketing--spend.html), over /api/marketing/spend and /transfers. */

const TONE: Record<string, Tone> = { Draft: 'nu', Reserved: 'nu', Submitted: 'at', Approved: 'in', 'With Finance': 'in', 'LPO issued': 'in', Paid: 'ok', Rejected: 'cr' };
const FROM_FINANCE = 'Finance budget';
const stage = (e: Rec) => text(e.stage);
const held = (e: Rec) => stage(e) === 'Reserved';
const amount = (e: Rec) => num(e.paidAmount ?? e.amount);

export default function SpendV2() {
  const page = useMarketing();
  const { data, today, year, mayChange, save, campaigns } = page;

  /** Expenses, and what each approved campaign still keeps aside on its line. */
  const rows = useMemo<Rec[]>(() => [
    ...data.expenses,
    ...data.campaigns.flatMap(c => { const left = campaignReserve(c, data.expenses, today); return left > 0 ? [{ id: `RES-${c.id}`, ref: c.ref || c.id, description: `${text(c.name)} · campaign budget`, campaignId: c.id, line: c.line, vendor: '', amount: left, date: c.startDate, stage: 'Reserved' }] : []; }),
  ], [data, today]);

  const config = useMemo<PageConfig<Rec>>(() => {
    const campaignOf = (e: Rec) => campaigns.label(e.campaignId) || text(e.campaignName) || '—';
    const decides = (e: Rec) => stage(e) === 'Submitted' && page.decides('Marketing Manager', e.createdBy, e.submittedBy);
    const title = (e: Rec) => text(e.description).split('\n')[0].slice(0, 80) || text(e.vendor) || text(e.ref);
    const total = { approved: sum(data.lines, l => l.approved), reserved: sum(data.lines, l => l.reserved), committed: sum(data.lines, l => l.committed), spent: sum(data.lines, l => l.spent), free: sum(data.lines, l => l.free) };
    const near = data.lines.filter(l => l.approved && (l.approved - l.free) / l.approved >= 0.9).sort((a, b) => a.free / a.approved - b.free / b.approved);
    const fields = (editing: boolean): FormField[] => [
      { name: 'campaign', label: 'Campaign', kind: 'select', options: page.campaignLabels(['Approved', 'Live', 'Paused', 'Completed']), required: true }, { name: 'category', label: 'Budget line', kind: 'select', options: BUDGET_LINES, required: true },
      { name: 'vendor', label: 'Supplier', required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'date', label: 'Date', kind: 'date', required: true },
      { name: 'description', label: 'Description', kind: 'textarea', wide: true }, { name: 'files', label: editing ? 'Add a file' : 'Quotation or invoice', kind: 'file', required: !editing, wide: true },
    ];
    const body = (v: Values): Rec => { const { campaign, ...rest } = v; return { ...rest, campaignId: campaigns.id(campaign) }; };
    const fill = (name: string, v: Values): Values => { const line = name === 'campaign' && !v.category ? text(data.campaigns.find(c => c.id === campaigns.id(v.campaign))?.line) : ''; return line ? { category: line } : {}; };
    const lineHint = (v: Values) => {
      const line = data.lines.find(l => l.line === v.category);
      const campaign = data.campaigns.find(c => c.id === campaigns.id(v.campaign));
      const kept = campaign && campaign.line === v.category ? campaignReserve(campaign, data.expenses, today) : 0;
      return line ? <p className="fnote">{line.line}: {money(Math.max(0, line.free))} free{kept ? `, and ${money(kept)} kept for this campaign` : ''}.</p> : null;
    };
    return {
      title: 'Spend & Budget', purpose: 'Marketing · budget lines and every media buy and production cost, linked to its campaign',
      crumb: 'Spend & Budget', home: HOME, icon: 'wallet', titleFirst: true, onRefresh: page.reload,
      notes: [{ tone: 'in', text: 'Money moves in three steps: reserved when a campaign or expense is approved, committed when the LPO is raised, and spent when the invoice is paid. A campaign cannot be approved if its budget line has no free money.' },
        ...(total.approved || page.loading ? [] : [{ tone: 'at' as Tone, text: data.financeBudget ? `Finance gave Marketing ${money(data.financeBudget)} for ${year}, but no budget line has money yet. Use Request budget transfer to share it out.` : `Finance has no active Marketing budget for ${year} yet. Finance adds it first; then Request budget transfer shares it over the lines.` }])],
      idOf: e => text(e.id), detailRef: e => text(e.ref || e.id), detailTitle: title, statusOf: stage, statusTone: TONE, dateOf: e => iso(e.date),
      searchText: e => [title(e), e.ref, campaignOf(e), e.line, e.vendor, stage(e)].join(' '),
      listTitle: 'Spend', emptyText: 'No spend yet. Add the first one with Record expense.',
      columns: [
        { key: 'item', label: 'Item', value: title }, { key: 'ref', label: 'Ref', kind: 'ref', value: e => text(e.ref || e.id) }, { key: 'campaign', label: 'Campaign', value: campaignOf }, { key: 'line', label: 'Budget line' },
        { key: 'vendor', label: 'Supplier' }, { key: 'amount', label: 'Amount', kind: 'money', value: e => money(amount(e)) }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: () => [
        { label: `Budget ${year}`, value: short(total.approved), note: total.approved ? `On ${plural(data.lines.filter(l => l.approved).length, 'budget line')}` : 'No budget lines yet', tone: total.approved ? 'in' : 'nu', icon: 'wallet' },
        { label: 'Spent', value: short(total.spent), note: total.approved ? `${percent(total.spent, total.approved)} of the budget` : 'Paid invoices', tone: 'ok', icon: 'coins', tab: 'Paid' },
        { label: 'Committed', value: short(total.committed), note: 'Open LPOs', tone: 'in', icon: 'file', tab: 'LPO issued' },
        { label: 'Reserved', value: short(total.reserved), note: 'Approved, no LPO yet', tone: 'at', icon: 'lock', tab: 'Reserved' },
        { label: 'Free to use', value: short(total.free), note: total.free < 0 ? 'Over budget' : 'Not reserved or spent', tone: total.free < 0 ? 'cr' : 'ok', icon: 'check' },
        { label: 'Lines near limit', value: String(near.length), note: near[0] ? `${near[0].line} ${percent(near[0].approved - near[0].free, near[0].approved)}` : 'None above 90%', tone: near.length ? 'at' : 'ok', icon: 'alert' },
      ],
      tabs: [{ label: 'Reserved', match: held }, { label: 'Submitted', match: e => stage(e) === 'Submitted' }, { label: 'Approved', match: e => ['Approved', 'With Finance'].includes(stage(e)) }, ...['LPO issued', 'Paid'].map(label => ({ label, match: (e: Rec) => stage(e) === label }))],
      filters: [{ key: 'campaign', label: 'Campaign', value: campaignOf }, { key: 'line', label: 'Budget line', value: e => text(e.line) }],
      panelColumns: 1,
      panels: () => (
        <Panel title="Budget lines" sub="Spent and committed against budget" icon="bars" empty={!total.approved && !total.spent && !total.committed && 'No money on the budget lines yet.'}>
          <Bars items={data.lines.map(l => {
            const used = l.spent + l.committed;
            const part = l.approved ? used / l.approved : used ? 1 : 0;
            return { label: used || l.approved ? `${l.line} · ${Math.round(used / 1000)} / ${Math.round(l.approved / 1000)}K` : `${l.line} · no budget`, share: part, text: l.approved ? percent(used, l.approved) : used ? 'No budget' : '—', tone: part >= 0.9 ? 'cr' : part >= 0.7 ? 'at' : 'ok' };
          })} />
        </Panel>
      ),
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={e => ({
        id: text(e.id), title: title(e), ref: text(e.ref || e.id), status: stage(e), tone: TONE[stage(e)] || 'nu', lines: [['Amount', money(amount(e))], ['Campaign', campaignOf(e)], ['Budget line', text(e.line) || '—'], ['Supplier', text(e.vendor) || '—']],
      })} /> }],
      flow: ['Submitted', 'Marketing Manager', 'Finance', 'LPO issued', 'Paid'], flowStage: e => ({ Submitted: 'Marketing Manager', Approved: 'Finance', 'With Finance': 'Finance' })[stage(e)] || stage(e),
      extraButtons: [{ label: 'Request budget transfer', icon: 'route', form: {
        title: 'Request budget transfer', submit: 'Send request',
        sections: [{ legend: 'Transfer', fields: [
          { name: 'from', label: 'Take from', kind: 'select', options: [FROM_FINANCE, ...BUDGET_LINES], required: true }, { name: 'to', label: 'Give to', kind: 'select', options: BUDGET_LINES, required: true },
          { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true },
        ] }],
        hint: v => {
          const left = v.from === FROM_FINANCE ? data.financeBudget - total.approved : data.lines.find(l => l.line === v.from)?.free;
          return <p className="fnote">{v.from && left !== undefined ? `${v.from} has ${money(Math.max(0, left))} left. ` : ''}{v.from === FROM_FINANCE ? 'Finance approves new money.' : 'The Marketing Manager approves a move between lines.'}</p>;
        },
        onSubmit: v => save('transfers', { action: 'create', ...v }, 'Transfer request sent'),
      } }],
      createLabel: 'Record expense', onCreate: () => undefined,
      form: { title: 'Record expense', submit: 'Submit', sections: [{ legend: 'Expense', fields: fields(false) }], hint: lineHint, onValue: fill, flowNote: 'Submitted → Marketing Manager → Finance → LPO issued → Paid',
        onSubmit: v => save('spend', { action: 'create', ...body(v) }, 'Sent for approval'), onDraft: v => save('spend', { action: 'draft', ...body(v) }, 'Saved as draft') },
      edit: { title: 'Edit expense', submit: 'Save changes', sections: [{ legend: 'Expense', fields: fields(true) }], values: e => ({ campaign: campaigns.label(e.campaignId), category: text(e.line), vendor: text(e.vendor), amount: num(e.amount) ? text(e.amount) : '', date: iso(e.date), description: text(e.description) }),
        onSave: (e, v) => save('spend', { action: 'update', id: e.id, ...body(v) }, 'Expense saved') },
      canEdit: e => ['Draft', 'Submitted'].includes(stage(e)) && mayChange(e),
      canDelete: e => held(e) ? 'This money is kept for its campaign.' : !mayChange(e) ? false : stage(e) === 'Draft' || 'Only a draft can be deleted.', onDelete: e => save('spend', { action: 'delete', id: e.id }, 'Expense deleted'),
      actions: [
        ...page.decisions('spend', decides),
        { label: 'Reject', tone: 'danger', show: decides, ask: { title: 'Reject this expense', submit: 'Reject', fields: REASON }, run: (e, v) => save('spend', { action: 'reject', id: e.id, reason: v?.reason }, 'Rejected') },
        { label: 'Submit', tone: 'primary', show: e => stage(e) === 'Draft' && mayChange(e), run: e => save('spend', { action: 'submit', id: e.id }, 'Sent for approval') },
        { label: 'Raise LPO', tone: 'primary', show: e => stage(e) === 'Approved', run: e => save('spend', { action: 'lpo', id: e.id }, 'Sent to Finance for the LPO') },
        { label: 'Record invoice', tone: 'primary', show: e => ['LPO issued', 'Paid'].includes(stage(e)), ask: { title: 'Record invoice', submit: 'Save invoice', initial: e => ({ invoiceNo: text(e.invoiceNo), date: iso(e.invoiceDate) || today }),
          fields: e => [{ name: 'invoiceNo', label: 'Invoice number', required: true }, { name: 'date', label: 'Invoice date', kind: 'date', required: true }, { name: 'files', label: 'Invoice', kind: 'file', required: !e.invoiceNo }] },
          run: (e, v) => save('spend', { action: 'invoice', id: e.id, ...v }, 'Invoice saved') },
      ],
      ...page.extras(),
      more: e => held(e) ? [['Approval chain', `Kept for campaign ${text(e.ref)} until its expenses use it`], ['Money stage', 'Reserved']] : [
        ['Date', dayText(e.date)], ['Invoice', text(e.invoiceNo) ? `${text(e.invoiceNo)} · ${dayText(e.invoiceDate)}` : stage(e) === 'LPO issued' ? 'Waiting' : '—'],
        ['Approval chain', stage(e) === 'Submitted' ? 'Marketing Manager (waiting)' : text(e.approver) ? `${text(e.approver)} approved${['LPO issued', 'Paid'].includes(stage(e)) ? ', Finance approved' : stage(e) === 'With Finance' ? ', Finance (waiting)' : ''}` : '—'], ['Money stage', moneyStage(stage(e))],
        ...(text(e.decisionReason) ? [['Reason given', text(e.decisionReason)] as [string, string]] : []),
      ],
    };
  }, [page, data, today, year, mayChange, save, campaigns]);

  return <ProtoV2 label="Spend and budget"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
