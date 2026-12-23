'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { openOutOfOffice } from '@/lib/approval-ui';
import { BUDGET_CHAIN, CONFIRM_HOURS, HEAD, num, SUPERVISOR, WAITING, type Rec } from '@/lib/destination-rules';
import { gapText, REASON, text } from '../marketing/useMarketing';
import { average, dayText, daysBetween, goto, iso, money, plural, short, stampText, sum, type Values } from '../projects/shared';
import { APPEAL_FIELDS, appealBody } from './FinesV2';
import { HOME, useDestination } from './useDestination';

/*
 * Destinations · My Approvals (11-Destinations--approvals.html): one inbox over
 * fines, appeals, works, overtime, reopening, orders and budget changes. Each
 * decision goes to that record's own area, which checks the seat again.
 */

type Kind = 'Fine' | 'Appeal' | 'Work' | 'Overtime' | 'Reopen site' | 'Order' | 'Budget';
interface Item {
  id: string; recordId: string; ref: string; title: string; type: Kind; destId: string; by: string; amount: number; since: string; seat: string;
  status: 'Waiting' | 'With others' | 'Approved' | 'Returned' | 'Rejected'; decidedAt: string; decidedBy: string; reason: string; facts: [string, string][];
}
const TONE: Record<string, Tone> = { Waiting: 'at', 'With others': 'in', Approved: 'ok', Returned: 'nu', Rejected: 'cr' };
const AREA: Record<Kind, string> = { Fine: 'fines', Appeal: 'fines', Work: 'maintenance', Overtime: 'overtime', 'Reopen site': 'sites', Order: 'facilities', Budget: 'budget' };
const PAGE: Partial<Record<Kind, string>> = { Fine: 'fines', Appeal: 'fines', Work: 'maintenance', Overtime: 'rangers', 'Reopen site': 'sites', Order: 'facilities', Budget: 'budget' };

export default function ApprovalsV2() {
  const page = useDestination();
  const { data, today, now, save, decides, person, sites } = page;

  const rows = useMemo<Item[]>(() => {
    const list: Item[] = [];
    const wait = (type: Kind, r: Rec, seat: string, owners: unknown[], item: { ref: unknown; title: unknown; amount?: unknown; since: unknown; facts: [string, string][] }) => list.push({
      id: `${type}:${text(r.id)}`, recordId: text(r.id), ref: text(item.ref) || text(r.id), title: text(item.title), type, destId: text(r.destId), by: text(owners[0]), amount: num(item.amount), since: text(item.since), seat,
      status: decides(seat, ...owners) ? 'Waiting' : 'With others', decidedAt: '', decidedBy: '', reason: '', facts: item.facts,
    });
    const photo = (r: Rec) => page.filesOf(r.id).length ? plural(page.filesOf(r.id).length, 'file') : 'None';
    data.fines.forEach(f => {
      if (f.status === 'Issued' && !f.returnReason) wait('Fine', f, SUPERVISOR, [f.issuingOfficer, f.createdBy], { ref: f.fineNo, title: `Fine · ${text(f.violationCategory)}`, amount: f.amount, since: f.dateTime, facts: [['Offender', text(f.offender)], ['Emirates ID or plate', text(f.idNo) || '—'], ['Photos', photo(f)], ['Note', text(f.resolutionDetails) || '—']] });
      if (f.status === 'Appealed') wait('Appeal', f, HEAD, [f.issuingOfficer, f.confirmedBy], { ref: f.fineNo, title: `Appeal · ${text(f.violationCategory)}`, amount: f.amount, since: f.appealedAt, facts: [['Offender', text(f.offender)], ['What the offender says', text(f.appealReason)], ['Photos', photo(f)]] });
    });
    data.works.filter(w => w.status === 'Requested').forEach(w => wait('Work', w, HEAD, [w.createdBy], { ref: w.workOrderNo, title: w.scopeOfWork, amount: w.estimatedCost, since: w.updatedDate || w.createdDate, facts: [['Details', text(w.technicalNotes)], ['Contractor', text(w.assignedTo) || 'Not chosen'], ['Due', dayText(w.scheduledEnd)], ['Budget line', text(w.line)], ['Closes the site', w.closesSite === true ? 'Yes' : 'No']] }));
    data.overtime.filter(o => o.status === WAITING).forEach(o => wait('Overtime', o, HEAD, [o.rangerName], { ref: o.id, title: `Overtime · ${num(o.hours)} hours`, since: o.createdAt, facts: [['Hours', String(num(o.hours))], ['Day', dayText(o.date)]] }));
    data.reopens.filter(r => r.status === WAITING).forEach(r => wait('Reopen site', r, HEAD, [r.createdBy], { ref: r.id, title: `Reopen ${text(r.destName)}`, since: r.createdAt, facts: [['Why it is safe', text(r.reason)]] }));
    data.orders.filter(o => o.status === WAITING).forEach(o => wait('Order', o, HEAD, [o.createdBy], { ref: o.id, title: `Order · ${num(o.quantity)} ${text(o.item)}`, amount: o.cost, since: o.createdAt, facts: [['Supplier', text(o.supplier) || 'From a store'], ['Needed by', iso(o.needBy) ? dayText(o.needBy) : '—'], ['Note', text(o.note) || '—']] }));
    data.budgetChanges.filter(b => b.status === WAITING).forEach(b => {
      const chain = Array.isArray(b.chain) ? b.chain as string[] : BUDGET_CHAIN;
      wait('Budget', b, text(b.waitingFor), [b.createdBy, ...(Array.isArray(b.signed) ? b.signed : [])], { ref: b.id, title: `Budget change · ${text(b.line)}`, amount: b.amount, since: b.waitingSince, facts: [['Reason', text(b.reason)], ['Approval chain', chain.map(seat => `${page.seatName(seat)}${chain.indexOf(seat) < chain.indexOf(text(b.waitingFor)) ? ' approved' : ''}`).join(' → ')]] });
    });
    // The newest decision of every record that is no longer waiting.
    const open = new Set(list.map(r => r.id));
    const seen = new Set<string>();
    [...data.decisions].reverse().forEach(d => {
      const key = `${text(d.type)}:${text(d.refId)}`;
      if (open.has(key) || seen.has(key)) return;
      seen.add(key);
      const fine = data.fines.find(f => f.id === d.refId);
      const work = data.works.find(w => w.id === d.refId);
      list.push({ id: `done:${key}`, recordId: text(d.refId), ref: text(fine?.fineNo || work?.workOrderNo || d.refId), title: text(d.title), type: d.type as Kind, destId: text(d.destId), by: text(d.requester), amount: num(d.amount), since: text(d.since), seat: text(d.stage), status: text(d.decision) as Item['status'], decidedAt: text(d.date), decidedBy: person(d.actor), reason: text(d.reason), facts: [] });
    });
    return list.sort((a, b) => Number(!!a.decidedAt) - Number(!!b.decidedAt) || (a.decidedAt ? b.decidedAt.localeCompare(a.decidedAt) : a.since.localeCompare(b.since)));
  }, [page, data, decides, person]);

  const config = useMemo<PageConfig<Item>>(() => {
    const mine = (r: Item) => r.status === 'Waiting';
    const slow = (r: Item) => r.type === 'Fine' && !r.decidedAt && now - Date.parse(r.since) > CONFIRM_HOURS * 3600000;
    const others = rows.some(r => r.status === 'With others');
    const site = (r: Item) => r.destId ? sites.label(r.destId) || '—' : 'All sites';
    const send = (action: string, message: string) => (r: Item, v?: Values) => save(AREA[r.type], { action, id: r.recordId, ...v }, message);
    const base = page.extras();
    return {
      title: 'My Approvals', purpose: 'Destinations · fines, works, appeals, overtime and money waiting for a decision', crumb: 'My Approvals', home: HOME, icon: 'checks', titleFirst: true, onRefresh: page.reload,
      idOf: r => r.id, detailRef: r => r.ref, detailTitle: r => r.title, statusOf: r => r.status, statusTone: TONE, dateOf: r => iso(r.decidedAt || r.since),
      searchText: r => [r.title, r.ref, r.type, site(r), person(r.by)].join(' '), listTitle: 'Waiting for my decision', emptyText: 'Nothing is waiting for a decision.',
      columns: [
        { key: 'title', label: 'Request' }, { key: 'ref', label: 'Ref', kind: 'ref' }, { key: 'type', label: 'Type' }, { key: 'site', label: 'Site', value: site }, { key: 'by', label: 'From', kind: 'person', value: r => person(r.by) }, { key: 'amount', label: 'Amount', kind: 'money' },
        { key: 'waiting', label: 'Waiting', value: r => r.decidedAt ? '—' : `${gapText(r.since)}${r.type === 'Fine' ? ` · ${CONFIRM_HOURS} h limit` : ''}` }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const me = list.filter(mine);
        const fines = me.filter(r => r.type === 'Fine');
        const appeals = me.filter(r => r.type === 'Appeal');
        const week = list.filter(r => r.decidedAt && daysBetween(iso(r.decidedAt), today) < 7);
        const hours = week.filter(r => r.since).map(r => (Date.parse(r.decidedAt) - Date.parse(r.since)) / 3600000).filter(n => Number.isFinite(n) && n >= 0);
        const back = list.filter(r => r.status === 'Returned');
        return [
          { label: 'Waiting on me', value: String(me.length), note: me[0] ? `Oldest ${gapText(me[0].since)}` : 'Nothing waiting', tone: me.length ? 'at' : 'ok', icon: 'inbox', tab: 'Waiting' },
          { label: 'Fines to confirm', value: String(fines.length), note: fines.some(slow) ? `${fines.filter(slow).length} over ${CONFIRM_HOURS} hours` : `Limit ${CONFIRM_HOURS} hours`, tone: fines.some(slow) ? 'cr' : fines.length ? 'at' : 'ok', icon: 'flag' },
          { label: 'Value waiting', value: short(sum(me, r => r.amount)), note: plural(me.length, 'request'), tone: 'nu', icon: 'coins' },
          { label: 'Appeals', value: String(appeals.length), note: appeals[0] ? `Oldest ${gapText(appeals[0].since)}` : 'None', tone: appeals.length ? 'at' : 'ok', icon: 'msg' },
          { label: 'Decided this week', value: String(week.length), note: hours.length ? `Average ${average(hours) < 48 ? plural(Math.max(1, Math.round(average(hours))), 'hour') : `${Math.round(average(hours) / 24)} days`}` : 'None yet', tone: week.length ? 'ok' : 'nu', icon: 'check' },
          { label: 'Returned', value: String(back.length), note: back[0]?.title || 'None returned', tone: back.length ? 'at' : 'nu', icon: 'undo', tab: 'Returned' },
        ];
      },
      tabs: ['Waiting', ...(others ? ['With others'] : []), 'Approved', 'Returned', 'Rejected'].map(label => ({ label, match: (r: Item) => r.status === label })),
      filters: [{ key: 'type', label: 'Type', value: r => r.type }, { key: 'site', label: 'Site', value: site }],
      flow: ['Requested', 'Supervisor', page.seatName(HEAD), 'Approved'], flowStage: r => r.status === 'Approved' ? 'Approved' : r.decidedAt ? 'Requested' : r.seat === SUPERVISOR ? 'Supervisor' : r.seat === HEAD || page.seatName(r.seat) === page.seatName(HEAD) ? page.seatName(HEAD) : 'Requested',
      extraButtons: [{ label: 'Out of office', icon: 'users', run: () => openOutOfOffice() }],
      actions: [
        { label: 'Approve', tone: 'primary', show: r => mine(r) && !['Work', 'Overtime', 'Appeal'].includes(r.type), run: send('approve', 'Approved') },
        { label: 'Approve work', tone: 'primary', show: r => mine(r) && r.type === 'Work', ask: { title: 'Approve work', submit: 'Approve', initial: r => ({ cost: String(r.amount) }), fields: [{ name: 'cost', label: 'Approved cost (AED)', kind: 'money' }] }, run: send('approve', 'Work approved') },
        { label: 'Approve overtime', tone: 'primary', show: r => mine(r) && r.type === 'Overtime', ask: { title: 'Approve overtime', submit: 'Approve', note: 'Enter a cost only when it is paid from the Ranger overtime budget line.', fields: [{ name: 'amount', label: 'Cost (AED)', kind: 'money' }] }, run: send('approve', 'Overtime approved') },
        { label: 'Decide appeal', tone: 'primary', show: r => mine(r) && r.type === 'Appeal', ask: { title: 'Decide appeal', submit: 'Save decision', fields: APPEAL_FIELDS }, run: (r, v) => save('fines', appealBody(r.recordId, v), 'Appeal decided') },
        { label: 'Return', show: r => mine(r) && r.type !== 'Appeal', ask: { title: 'Return for changes', submit: 'Return', fields: REASON }, run: send('return', 'Returned') },
        { label: 'Reject', tone: 'danger', show: r => mine(r) && r.type !== 'Appeal', ask: { title: 'Reject', submit: 'Reject', fields: REASON }, run: send('reject', 'Rejected') },
        { label: 'Open its page', show: r => page.staff && !!PAGE[r.type], run: r => goto(`/destination/${PAGE[r.type]}`) },
      ],
      documents: r => base.documents({ id: r.recordId }),
      history: r => base.history({ id: r.recordId }),
      more: r => [...r.facts, ...(r.status === 'With others' ? [['Waiting for', page.seatName(r.seat)] as [string, string]] : []), ...(r.decidedAt ? [['Decided by', `${r.decidedBy} · ${stampText(r.decidedAt)}`] as [string, string]] : []), ...(r.reason ? [['Reason given', r.reason] as [string, string]] : []), ...(r.amount ? [['Amount', money(r.amount)] as [string, string]] : [])],
    };
  }, [page, rows, today, now, save, person, sites]);

  return <ProtoV2 label="Destinations approvals"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
