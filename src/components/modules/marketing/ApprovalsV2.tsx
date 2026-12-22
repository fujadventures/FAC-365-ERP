'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { campaignStage, mediaStage, num, partnerStage, postStage, type Rec } from '@/lib/marketing-rules';
import { average, dayText, iso, money, plural, post, short, stampText, sum, type Saved } from '../projects/shared';
import { gapText, HOME, oldest, REASON, text, useMarketing } from './useMarketing';

/*
 * Marketing · Approvals (09-Marketing--approvals.html): one inbox over the
 * registers. Each decision goes to that register's own route, which checks the
 * seat again. Events are decided through /api/events, as on the Events pages.
 */

interface Item {
  id: string; recordId: string; ref: string; title: string; type: string; area: string; by: string; amount: number; since: string;
  status: 'Waiting for me' | 'With Finance' | 'With others' | 'Approved' | 'Returned' | 'Rejected'; decidedAt: string; decidedBy: string; reason: string; chain: string; facts: [string, string][];
}
const TONE: Record<string, Tone> = { 'Waiting for me': 'at', 'With Finance': 'in', 'With others': 'nu', Approved: 'ok', Returned: 'cr', Rejected: 'cr' };
const open = (r: Item) => !r.decidedAt;
const MANAGER = 'Marketing Manager';

export default function ApprovalsV2() {
  const page = useMarketing();
  const { data, today, month, person, save, decides, reload } = page;

  const rows = useMemo<Item[]>(() => {
    // The last time a record was sent, before `until`.
    const sentAt = (id: unknown, until = '9') => text(data.history.find(h => h.recordId === id && ['submit', 'create', 'permission'].includes(text(h.action)) && text(h.date) <= until)?.date);
    const waiting: Item[] = [];
    const add = (area: string, type: string, row: Rec, title: string, amount: number, stage: string, chain: string, facts: [string, string][] = [], owners: unknown[] = [row.owner], locked = false) => waiting.push({
      id: `${area}:${row.id}`, recordId: text(row.id), ref: text(row.ref || row.id), title, type, area, by: text(row.createdBy || row.owner || row.submittedBy), amount, since: sentAt(row.id) || text(row.submittedAt || row.createdAt || row.uploadDate),
      status: !locked && decides(stage, row.createdBy, ...owners) ? 'Waiting for me' : stage === 'Finance' ? 'With Finance' : 'With others', decidedAt: '', decidedBy: '', reason: '', chain, facts,
    });
    const limit = data.settings.financeAbove;
    data.campaigns.filter(c => campaignStage(c, today) === 'In approval').forEach(c => {
      const stage = text(c.stage) || MANAGER;
      add('campaigns', 'Campaign', c, text(c.name), num(c.plannedBudget), stage, stage === 'Finance' ? `${MANAGER} approved → Finance (waiting)` : `${MANAGER} (waiting)${num(c.plannedBudget) > limit ? ` → Finance (over ${short(limit)})` : ''}`,
        [['Goal', text(c.goal) || '—'], ['Budget line', text(c.line) ? `${text(c.line)} · ${money(Math.max(0, data.lines.find(l => l.line === c.line)?.free || 0))} free` : 'Not chosen. Edit the campaign first.'], ['Dates', `${dayText(c.startDate)} – ${dayText(c.endDate)}`], ['Audience', text(c.audience) || '—'], ['Brief', text(c.brief || c.objectives) || '—']]);
    });
    data.posts.filter(p => postStage(p) === 'Needs approval').forEach(p => add('content', 'Post', p, text(p.title) || 'Post', 0, MANAGER, `${MANAGER} (waiting)`,
      [['Channel', text(p.platform)], ['Publish on', dayText(p.scheduledDate)], ['Caption (English)', text(p.content) || '—'], ['Caption (Arabic)', text(p.captionAr) || '—'], ['Media rights', text(p.rights) || '—']]));
    data.expenses.filter(e => ['Submitted', 'With Finance'].includes(text(e.stage))).forEach(e => {
      const atFinance = e.stage === 'With Finance';
      add('spend', 'Expense', e, text(e.description).split('\n')[0].slice(0, 80) || text(e.vendor), num(e.amount), atFinance ? 'Finance' : MANAGER, atFinance ? `${MANAGER} approved → Finance (LPO, decided in Finance)` : `${MANAGER} (waiting) → Finance for the LPO`,
        [['Supplier', text(e.vendor)], ['Campaign', text(e.campaignName) || '—'], ['Budget line', text(e.line)]], [e.submittedBy], atFinance);
    });
    data.media.filter(m => mediaStage(m, today) === 'Waiting approval').forEach(m => add('media', 'Media', m, text(m.name), 0, MANAGER, `${MANAGER} (waiting)`, [['Rights', text(m.rights) || '—'], ['Rights end', dayText(m.expiry)], ['People in it', text(m.people) || 'None']], [m.uploadedBy]));
    data.audiences.filter(a => a.status === 'Pending Approval').forEach(a => add('audiences', 'Audience', a, text(a.name), 0, MANAGER, `${MANAGER} (waiting)`, [['Built from', text(a.builtFrom)], ['Rules', text(a.rules)], ['Consent topic', text(a.topic)]]));
    data.partners.filter(p => partnerStage(p, today) === 'Under review').forEach(p => add('partners', 'Partner', p, text(p.name), 0, MANAGER, `${MANAGER} (waiting)`, [['Kind', text(p.category)], ['Service', text(p.services)]], []));
    data.transfers.filter(t => t.status === 'Pending Approval').forEach(t => add('transfers', 'Budget transfer', t, `${text(t.from)} to ${text(t.to)}`, num(t.amount), text(t.stage) || MANAGER, `${text(t.stage) || MANAGER} (waiting)`, [['Reason', text(t.reason)]], []));
    data.events.filter(e => e.approvalStatus === 'Pending Review' && e.approvalStage !== 'Approved').forEach(e => {
      const atFinance = e.approvalStage === 'Finance Review';
      add('events', 'Event', e, text(e.title), num(e.budget), atFinance ? 'Finance' : MANAGER, atFinance ? `${MANAGER} approved → Finance (waiting, decided in Event Finance) → Main Manager` : `${MANAGER} (waiting) → Finance → Main Manager`, [['Starts', dayText(e.startDate)]], [], atFinance);
    });
    // The newest decision of each record that is not waiting again.
    const stillOpen = new Set(waiting.map(r => r.recordId));
    const decided = new Map<string, Rec>();
    [...data.approvals].sort((a, b) => text(b.date).localeCompare(text(a.date))).forEach(a => { if (!stillOpen.has(text(a.refId)) && !decided.has(text(a.refId))) decided.set(text(a.refId), a); });
    const done = [...decided.values()].map((a): Item => ({
      id: text(a.id), recordId: text(a.refId), ref: text(a.refId), title: text(a.refTitle) || text(a.refId), type: text(a.refType), area: '', by: text(a.requester), amount: num(a.amount), since: sentAt(a.refId, text(a.date)),
      status: (['Approved', 'Returned', 'Rejected'].includes(text(a.decision)) ? a.decision : 'Approved') as Item['status'], decidedAt: text(a.date), decidedBy: text(a.actor), reason: text(a.reason), chain: `${text(a.stage) || MANAGER} · ${text(a.decision).toLowerCase()}`, facts: [],
    }));
    return [...waiting.sort((a, b) => a.since.localeCompare(b.since)), ...done];
  }, [data, today, decides]);

  const config = useMemo<PageConfig<Item>>(() => {
    const decide = async (r: Item, action: 'approve' | 'return' | 'reject', message: string, reason = ''): Promise<Saved> => {
      if (r.area !== 'events') return save(r.area, { action, id: r.recordId, reason }, message);
      const result = await post('/api/events?action=approve', { table: 'events', id: r.recordId, decision: { approve: 'Approved', return: 'Returned for Revision', reject: 'Rejected' }[action], comments: reason, eventId: r.recordId, eventTitle: r.title }, message);
      if (!result.error) await reload();
      return result;
    };
    const mine = (r: Item) => r.status === 'Waiting for me';
    const waiting = (r: Item) => !open(r) ? '—' : !r.since ? '—' : iso(r.since) === today ? 'Today' : `${plural(oldest([{ at: r.since }], 'at', today), 'day')}${r.status === 'With Finance' ? ' at Finance' : ''}`;
    const others = rows.some(r => r.status === 'With others');
    return {
      title: 'Approvals', purpose: 'Marketing · campaigns, posts, media, spend and event proposals waiting for a decision',
      crumb: 'Approvals', home: HOME, icon: 'checks', titleFirst: true, onRefresh: reload,
      idOf: r => r.id, detailRef: r => r.ref, detailTitle: r => r.title, statusOf: r => r.status, statusTone: TONE, dateOf: r => iso(r.decidedAt || r.since),
      searchText: r => [r.title, r.type, r.ref, person(r.by), r.status].join(' '),
      listTitle: 'Waiting', emptyText: 'Nothing is waiting for a decision.', noAllTab: true,
      columns: [
        { key: 'title', label: 'Item' }, { key: 'type', label: 'Type' }, { key: 'by', label: 'Requested by', kind: 'person', value: r => person(r.by) }, { key: 'amount', label: 'Amount', kind: 'money' },
        { key: 'waiting', label: 'Waiting', value: waiting }, { key: 'status', label: 'Status', kind: 'status' },
      ],
      kpis: list => {
        const me = list.filter(mine);
        const wait = oldest(me as unknown as Rec[], 'since', today);
        const atFinance = list.filter(r => r.status === 'With Finance');
        const passed = list.filter(r => r.status === 'Approved' && iso(r.decidedAt).startsWith(month));
        const back = list.filter(r => ['Returned', 'Rejected'].includes(r.status));
        const hours = (of: Item[]) => of.filter(r => r.decidedAt && r.since).map(r => (Date.parse(r.decidedAt) - Date.parse(r.since)) / 86400000).filter(n => Number.isFinite(n) && n >= 0);
        const speed = hours(list);
        const posts = hours(list.filter(r => r.type === 'Post'));
        const waitingNow = list.filter(open);
        return [
          { label: 'Waiting for me', value: String(me.length), note: me.length ? wait ? `Oldest ${plural(wait, 'day')}` : 'Decide today' : 'Nothing waiting', tone: me.length ? 'at' : 'ok', icon: 'inbox', tab: 'Waiting for me' },
          { label: 'With Finance', value: String(atFinance.length), note: atFinance.length ? short(sum(atFinance, r => r.amount)) : 'None', tone: 'in', icon: 'bank', tab: 'With Finance' },
          { label: 'Approved this month', value: String(passed.length), note: passed.length ? short(sum(passed, r => r.amount)) : 'None yet', tone: 'ok', icon: 'check', tab: 'Approved' },
          { label: 'Returned', value: String(back.length), note: back[0]?.reason || 'None returned', tone: back.length ? 'cr' : 'ok', icon: 'undo', tab: 'Returned' },
          { label: 'Average time', value: speed.length ? `${average(speed).toFixed(1)} days` : '—', note: posts.length ? average(posts) < 1 ? 'Posts same day' : `Posts ${average(posts).toFixed(1)} days` : 'From sent to decided', tone: !speed.length ? 'nu' : average(speed) > 3 ? 'cr' : 'ok', icon: 'clock' },
          { label: 'Value waiting', value: short(sum(waitingNow, r => r.amount)), note: `${plural(waitingNow.length, 'item')} open`, tone: 'nu', icon: 'coins' },
        ];
      },
      tabs: [
        { label: 'Waiting for me', match: mine }, { label: 'With Finance', match: r => r.status === 'With Finance' }, ...(others ? [{ label: 'With others', match: (r: Item) => r.status === 'With others' }] : []),
        { label: 'Approved', match: r => r.status === 'Approved' }, { label: 'Returned', match: r => ['Returned', 'Rejected'].includes(r.status) },
      ],
      firstTab: 'Waiting for me',
      filters: [
        { key: 'type', label: 'Type', value: r => r.type },
        { key: 'amount', label: 'Amount', value: r => !r.amount ? 'No amount' : r.amount > 50000 ? 'Over AED 50K' : r.amount >= 10000 ? 'AED 10K to 50K' : 'Under AED 10K', options: ['No amount', 'Under AED 10K', 'AED 10K to 50K', 'Over AED 50K'] },
      ],
      flow: ['Submitted', MANAGER, 'Finance', 'Approved'], flowStage: r => r.status === 'Approved' ? 'Approved' : r.status === 'With Finance' || r.chain.includes('Finance (waiting') ? 'Finance' : open(r) ? r.chain.startsWith('Finance') ? 'Finance' : MANAGER : 'Submitted',
      actions: [
        { label: 'Approve', tone: 'primary', show: mine, run: r => decide(r, 'approve', 'Approved') },
        { label: 'Return', show: mine, ask: { title: 'Return for changes', submit: 'Return', fields: REASON }, run: (r, v) => decide(r, 'return', 'Returned', v?.reason) },
        { label: 'Reject', tone: 'danger', show: mine, ask: { title: 'Reject', submit: 'Reject', fields: REASON }, run: (r, v) => decide(r, 'reject', 'Rejected', v?.reason) },
      ],
      documents: row => page.extras().documents({ id: row.recordId }),
      history: row => {
        const kept = page.extras().history({ id: row.recordId });
        return kept.length ? kept : row.since ? [{ title: 'Sent for a decision', meta: `${person(row.by)} · ${stampText(row.since)}` }] : [];
      },
      more: r => [
        ['Ref', r.ref], ['Approval chain', r.chain], ...r.facts,
        ...(r.decidedAt ? [['Decided by', `${r.decidedBy} · ${stampText(r.decidedAt)}${r.since ? ` · after ${gapText(r.since, r.decidedAt)}` : ''}`] as [string, string]] : []), ...(r.reason ? [['Reason given', r.reason] as [string, string]] : []),
      ],
    };
  }, [page, rows, today, month, person, save, reload]);

  return <ProtoV2 label="Marketing approvals"><PageV2 config={config} rows={rows} loading={page.loading} error={page.error || undefined} /></ProtoV2>;
}
