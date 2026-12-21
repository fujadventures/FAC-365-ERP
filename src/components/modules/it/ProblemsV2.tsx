'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import Icon from '@/components/proto-v2/icons';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { useIt, uid, nowStr, today, nextRef } from './shared';
import type { ITKbArticle, ITProblem, ITTicket } from './shared';

/*
 * IT · Problems in the approved design (08-IT--problems.html).
 * Rows are the real `it_problems` table. A ticket and a problem are linked in
 * both places (ticket.problemRef and problem.relatedTickets); the page reads
 * the union so the two never disagree on screen.
 */

/* Older records used Open / Known Error / Fixed / Closed. */
const stageOf = (p: ITProblem): string => {
  switch (p.status) {
    case 'Open': return 'Investigating';
    case 'Known Error': return 'Known error';
    case 'Fixed': case 'Closed': return 'Solved';
    default: return p.status || 'Investigating';
  }
};
const TONE: Record<string, Tone> = {
  Investigating: 'at', 'Root cause found': 'in', 'Known error': 'at', 'Fix planned': 'in', Solved: 'ok',
};
const SYSTEMS = ['ERP', 'Email & Teams', 'Network & Wi-Fi', 'Website & booking', 'BioCloud attendance', 'Backups', 'CCTV'];
/* IT stamps are UTC: ISO with Z, or "YYYY-MM-DD HH:mm" from nowStr(). */
const parse = (s?: string) => (!s ? NaN : s.includes('T') ? new Date(s).getTime() : new Date(`${s.length <= 10 ? `${s}T00:00` : s.replace(' ', 'T')}Z`).getTime());

export default function ProblemsV2() {
  const it = useIt();
  const ds = it.datasets.problems;
  const tickets = it.datasets.tickets.rows;

  const linked = (p: ITProblem): ITTicket[] => {
    const ids = new Set(p.relatedTickets || []);
    return tickets.filter(t => ids.has(t.id) || t.problemRef === p.id);
  };
  const rows = useMemo(
    () => [...ds.rows].sort((a, b) => String(b.createdDate || '').localeCompare(String(a.createdDate || ''))),
    [ds.rows],
  );

  const save = (p: ITProblem, patch: Partial<ITProblem>, what: string) => {
    const next = { ...p, ...patch };
    ds.setRows(prev => prev.map(x => (x.id === p.id ? next : x)));
    ds.pushRow(next);
    it.audit(what, 'it_problems', p.problemNo, String(patch.status || ''));
  };
  const linkTicket = async (p: ITProblem, t: ITTicket) => {
    if (!t.problemRef) {
      const patch = await it.workflow({ kind: 'ticket', id: t.id, expected: t.status, action: 'Update ticket', fields: { problemRef: p.id } });
      if (!patch) return;
      it.datasets.tickets.setRows(prev => prev.map(x => (x.id === t.id ? { ...x, ...patch } : x)));
    }
    if (!(p.relatedTickets || []).includes(t.id)) save(p, { relatedTickets: [...(p.relatedTickets || []), t.id] }, 'ticket linked to problem');
  };
  const ticketLabel = (t: ITTicket) => `${t.id} · ${t.title}`;

  const config = useMemo<PageConfig<ITProblem>>(() => ({
    title: 'Problems',
    purpose: 'IT · the cause behind repeated tickets. A known error has a workaround the help desk can use until the fix',
    titleFirst: true,
    crumb: 'Problems',
    home: { label: 'IT', href: '/it' },
    icon: 'search',
    idOf: p => p.id,
    detailRef: p => p.problemNo,
    detailTitle: p => p.title,
    statusOf: p => p.status,
    stageOf,
    statusTone: TONE,
    dateOf: p => p.createdDate,
    searchText: p => [p.problemNo, p.title, p.system, p.owner, p.rootCause, p.workaround, p.summary].join(' '),
    listTitle: 'Problems',
    listSub: 'Click a row to open it',
    emptyText: 'No problems recorded yet',
    columns: [
      { key: 'title', label: 'Problem' },
      { key: 'ref', label: 'Ref', kind: 'ref', value: p => p.problemNo },
      { key: 'system', label: 'System', value: p => p.system || p.impactedServices || '—' },
      { key: 'linked', label: 'Linked tickets', kind: 'num', value: p => String(linked(p).length) },
      { key: 'owner', label: 'Owner', kind: 'person', value: p => p.owner || '—' },
      { key: 'rootCause', label: 'Root cause', value: p => p.rootCause || '—' },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    kpis: list => {
      const open = list.filter(p => stageOf(p) !== 'Solved');
      const linkedOpen = open.reduce((s, p) => s + linked(p).length, 0);
      const known = list.filter(p => stageOf(p) === 'Known error');
      const year = today().slice(0, 4);
      const solved = list.filter(p => stageOf(p) === 'Solved' && (p.resolutionDate || '').startsWith(year));
      /* Repeat tickets: tickets linked to any problem, this 30 days against the 30 before. */
      const linkedAll = tickets.filter(t => t.problemRef || list.some(p => (p.relatedTickets || []).includes(t.id)));
      const now = Date.now();
      const last = linkedAll.filter(t => parse(t.createdDate) >= now - 30 * 86_400_000).length;
      const before = linkedAll.filter(t => parse(t.createdDate) < now - 30 * 86_400_000 && parse(t.createdDate) >= now - 60 * 86_400_000).length;
      const change = before ? Math.round(((last - before) / before) * 100) : NaN;
      const found = list.filter(p => p.rootCauseDate && p.createdDate);
      const avgDays = found.length ? found.reduce((s, p) => s + Math.max(0, parse(p.rootCauseDate) - parse(p.createdDate)), 0) / found.length / 86_400_000 : NaN;
      const planned = list.filter(p => stageOf(p) === 'Fix planned');
      return [
        { label: 'Open problems', value: String(open.length), note: `${linkedOpen} ticket${linkedOpen === 1 ? '' : 's'} linked`, tone: open.length ? 'at' : 'ok', icon: 'search', tab: 'All' },
        { label: 'Known errors', value: String(known.length), note: known[0]?.kbRef ? `Workaround in ${known[0].kbRef}` : known.length ? 'Workaround on record' : 'None open', tone: 'at', icon: 'alert', tab: 'Known error' },
        { label: `Solved · ${year}`, value: String(solved.length), note: 'Root cause removed', tone: 'ok', icon: 'check', tab: 'Solved' },
        { label: 'Repeat tickets · 30 days', value: Number.isNaN(change) ? String(last) : `${change > 0 ? '+' : ''}${change}%`, note: Number.isNaN(change) ? 'Tickets linked to a problem' : `${last} against ${before} the 30 days before`, tone: !Number.isNaN(change) && change > 0 ? 'cr' : 'ok', icon: 'refresh' },
        { label: 'Average to root cause', value: Number.isNaN(avgDays) ? '—' : `${Math.max(1, Math.round(avgDays))} days`, note: found.length ? `${found.length} problem${found.length === 1 ? '' : 's'} measured` : 'No root cause recorded yet', tone: 'nu', icon: 'clock' },
        { label: 'Fixes planned', value: String(planned.length), note: 'Via change requests', tone: 'in', icon: 'tool', tab: 'Fix planned' },
      ];
    },
    panels: list => {
      const since = Date.now() - 90 * 86_400_000;
      const per = list.map(p => ({ p, n: linked(p).filter(t => parse(t.createdDate) >= since).length }))
        .filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 6);
      if (!per.length) {
        return (
          <article className="pn">
            <header className="ph">
              <span className="pic"><Icon name="chart" size={19} /></span>
              <div><h3>Tickets per cause · 90 days</h3><p>Repeated faults</p></div>
            </header>
            <dl className="dlg rdl"><dt>No linked tickets in 90 days</dt><dd>Link tickets to a problem to see repeats here</dd></dl>
          </article>
        );
      }
      return (
        <BarsPanel title="Tickets per cause · 90 days" sub="Repeated faults" icon="chart"
          items={per.map(({ p, n }, i) => ({ label: p.title, value: n, tone: (i === 0 ? 'cr' : i < 3 ? 'at' : 'ok') as Tone }))} />
      );
    },
    tabs: [
      ...['Investigating', 'Known error', 'Fix planned', 'Solved'].map(label => ({
        label, match: (p: ITProblem) => (label === 'Investigating' ? ['Investigating', 'Root cause found'].includes(stageOf(p)) : stageOf(p) === label),
      })),
    ],
    filters: [
      { key: 'system', label: 'System', value: p => p.system || p.impactedServices || '' },
      { key: 'owner', label: 'Owner', value: p => p.owner || '' },
    ],
    flow: ['Investigating', 'Root cause found', 'Known error', 'Fix planned', 'Solved'],
    actions: [
      { label: 'Add root cause', tone: 'primary', show: p => it.isItAdmin && ['Investigating', 'Root cause found'].includes(stageOf(p)),
        ask: { title: 'Root cause', submit: 'Save root cause', fields: [{ name: 'rootCause', label: 'What causes the tickets', kind: 'textarea', required: true }], initial: p => ({ rootCause: p.rootCause || '' }) },
        run: (p, v) => save(p, { rootCause: v?.rootCause || '', status: 'Root cause found', ...(p.rootCauseDate ? {} : { rootCauseDate: today() }) }, 'root cause found') },
      { label: 'Publish workaround', tone: 'primary', show: p => it.isItAdmin && ['Investigating', 'Root cause found'].includes(stageOf(p)),
        ask: { title: 'Publish a workaround', submit: 'Publish', note: 'The workaround is published as a help article, so the help desk can use it until the fix.', fields: [{ name: 'workaround', label: 'Steps the help desk can use now', kind: 'textarea', required: true }], initial: p => ({ workaround: p.workaround || '' }) },
        run: (p, v) => {
          const kb = it.datasets.kb;
          const articleNo = nextRef(kb.rows as unknown as Record<string, unknown>[], 'articleNo', 'KB-');
          const a: ITKbArticle = {
            id: `ITKB-${uid()}`, articleNo, title: `Workaround: ${p.title}`, category: p.system || 'Software', type: 'Workaround',
            body: v?.workaround || '', tags: p.problemNo, status: 'Approved', version: 1,
            reviewDate: new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10),
            author: it.currentUser?.name || '', updatedDate: nowStr(), createdDate: today(), audience: 'IT staff',
          };
          kb.setRows(prev => [a, ...prev]);
          kb.pushRow(a);
          save(p, { workaround: v?.workaround || '', knownError: 1, status: 'Known error', kbRef: articleNo }, 'workaround published');
        } },
      { label: 'Raise change', show: p => it.isItAdmin && ['Root cause found', 'Known error'].includes(stageOf(p)),
        ask: { title: 'Plan the fix', submit: 'Plan fix', note: 'Then raise the change request on the Changes page.', fields: [{ name: 'permanentFix', label: 'Planned fix', kind: 'textarea', required: true }], initial: p => ({ permanentFix: p.permanentFix || '' }) },
        run: (p, v) => { save(p, { permanentFix: v?.permanentFix || '', status: 'Fix planned' }, 'fix planned'); window.location.assign('/it/changes'); } },
      { label: 'Link ticket', show: p => it.isItAdmin && stageOf(p) !== 'Solved',
        ask: { title: 'Link a ticket', submit: 'Link', fields: [{ name: 'ticket', label: 'Ticket', kind: 'select', required: true, options: tickets.filter(t => !t.problemRef).map(ticketLabel) }] },
        run: (p, v) => { const t = tickets.find(x => ticketLabel(x) === v?.ticket); if (t) void linkTicket(p, t); } },
      { label: 'Close', tone: 'primary', show: p => it.isItAdmin && stageOf(p) !== 'Solved',
        ask: { title: 'Close problem', submit: 'Close', fields: [{ name: 'prevention', label: 'What stops it coming back', kind: 'textarea', required: true }], initial: p => ({ prevention: p.prevention || '' }) },
        run: (p, v) => save(p, { prevention: v?.prevention || '', status: 'Solved', knownError: 0, resolutionDate: today() }, 'problem solved') },
    ],
    canEdit: () => false,
    canDelete: () => 'Problems stay on record. Close the problem instead.',
    history: p => [
      { title: `Opened by ${p.owner || '—'}`, meta: p.createdDate },
      ...(p.rootCauseDate ? [{ title: 'Root cause found', meta: p.rootCauseDate }] : []),
      ...(p.kbRef ? [{ title: `Workaround published in ${p.kbRef}`, meta: '' }] : []),
      ...(p.resolutionDate ? [{ title: 'Solved', meta: p.resolutionDate }] : []),
    ].reverse(),
    more: p => [
      ['Ref', p.problemNo],
      ['System', p.system || p.impactedServices || '—'],
      ['Owner', p.owner || '—'],
      ['What we know', p.summary || '—'],
      ['Root cause', p.rootCause || '—'],
      ['Workaround', p.workaround ? `${p.workaround}${p.kbRef ? ' · ' + p.kbRef : ''}` : '—'],
      ['Planned fix', p.permanentFix || '—'],
      ['Prevention', p.prevention || '—'],
      ['Linked tickets', linked(p).map(t => t.id).join(', ') || '—'],
    ],
    createLabel: 'New problem',
    onCreate: () => {},
    form: {
      title: 'New problem',
      sections: [{
        legend: 'Problem',
        fields: [
          { name: 'title', label: 'Title', required: true, wide: true },
          { name: 'system', label: 'System', kind: 'select', options: [...new Set([...SYSTEMS, ...it.datasets.apps.rows.map(a => a.name).filter(Boolean)])], required: true },
          { name: 'owner', label: 'Owner', kind: 'select', options: it.technicians.filter(t => t !== 'IT Support'), required: true },
          { name: 'tickets', label: 'Linked tickets', kind: 'select', options: ['None', ...tickets.filter(t => !t.problemRef).map(ticketLabel)] },
          { name: 'summary', label: 'What we know', kind: 'textarea', required: true, wide: true },
        ],
      }],
      submit: 'Save',
      flowNote: 'Investigating → Root cause found → Known error → Fix planned → Solved',
      onSubmit: v => {
        const problemNo = nextRef(ds.rows as unknown as Record<string, unknown>[], 'problemNo', 'PRB-');
        const p: ITProblem = {
          id: `ITP-${uid()}`, problemNo, title: v.title.trim(), rootCause: '', impactedServices: v.system, system: v.system,
          owner: v.owner, workaround: '', permanentFix: '', knownError: 0, prevention: '', status: 'Investigating',
          relatedTickets: [], createdDate: today(), resolutionDate: '', summary: v.summary,
        };
        ds.setRows(prev => [p, ...prev]);
        ds.pushRow(p);
        it.audit('problem created', 'it_problems', problemNo, p.title);
        const t = tickets.find(x => ticketLabel(x) === v.tickets);
        if (t) void linkTicket(p, t);
      },
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, it, tickets]);

  return (
    <ProtoV2 label="Problems">
      <PageV2 config={config} rows={rows} />
    </ProtoV2>
  );
}
