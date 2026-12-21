'use client';

import { useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { slaDueDate } from '@/data/it';
import { PAUSED_STATUSES, pickTechnician, priorityFromMatrix, suggestArticles } from '@/lib/it-service-desk';
import { useIt, useItSetting, uid, nowStr, today, nextRef, saveNewItRecord } from './shared';
import type { ITTicket, ITTicketComment, ITProblem, ITSLAEvent } from './shared';
import { useItAssets } from './AssetsView';
import { TicketDetail } from './TicketsView';

/*
 * IT · Tickets in the approved design (08-IT--tickets.html).
 * Rows are the real `tickets` table. Every change to a ticket goes through the
 * IT workflow (PATCH /api/it), which checks the status moves; only a new
 * ticket is saved straight to /api/data, as the server requires.
 */

const STAGE: Record<string, string> = {
  New: 'New', Assigned: 'Assigned', 'In Progress': 'In progress',
  'Pending User': 'Waiting on user', 'Pending Vendor': 'Waiting on vendor', 'Pending Change': 'Waiting on change',
  Resolved: 'Resolved', Closed: 'Closed', Cancelled: 'Cancelled',
};
const TONE: Record<string, Tone> = {
  New: 'nu', Assigned: 'in', 'In progress': 'in', 'Waiting on user': 'at', 'Waiting on vendor': 'at',
  'Waiting on change': 'at', Resolved: 'ok', Closed: 'ok', Cancelled: 'cr',
};
const DONE = ['Resolved', 'Closed', 'Cancelled'];
const CATEGORIES = ['Hardware', 'Software', 'Network', 'Access', 'Email', 'Printer'];
const IMPACTS = ['One person', 'A team', 'Whole site', 'Visitors'];

/* IT stamps are UTC: ISO with Z, or "YYYY-MM-DD HH:mm" written by nowStr() and slaDueDate(). */
const parse = (s?: string) => {
  if (!s) return NaN;
  if (s.includes('T')) return new Date(s).getTime();
  return new Date(`${s.length <= 10 ? `${s}T00:00` : s.replace(' ', 'T')}Z`).getTime();
};
const span = (ms: number) => {
  const m = Math.round(Math.abs(ms) / 60000);
  if (m >= 1440) { const d = Math.round(m / 1440); return `${d} day${d === 1 ? '' : 's'}`; }
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} m`;
};
/* Short ticket number for the table; the full id stays on the record and in search. */
const refOf = (t: ITTicket) => t.ticketNo || t.id.replace(/^TKT-\d+-/, 'TKT-');

export default function TicketsV2() {
  const it = useIt();
  const ds = it.datasets.tickets;
  const assets = useItAssets().rows;
  const [autoAssign] = useItSetting('autoAssign', 'on');
  const [detailId, setDetailId] = useState<string | null>(null);
  const me = it.currentUser?.name || it.currentUser?.username || '';
  const mine = (t: ITTicket) => [t.requester, t.createdBy].some(v => v && [it.currentUser?.name, it.currentUser?.username].includes(v));

  const rows = useMemo(
    () => [...ds.rows].sort((a, b) => String(b.updatedDate || b.createdDate || '').localeCompare(String(a.updatedDate || a.createdDate || ''))),
    [ds.rows],
  );

  /* Exact resolve time from the status history; the record keeps only the day. */
  const resolvedAtOf = (t: ITTicket) => [...it.datasets.slaEvents.rows].reverse().find(e => e.ticketId === t.id && e.event === 'Resolved')?.date || t.resolvedDate || t.closedDate;
  /* Start time: the 'created' event, else the ticket's earliest event (fulfilment tickets), else its date. */
  const startOf = (t: ITTicket) => {
    const evs = it.datasets.slaEvents.rows.filter(e => e.ticketId === t.id);
    const created = evs.find(e => e.event === 'created')?.date;
    if (created) return created;
    const first = evs.map(e => e.date).filter(Boolean).sort((a, b) => parse(a) - parse(b))[0];
    return first || t.createdDate;
  };
  const slaLeft = (t: ITTicket) => {
    if (DONE.includes(t.status)) return '—';
    if (PAUSED_STATUSES.includes(t.status)) return 'Paused';
    const due = parse(t.resolutionDue || t.dueDate);
    if (Number.isNaN(due)) return '—';
    const left = due - Date.now();
    return left < 0 ? `Breached ${span(left)}` : span(left);
  };
  const breached = (t: ITTicket) => !DONE.includes(t.status) && !PAUSED_STATUSES.includes(t.status) && parse(t.resolutionDue || t.dueDate) < Date.now();

  /* One ticket change through the IT workflow; the server checks the move. */
  const change = async (t: ITTicket, fields: Record<string, unknown>, done: string) => {
    const patch = await it.workflow({ kind: 'ticket', id: t.id, expected: t.status, action: 'Update ticket', fields });
    if (!patch) return false;
    ds.setRows(prev => prev.map(x => (x.id === t.id ? { ...x, ...patch } : x)));
    it.audit(done, 'tickets', t.id, String(fields.status || fields.priority || fields.assignee || ''));
    return true;
  };
  const note = (t: ITTicket, body: string, role: ITTicketComment['role'] = 'internal') => {
    const c: ITTicketComment = { id: `ITC-${uid()}`, ticketId: t.id, author: me, role, body, date: nowStr() };
    it.datasets.comments.setRows(prev => [...prev, c]);
    it.datasets.comments.pushRow(c);
  };
  const slaEvent = (t: ITTicket, event: string, details: string) => {
    const ev: ITSLAEvent = { id: `ITSLE-${uid()}`, ticketId: t.id, event, date: nowStr(), details };
    it.datasets.slaEvents.setRows(prev => [...prev, ev]);
    it.datasets.slaEvents.pushRow(ev);
  };
  const linkProblem = async (t: ITTicket, p: ITProblem) => {
    if (!(await change(t, { problemRef: p.id }, 'ticket linked to problem'))) return;
    /* The problem keeps its own list too, so both pages agree. */
    if (!(p.relatedTickets || []).includes(t.id)) {
      const next = { ...p, relatedTickets: [...(p.relatedTickets || []), t.id] };
      it.datasets.problems.setRows(prev => prev.map(x => (x.id === p.id ? next : x)));
      it.datasets.problems.pushRow(next);
    }
  };

  const problemLabel = (p: ITProblem) => `${p.problemNo} · ${p.title}`;
  const problemOptions = it.datasets.problems.rows.filter(p => !['Fixed', 'Closed', 'Solved'].includes(p.status)).map(problemLabel);

  const config = useMemo<PageConfig<ITTicket>>(() => ({
    title: 'Tickets',
    purpose: 'IT · every fault with an SLA timer, the asset it affects, a suggested help article and the problem it may belong to',
    titleFirst: true,
    crumb: 'Tickets',
    home: { label: 'IT', href: '/it' },
    icon: 'ticket',
    idOf: t => t.id,
    detailRef: refOf,
    detailTitle: t => t.title,
    statusOf: t => t.status,
    stageOf: t => STAGE[t.status] || t.status,
    statusTone: TONE,
    dateOf: t => t.createdDate,
    searchText: t => [t.id, t.title, t.desc, t.category, t.priority, t.assignee, t.requester, t.location, t.assetRef].join(' '),
    listTitle: 'Tickets',
    listSub: 'Click a row to open it',
    emptyText: 'No tickets yet',
    columns: [
      { key: 'title', label: 'Issue' },
      { key: 'ref', label: 'Ticket', kind: 'ref', value: refOf },
      { key: 'category', label: 'Category', value: t => t.category || '—' },
      { key: 'priority', label: 'Priority', value: t => t.priority || '—' },
      { key: 'assignee', label: 'Assignee', kind: 'person', value: t => t.assignee || 'Not assigned' },
      { key: 'sla', label: 'SLA left', value: slaLeft },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    kpis: list => {
      const open = list.filter(t => !DONE.includes(t.status));
      const newToday = list.filter(t => t.createdDate?.slice(0, 10) === today()).length;
      const since = Date.now() - 30 * 86_400_000;
      const solved30 = list.filter(t => ['Resolved', 'Closed'].includes(t.status) && parse(resolvedAtOf(t)) >= since);
      const met = solved30.filter(t => !(parse(resolvedAtOf(t)) > parse(t.resolutionDue || t.dueDate)));
      const late = open.filter(breached).sort((a, b) => parse(a.resolutionDue || a.dueDate) - parse(b.resolutionDue || b.dueDate));
      const answered = list.filter(t => t.firstResponded);
      const avgFirst = answered.length
        ? answered.reduce((s, t) => s + Math.max(0, parse(t.firstResponded) - parse(startOf(t))), 0) / answered.length : NaN;
      const onTimeFirst = answered.filter(t => !(parse(t.firstResponded) > parse(t.responseDue))).length;
      const solved = list.filter(t => ['Resolved', 'Closed'].includes(t.status));
      const firstTime = solved.filter(t => !t.reopenedCount);
      const rated = list.filter(t => Number(t.rating) > 0);
      const avgRating = rated.length ? rated.reduce((s, t) => s + Number(t.rating), 0) / rated.length : NaN;
      return [
        { label: 'Open tickets', value: String(open.length), note: `${newToday} new today`, tone: 'in', icon: 'ticket', tab: 'All' },
        { label: 'SLA met · 30 days', value: solved30.length ? `${Math.round((met.length / solved30.length) * 100)}%` : '—', note: solved30.length ? `${met.length} of ${solved30.length} solved in time` : 'No tickets solved in 30 days', tone: solved30.length && met.length / solved30.length < 0.9 ? 'at' : 'ok', icon: 'check' },
        { label: 'SLA breached now', value: String(late.length), note: late.length ? `${late[0].title.slice(0, 28)} · ${span(Date.now() - parse(late[0].resolutionDue || late[0].dueDate))} over` : 'None over time', tone: late.length ? 'cr' : 'ok', icon: 'alert' },
        { label: 'First response', value: Number.isNaN(avgFirst) ? '—' : span(avgFirst), note: answered.length ? `${onTimeFirst} of ${answered.length} on time` : 'No replies yet', tone: answered.length && onTimeFirst < answered.length ? 'at' : 'ok', icon: 'clock' },
        { label: 'Solved first time', value: solved.length ? `${Math.round((firstTime.length / solved.length) * 100)}%` : '—', note: 'Not reopened', tone: 'ok', icon: 'checks', tab: 'Resolved' },
        { label: 'Requester rating', value: rated.length ? `${avgRating.toFixed(1)} / 5` : '—', note: `${rated.length} ${rated.length === 1 ? 'reply' : 'replies'}`, tone: rated.length && avgRating < 4 ? 'at' : 'ok', icon: 'star' },
      ];
    },
    notes: rows.filter(t => t.majorIncident && !DONE.includes(t.status)).map(t => ({
      tone: 'cr' as Tone,
      text: <>Major incident open: {t.title} ({refOf(t)}) since {startOf(t)}. Owner {t.assignee || 'not assigned yet'}.</>,
    })),
    tabs: [
      { label: 'Mine', match: t => t.assignee === me || mine(t) },
      { label: 'New', match: t => t.status === 'New' },
      { label: 'In progress', match: t => ['Assigned', 'In Progress'].includes(t.status) },
      { label: 'Waiting', match: t => PAUSED_STATUSES.includes(t.status) },
      { label: 'Resolved', match: t => ['Resolved', 'Closed'].includes(t.status) },
    ],
    filters: [
      { key: 'category', label: 'Category', value: t => t.category || '' },
      { key: 'priority', label: 'Priority', value: t => t.priority || '', options: ['Critical', 'High', 'Medium', 'Low'] },
      { key: 'assignee', label: 'Assignee', value: t => t.assignee || 'Not assigned' },
    ],
    extraButtons: it.isItAdmin ? [
      { label: 'Declare major incident', icon: 'alert', preset: { major: '1', impact: 'Whole site', urgency: 'High' } },
    ] : [],
    flow: ['New', 'Assigned', 'In progress', 'Resolved', 'Closed'],
    actions: [
      { label: 'Assign to me', tone: 'primary', show: t => it.isItAdmin && !DONE.includes(t.status) && t.assignee !== me,
        run: t => { void change(t, t.status === 'New' ? { assignee: me, status: 'Assigned' } : { assignee: me }, 'ticket assigned'); } },
      { label: 'Start work', tone: 'primary', show: t => it.isItAdmin && ['New', 'Assigned'].includes(t.status),
        run: t => { void change(t, { status: 'In Progress', firstResponded: 'yes', ...(t.assignee ? {} : { assignee: me }) }, 'ticket started'); } },
      { label: 'Wait on user', show: t => it.isItAdmin && ['Assigned', 'In Progress'].includes(t.status),
        ask: { title: 'Wait on the user', submit: 'Pause SLA', note: 'The SLA clock stops until work starts again.', fields: [{ name: 'reason', label: 'What do you need from the user?', kind: 'textarea', required: true }] },
        run: async (t, v) => { if (await change(t, { status: 'Pending User' }, 'ticket waiting on user')) { note(t, v?.reason || '', 'public'); slaEvent(t, 'paused', 'Waiting on user'); } } },
      { label: 'Wait on vendor', show: t => it.isItAdmin && t.status === 'In Progress',
        ask: { title: 'Wait on the vendor', submit: 'Pause SLA', note: 'The SLA clock stops until work starts again.', fields: [{ name: 'reason', label: 'Vendor and reference', kind: 'textarea', required: true }] },
        run: async (t, v) => { if (await change(t, { status: 'Pending Vendor' }, 'ticket waiting on vendor')) { note(t, v?.reason || ''); slaEvent(t, 'paused', 'Waiting on vendor'); } } },
      { label: 'Resume work', tone: 'primary', show: t => it.isItAdmin && PAUSED_STATUSES.includes(t.status),
        run: async t => { if (await change(t, { status: 'In Progress' }, 'ticket resumed')) slaEvent(t, 'resumed', 'SLA clock running again'); } },
      { label: 'Resolve', tone: 'primary', show: t => it.isItAdmin && ['In Progress', 'Pending User', 'Pending Vendor'].includes(t.status),
        ask: { title: 'Resolve ticket', submit: 'Resolve', fields: [
          { name: 'rootCause', label: 'Root cause', required: true },
          { name: 'resolutionNotes', label: 'What fixed it', kind: 'textarea', required: true },
        ], initial: t => ({ rootCause: t.rootCause || '', resolutionNotes: t.resolutionNotes || '' }) },
        run: async (t, v) => { if (await change(t, { status: 'Resolved', rootCause: v?.rootCause, resolutionNotes: v?.resolutionNotes }, 'ticket resolved')) it.notify('Ticket Updates', 'Ticket resolved', `${t.id} — ${t.title}`, t.id, 'tickets'); } },
      { label: 'Escalate', show: t => it.isItAdmin && !DONE.includes(t.status) && t.priority !== 'Critical',
        ask: { title: 'Escalate ticket', submit: 'Escalate', note: 'A new priority restarts the resolution time on that priority’s SLA.', fields: [
          { name: 'priority', label: 'New priority', kind: 'select', options: ['Critical', 'High', 'Medium'], required: true },
          { name: 'reason', label: 'Reason', kind: 'textarea', required: true },
        ] },
        run: async (t, v) => { if (await change(t, { priority: v?.priority }, 'ticket escalated')) { note(t, `Escalated to ${v?.priority}: ${v?.reason}`); slaEvent(t, 'escalated', `Priority ${t.priority} to ${v?.priority}`); } } },
      { label: 'Link to problem', show: t => it.isItAdmin && !t.problemRef && problemOptions.length > 0,
        ask: { title: 'Link to a problem', submit: 'Link', fields: [{ name: 'problem', label: 'Problem', kind: 'select', options: problemOptions, required: true }] },
        run: (t, v) => { const p = it.datasets.problems.rows.find(x => problemLabel(x) === v?.problem); if (p) void linkProblem(t, p); } },
      { label: 'Declare major incident', tone: 'danger', show: t => it.isItAdmin && !t.majorIncident && !DONE.includes(t.status),
        run: async t => { if (await change(t, { majorIncident: 1, ...(t.priority !== 'Critical' ? { priority: 'Critical' } : {}) }, 'major incident declared')) it.notify('Ticket Updates', 'Major incident declared', `${t.id} — ${t.title}`, t.id, 'tickets'); } },
      { label: 'End major incident', show: t => it.isItAdmin && !!t.majorIncident,
        run: t => { void change(t, { majorIncident: 0 }, 'major incident ended'); } },
      { label: 'Close', tone: 'primary', show: t => it.isItAdmin && t.status === 'Resolved',
        run: t => { void change(t, { status: 'Closed' }, 'ticket closed'); } },
      { label: 'Reopen', show: t => it.isItAdmin && t.status === 'Resolved',
        run: t => { void change(t, { status: 'In Progress' }, 'ticket reopened'); } },
      { label: 'Rate this ticket', tone: 'primary', show: t => mine(t) && ['Resolved', 'Closed'].includes(t.status) && !t.rating,
        ask: { title: 'How did we do?', submit: 'Send rating', fields: [
          { name: 'rating', label: 'Rating', kind: 'select', options: ['5 · Very good', '4 · Good', '3 · OK', '2 · Poor', '1 · Very poor'], required: true },
          { name: 'ratingComment', label: 'Comment', kind: 'textarea' },
        ] },
        run: async (t, v) => {
          const patch = await it.workflow({ kind: 'ticket', id: t.id, expected: t.status, action: 'Rate ticket', fields: { rating: Number(String(v?.rating || '').slice(0, 1)), ratingComment: v?.ratingComment || '' } });
          if (patch) ds.setRows(prev => prev.map(x => (x.id === t.id ? { ...x, ...patch } : x)));
        } },
      { label: 'Cancel ticket', tone: 'danger', show: t => it.isItAdmin && !DONE.includes(t.status) && t.status !== 'Pending Change',
        ask: { title: 'Cancel ticket', submit: 'Cancel ticket', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
        run: async (t, v) => { if (await change(t, { status: 'Cancelled' }, 'ticket cancelled')) note(t, `Cancelled: ${v?.reason}`); } },
      { label: 'Make help article', show: t => it.isItAdmin && ['Resolved', 'Closed'].includes(t.status) && !it.datasets.kb.rows.some(a => a.sourceTicket === t.id),
        ask: { title: 'Make a help article', submit: 'Send for review', note: 'The article goes to review before staff can see it.', fields: [
          { name: 'title', label: 'Title', required: true },
          { name: 'body', label: 'Steps', kind: 'textarea', required: true },
        ], initial: t => ({ title: t.title, body: t.resolutionNotes || '' }) },
        run: (t, v) => {
          const kb = it.datasets.kb;
          const articleNo = nextRef(kb.rows as unknown as Record<string, unknown>[], 'articleNo', 'KB-');
          const a = {
            id: `ITKB-${uid()}`, articleNo, title: v?.title || t.title, category: t.category || '', type: 'How-to',
            body: v?.body || '', tags: t.id, status: 'In review', version: 1, reviewDate: '', author: me,
            updatedDate: nowStr(), createdDate: today(), audience: 'Everyone', sourceTicket: t.id, views: 0, helpful: 0, notHelpful: 0,
          };
          kb.setRows(prev => [a, ...prev]);
          kb.pushRow(a);
          it.audit('knowledge article from ticket', 'it_kb_articles', articleNo, t.id);
        } },
      { label: 'Work log and notes', show: () => it.isItAdmin, run: t => setDetailId(t.id) },
    ],
    canEdit: () => it.isItAdmin,
    onEdit: t => setDetailId(t.id),
    canDelete: () => 'Tickets stay on record. Cancel the ticket instead.',
    bulkActions: it.isItAdmin ? [
      { label: 'Assign to me', icon: 'user', applies: t => ['New', 'Assigned'].includes(t.status),
        run: list => Promise.all(list.map(t => change(t, t.status === 'New' ? { assignee: me, status: 'Assigned' } : { assignee: me }, 'ticket assigned'))) },
      { label: 'Close', icon: 'check', applies: t => t.status === 'Resolved',
        run: list => Promise.all(list.map(t => change(t, { status: 'Closed' }, 'ticket closed'))) },
    ] : [],
    history: t => it.datasets.slaEvents.rows.filter(e => e.ticketId === t.id)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .map(e => ({ title: `${e.event[0]?.toUpperCase() ?? ''}${e.event.slice(1)}${e.details ? ' · ' + e.details : ''}`, meta: e.date })),
    documents: t => (t.files || []).map(f => ({ name: f.name, meta: f.size ? `${Math.max(1, Math.round(f.size / 1024))} KB` : 'Attached', href: f.data })),
    comments: t => it.datasets.comments.rows.filter(c => c.ticketId === t.id && (it.isItAdmin || c.role !== 'internal'))
      .map(c => ({ who: c.author, when: c.date, text: c.role === 'internal' ? `Internal · ${c.body}` : c.body })),
    onComment: (t, text) => note(t, text, 'public'),
    more: t => {
      const problem = it.datasets.problems.rows.find(p => p.id === t.problemRef || (p.relatedTickets || []).includes(t.id));
      return [
        ['Requester', `${t.requester || '—'}${t.requesterDept ? ' · ' + t.requesterDept : ''}`],
        ['Impact · urgency', `${t.impact || '—'} · ${t.urgency || '—'}`],
        ['Asset', t.assetRef || '—'],
        ['Location', t.location || '—'],
        ['Respond by', t.firstResponded ? `Answered ${String(t.firstResponded).slice(0, 16).replace('T', ' ')}` : t.responseDue || '—'],
        ['Resolve by', t.resolutionDue || t.dueDate || '—'],
        ['SLA paused', t.pausedMinutes ? span(t.pausedMinutes * 60000) : PAUSED_STATUSES.includes(t.status) ? 'Paused now' : '—'],
        ['Problem', problem ? `${problem.problemNo} · ${problem.title}` : '—'],
        ['Major incident', t.majorIncident ? 'Yes' : 'No'],
        ['Root cause', t.rootCause || '—'],
        ['What fixed it', t.resolutionNotes || '—'],
        ['Requester rating', t.rating ? `${t.rating} / 5${t.ratingComment ? ' · ' + t.ratingComment : ''}` : '—'],
        ['Description', (t.desc || '—').slice(0, 400)],
      ];
    },
    createLabel: 'New ticket',
    onCreate: () => {},
    form: {
      title: 'New ticket',
      sections: [{
        legend: 'Ticket',
        fields: [
          { name: 'title', label: 'Title', required: true, wide: true },
          { name: 'category', label: 'Category', kind: 'select', options: CATEGORIES, required: true },
          { name: 'impact', label: 'Impact', kind: 'select', options: IMPACTS, required: true },
          { name: 'urgency', label: 'Urgency', kind: 'select', options: ['Low', 'Medium', 'High'], required: true },
          { name: 'asset', label: 'Asset', kind: 'select', options: ['None', ...assets.map(a => [a.assetTag, a.name].filter(Boolean).join(' · ')).filter(Boolean)] },
          { name: 'location', label: 'Location' },
          { name: 'desc', label: 'Describe the problem', kind: 'textarea', required: true, wide: true },
          { name: 'files', label: 'Screenshot', kind: 'file', wide: true },
        ],
      }],
      submit: 'Log ticket',
      flowNote: 'New → Assigned → In progress → Resolved → Closed',
      hint: v => {
        const priority = v.impact && v.urgency ? priorityFromMatrix(v.impact, v.urgency) : '';
        const policy = it.datasets.slaPolicies.rows.find(p => p.priority === priority && p.active);
        const who = autoAssign === 'on' ? pickTechnician(it.technicians, ds.rows) : '';
        const articles = suggestArticles(`${v.title || ''} ${v.desc || ''}`, it.datasets.kb.rows);
        return (
          <>
            {v.major ? <p className="fnote"><Icon name="alert" size={15} />This ticket will be declared a major incident.</p> : null}
            {priority ? <p className="fnote"><Icon name="flag" size={15} />Priority {priority} (impact × urgency){policy ? ` · resolve within ${policy.resolutionHours} h` : ''}{who ? ` · goes to ${who}, who has the fewest open tickets` : ''}</p> : null}
            {articles.length ? (
              <p className="fnote"><Icon name="book" size={15} />These help articles may already answer it: {articles.map(a => `${a.articleNo} ${a.title}`).join(' · ')}</p>
            ) : null}
          </>
        );
      },
      onSubmit: v => {
        void (async () => {
          const priority = priorityFromMatrix(v.impact, v.urgency);
          const major = v.major === '1';
          const finalPriority = major ? 'Critical' : priority;
          const policy = it.datasets.slaPolicies.rows.find(p => p.priority === finalPriority && p.active);
          const biz = policy ? policy.businessHoursOnly === 1 : true;
          const start = nowStr();
          const resolutionDue = policy ? slaDueDate(start, policy.resolutionHours, biz) : '';
          let files: ITTicket['files'] = [];
          try { files = (JSON.parse(v.files || '[]') as { name: string; size: number; data: string }[]).map(f => ({ name: f.name, size: f.size, type: f.data.slice(5, f.data.indexOf(';')), data: f.data })); } catch { files = []; }
          const t: ITTicket = {
            id: 'TKT-' + uid().toUpperCase(), title: v.title.trim(), desc: v.desc || '', category: v.category,
            priority: finalPriority, impact: v.impact, urgency: v.urgency, status: 'New',
            requester: me || 'Unknown', requesterDept: it.currentUser?.dept, dept: it.currentUser?.dept,
            assignee: '', location: v.location || '', assetRef: v.asset && v.asset !== 'None' ? v.asset : '',
            createdDate: today(), dueDate: resolutionDue, resolutionDue,
            responseDue: policy ? slaDueDate(start, policy.responseHours, biz) : '',
            slaStatus: 'On Track', files, createdBy: it.currentUser?.username || me,
            updatedDate: start, updatedBy: me, ...(major ? { majorIncident: 1 } : {}),
          };
          try { await saveNewItRecord('tickets', t); }
          catch (error) { it.toast(error instanceof Error ? error.message : 'Could not create the ticket.'); return; }
          ds.setRows(prev => [t, ...prev]);
          slaEvent(t, 'created', 'SLA timer started');
          it.audit('ticket created', 'tickets', t.id, t.title);
          it.notify('Ticket Updates', major ? 'Major incident declared' : 'Ticket created', `${t.id} — ${t.title}`, t.id, 'tickets');
          /* Auto-assign: the technician with the fewest open tickets. */
          const who = autoAssign === 'on' ? pickTechnician(it.technicians, ds.rows) : '';
          if (who) {
            const patch = await it.workflow({ kind: 'ticket', id: t.id, expected: 'New', action: 'Update ticket', fields: { assignee: who, status: 'Assigned' } });
            if (patch) ds.setRows(prev => prev.map(x => (x.id === t.id ? { ...x, ...patch } : x)));
          }
        })();
      },
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, it, assets, autoAssign, me, problemOptions.join('|')]);

  const detail = detailId ? ds.rows.find(t => t.id === detailId) : null;
  return (
    <>
      <ProtoV2 label="Tickets">
        <PageV2 config={config} rows={rows} />
      </ProtoV2>
      {detail ? <TicketDetail ticket={detail} onClose={() => setDetailId(null)} /> : null}
    </>
  );
}

