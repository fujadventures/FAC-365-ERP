'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiFetch } from '@/lib/api-client';
import { navigateTo } from '@/lib/erp-routes';
import { SCORE_KEYS, SCORE_LABELS, whatIf, type ProjectRequest } from '@/lib/project-requests';
import { HOME, aed, aedShort, dayText, isMe, notesFrom, useProjectsV2 } from './shared';

/*
 * Projects · Project Requests in the approved design (06-Projects--requests.html).
 * Requests live in project_requests; every change goes through
 * /api/projects/requests. Sending a request for approval creates its linked
 * draft project, which then follows the normal approval chain.
 */

type Req = ProjectRequest & { rank: number; score: number; cumulative: number | null; aboveLine: boolean; projectStage?: string; projectCode?: string };

const TONE: Record<string, Tone> = { Draft: 'nu', Scoring: 'in', 'In approval': 'in', Approved: 'ok', Parked: 'at', Rejected: 'cr' };
const FLOW = ['Draft', 'Scoring', 'Department Manager', 'Finance', 'Strategic', 'Final Approval', 'Becomes a project'];
const STAGE_FLOW: Record<string, string> = { 'dept-manager': 'Department Manager', finance: 'Finance', strategic: 'Strategic', final: 'Final Approval' };
const API = '/api/projects/requests';

export default function RequestsV2() {
  const { user, today, staff, post, notice, setNotice } = useProjectsV2();
  const [rows, setRows] = useState<Req[]>([]);
  const [fund, setFund] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [left, setLeft] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(API);
      const d = await r.json().catch(() => null);
      if (!r.ok) { setNotice({ text: d?.error || 'Could not load project requests.', tone: 'cr' }); return; }
      setRows(d.requests as Req[]); setFund(d.fund ?? null);
    } catch { setNotice({ text: 'Could not reach the server.', tone: 'cr' }); }
    finally { setLoading(false); }
  }, [setNotice]);
  useEffect(() => { void load(); }, [load]);

  const act = useCallback(async (r: Req, action: string, fields: Record<string, unknown> = {}, done?: string) => {
    const res = await post<{ projectId?: string }>(API, { action, id: r.id, expected: r.status, fields }, done);
    if (res) await load();
    return res;
  }, [post, load]);

  const ranked = useMemo(() => rows.filter(r => r.rank > 0).sort((a, b) => a.rank - b.rank), [rows]);
  const line = useMemo(() => new Map(whatIf(ranked, left, fund).map(w => [w.id, w])), [ranked, left, fund]);
  const flowAt = (r: Req) => {
    if (r.status === 'Approved') return 'Becomes a project';
    if (r.status === 'In approval') return STAGE_FLOW[String(r.projectStage)] ?? 'Department Manager';
    return r.status === 'Scoring' ? 'Scoring' : 'Draft';
  };

  const config = useMemo<PageConfig<Req>>(() => ({
    title: 'Project Requests',
    purpose: 'Projects · new project ideas with a business case. Each is scored the same way, then the best go for approval',
    crumb: 'Project Requests',
    home: HOME,
    reportSection: 'Projects',
    icon: 'inbox',
    titleFirst: true,
    idOf: r => r.id,
    detailRef: r => String(r.ref || r.id),
    detailTitle: r => r.title,
    statusOf: r => r.status,
    statusTone: TONE,
    flow: FLOW,
    flowAt,
    searchText: r => [r.title, r.ref, r.requestedBy, r.dept, r.problem].join(' '),
    listTitle: 'Requests',
    emptyText: 'No project requests yet. Use New request to add one.',
    dateOf: r => String(r.submittedAt || r.createdAt || ''),
    columns: [
      { key: 'title', label: 'Request' },
      { key: 'ref', label: 'Ref', kind: 'ref', value: r => String(r.ref || '—') },
      { key: 'requestedBy', label: 'Requested by', kind: 'person', value: r => String(r.requestedBy || '—') },
      { key: 'dept', label: 'Department', value: r => String(r.dept || '—') },
      { key: 'estimate', label: 'Estimate', kind: 'money', value: r => (Number(r.estimate) ? aed(Number(r.estimate)) : '—') },
      { key: 'score', label: 'Score', kind: 'num', value: r => (r.status === 'Draft' ? '—' : String(r.score)) },
      { key: 'rank', label: 'Rank', kind: 'num', value: r => (r.rank ? String(r.rank) : '—') },
      { key: 'submittedAt', label: 'Submitted', kind: 'date', value: r => dayText(r.submittedAt) },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    kpis: list => {
      const open = list.filter(r => ['Draft', 'Scoring', 'In approval'].includes(r.status));
      const asked = open.reduce((s, r) => s + (Number(r.estimate) || 0), 0);
      const scored = list.filter(r => r.status !== 'Draft' && r.status !== 'Rejected');
      const avg = scored.length ? Math.round(scored.reduce((s, r) => s + r.score, 0) / scored.length) : NaN;
      const year = today.slice(0, 4);
      const approved = list.filter(r => r.status === 'Approved' && String(r.submittedAt || r.createdAt || '').startsWith(year));
      const parked = list.filter(r => r.status === 'Parked');
      return [
        { label: 'Open requests', value: String(open.length), note: `${list.length} in total`, tone: 'in', icon: 'inbox' },
        { label: 'Asked for', value: asked ? aedShort(asked) : '—', note: fund !== null ? `${aedShort(fund)} left in the capital fund` : 'No capital fund line in Finance', tone: fund !== null && asked > fund ? 'at' : 'nu', icon: 'wallet' },
        { label: 'Average score', value: Number.isNaN(avg) ? '—' : `${avg} / 100`, note: 'Four questions, 25 points each', tone: 'nu', icon: 'target' },
        { label: 'Waiting approval', value: String(list.filter(r => r.status === 'In approval').length), note: 'In the approval chain', tone: 'in', icon: 'clock', tab: 'In approval' },
        { label: 'Approved this year', value: String(approved.length), note: approved.length ? `${aedShort(approved.reduce((s, r) => s + Number(r.lockedBudget ?? r.estimate ?? 0), 0))} approved` : 'None yet', tone: 'ok', icon: 'check', tab: 'Approved' },
        { label: 'Parked', value: String(parked.length), note: parked.length ? 'Can be taken up again' : 'None parked', tone: parked.length ? 'at' : 'nu', icon: 'flag', tab: 'Parked' },
      ];
    },
    panels: () => (
      <>
        <article className="pn">
          <header className="ph"><span className="pic"><Icon name="target" size={19} /></span><div><h3>How a request is scored</h3><p>Four questions, 25 points each</p></div></header>
          <ul className="ls">
            {SCORE_KEYS.map(k => (
              <li key={k}><span className="li in"><Icon name="check" size={17} /></span><div className="lt"><strong>{SCORE_LABELS[k]} · 25</strong><small>{{
                fit: 'How well it serves an approved strategic goal',
                value: 'Visitors, income or savings it brings',
                risk: 'Lower risk scores higher (permits, sea, weather, safety)',
                urgency: 'What happens if it waits a year',
              }[k]}</small></div></li>
            ))}
          </ul>
        </article>
        <article className="pn">
          <header className="ph"><span className="pic"><Icon name="chart" size={19} /></span><div><h3>Asked for vs money left</h3><p>{fund !== null ? `Ranked by score · money left ${aedShort(fund)}` : 'No capital fund line for Projects in Finance yet'}</p></div></header>
          {ranked.length ? (
            <div className="tw"><table className="t"><thead><tr><th>Rank</th><th>Request</th><th className="r">Score</th><th className="r">Asked for</th><th className="r">Running total</th><th>What-if</th></tr></thead><tbody>
              {ranked.map((r, i) => {
                const w = line.get(r.id);
                const prev = ranked.slice(0, i).filter(x => line.has(x.id)).pop();
                const cut = fund !== null && w && !w.aboveLine && (!prev || line.get(prev.id)?.aboveLine);
                return [
                  cut ? <tr key={r.id + 'cut'} className="pj-wl"><td colSpan={6}><div><small>Money left · {aedShort(fund ?? 0)}</small></div></td></tr> : null,
                  <tr key={r.id}>
                    <td>{r.rank}</td><td>{r.title}</td><td className="r">{r.score}</td><td className="r">{aed(Number(r.estimate) || 0)}</td>
                    <td className="r">{w ? aed(w.cumulative) : '—'}</td>
                    <td><label className="pj-tg"><input type="checkbox" checked={!left.includes(r.id)} aria-label={`Include ${r.title} in the what-if`}
                      onChange={e => setLeft(l => e.target.checked ? l.filter(x => x !== r.id) : [...l, r.id])} />{left.includes(r.id) ? 'Out' : 'In'}</label></td>
                  </tr>,
                ];
              })}
            </tbody></table></div>
          ) : <p className="muted">Ranked requests show here once they are scored.</p>}
          <p className="fnote"><Icon name="info" size={15} />What-if ticks change nothing; they only show what fits the money left.</p>
        </article>
      </>
    ),
    tabs: ['Draft', 'Scoring', 'In approval', 'Approved', 'Parked', 'Rejected'].map(s => ({ label: s, match: (r: Req) => r.status === s })),
    filters: [
      { key: 'dept', label: 'Department', value: r => String(r.dept || '—') },
      { key: 'requestedBy', label: 'Requested by', value: r => String(r.requestedBy || '—') },
    ],
    views: [
      { label: 'Table' },
      { label: 'Cards', render: (list, open) => list.length ? (
        <div className="ccg">{list.map(r => (
          <div className="cc" key={r.id} role="button" tabIndex={0} onClick={() => open(r)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(r); } }}>
            <div className="ccb"><div className="kt"><b>{r.title}</b><span className={`pill ${TONE[r.status] || 'nu'}`}>{r.status}</span></div>
              <div className="ccm"><span>{r.ref}</span><span>{r.requestedBy}</span><span>{Number(r.estimate) ? aedShort(Number(r.estimate)) : 'No estimate'}</span><span>Score {r.status === 'Draft' ? '—' : r.score}</span></div></div>
          </div>
        ))}</div>
      ) : <div className="empty"><b>No requests match</b></div> },
    ],
    more: r => [
      ['Score breakdown', r.status === 'Draft' ? 'Not scored yet' : SCORE_KEYS.map(k => `${SCORE_LABELS[k]} ${r[k] ?? '—'}`).join(' · ')],
      ['Team needed', String(r.team || '—')],
      ['Problem it solves', String(r.problem || '—')],
      ['Expected benefit', String(r.benefit || '—')],
      ['Time needed', r.months ? `${r.months} months` : '—'],
      ['Linked project', r.projectId ? `${r.projectCode || r.projectId}${r.projectStage === 'draft' ? ' · draft: complete its brief and submit it in Projects & Portfolio' : ''}` : '—'],
      ['Approved budget (locked)', r.lockedBudget != null ? aed(Number(r.lockedBudget)) : '—'],
      ['Cut line', r.rank ? (line.get(r.id)?.aboveLine ? 'Fits the money left' : fund === null ? 'No fund line' : 'Over the money left') : '—'],
      ...(r.parkedReason ? [['Parked because', String(r.parkedReason)] as [string, string]] : []),
      ...(r.rejectedReason ? [['Rejected because', String(r.rejectedReason)] as [string, string]] : []),
    ],
    actions: [
      { label: 'Score', tone: 'primary', show: r => staff && ['Draft', 'Scoring'].includes(r.status),
        ask: { title: 'Score request', submit: 'Save score', note: 'Each question is scored from 0 to 25.',
          fields: SCORE_KEYS.map(k => ({ name: k, label: `${SCORE_LABELS[k]} (0–25)`, kind: 'number' as const, required: true })),
          initial: r => Object.fromEntries(SCORE_KEYS.map(k => [k, r[k] == null ? '' : String(r[k])])) },
        run: (r, v) => void act(r, 'score', v || {}, 'Score saved') },
      { label: 'Send for approval', tone: 'primary', show: r => staff && r.status === 'Scoring',
        run: r => void act(r, 'send', {}, 'Sent for approval. A draft project was created and linked.') },
      { label: 'Park', show: r => staff && ['Draft', 'Scoring'].includes(r.status),
        ask: { title: 'Park request', submit: 'Park', fields: [{ name: 'reason', label: 'Why is it parked?', kind: 'textarea', required: true }] },
        run: (r, v) => void act(r, 'park', { reason: v?.reason }, 'Request parked') },
      { label: 'Take up again', show: r => staff && r.status === 'Parked', run: r => void act(r, 'resume', {}, 'Request back in scoring') },
      { label: 'Reject', tone: 'danger', show: r => staff && ['Draft', 'Scoring', 'Parked'].includes(r.status),
        ask: { title: 'Reject request', submit: 'Reject', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
        run: (r, v) => void act(r, 'reject', { reason: v?.reason }, 'Request rejected') },
      { label: 'Open project', show: r => !!r.projectId, run: r => navigateTo('/projects/projects?project=' + encodeURIComponent(String(r.projectId))) },
    ],
    canEdit: r => (staff || isMe(user, r.requestedBy) || isMe(user, r.createdBy)) && ['Draft', 'Scoring', 'Parked'].includes(r.status),
    canDelete: () => 'Requests are kept for the record. Reject or park instead.',
    notes: notesFrom(notice),
    createLabel: 'New request',
    onCreate: () => {},
    form: {
      title: 'New request',
      submit: 'Save request',
      flowNote: 'The Projects team scores it, ranks it and sends the best for approval.',
      sections: [{ legend: 'Request', fields: [
        { name: 'title', label: 'Title', required: true, wide: true },
        { name: 'dept', label: 'Department', kind: 'select', options: [String(user?.dept || 'Projects')] },
        { name: 'problem', label: 'Problem it solves', kind: 'textarea', required: true, wide: true },
        { name: 'benefit', label: 'Expected benefit', kind: 'textarea', required: true, wide: true },
        { name: 'estimate', label: 'Estimated cost (AED)', kind: 'money', required: true },
        { name: 'months', label: 'Time needed (months)', kind: 'number' },
        { name: 'team', label: 'Team needed', wide: true },
        { name: 'businessCase', label: 'Business case', kind: 'textarea', wide: true },
      ] }],
      onSubmit: v => { void post(API, { action: 'create', fields: { ...v, estimate: Number(v.estimate || 0), months: Number(v.months || 0) } }, 'Request saved').then(r => { if (r) void load(); }); },
    },
    onRefresh: load,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [rows, fund, line, left, staff, user, notice, today]);

  return (
    <ProtoV2 label="Project Requests" theme="projects">
      <PageV2 config={config} rows={rows} loading={loading} />
    </ProtoV2>
  );
}
