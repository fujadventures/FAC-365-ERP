'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { openOutOfOffice } from '@/lib/approval-ui';
import { MANAGER, num, REPAIR_LIMIT, SUPERVISOR, text, type Row } from '@/lib/asset-rules';
import { gapText, REASON } from '../marketing/useMarketing';
import { average, dayText, daysBetween, goto, iso, money, plural, stampText, sum, type Values } from '../projects/shared';
import { HOME, tagOf, useAssets } from './useAssets';

/*
 * Assets · My Approvals (07-Assets--approvals.html). The Assets team and the
 * line managers of other departments use the same page; those get only what
 * waits for them.
 */

const TONE: Record<string, Tone> = { Waiting: 'at', 'With others': 'in', Approved: 'ok', Returned: 'nu', Rejected: 'cr' };
const PAGE: Record<string, string> = { Request: 'requests', Disposal: 'disposal', Repair: 'work-orders', Transfer: 'register' };

export default function ApprovalsV2({ start }: { start?: PageConfig<Row>['start'] } = {}) {
  const page = useAssets();
  const { data, today, person } = page;
  const rows = useMemo(() => data.approvals.map((row): Row => ({ ...row, state: row.status === 'Waiting' && !page.decides(row) ? 'With others' : text(row.status) }))
    .sort((a, b) => Number(b.status === 'Waiting') - Number(a.status === 'Waiting') || (a.status === 'Waiting' ? Number(b.safety === true) - Number(a.safety === true) || text(a.createdAt).localeCompare(text(b.createdAt)) : text(b.decidedAt || b.updatedAt).localeCompare(text(a.decidedAt || a.updatedAt)))), [data.approvals, page]);

  const config = useMemo<PageConfig<Row>>(() => {
    const stage = (r: Row) => text(r.state);
    const mine = (r: Row) => stage(r) === 'Waiting';
    const decide = (action: string, message: string) => (r: Row, v?: Values) => page.decide(action, message)(r, v);
    const others = rows.some(r => stage(r) === 'With others');
    const base = page.extras(r => text(r.recordId), r => [r.id]);
    const steps = (r: Row) => (r.steps as Row[] | undefined) || [];
    return {
      title: 'My Approvals', purpose: 'Assets · everything in Assets waiting for your decision — life-safety first', crumb: 'My Approvals', home: page.staff ? HOME : { label: 'Home', href: '/' }, icon: 'checks', titleFirst: true, onRefresh: page.reload, ...(start ? { start } : {}), reportSection: 'Assets',
      note: 'Approvals stay inside Assets: supervisor first, then the Assets manager. Life-safety items are at the top.',
      idOf: r => text(r.id), detailRef: r => text(r.recordRef), detailTitle: r => text(r.title), statusOf: stage, statusTone: TONE, dateOf: r => iso(r.createdAt), listTitle: 'Waiting for my decision', emptyText: 'Nothing is waiting for a decision.',
      searchText: r => [r.title, r.recordRef, r.type, person(r.createdBy), r.assetName, r.assetNo].map(text).join(' '),
      columns: [
        { key: 'title', label: 'Request', clamp: true }, { key: 'recordRef', label: 'Ref', kind: 'ref' }, { key: 'type', label: 'Type' }, { key: 'from', label: 'From', kind: 'person', value: r => person(r.createdBy) }, { key: 'transactionValue', label: 'Value', kind: 'money', value: r => money(num(r.transactionValue)) },
        { key: 'waiting', label: 'Waiting', value: r => r.status === 'Waiting' ? `${gapText(r.createdAt)}${r.safety === true ? ' · life-safety' : ''}` : '—' }, { key: 'status', label: 'Status', kind: 'status', value: stage },
      ],
      kpis: all => {
        const me = all.filter(mine);
        const safety = me.filter(r => r.safety === true).length;
        const repairs = me.filter(r => r.type === 'Repair');
        const moves = me.filter(r => r.type === 'Transfer');
        const week = all.filter(r => r.decidedAt && daysBetween(iso(r.decidedAt), today) < 7);
        const hours = week.map(r => (Date.parse(text(r.decidedAt)) - Date.parse(text(r.createdAt))) / 3600000).filter(n => n >= 0);
        const back = all.filter(r => r.status === 'Returned');
        const oldest = [...me].sort((a, b) => text(a.createdAt).localeCompare(text(b.createdAt)))[0];
        return [
          { label: 'Waiting on me', value: String(me.length), note: oldest ? `Oldest ${gapText(oldest.createdAt)}` : 'Nothing waiting', tone: me.length ? 'at' : 'ok', icon: 'inbox', tab: 'Waiting' },
          { label: 'Life-safety', value: String(safety), note: safety ? 'Decide these first' : 'None waiting', tone: safety ? 'cr' : 'ok', icon: 'shield' },
          { label: `Repairs over AED ${REPAIR_LIMIT.toLocaleString('en-US')}`, value: String(repairs.length), note: repairs.length ? `${money(sum(repairs, r => num(r.transactionValue)))} together` : 'None waiting', tone: repairs.length ? 'at' : 'ok', icon: 'tool' },
          { label: 'Transfers between sites', value: String(moves.length), note: text(moves[0]?.title) || 'None waiting', tone: moves.length ? 'in' : 'nu', icon: 'truck' },
          { label: 'Decided this week', value: String(week.length), note: hours.length ? `Average ${average(hours) < 48 ? plural(Math.max(1, Math.round(average(hours))), 'hour') : `${Math.round(average(hours) / 24)} days`}` : 'None yet', tone: week.length ? 'ok' : 'nu', icon: 'check' },
          { label: 'Returned for more info', value: String(back.length), note: back.length ? 'Waiting on requester' : 'None', tone: back.length ? 'at' : 'nu', icon: 'undo', tab: 'Returned' },
        ];
      },
      tabs: ['Waiting', ...(others ? ['With others'] : []), 'Approved', 'Returned', 'Rejected'].map(label => ({ label, match: (r: Row) => stage(r) === label })),
      filters: [{ key: 'type', label: 'Type', value: r => text(r.type) }, { key: 'from', label: 'From', value: r => person(r.createdBy) }],
      flow: ['Requested', SUPERVISOR, MANAGER, 'Approved'], flowStage: r => r.status === 'Approved' ? 'Approved' : r.status === 'Waiting' ? text(r.stage) : 'Requested',
      extraButtons: [{ label: 'Out of office', icon: 'users', run: () => openOutOfOffice() }],
      bulkActions: [{ label: 'Approve', icon: 'check', tone: 'primary', applies: mine, run: async list => { for (const row of list) await page.decide('approve', 'Approved')(row); } }],
      actions: [
        { label: 'Approve', tone: 'primary', show: mine, run: r => decide('approve', 'Approved')(r) }, { label: 'Return', show: mine, ask: { title: 'Return for more information', submit: 'Return', fields: REASON }, run: decide('return', 'Returned') },
        { label: 'Reject', tone: 'danger', show: mine, ask: { title: 'Reject', submit: 'Reject', fields: REASON }, run: decide('reject', 'Rejected') }, { label: 'Open its page', show: r => page.staff && !!PAGE[text(r.type)], run: r => goto(`/assets/${PAGE[text(r.type)]}`) },
      ],
      ...base,
      history: r => steps(r).map(step => ({ title: [text(step.action), text(step.comment)].filter(Boolean).join(' · '), meta: `${person(step.actor)} · ${stampText(step.date)}` })).reverse(),
      more: r => {
        const row = page.asset(r.assetId);
        return [
          ...(r.status === 'Waiting' ? [['Waiting for', r.stage === SUPERVISOR ? `${person(r.currentApprover)} (line manager)` : MANAGER] as [string, string]] : [['Decided by', `${text(r.decidedBy) || '—'}${r.decidedAt ? ` · ${stampText(r.decidedAt)}` : ''}`] as [string, string]]),
          ...(r.empName ? [['For', text(r.empName)] as [string, string]] : []), ...(r.from ? [['Move', `${text(r.from)} to ${text(r.to)}`], ['Reason', text(r.reason)]] as [string, string][] : []), ...(r.assetName ? [['Asset', `${text(r.assetName)}${row ? ` · ${tagOf(row)}` : ''}`] as [string, string]] : []), ...(row && r.type === 'Repair' ? [['Repairs so far', money(num(row.repairsTotal))], ['Price when bought', num(row.purchaseCost) ? money(num(row.purchaseCost)) : 'Not known']] as [string, string][] : []),
          ['Asked on', dayText(r.createdAt)], ...(r.note || r.closedNote ? [['Reason given', text(r.note) || text(r.closedNote)] as [string, string]] : []),
        ];
      },
    };
  }, [page, rows, today, person, start]);

  return <ProtoV2 label="Asset approvals"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
