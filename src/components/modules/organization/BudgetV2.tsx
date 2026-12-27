'use client';

import { useMemo, useState } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { FormField, PageConfig, Tone } from '@/components/proto-v2/types';
import { FINANCE_STEP, GM_STEP, num, text, transferChain, type Rec } from '@/lib/org-rules';
import { labelsOf } from '../marketing/useMarketing';
import { PanelButtons, useAsk, Window } from '../events/useEvents';
import { CardsView, dayText, Facts, goto, money, plural, short, stampText, sum, type Values } from '../projects/shared';
import { facts, HOME, listOf, useOrganization } from './useOrganization';

/* Organization · Budget Control (01-Organization--budget-management.html). Finance owns the budgets; this page shows them and moves money between lines. */

const NONE = 'No budget';
const TONE: Record<string, Tone> = { 'On track': 'ok', Watch: 'at', 'Over budget': 'cr', [NONE]: 'nu' };
const STEP_TONE: Record<string, Tone> = { Draft: 'nu', Waiting: 'at', Returned: 'at', Rejected: 'cr', Applied: 'ok', Withdrawn: 'nu' };
const exact = (n: unknown) => money(num(n));

export default function BudgetV2() {
  const page = useOrganization('budget');
  const { ask, node } = useAsk();
  const [shown, setShown] = useState<{ kind: 'rules' | 'history' | 'transfers'; dept?: string } | null>(null);
  const { data, today, year, save, person, settings, waitsFor, isMe } = page;
  const rows = useMemo(() => listOf(data.budgets), [data]);
  const transfers = useMemo(() => listOf(data.transfers).slice().sort((a, b) => text(b.id).localeCompare(text(a.id))), [data]);
  const lines = useMemo(() => {
    const byDept = new Map<string, ReturnType<typeof labelsOf>>();
    for (const dept of new Set(listOf(data.lines).map(line => text(line.department)))) byDept.set(dept, labelsOf(listOf(data.lines).filter(line => line.department === dept), line => text(line.line)));
    return byDept;
  }, [data]);

  const fields = useMemo<FormField[]>(() => {
    const depts = [...lines.keys()].sort();
    return [
      { name: 'fromDept', label: 'From department', kind: 'select', options: depts, required: true }, { name: 'fromLine', label: 'From line', kind: 'select', optionsOf: v => lines.get(v.fromDept)?.all || [], required: true },
      { name: 'toDept', label: 'To department', kind: 'select', options: depts, required: true }, { name: 'toLine', label: 'To line', kind: 'select', optionsOf: v => lines.get(v.toDept)?.all || [], required: true }, { name: 'amount', label: 'Amount (AED)', kind: 'money', required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true },
    ];
  }, [lines]);
  const packed = (v: Values): Rec => ({ ...v, fromLine: lines.get(v.fromDept)?.id(v.fromLine) || '', toLine: lines.get(v.toDept)?.id(v.toLine) || '' });
  const send = (v: Values, more: Rec = {}) => save('transfers', { ...packed(v), ...more, action: 'send' }, 'Sent to Finance');
  const lineChange = (name: string): Values => name === 'fromDept' ? { fromLine: '' } : name === 'toDept' ? { toLine: '' } : {};
  const hint = (v: Values) => {
    const line = listOf(data.lines).find(item => item.id === lines.get(v.fromDept)?.id(v.fromLine));
    const free = line?.available === undefined ? '' : `${exact(line.available)} is available in this line. `;
    const chain = v.fromDept && v.toDept && num(v.amount) ? `This needs ${transferChain(v.fromDept === v.toDept, num(v.amount), settings).join(' and the ')}.` : '';
    return free || chain ? <p className="fnote">{free}{chain}</p> : null;
  };

  const config = useMemo<PageConfig<Rec>>(() => {
    const stage = (b: Rec) => num(b.budget) > 0 ? text(b.status) : NONE;
    const at = (label: string) => (b: Rec) => stage(b) === label;
    const used = (b: Rec) => b.used === null || b.used === undefined || !num(b.budget) ? '—' : String(Math.round(num(b.used) * 100));
    const last = (b: Rec) => transfers.find(t => t.status !== 'Draft' && [t.fromDept, t.toDept].includes(b.department));
    const about = (b: Rec, t: Rec) => `${t.toDept === b.department ? '+' : '-'}${exact(t.amount)} ${t.toDept === b.department ? `from ${text(t.fromDept)}` : `to ${text(t.toDept)}`} (${t.status === 'Waiting' ? 'waiting' : text(t.status).toLowerCase()})`;
    const waiting = transfers.filter(t => t.status === 'Waiting');
    const mayAsk = page.manager || page.org;
    const cols = (['budget', 'committed', 'spent', 'available'] as const).map(key => ({ key, label: key[0].toUpperCase() + key.slice(1), kind: 'money' as const, value: (b: Rec) => key === 'available' && !num(b.budget) ? '—' : exact(b[key]) }));
    return {
      title: 'Budget Control', purpose: 'Organization · every department budget: available = budget - committed - spent. A purchase is checked against it before approval', crumb: 'Budget Control', home: HOME, icon: 'wallet', titleFirst: true, onRefresh: page.reload,
      idOf: b => text(b.id), detailRef: () => `Budget ${year}`, detailTitle: b => text(b.department), statusOf: stage, statusTone: TONE, dateOf: () => undefined, searchText: b => [b.department, ...listOf(b.lines).map(line => line.line)].map(text).join(' '), listTitle: 'Departments', emptyText: `No department has an active budget for ${year}. Finance adds them in Budgets.`,
      note: `Transfer rules: inside one department up to ${exact(settings.transferLimit)} needs only Finance. Between departments or above ${exact(settings.transferLimit)} needs Finance and the General Manager. Every change is kept in the budget history.`,
      columns: [{ key: 'department', label: 'Department' }, ...cols, { key: 'used', label: 'Used', kind: 'progress', value: used }, { key: 'forecast', label: 'Year-end forecast', kind: 'money', value: b => num(b.budget) ? exact(b.forecast) : '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage }],
      kpis: list => {
        const total = (key: string) => sum(list, b => num(b[key]));
        const budget = total('budget');
        const over = list.filter(at('Over budget'));
        const moving = sum(waiting, t => num(t.amount));
        return [
          { label: `Budget ${year}`, value: short(budget), note: plural(list.filter(b => num(b.budget)).length, 'department'), tone: 'ok', icon: 'wallet' },
          { label: 'Spent', value: short(total('spent')), note: budget ? `${Math.round(total('spent') / budget * 100)}%` : NONE, tone: 'ok', icon: 'coins' },
          { label: 'Committed', value: short(total('committed')), note: 'Open LPOs and event money', tone: 'ok', icon: 'receipt' },
          { label: 'Available', value: short(budget - total('committed') - total('spent')), note: 'Budget less both', tone: budget - total('committed') - total('spent') < 0 ? 'cr' : 'ok', icon: 'check' },
          { label: 'Over budget', value: String(over.length), note: over.length ? over.map(b => text(b.department)).join(', ') : 'None', tone: over.length ? 'cr' : 'ok', icon: 'alert', tab: 'Over budget' },
          { label: 'Transfers waiting', value: String(waiting.length), note: waiting.length ? exact(moving) : 'None', tone: waiting.length ? 'at' : 'ok', icon: 'refresh' },
        ];
      },
      tabs: [...['On track', 'Watch', 'Over budget'].map(label => ({ label, match: at(label) })), ...(rows.some(at(NONE)) ? [{ label: NONE, match: at(NONE) }] : [])], filters: [{ key: 'department', label: 'Department', value: b => text(b.department) }],
      views: [{ label: 'Cards', render: (list, open) => <CardsView rows={list} open={open} face={b => ({ id: text(b.id), title: text(b.department), status: stage(b), tone: TONE[stage(b)], ...(used(b) === '—' ? {} : { progress: Number(used(b)) }), lines: [['Budget', exact(b.budget)], ['Committed', exact(b.committed)], ['Spent', exact(b.spent)], ['Available', num(b.budget) ? exact(b.available) : '—']] })} /> }],
      extraButtons: [{ label: `Transfers${waiting.length ? ` (${waiting.length} waiting)` : ''}`, icon: 'refresh', run: () => setShown({ kind: 'transfers' }) }, { label: 'Transfer rules', icon: 'file', run: () => setShown({ kind: 'rules' }) }, { label: 'Budget history', icon: 'history', run: () => setShown({ kind: 'history' }) }],
      ...(mayAsk ? { createLabel: 'Budget transfer', onCreate: () => undefined, form: { title: 'Budget transfer', submit: 'Send to Finance', flowNote: 'Requested → Finance → General Manager (if rule says) → Applied', sections: [{ legend: 'Transfer', fields }], hint, onValue: lineChange, onSubmit: v => send(v), onDraft: v => save('transfers', { ...packed(v), action: 'save' }, 'Saved as draft') } } : {}),
      onEdit: () => goto('/finance/budget'), canEdit: () => data.finance || page.admin,
      actions: [
        { label: 'View history', run: b => setShown({ kind: 'history', dept: text(b.department) }) }, { label: 'Open department budget', run: b => goto(page.org || data.finance ? '/finance/budget' : b.department === data.dept ? '/my-budget' : '/finance/budget') },
        { label: 'Transfer', tone: 'primary', show: b => mayAsk && lines.has(text(b.department)), ask: { title: 'Budget transfer', submit: 'Send to Finance', note: 'Finance checks it first. The money moves after the last approval.', fields, initial: b => ({ fromDept: text(b.department) }), onValue: lineChange }, run: (_, v = {}) => send(v) },
      ],
      ...page.extras<Rec>('budget'),
      more: b => {
        const t = last(b);
        return facts([
          ['Last transfer', t ? about(b, t) : 'None this year'], ['Check rule', num(b.used) * 100 > num(settings.stopAt) ? 'Stopped · new LPOs need the General Manager' : `Warn at ${settings.warnAt}%, stop at ${settings.stopAt}%`],
          ...listOf(b.lines).map((line): [string, unknown] => [text(line.line), `${exact(line.budget)} · committed ${exact(line.committed)} · spent ${exact(line.spent)}`]),
          ['Not active yet', num(b.draft) ? `${plural(num(b.draft), 'budget line')} waiting in Finance` : ''], ['LPOs not linked to a budget line', num(b.outsideOpen) + num(b.outsidePaid) ? `${exact(num(b.outsideOpen) + num(b.outsidePaid))}, of which ${exact(b.outsidePaid)} is paid` : ''],
        ]);
      },
    };
  }, [page, data, rows, transfers, lines, fields, year, settings]); // eslint-disable-line react-hooks/exhaustive-deps

  const decide = (t: Rec, action: 'approve' | 'return' | 'reject' | 'withdraw', label: string) => { setShown(null); ask({ title: `${label} ${text(t.id)}`, submit: label, note: `${exact(t.amount)} from ${text(t.fromDept)} to ${text(t.toDept)}`, fields: [{ name: 'reason', label: action === 'approve' ? 'Note' : 'Reason', kind: 'textarea', required: action !== 'approve' }], onSave: v => save('transfers', { action, id: t.id, reason: v.reason || '' }, action === 'approve' ? 'Approved' : 'Saved') }); };
  const change = (t: Rec) => { setShown(null); ask({ title: `Edit ${text(t.id)}`, submit: 'Send to Finance', fields, initial: { fromDept: text(t.fromDept), fromLine: lines.get(text(t.fromDept))?.label(t.fromLine) || '', toDept: text(t.toDept), toLine: lines.get(text(t.toDept))?.label(t.toLine) || '', amount: num(t.amount) ? text(t.amount) : '', reason: text(t.reason) }, onSave: v => send(v, { id: t.id }) }); };
  const buttons = (t: Rec) => {
    const own = isMe(t.createdBy);
    return [
      ...(waitsFor(t.id)?.mine ? [{ label: 'Approve', icon: 'check' as const, run: () => decide(t, 'approve', 'Approve') }, { label: 'Return', icon: 'undo' as const, run: () => decide(t, 'return', 'Return') }, { label: 'Reject', icon: 'x' as const, run: () => decide(t, 'reject', 'Reject') }] : []),
      ...(own && ['Draft', 'Returned'].includes(text(t.status)) ? [{ label: 'Edit and send', icon: 'edit' as const, run: () => change(t) }] : []), ...(own && t.status === 'Waiting' ? [{ label: 'Withdraw', icon: 'undo' as const, run: () => decide(t, 'withdraw', 'Withdraw') }] : []),
      ...(own && t.status === 'Draft' ? [{ label: 'Delete draft', icon: 'trash' as const, run: () => { setShown(null); ask({ title: `Delete ${text(t.id)}`, submit: 'Delete', note: 'The draft is deleted.', fields: [], onSave: () => save('transfers', { action: 'delete', id: t.id }, 'Draft deleted') }); } }] : []),
    ];
  };
  const past = listOf(data.budgetHistory).filter(h => !shown?.dept || h.department === shown.dept);
  const rules: [string, string][] = [['Inside one department', `Up to ${exact(settings.transferLimit)}: ${FINANCE_STEP} only`], ['Between departments, or above it', `${FINANCE_STEP}, then the ${GM_STEP}`], ['Warning', `When ${settings.warnAt}% of a budget is used`], ['Stop', `Above ${settings.stopAt}% a new LPO needs the ${GM_STEP}`], ['Department status', `Watch above ${settings.watchAt}%`]];
  return (
    <ProtoV2 label="Budget control">
      <PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} />
      {shown?.kind === 'rules' ? <Window title="Transfer rules" onClose={() => setShown(null)}>
        <Facts items={rules} />
        {page.org ? <PanelButtons items={[{ label: 'Change the rules', icon: 'edit', run: () => { setShown(null); ask({ title: 'Change the rules', submit: 'Save rules', initial: { transferLimit: text(settings.transferLimit), warnAt: text(settings.warnAt), stopAt: text(settings.stopAt), watchAt: text(settings.watchAt) }, fields: [{ name: 'transferLimit', label: 'Finance alone up to (AED)', kind: 'money', required: true }, { name: 'warnAt', label: 'Warn at (%)', kind: 'number', required: true }, { name: 'stopAt', label: 'Stop at (%)', kind: 'number', required: true }, { name: 'watchAt', label: 'Department status: watch above (%)', kind: 'number', required: true }], onSave: v => save('settings', { ...v, action: 'save' }, 'Rules saved') }); } }]} /> : null}
      </Window> : null}
      {shown?.kind === 'history' ? <Window title={`Budget history${shown.dept ? ` · ${shown.dept}` : ''}`} wide onClose={() => setShown(null)}>
        {past.length ? <div className="tw"><table className="t"><thead><tr>{['Date', 'Department', 'Change', 'Amount', 'By'].map(label => <th key={label} className={label === 'Amount' ? 'r' : undefined}>{label}</th>)}</tr></thead><tbody>{past.map(h => <tr key={text(h.id)}><td>{dayText(h.date)}</td><td>{text(h.department)}</td><td>{text(h.description) || text(h.action)}</td><td className="r">{exact(h.amount)}</td><td>{person(h.by)}</td></tr>)}</tbody></table></div> : <p className="muted">No change is recorded yet.</p>}
      </Window> : null}
      {shown?.kind === 'transfers' ? <Window title="Budget transfers" wide onClose={() => setShown(null)}>
        {transfers.length ? transfers.map(t => {
          const wait = waitsFor(t.id);
          return (
            <article className="pn" key={text(t.id)} style={{ marginBottom: 12 }}>
              <header className="ph"><div><h3>{`${exact(t.amount)} from ${text(t.fromDept) || 'not chosen'} to ${text(t.toDept) || 'not chosen'}`}</h3><p>{`${text(t.id)} · ${person(t.createdBy)}${t.sentAt ? ` · ${stampText(t.sentAt)}` : ''}`}</p></div><div className="pa"><span className={`pill ${STEP_TONE[text(t.status)] || 'nu'}`}>{text(t.status)}</span></div></header>
              <Facts items={facts([['Lines', [t.fromName, t.toName].map(text).filter(Boolean).join(' → ')], ['Reason', t.reason], ['Waits for', wait ? `${wait.step}: ${wait.holders}` : ''], ...listOf(t.steps).map((step): [string, unknown] => [text(step.step), `${text(step.result)} · ${text(step.name)}${step.reason ? ` · ${text(step.reason)}` : ''}`]), ['Applied', t.appliedAt ? dayText(t.appliedAt) : '']])} />
              <PanelButtons items={buttons(t)} />
            </article>
          );
        }) : <p className="muted">No transfer yet.</p>}
      </Window> : null}
      {node}
    </ProtoV2>
  );
}
