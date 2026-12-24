'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { openOutOfOffice } from '@/lib/approval-ui';
import { day, dubaiDate, FINANCE, HEAD, linesOf, listOf, MAIN, notCleared, num, peopleOf, RISK, text, WAITING, type Rec } from '@/lib/exploration-rules';
import { gapText, REASON } from '../marketing/useMarketing';
import { average, goto, money, plural, short, stampText, sum, type Values } from '../projects/shared';
import { datesText } from './MissionsV2';
import { HOME, useExploration } from './useExploration';

/* Exploration · Approvals (12-Exploration--approvals.html): one inbox. Each decision goes to that record's own area, which checks the seat again. */

type Kind = 'Mission plan' | 'Equipment' | 'Re-route' | 'Budget' | 'Field report';
interface Item { id: string; recordId: string; ref: string; title: string; type: Kind; by: string; amount: number; since: string; seat: string; status: string; decidedAt: string; decidedBy: string; reason: string; facts: [string, string][] }
const MINE = 'Waiting for me';
const TONE: Record<string, Tone> = { [MINE]: 'at', 'With Finance': 'in', 'With others': 'in', Approved: 'ok', Returned: 'nu', Rejected: 'cr' };
const AREA: Record<Kind, string> = { 'Mission plan': 'missions', Equipment: 'kit', 'Re-route': 'missions', Budget: 'budget', 'Field report': 'reports' };
const PAGE: Record<Kind, string> = { 'Mission plan': 'missions', Equipment: 'kit', 'Re-route': 'missions', Budget: 'my-budget', 'Field report': 'reports' };

export default function ApprovalsV2() {
  const page = useExploration();
  const { data, today, month, save, decides, person } = page;

  const rows = useMemo<Item[]>(() => {
    const list: Item[] = [];
    const wait = (type: Kind, r: Rec, seat: string, owners: unknown[], item: { ref: unknown; title: unknown; by: unknown; amount?: unknown; since: unknown; facts: [string, string][] }) => list.push({
      id: `${type}:${text(r.id)}`, recordId: text(r.id), ref: text(item.ref), title: text(item.title), type, by: text(item.by), amount: num(item.amount), since: text(item.since), seat,
      status: decides(seat, ...owners) ? MINE : seat === FINANCE ? 'With Finance' : 'With others', decidedAt: '', decidedBy: '', reason: '', facts: item.facts.filter(([, value]) => value),
    });
    data.missions.filter(m => m.status === 'In approval').forEach(m => {
      const problems = peopleOf(m).map(id => { const who = page.memberOf(id); const why = notCleared(who, day(m.endDate) || today); return why ? `${text(who?.name) || 'A member'} ${why}` : ''; }).filter(Boolean);
      wait('Mission plan', m, text(m.waitingFor), [m.createdBy, m.teamLead, ...listOf(m.signed)], { ref: m.id, title: m.title, by: m.createdBy, amount: m.budget, since: m.waitingSince, facts: [
        ['Route', `${text(m.targetArea)}, ${text(page.siteOf(m.siteId)?.difficulty)}`], ['Dates', datesText(m.startDate, m.endDate)], ['Leader', text(m.teamLead)], ['Team', text(m.teamMembers)], ['Risk', text(m.riskLevel)], ['Hazards and controls', linesOf(m.hazards).join(' · ')], ['Emergency plan', text(m.emergencyPlan)], ['Weather limits', text(m.weatherLimits)],
        ...(data.staff ? [['Not ready', problems.join('; ')] as [string, string]] : []),
      ] });
    });
    data.equipment.filter(e => e.status === WAITING).forEach(e => wait('Equipment', e, text(e.waitingFor), [e.createdBy, ...listOf(e.signed)], { ref: e.id, title: `${text(e.name)} × ${num(e.quantity)}`, by: e.createdBy, amount: e.amount, since: e.waitingSince, facts: [['Reason', text(e.reason)]] }));
    data.reroutes.filter(r => r.status === WAITING).forEach(r => wait('Re-route', r, HEAD, [r.createdBy], { ref: r.missionId, title: `${text(r.fromName)} to ${text(r.siteName)}`, by: r.createdBy, since: r.waitingSince, facts: [['Mission', text(r.missionName)], ['Reason', text(r.reason)]] }));
    data.budgetChanges.filter(b => b.status === WAITING).forEach(b => wait('Budget', b, text(b.waitingFor), [b.createdBy, ...listOf(b.signed)], { ref: b.id, title: `${text(b.from)} to ${text(b.to)}`, by: b.createdBy, amount: b.amount, since: b.waitingSince, facts: [['Reason', text(b.reason)], ['Needed by', text(b.needBy)], ['Approval chain', listOf(b.chain).map(page.seatName).join(' → ')]] }));
    data.reports.filter(r => r.status === 'Submitted').forEach(r => wait('Field report', r, HEAD, [r.createdBy], { ref: r.id, title: `Report · ${text(r.missionName)}`, by: r.createdBy, since: r.submittedAt, facts: [['Summary', text(r.content)], ['Findings', listOf(r.findings).join(' · ')], ['Incidents', text(r.incidents)]] }));
    // The newest decision of every record that is no longer waiting.
    const open = new Set(list.map(r => r.id));
    const seen = new Set<string>();
    [...data.decisions].sort((a, b) => text(b.date).localeCompare(text(a.date))).forEach(d => {
      const key = `${text(d.type)}:${text(d.refId)}`;
      if (open.has(key) || seen.has(key)) return;
      seen.add(key);
      const ref = d.type === 'Re-route' ? data.reroutes.find(r => r.id === d.refId)?.missionId || d.refId : d.refId;
      list.push({ id: `done:${key}`, recordId: text(d.refId), ref: text(ref), title: text(d.title), type: d.type as Kind, by: text(d.requester), amount: num(d.amount), since: text(d.since), seat: text(d.stage), status: text(d.decision), decidedAt: text(d.date), decidedBy: person(d.actor), reason: text(d.reason), facts: [] });
    });
    return list.sort((a, b) => Number(!!a.decidedAt) - Number(!!b.decidedAt) || (a.decidedAt ? b.decidedAt.localeCompare(a.decidedAt) : a.since.localeCompare(b.since)));
  }, [page, data, today, decides, person]);

  const config = useMemo<PageConfig<Item>>(() => {
    const mine = (r: Item) => r.status === MINE;
    const has = (status: string) => rows.some(r => r.status === status);
    const send = (action: string, message?: string) => (r: Item, v?: Values) => save(AREA[r.type], { ...v, action, id: r.recordId }, message);
    const base = page.extras<Rec>();
    return {
      title: 'Approvals', purpose: 'Exploration · plans, equipment, re-routes and money waiting for a decision', crumb: 'Approvals', home: HOME, icon: 'checks', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: r => r.ref, detailTitle: r => r.title, statusOf: r => r.status, statusTone: TONE, dateOf: r => dubaiDate(r.decidedAt || r.since), searchText: r => [r.title, r.ref, r.type, person(r.by)].join(' '), listTitle: 'Waiting', emptyText: 'Nothing is waiting for a decision.',
      columns: [
        { key: 'title', label: 'Item' }, { key: 'type', label: 'Type' }, { key: 'by', label: 'Requested by', kind: 'person', value: r => person(r.by) }, { key: 'amount', label: 'Amount', value: r => r.amount ? money(r.amount) : '—' }, { key: 'waiting', label: 'Waiting', value: r => r.decidedAt ? '—' : gapText(r.since) }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const me = list.filter(mine);
        const finance = list.filter(r => r.status === 'With Finance' || (mine(r) && r.seat === FINANCE));
        const done = list.filter(r => r.status === 'Approved' && dubaiDate(r.decidedAt).startsWith(month)).length;
        const back = list.filter(r => r.status === 'Returned');
        const days = list.filter(r => r.decidedAt && r.since).map(r => (Date.parse(r.decidedAt) - Date.parse(r.since)) / 86400000).filter(n => Number.isFinite(n) && n >= 0);
        const open = list.filter(r => !r.decidedAt);
        return [
          { label: MINE, value: String(me.length), note: me[0] ? `Oldest ${gapText(me[0].since)}` : 'Nothing waiting', tone: me.length ? 'at' : 'ok', icon: 'inbox', tab: MINE },
          { label: 'With Finance', value: String(finance.length), note: finance[0]?.title || 'None', tone: finance.length ? 'in' : 'nu', icon: 'coins' },
          { label: 'Approved this month', value: String(done), note: done ? 'All types' : 'None yet', tone: done ? 'ok' : 'nu', icon: 'check', tab: 'Approved' },
          { label: 'Returned', value: String(back.length), note: back[0]?.title || 'None returned', tone: back.length ? 'at' : 'nu', icon: 'undo', tab: 'Returned' },
          { label: 'Average time', value: !days.length ? '—' : average(days) < 1 ? 'Same day' : `${Math.round(average(days) * 10) / 10} days`, note: days.length ? plural(days.length, 'decision') : 'No decision yet', tone: !days.length ? 'nu' : average(days) <= 3 ? 'ok' : 'at', icon: 'clock' },
          { label: 'Value waiting', value: short(sum(open, r => r.amount)), note: plural(open.length, 'request'), tone: 'nu', icon: 'wallet' },
        ];
      },
      noAllTab: true, tabs: [MINE, 'With Finance', ...(has('With others') ? ['With others'] : []), 'Approved', 'Returned', ...(has('Rejected') ? ['Rejected'] : [])].map(label => ({ label, match: (r: Item) => r.status === label })), filters: [{ key: 'type', label: 'Type', value: r => r.type }],
      flow: r => r.type === 'Mission plan' ? ['Requested', RISK, page.seatName(HEAD), ...(r.amount ? [FINANCE] : []), 'Approved'] : r.type === 'Budget' ? ['Requested', page.seatName(HEAD), FINANCE, ...(page.seatName(HEAD) === MAIN ? [] : [MAIN]), 'Approved'] : ['Requested', page.seatName(HEAD), ...(r.type === 'Equipment' ? [FINANCE] : []), 'Approved'],
      flowStage: r => r.status === 'Approved' ? 'Approved' : r.decidedAt ? 'Requested' : page.seatName(r.seat),
      extraButtons: [{ label: 'Out of office', icon: 'users', run: () => openOutOfOffice() }],
      actions: [
        { label: 'Approve', tone: 'primary', show: mine, run: send('approve') },
        { label: 'Return', show: r => mine(r) && r.type !== 'Re-route', ask: { title: 'Return for changes', submit: 'Return', fields: REASON }, run: send('return', 'Returned') },
        { label: 'Reject', tone: 'danger', show: r => mine(r) && r.type !== 'Field report', ask: { title: 'Reject', submit: 'Reject', fields: REASON }, run: send('reject', 'Rejected') },
        { label: 'Open its page', show: () => page.staff, run: r => goto(`/exploration/${PAGE[r.type]}`) },
      ],
      documents: r => base.documents?.({ id: r.recordId }) ?? [], history: r => base.history?.({ id: r.recordId }) ?? [],
      more: r => [['Ref', r.ref], ...r.facts, ...(r.status.startsWith('With') ? [['Waiting for', page.seatName(r.seat)] as [string, string]] : []), ...(r.decidedAt ? [['Decided by', `${r.decidedBy} · ${stampText(r.decidedAt)}`] as [string, string]] : []), ...(r.reason ? [['Reason given', r.reason] as [string, string]] : [])],
    };
  }, [page, rows, month, save, person]);

  return <ProtoV2 label="Exploration approvals"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
