'use client';

import { useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { pickedFiles } from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import { Bar, Card, Lines, Nothing, Steps } from '@/components/proto-v2/desk';
import type { FormField, FormSection, PageConfig, Tone } from '@/components/proto-v2/types';
import { hasOrganizationAccess } from '@/lib/access-policy';
import { BUDGET_PLAN_LS_KEY, budgetPlanCodec, budgetPlanTotal, canonicalBudgetDept, type BudgetPlan, type BudgetPlanItem } from '@/lib/budget-plan';
import { FIN_TABLES } from '@/lib/finance-datasets';
import { isMe } from '@/lib/office-rules';
import { num, text, transferChain, type Rec } from '@/lib/org-rules';
import { useFinanceWorkflow } from '@/lib/use-finance-workflow';
import { useServerDataset } from '@/lib/use-server-dataset';
import { decisionActions, listOf, useOrganization } from '../../organization/useOrganization';
import { AskWindow, go, ListTab, nowText, openIn, uid, useAdmin, useSay, type Ask } from './shared';
import { count, percent, short, sixMonths, useOffice } from './useOffice';

/* The budget of the department. Finance owns the money: these tabs read its lines and ask it for things. */

const HOME = { label: 'Administration', href: '/administration' };
const DEPT = 'Administration';
const aed = (n: unknown) => 'AED ' + Math.round(num(n)).toLocaleString('en-US');
const brief = (n: number) => (Math.abs(n) >= 1e6 ? `AED ${(n / 1e6).toFixed(2).replace(/\.?0+$/, '')}M` : Math.abs(n) >= 1e4 ? `AED ${Math.round(n / 1000)}K` : aed(n));
const isOurs = (name: unknown) => canonicalBudgetDept(text(name)) === DEPT;

/* ── Spending requests ─────────────────────────────────────────────────── */

interface Req { id: string; title: string; type: string; status: string; dept: string; date: string; estimatedAmount: number; vendorName: string; submittedBy?: string; submittedName: string; purpose?: string; budgetLine?: string; budgetChoice?: { description?: string; availableAtSelection?: number }; history?: { action: string; userName: string; date: string }[]; attachments?: { name: string; data?: string }[]; comments?: { userName: string; date: string; text: string }[]; managerApproval?: string }
const STAGE: Record<string, string> = { Approved: 'Approved', 'Invoice Approved': 'Ordered', 'LPO Created': 'Ordered', 'LPO Uploaded': 'Ordered', 'LPO Available for Download': 'Ordered', 'LPO Downloaded': 'Ordered', 'Invoice Submitted': 'Ordered', 'Invoice Under Review': 'Ordered', 'Invoice Returned': 'Ordered', 'Payment Processing': 'Ordered', 'Payment Completed': 'Paid', Completed: 'Paid', Rejected: 'Rejected', 'Returned for Correction': 'Returned', 'Returned by Manager': 'Returned', Draft: 'Draft' };
const REQ_TONE: Record<string, Tone> = { Draft: 'nu', Requested: 'at', Returned: 'cr', Approved: 'in', Ordered: 'in', Paid: 'ok', Rejected: 'cr' };
export const stageOf = (r: Req) => STAGE[r.status] ?? 'Requested';
const lineOf = (r: Req) => r.budgetChoice?.description || r.budgetLine || '—';

/** The spending requests of Administration, and who may do what with them. The server checks the same rules. */
export function useSpending() {
  const { currentUser } = useAdmin();
  const { rows: all, setRows, error, ready } = useFinanceWorkflow<Req>('requests', 'fin_wf_reqs_v2');
  const rows = useMemo(() => all.filter(r => isOurs(r.dept)), [all]);
  const decides = (r: Req) => r.status === 'Pending Manager Approval' && hasOrganizationAccess(currentUser) && !isMe(currentUser, r.submittedBy);
  const own = (r: Req) => isMe(currentUser, r.submittedBy);
  const move = (r: Req, status: string, action: string, patch: Partial<Req> = {}, words = '') => { setRows(list => list.map(x => (x.id === r.id ? { ...x, ...patch, status, history: [{ action, userName: currentUser?.name || '', date: nowText() }, ...(x.history ?? [])], ...(words ? { comments: [...(x.comments ?? []), { userName: currentUser?.name || '', date: nowText(), text: words }] } : {}) } : x))); };
  const holder = (r: Req) => ({ Draft: r.submittedName || '—', Requested: r.status === 'Pending Manager Approval' ? 'General Manager' : 'Finance', Returned: r.submittedName || '—', Approved: 'Finance, purchase order', Ordered: 'Finance' }[stageOf(r)] ?? '—');
  return { rows, setRows, error, ready, decides, own, move, holder, currentUser, approve: (r: Req) => move(r, 'Approved', 'Approved', { managerApproval: 'Approved' }), reject: (r: Req, why: string) => move(r, 'Rejected', 'Rejected', { managerApproval: 'Rejected' }, why), back: (r: Req, why: string) => move(r, 'Returned by Manager', 'Returned', {}, why) };
}
export type Spending = Req;

export function useBudget() {
  const page = useOrganization('budget');
  const own = listOf(page.data.budgets).find(b => isOurs(b.department));
  const lines = listOf(own?.lines).map(l => { const budget = num(l.budget), spent = num(l.spent), held = num(l.committed); return { id: text(l.id), name: text(l.line), budget, spent, held, left: budget - spent - held, used: budget ? Math.round(((spent + held) / budget) * 100) : 0 }; });
  const sum = (key: 'budget' | 'spent' | 'held' | 'left') => lines.reduce((n, l) => n + l[key], 0);
  const transfers = listOf(page.data.transfers).filter(t => isOurs(t.fromDept) || isOurs(t.toDept));
  const history = listOf(page.data.budgetHistory).filter(h => isOurs(h.department));
  /* The figures are for managers. Somebody else is told so, and not that Finance has done nothing. */
  const closed = /cannot open/.test(page.error);
  return { closed, error: closed ? undefined : page.error || undefined, page, own, lines, sum, transfers, history, near: lines.filter(l => l.budget && l.used >= 90) };
}
type Line = ReturnType<typeof useBudget>['lines'][number];
const lineFace = (l: Line) => (!l.budget ? 'No amount' : l.used > 100 ? 'Over budget' : l.used >= 90 ? 'Near the limit' : 'On track');
const LINE_TONE: Record<string, Tone> = { 'On track': 'ok', 'Near the limit': 'at', 'Over budget': 'cr', 'No amount': 'nu' };

/* ── Overview ──────────────────────────────────────────────────────────── */

export function BudgetOverview() {
  const { page, lines, sum, transfers, history, near, closed, error } = useBudget(), spend = useSpending(), office = useOffice();
  const total = sum('budget'), used = sum('spent') + sum('held'), waiting = spend.rows.filter(r => stageOf(r) === 'Requested'), moving = transfers.filter(t => t.status === 'Waiting');
  const day = Math.round((Date.parse(office.today) - Date.parse(office.today.slice(0, 4) + '-01-01')) / 864e5) + 1, pace = Math.round((day / 365) * 100), share = percent(used, total);
  const config: PageConfig<Line> = {
    title: 'Budget overview', purpose: 'Administration · spent, promised, left', crumb: 'Budget', home: HOME, icon: 'wallet', idOf: l => l.id, detailTitle: l => l.name, detailRef: () => `Budget ${page.year}`, statusOf: lineFace, statusTone: LINE_TONE, emptyText: closed ? 'Only the manager sees the figures' : `No active ${page.year} budget from Finance yet`, listTitle: `Budget lines · ${page.year}`, listSub: 'Finance keeps the figures', searchText: l => [l.name, lineFace(l)].join(' '), dateOf: () => undefined,
    columns: [{ key: 'name', label: 'Budget line' }, { key: 'budget', label: 'Budget', kind: 'money', value: l => aed(l.budget) }, { key: 'spent', label: 'Spent', kind: 'money', value: l => aed(l.spent) }, { key: 'held', label: 'Committed', kind: 'money', value: l => aed(l.held) }, { key: 'left', label: 'Left', kind: 'money', value: l => aed(l.left) }, { key: 'used', label: 'Used', kind: 'progress', value: l => `${l.used}%` }, { key: 'status', label: 'Status', kind: 'status', value: lineFace }],
    kpis: () => [
      { label: `Budget ${page.year}`, value: total ? brief(total) : '—', note: total ? count(lines.length, 'line') : closed ? 'The figures are for the manager' : 'Finance has not opened it yet', tone: 'ok', icon: 'wallet' }, { label: 'Spent', value: closed ? '—' : brief(sum('spent')), note: total ? `${percent(sum('spent'), total)}% of the budget` : closed ? 'The figures are for the manager' : 'Nothing yet', tone: 'ok', icon: 'coins' }, { label: 'Committed', value: closed ? '—' : brief(sum('held')), note: 'Ordered, not paid', tone: 'at', icon: 'receipt' },
      { label: 'Left', value: total ? brief(sum('left')) : '—', note: 'After commitments', tone: sum('left') < 0 ? 'cr' : 'ok', icon: 'check' }, { label: 'Near the limit', value: closed ? '—' : String(near.length), note: closed ? 'The manager is told at 90%' : near[0]?.name || 'No line at 90%', tone: near.length ? 'cr' : 'ok', icon: 'alert', tab: 'Near the limit' }, { label: 'Waiting', value: String(waiting.length + moving.length), note: closed ? count(waiting.length, 'request') : `${count(waiting.length, 'request')}, ${count(moving.length, 'transfer')}`, tone: 'at', icon: 'clock' },
    ],
    tabs: ['On track', 'Near the limit', 'Over budget'].map(label => ({ label, match: (l: Line) => lineFace(l) === label })), actions: [{ label: 'Ask for a transfer', tone: 'primary', show: () => page.manager || page.org, run: l => go('transfers', { add: '1', to: l.id }) }, { label: 'New request', run: () => go('budget-requests', { add: '1' }) }],
    more: l => history.filter(h => h.action).slice(0, 8).map((h): [string, string] => [short(h.date), `${text(h.action)} ${aed(h.amount)}`]).concat([['Left', aed(l.left)]]),
  };
  const panels = (
    <div className="dk-g">
      <Card icon="bars" span="s8" title="Each line of the budget" sub="Spent, promised and left" spread>
        {lines.length ? <><div className="dk-stack">{[...lines].sort((a, b) => b.used - a.used).slice(0, 7).map(l => <div key={l.id}><span title={l.name}>{l.name}</span><i title={`${aed(l.spent)} spent, ${aed(l.held)} committed, ${aed(l.left)} left`}><i className="a" style={{ width: `${l.budget ? Math.min(100, (l.spent / l.budget) * 100) : 0}%` }} /><i className="b" style={{ width: `${l.budget ? Math.min(100 - Math.min(100, (l.spent / l.budget) * 100), (l.held / l.budget) * 100) : 0}%` }} /></i><b>{brief(l.left)} left</b><span className={`pill ${LINE_TONE[lineFace(l)]}`}>{l.used}%</span></div>)}</div>
          <div className="dk-r"><small><i className="dk-dot in" />Spent</small><small><i className="dk-dot at" />Committed</small><small><i className="dk-dot" />Left</small></div></> : closed ? <Nothing icon="lock" title="Only the manager sees the figures" text="You can ask for money here. The manager sees what each line has, spent and has left." action="New request" run={() => go('budget-requests', { add: '1' })} /> : <Nothing icon="wallet" title={`No ${page.year} budget yet`} text="When Finance opens the budget of Administration, every line is shown here with what is spent, promised and left." action="Make the plan" run={() => go('budget-plan')} />}
      </Card>
      <div className="dk-col s4">
        <Card icon="sparkle" title="The ERP sees" span=""><Lines items={[
          { key: 'pace', icon: 'chart', tone: share === null ? 'nu' : share > pace + 10 ? 'cr' : 'ok', title: closed ? 'The figures are for the manager' : share === null ? 'No budget to compare' : share > pace + 10 ? 'Faster than the year' : 'In step with the year', text: closed ? 'The manager sees the pace of the spending' : share === null ? 'The pace is shown when the budget is open' : `${share}% used, ${pace}% of the year is over` },
          ...near.slice(0, 2).map(l => ({ key: l.id, icon: 'alert' as const, tone: 'cr' as Tone, title: `${l.name} is almost used`, text: `${aed(l.left)} left`, action: 'Transfer', onAction: () => go('transfers', { add: '1', to: l.id }) })),
          ...(lines.length && !near.length ? [{ key: 'ok', icon: 'check' as const, tone: 'ok' as Tone, title: 'No line is near its limit', text: 'You are told at 90%' }] : []),
        ]} /></Card>
        <Card icon="shield" title="Who approves" sub="A person never approves an own request" span=""><Lines items={[['Finance checks', 'The line, the price and the papers'], ['General Manager approves', 'Every spending request'], ['Finance orders', 'Purchase order, invoice, payment']].map(([title, t], i) => ({ key: title, mark: String(i + 1), title, text: t }))} /></Card>
      </div>
    </div>
  );
  return <ListTab view="my-budget" panels={panels} buttons={[{ label: 'New request', icon: 'plus', primary: true, run: () => go('budget-requests', { add: '1' }) }, ...(page.manager || page.org ? [{ label: 'Ask for a transfer', icon: 'refresh' as const, run: () => go('transfers', { add: '1' }) }] : [])]} trend={total ? { Spent: { share: percent(sum('spent'), total) ?? 0 }, Committed: { share: percent(sum('held'), total) ?? 0 }, Left: { share: percent(sum('left'), total) ?? 0 } } : {}}><ProtoV2 label="Budget overview"><PageV2 config={config} rows={lines} loading={page.loading} error={error} /></ProtoV2></ListTab>;
}

/* ── Requests ──────────────────────────────────────────────────────────── */

export function BudgetRequests() {
  const spend = useSpending(), { rows, setRows, decides, own, move, holder, currentUser } = spend, { lines } = useBudget(), office = useOffice(), { say, toast } = useSay();
  const [ask, setAsk] = useState<Ask | null>(null);
  const waiting = rows.filter(r => stageOf(r) === 'Requested'), mine = rows.filter(r => decides(r) || (own(r) && stageOf(r) === 'Returned')), sum = (list: Req[]) => list.reduce((n, r) => n + num(r.estimatedAmount), 0), year = office.today.slice(0, 4);
  const line = (r: Req) => lines.find(l => l.name === lineOf(r));
  const check = (r: Req) => { const l = line(r); if (!['Requested', 'Returned', 'Draft'].includes(stageOf(r))) return '—'; if (l && num(r.estimatedAmount) > l.left) return 'Not enough left'; const twin = rows.find(x => x.id !== r.id && x.title.trim().toLowerCase() === r.title.trim().toLowerCase() && Math.abs(Date.parse(x.date.slice(0, 10)) - Date.parse(r.date.slice(0, 10))) < 90 * 864e5); return twin ? 'Asked twice?' : r.attachments?.length ? 'No problem' : 'No quotation'; };
  const reason: FormField[] = [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }];
  const sections: FormSection[] = [{ legend: 'Request', fields: [{ name: 'title', label: 'What do you need', required: true, wide: true }, { name: 'amount', label: 'Amount in AED', kind: 'money', required: true }, { name: 'line', label: 'Budget line', kind: 'select', options: lines.map(l => l.name), required: lines.length > 0 }, { name: 'supplier', label: 'Supplier' }, { name: 'why', label: 'Why', kind: 'textarea', required: true, wide: true }, { name: 'quotation', label: 'Quotations', kind: 'file', wide: true }] }];
  const config: PageConfig<Req> = {
    title: 'Spending requests', purpose: 'Administration · asked, approved, ordered, paid', crumb: 'Requests', home: HOME, icon: 'cart', idOf: r => r.id, detailTitle: r => r.title, statusOf: stageOf, statusTone: REQ_TONE, emptyText: 'No spending requests yet', listTitle: 'Spending requests', searchText: r => [r.id, r.title, r.vendorName, lineOf(r), r.submittedName, r.status].join(' '), dateOf: r => r.date?.slice(0, 10),
    columns: [{ key: 'id', label: 'Code', kind: 'ref' }, { key: 'title', label: 'Request', clamp: true }, { key: 'line', label: 'Budget line', value: lineOf }, { key: 'amount', label: 'Amount', kind: 'money', value: r => aed(r.estimatedAmount) }, { key: 'by', label: 'Asked by', kind: 'person', value: r => r.submittedName || '—' }, { key: 'supplier', label: 'Supplier', value: r => r.vendorName || '—' }, { key: 'check', label: 'Check', value: check }, { key: 'holder', label: 'Waiting on', value: holder }, { key: 'status', label: 'Status', kind: 'status', value: stageOf }],
    kpis: () => [
      { label: 'Waiting', value: String(waiting.length), note: aed(sum(waiting)), tone: 'at', icon: 'clock', tab: 'Requested' }, { label: 'Waiting on me', value: String(mine.length), note: 'To decide or to correct', tone: mine.length ? 'at' : 'ok', icon: 'checks', tab: 'Waiting on me' }, { label: 'Approved', value: String(rows.filter(r => stageOf(r) === 'Approved').length), note: 'Finance orders next', tone: 'in', icon: 'check', tab: 'Approved' }, { label: 'Ordered', value: String(rows.filter(r => stageOf(r) === 'Ordered').length), note: 'Not paid yet', tone: 'in', icon: 'cart', tab: 'Ordered' },
      { label: `Paid · ${year}`, value: brief(sum(rows.filter(r => stageOf(r) === 'Paid' && r.date.startsWith(year)))), note: count(rows.filter(r => stageOf(r) === 'Paid' && r.date.startsWith(year)).length, 'request'), tone: 'ok', icon: 'coins' }, { label: 'With a warning', value: String(waiting.filter(r => !['No problem', '—'].includes(check(r))).length), note: 'Look before approving', tone: 'cr', icon: 'alert' },
    ],
    tabs: [{ label: 'Waiting on me', match: r => mine.includes(r) }, ...['Requested', 'Returned', 'Approved', 'Ordered', 'Paid', 'Rejected'].map(label => ({ label, match: (r: Req) => stageOf(r) === label }))], filters: [{ key: 'line', label: 'Budget line', value: lineOf }, { key: 'by', label: 'Asked by', value: r => r.submittedName || '—' }], flow: ['Requested', 'Approved', 'Ordered', 'Paid'], flowStage: r => (stageOf(r) === 'Returned' ? 'Requested' : stageOf(r)),
    actions: [
      { label: 'Approve', tone: 'primary', show: decides, run: r => { spend.approve(r); return { message: 'Approved' }; } }, { label: 'Return', show: decides, ask: { title: 'Return the request', submit: 'Return', fields: reason }, run: (r, v) => { spend.back(r, v!.reason); return { message: 'Returned' }; } }, { label: 'Reject', tone: 'danger', show: decides, ask: { title: 'Reject the request', submit: 'Reject', fields: reason }, run: (r, v) => { spend.reject(r, v!.reason); return { message: 'Rejected' }; } },
      { label: 'Send again', tone: 'primary', show: r => own(r) && ['Returned', 'Draft'].includes(stageOf(r)), run: r => { move(r, 'Assigned', 'Sent again'); return { message: 'Sent to Finance' }; } },
    ],
    history: r => (r.history ?? []).map(h => ({ title: h.action, meta: `${h.userName || '—'} · ${h.date}` })), documents: r => (r.attachments ?? []).map(a => ({ name: a.name, meta: 'Uploaded with the request', href: a.data })), comments: r => (r.comments ?? []).map(c => ({ who: c.userName, when: c.date, text: c.text })),
    more: r => [['Finance status', r.status], ['Why', r.purpose || '—'], ['Left on the line', line(r) ? aed(line(r)!.left) : '—']],
    createLabel: 'New request', onCreate: () => {}, form: { title: 'Spending request', sections, submit: 'Send to Finance', flowNote: 'Finance checks, the General Manager approves', hint: v => { const l = lines.find(x => x.name === v.line); return l ? <p className="fnote">{aed(l.left)} is left on this line.{num(v.amount) > l.left ? ' Ask for a transfer first.' : ''}</p> : null; }, onSubmit: v => {
      if (num(v.amount) <= 0) return { error: 'Enter the amount.' };
      setRows(list => [{ id: 'NEW-' + uid(), type: 'purchase-requisition', title: v.title.trim(), purpose: v.why.trim(), description: '', status: 'Assigned', submittedBy: currentUser?.username || '', submittedName: currentUser?.name || '', dept: DEPT, date: nowText(), requiredDate: '', vendorName: v.supplier?.trim() || '', estimatedAmount: num(v.amount), assignedToName: '', managerApproval: 'Pending', lpoNumber: '', invoiceNumber: '', budgetLine: v.line || '', history: [{ action: 'Asked', userName: currentUser?.name || '', date: nowText() }], attachments: pickedFiles(v.quotation).map(f => ({ name: f.name, data: f.data })), comments: [], lastUpdated: nowText() } as Req, ...list]);
      return { message: 'Sent to Finance' };
    } },
  };
  const next = mine[0] ?? waiting[0], stage = next ? { Requested: next.status === 'Pending Manager Approval' ? 2 : 1, Returned: 0 }[stageOf(next)] ?? 1 : 0;
  const byLine = Object.entries(rows.filter(r => r.date.startsWith(year) && stageOf(r) !== 'Rejected').reduce<Record<string, number>>((m, r) => { m[lineOf(r)] = (m[lineOf(r)] || 0) + num(r.estimatedAmount); return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const panels = (
    <div className="dk-g">
      <Card icon="cart" span="s8" title={next ? next.title : 'The next request'} sub={next ? `${next.id} · ${next.submittedName} · ${aed(next.estimatedAmount)}` : 'What Finance and the General Manager see'} side={next ? <button type="button" className="btn btn-secondary btn-xs" onClick={() => openIn('budget-requests', next.id)}>Open</button> : undefined} spread>
        {next ? <><Steps items={['Asked', 'Finance checks', 'General Manager', 'Ordered', 'Paid'].map((label, i) => ({ label, text: i === 0 ? short(next.date.slice(0, 10)) : i === stage ? 'Now' : '', state: i < stage ? 'd' as const : i === stage ? 'c' as const : '' as const }))} />
          <div className="dk-3"><div className={`dk-t ${line(next) && num(next.estimatedAmount) > line(next)!.left ? 'cr' : 'ok'}`}><div><small>Budget line</small><b>{lineOf(next)}</b><small>{line(next) ? `${aed(line(next)!.left)} left` : 'Finance chooses it'}</small></div></div><div className={`dk-t ${next.attachments?.length ? 'ok' : 'at'}`}><div><small>Quotations</small><b>{next.attachments?.length || 'None'}</b><small>{next.vendorName || 'No supplier named'}</small></div></div><div className={`dk-t ${check(next) === 'Asked twice?' ? 'at' : 'ok'}`}><div><small>Same request twice</small><b>{check(next) === 'Asked twice?' ? 'Look at it' : 'No'}</b><small>In the last 90 days</small></div></div></div>
          {decides(next) ? <div className="dk-r"><span className="sp" /><button type="button" className="btn btn-secondary" onClick={() => setAsk({ title: 'Return the request', submit: 'Return', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }], run: async v => { spend.back(next, v.reason); say({ message: 'Returned' }); return {}; } })}>Return</button><button type="button" className="btn btn-primary" onClick={() => { spend.approve(next); say({ message: 'Approved' }); }}><Icon name="check" />Approve</button></div> : null}</> : <Nothing icon="cart" title="No request is waiting" text="Ask for what the department needs. The ERP checks the budget line, the quotations and double requests." />}
      </Card>
      <Card icon="bars" span="s4" title="Asked this year" sub="By budget line">{byLine.length ? byLine.map(([k, n]) => <Bar key={k} label={k === '—' ? 'No line' : k} value={brief(n)} share={(n / (byLine[0][1] || 1)) * 100} tone="in" />) : <Nothing icon="bars" title="Nothing asked yet" text="The requests of the year are added up here." />}</Card>
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </div>
  );
  return <ListTab view="budget-requests" panels={panels} trend={{ Waiting: { spark: sixMonths(rows.map(r => r.date), office.today) } }}><ProtoV2 label="Spending requests"><PageV2 config={config} rows={rows} loading={!spend.ready && !spend.error && !rows.length} error={spend.error || undefined} /></ProtoV2></ListTab>;
}

/* ── Transfers ─────────────────────────────────────────────────────────── */

const MOVE_TONE: Record<string, Tone> = { Draft: 'nu', Waiting: 'at', Returned: 'cr', Rejected: 'cr', Applied: 'ok', Withdrawn: 'nu' };
export function BudgetTransfers() {
  const { page, lines: own, transfers: rows, history, closed, error } = useBudget(), { save, settings, waitsFor, person, isMe: me } = page;
  const all = listOf(page.data.lines), may = page.manager || page.org || page.data.finance;
  const label = (l: Rec) => `${text(l.department)} · ${text(l.line)}`, find = (name: string) => all.find(l => label(l) === name);
  const to = typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('to') || '';
  const fields: FormField[] = [{ name: 'from', label: 'Take from', kind: 'select', options: all.map(label), required: true }, { name: 'to', label: 'Give to', kind: 'select', options: all.map(label), required: true }, { name: 'amount', label: 'Amount in AED', kind: 'money', required: true }, { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }];
  const send = (v: Record<string, string>, id = '') => save('transfers', { ...(id ? { id } : {}), fromDept: text(find(v.from)?.department), fromLine: text(find(v.from)?.id), toDept: text(find(v.to)?.department), toLine: text(find(v.to)?.id), amount: v.amount, reason: v.reason, action: 'send' }, 'Sent to Finance');
  const waiting = rows.filter(t => t.status === 'Waiting'), applied = rows.filter(t => t.status === 'Applied'), sum = (list: Rec[]) => list.reduce((n, t) => n + num(t.amount), 0), rich = [...own].filter(l => l.left > 0).sort((a, b) => b.left - a.left), poor = own.filter(l => l.budget && l.used >= 90);
  const config: PageConfig<Rec> = {
    title: 'Transfers', purpose: 'Administration · money from one line to another', crumb: 'Transfers', home: HOME, icon: 'refresh', idOf: t => text(t.id), detailTitle: t => `${aed(t.amount)} to ${text(t.toName) || '—'}`, statusOf: t => text(t.status), statusTone: MOVE_TONE, emptyText: closed ? 'Only the manager sees the transfers' : 'No transfers yet', listTitle: 'Budget transfers', searchText: t => [t.id, t.fromName, t.toName, t.fromDept, t.toDept, t.reason, t.status].map(text).join(' '), dateOf: t => text(t.sentAt).slice(0, 10) || undefined,
    columns: [{ key: 'id', label: 'Code', kind: 'ref' }, { key: 'from', label: 'From', value: t => `${text(t.fromDept)} · ${text(t.fromName)}` }, { key: 'to', label: 'To', value: t => `${text(t.toDept)} · ${text(t.toName)}` }, { key: 'amount', label: 'Amount', kind: 'money', value: t => aed(t.amount) }, { key: 'reason', label: 'Reason', clamp: true }, { key: 'by', label: 'Asked by', kind: 'person', value: t => person(t.createdBy) }, { key: 'waits', label: 'Waiting on', value: t => waitsFor(t.id)?.holders || '—' }, { key: 'status', label: 'Status', kind: 'status' }],
    kpis: () => [
      { label: 'Waiting', value: String(waiting.length), note: aed(sum(waiting)), tone: 'at', icon: 'clock', tab: 'Waiting' }, { label: 'Waiting on me', value: String(waiting.filter(t => waitsFor(t.id)?.mine).length), note: 'To decide', tone: 'at', icon: 'checks' }, { label: 'Moved this year', value: brief(sum(applied)), note: count(applied.length, 'transfer'), tone: 'ok', icon: 'refresh', tab: 'Applied' },
      { label: 'Came in', value: brief(sum(applied.filter(t => isOurs(t.toDept) && !isOurs(t.fromDept)))), note: 'From other departments', tone: 'ok', icon: 'inbox' }, { label: 'Went out', value: brief(sum(applied.filter(t => isOurs(t.fromDept) && !isOurs(t.toDept)))), note: 'To other departments', tone: 'nu', icon: 'send' }, { label: 'Lines that need it', value: String(poor.length), note: poor[0]?.name || 'No line at 90%', tone: poor.length ? 'cr' : 'ok', icon: 'alert' },
    ],
    tabs: ['Waiting', 'Applied', 'Returned', 'Rejected', 'Withdrawn'].map(l => ({ label: l, match: (t: Rec) => t.status === l })), ...page.extras<Rec>('transfers'),
    actions: [...decisionActions<Rec>(t => !!waitsFor(t.id)?.mine, (t, action, reason) => save('transfers', { id: t.id, action, reason }, 'Saved')), { label: 'Withdraw', show: t => me(t.createdBy) && t.status === 'Waiting', ask: { title: 'Withdraw the transfer', submit: 'Withdraw', fields: [{ name: 'reason', label: 'Reason', required: true, wide: true }] }, run: (t, v) => save('transfers', { id: t.id, action: 'withdraw', ...v }, 'Withdrawn') }, { label: 'Change and send', tone: 'primary', show: t => me(t.createdBy) && ['Draft', 'Returned'].includes(text(t.status)), ask: { title: 'Change the transfer', submit: 'Send to Finance', fields, initial: t => ({ from: label({ department: t.fromDept, line: t.fromName }), to: label({ department: t.toDept, line: t.toName }), amount: text(t.amount), reason: text(t.reason) }) }, run: (t, v) => send(v!, text(t.id)) }],
    more: t => listOf(t.steps).map((s): [string, string] => [text(s.step), `${text(s.result) || text(s.action)} · ${person(s.by)}`]),
    createLabel: 'Ask for a transfer', createPreset: to && all.some(l => l.id === to) ? { to: label(all.find(l => l.id === to)!) } : {}, ...(may ? { onCreate: () => {}, form: { title: 'Budget transfer', sections: [{ legend: 'Transfer', fields }], submit: 'Send to Finance', flowNote: 'The money moves after the last yes', hint: (v: Record<string, string>) => { const a = find(v.from), b = find(v.to); return a && b && num(v.amount) ? <p className="fnote">{a.available !== undefined ? `${aed(a.available)} is free on this line. ` : ''}This needs {transferChain(a.department === b.department, num(v.amount), settings).join(' and the ')}.</p> : null; }, onSubmit: (v: Record<string, string>) => send(v) } } : {}),
  };
  const panels = (
    <div className="dk-g">
      <Card icon="refresh" span="s5" title="Where money is free" sub="Lines that can give">{rich.length ? rich.slice(0, 5).map(l => <Bar key={l.id} label={l.name} value={brief(l.left)} share={(l.left / rich[0].left) * 100} tone="ok" />) : <Nothing icon={closed ? 'lock' : 'wallet'} title={closed ? 'Only the manager sees the figures' : 'No free money on record'} text={closed ? 'The manager asks for a transfer. Tell them which line needs money.' : 'When the budget is open, the lines that can give are shown here.'} />}</Card>
      <Card icon="shield" span="s4" title="The rules" sub="The ERP chooses the way"><Lines items={[{ key: 'a', icon: 'check', tone: 'ok', title: `Up to ${aed(settings.transferLimit)} inside the department`, text: 'Finance alone' }, { key: 'b', icon: 'users', tone: 'at', title: 'More, or between departments', text: 'Finance, then the General Manager' }, { key: 'c', icon: 'lock', tone: 'in', title: 'Two different people', text: 'Nobody says yes twice' }]} /></Card>
      <Card icon="history" span="s3" title="Last changes" sub="In the budget">{history.length ? <Lines items={history.slice(0, 4).map(h => ({ key: text(h.id), icon: 'coins', title: `${text(h.action)} ${aed(h.amount)}`, text: short(text(h.date).slice(0, 10)) }))} /> : <Nothing icon="history" title="No change yet" text="Each change of the budget is written here." />}</Card>
    </div>
  );
  return <ListTab view="transfers" panels={panels}><ProtoV2 label="Budget transfers"><PageV2 config={config} rows={rows} loading={page.loading} error={error} /></ProtoV2></ListTab>;
}

/* ── The plan of next year ─────────────────────────────────────────────── */

const CATEGORIES = ['Equipment', 'Software', 'Maintenance', 'Training', 'Marketing', 'Operational', 'Miscellaneous'];
const PRIORITY_TONE: Record<string, Tone> = { Low: 'nu', Medium: 'in', High: 'at', Critical: 'cr' };
export function BudgetPlanTab() {
  const { currentUser, isAdmin } = useAdmin(), office = useOffice(), { lines, sum, page, closed } = useBudget(), { say, toast } = useSay();
  const { rows: plans, setRows, syncError } = useServerDataset<BudgetPlan>(FIN_TABLES.BUDGETS, BUDGET_PLAN_LS_KEY, [], budgetPlanCodec);
  const [ask, setAsk] = useState<Ask | null>(null);
  const year = Number(office.today.slice(0, 4)) + 1, plan = plans.find(p => isOurs(p.department) && Number(p.year) === year && p.status !== 'Rejected');
  const items = plan?.items ?? [], total = plan ? budgetPlanTotal(plan) : 0, now = sum('budget'), change = now ? Math.round(((total - now) / now) * 100) : null;
  const writer = !plan || isMe(currentUser, plan.employeeId) || isMe(currentUser, plan.employeeName) || hasOrganizationAccess(currentUser), open = isAdmin && writer && (!plan || ['Draft', 'Returned'].includes(plan.status));
  const put = (next: BudgetPlanItem[], patch: Partial<BudgetPlan> = {}) => {
    const at = nowText();
    if (plan) setRows(prev => prev.map(p => (p.id === plan.id ? { ...p, items: next, updatedAt: at, ...patch } : p)));
    else setRows(prev => [{ id: `BGT-${Date.now()}-${uid().slice(0, 4)}`, title: `Administration plan ${year}`, year, type: 'Annual Budget', department: DEPT, costCenter: 'CC-ADM', employeeName: currentUser?.name || '', employeeId: currentUser?.username || '', manager: '', period: 'Annual', currency: 'AED', status: 'Draft', items: next, justification: '', documents: [], approvalLog: [], createdAt: at, updatedAt: at, ...patch }, ...prev]);
  };
  const itemOf = (v: Record<string, string>, old?: BudgetPlanItem): BudgetPlanItem => { const quantity = num(v.quantity) || 1, unitPrice = num(v.price); return { id: old?.id ?? uid(), code: old?.code ?? `ITM-${String(items.reduce((n, i) => Math.max(n, Number(/\d+/.exec(i.code)?.[0]) || 0), 0) + 1).padStart(3, '0')}`, category: v.category, name: v.name.trim(), description: v.why?.trim() || '', quantity, unit: v.unit?.trim() || 'Unit', unitPrice, totalAmount: quantity * unitPrice, priority: (v.priority || 'Medium') as BudgetPlanItem['priority'] }; };
  const sections: FormSection[] = [{ legend: 'Plan item', fields: [{ name: 'name', label: 'What', required: true, wide: true }, { name: 'category', label: 'Category', kind: 'select', options: [...new Set([...CATEGORIES, ...items.map(i => i.category)])], required: true }, { name: 'priority', label: 'Priority', kind: 'select', options: ['Low', 'Medium', 'High', 'Critical'], required: true }, { name: 'quantity', label: 'How many', kind: 'number', required: true }, { name: 'unit', label: 'Unit' }, { name: 'price', label: 'Price of one, in AED', kind: 'money', required: true }, { name: 'why', label: 'Why', kind: 'textarea', wide: true }] }];
  const lock = plan && !open ? (plan.status === 'Submitted' ? 'The plan is with Finance' : plan.status === 'Approved' ? 'The plan is approved' : `${plan.employeeName} prepares this plan`) : '';
  const byCat = Object.entries(items.reduce<Record<string, number>>((m, i) => { m[i.category || 'Other'] = (m[i.category || 'Other'] || 0) + num(i.totalAmount); return m; }, {})).sort((a, b) => b[1] - a[1]);
  const config: PageConfig<BudgetPlanItem> = {
    title: `Plan ${year}`, purpose: `Administration · what the department needs in ${year}`, crumb: 'Next year', home: HOME, icon: 'target', idOf: i => i.id, detailRef: i => i.code, detailTitle: i => i.name, statusOf: i => i.priority, statusTone: PRIORITY_TONE, emptyText: `The plan of ${year} is empty`, listTitle: `Items of the plan ${year}`, listSub: lock || 'Add what you need, then send it to Finance', searchText: i => [i.code, i.name, i.category, i.description].join(' '), dateOf: () => undefined,
    columns: [{ key: 'code', label: 'Code', kind: 'ref' }, { key: 'name', label: 'What' }, { key: 'category', label: 'Category' }, { key: 'quantity', label: 'How many', value: i => `${i.quantity} ${i.unit}` }, { key: 'price', label: 'Price of one', kind: 'money', value: i => aed(i.unitPrice) }, { key: 'total', label: 'Total', kind: 'money', value: i => aed(i.totalAmount) }, { key: 'description', label: 'Why', clamp: true, value: i => i.description || '—' }, { key: 'priority', label: 'Priority', kind: 'status' }],
    kpis: () => [
      { label: `Plan ${year}`, value: total ? brief(total) : '—', note: count(items.length, 'item'), tone: 'ok', icon: 'target' }, { label: `Budget ${year - 1}`, value: now ? brief(now) : '—', note: now ? 'To compare with' : closed ? 'The figures are for the manager' : 'Not opened by Finance', tone: 'nu', icon: 'wallet' }, { label: 'Change', value: change === null || !total ? '—' : `${change > 0 ? '+' : ''}${change}%`, note: 'Against this year', tone: change !== null && change > 10 ? 'at' : 'ok', icon: 'chart' },
      { label: 'Must have', value: brief(items.filter(i => ['High', 'Critical'].includes(i.priority)).reduce((n, i) => n + num(i.totalAmount), 0)), note: 'High and critical', tone: 'at', icon: 'alert' }, { label: 'Without a reason', value: String(items.filter(i => !i.description).length), note: 'Finance will ask', tone: items.some(i => !i.description) ? 'at' : 'ok', icon: 'info' }, { label: 'Status', value: plan?.status === 'Submitted' ? 'Sent' : plan?.status ?? 'Not started', note: plan?.submittedAt ? `Sent ${short(plan.submittedAt.slice(0, 10))}` : 'Goes to Finance', tone: 'in', icon: 'flag' },
    ],
    tabs: ['Critical', 'High', 'Medium', 'Low'].map(l => ({ label: l, match: (i: BudgetPlanItem) => i.priority === l })), filters: [{ key: 'cat', label: 'Category', value: i => i.category }], canDelete: () => (open ? true : lock || 'The plan is closed'), onDelete: i => put(items.filter(x => x.id !== i.id)),
    canEdit: () => open, edit: { title: 'Change the item', submit: 'Save', sections, values: i => ({ name: i.name, category: i.category, priority: i.priority, quantity: String(i.quantity), unit: i.unit, price: String(i.unitPrice), why: i.description }), onSave: (i, v) => { put(items.map(x => (x.id === i.id ? itemOf(v, i) : x))); return { message: 'Saved' }; } },
    createLabel: 'Add an item', createPreset: { quantity: '1', unit: 'Unit', priority: 'Medium' }, ...(open ? { onCreate: () => {}, form: { title: `Item for ${year}`, sections, submit: 'Add to the plan', onSubmit: (v: Record<string, string>) => { if (num(v.price) <= 0) return { error: 'Enter the price.' }; put([...items, itemOf(v)]); return { message: 'Added to the plan' }; } } } : {}),
  };
  const copy = () => { put([...items, ...lines.filter(l => !items.some(i => i.name === l.name)).map((l, k) => ({ id: uid(), code: `ITM-${String(items.length + k + 1).padStart(3, '0')}`, category: 'Operational', name: l.name, description: `As in ${year - 1}: ${aed(l.spent + l.held)} used of ${aed(l.budget)}`, quantity: 1, unit: 'year', unitPrice: l.budget, totalAmount: l.budget, priority: 'Medium' as const }))]); say({ message: 'This year is copied. Change what is different.' }); };
  const state = { Draft: 1, Returned: 1, Submitted: 2, Approved: 4, Rejected: 2 }[plan?.status ?? 'Draft'];
  const panels = (
    <div className="dk-g">
      <Card icon="route" span="s8" title={`The way of the plan ${year}`} sub={lock || 'Prepare it early. Finance collects the plans of all departments'} side={open && items.length ? <button type="button" className="btn btn-primary btn-xs" onClick={() => setAsk({ title: `Send the plan ${year}`, note: `${items.length} items, ${aed(total)}`, submit: 'Send to Finance', fields: [{ name: 'why', label: 'What Finance should know', kind: 'textarea', required: true, value: plan?.justification }], run: async v => { put(items, { status: 'Submitted', submittedAt: nowText(), justification: v.why.trim() }); say({ message: 'Sent to Finance' }); return {}; } })}><Icon name="send" />Send to Finance</button> : undefined} spread>
        <Steps items={['Copy this year', 'Add and change', 'Finance checks', 'Approved'].map((label, i) => ({ label, state: i < state || (i === 0 && !!items.length) ? 'd' as const : i === state || (i === 0 && !items.length) ? 'c' as const : '' as const }))} />
        {plan?.approvalLog.length ? <Lines items={plan.approvalLog.slice(-2).map((l, i) => ({ key: String(i), icon: 'user', title: `${l.action} · ${l.approver}`, text: l.comment || l.date }))} /> : null}
        <div className="dk-r"><button type="button" className="btn btn-secondary" disabled={!open || !lines.length} title={open ? lines.length ? undefined : closed ? 'The figures are for the manager' : `Finance has no active ${year - 1} lines to copy` : lock} onClick={copy}><Icon name="layers" />Copy the lines of {year - 1}</button><small>{page.loading ? 'Loading' : closed ? 'The figures are for the manager' : `${count(lines.length, 'line')} this year`}</small></div>
      </Card>
      <Card icon="bars" span="s4" title="By category" sub={`${aed(total)} in all`}>{byCat.length ? byCat.slice(0, 6).map(([k, n]) => <Bar key={k} label={k} value={brief(n)} share={(n / (byCat[0][1] || 1)) * 100} tone="in" />) : <Nothing icon="target" title="Start with this year" text="Copy the lines of this year, then change what will be different." />}</Card>
      {ask ? <AskWindow ask={ask} close={() => setAsk(null)} /> : null}{toast}
    </div>
  );
  return <ListTab view="budget-plan" panels={panels}><ProtoV2 label={`Plan ${year}`}><PageV2 config={config} rows={items} error={syncError || undefined} /></ProtoV2></ListTab>;
}
