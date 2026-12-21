'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import { apiFetch } from '@/lib/api-client';
import { navigateTo } from '@/lib/erp-routes';
import { openOutOfOffice } from '@/lib/approval-ui';
import type { InboxItem } from '@/lib/project-approval-inbox';
import { HOME, aed, aedShort, dayText, notesFrom, useProjectsV2 } from './shared';

/*
 * Projects · Approvals in the approved design (06-Projects--approvals.html).
 * One inbox: project approvals, stage gates and change requests (payment
 * certificates and timesheets join in Phase 2). Read from /api/projects/approvals;
 * decisions go to the existing routes, which check the approver again:
 * /api/projects/review (projects) and /api/projects/change-request (changes).
 */

type Guard = { stage: string; status: string; historyLength: number };
const TONE: Record<string, Tone> = { 'Waiting for me': 'at', 'With others': 'in', Approved: 'ok', Returned: 'cr' };
const BUCKET_TONE: Record<string, Tone> = { Overdue: 'cr', Today: 'at', 'Within 4 days': 'in', Later: 'nu', 'No due date': 'nu' };
const FLOW = ['Submitted', 'Department Manager', 'Finance', 'Strategic', 'Final Approval'];
const API = '/api/projects/approvals';

export default function ApprovalsV2() {
  const { projects, today, post, notice, setNotice } = useProjectsV2();
  const [items, setItems] = useState<InboxItem[]>([]);
  const [guards, setGuards] = useState<Record<string, Guard>>({});
  const [covering, setCovering] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(API);
      const d = await r.json().catch(() => null);
      if (!r.ok) { setNotice({ text: d?.error || 'Could not load approvals.', tone: 'cr' }); return; }
      setItems(d.items); setGuards(d.guards || {}); setCovering(d.coveringFor || []);
    } catch { setNotice({ text: 'Could not reach the server.', tone: 'cr' }); }
    finally { setLoading(false); }
  }, [setNotice]);
  useEffect(() => { void load(); }, [load]);

  const decide = useCallback(async (i: InboxItem, action: 'Approve' | 'Return' | 'Reject' | 'Delegate', v: Record<string, string> = {}) => {
    let ok: unknown = null;
    if (i.kind === 'Change request') {
      if (action === 'Return' || action === 'Delegate') { setNotice({ text: 'Change requests are approved or rejected. Use Reject with a reason to send it back.', tone: 'at' }); return; }
      ok = await post('/api/projects/change-request', { action: 'decide', id: i.id.replace(/^chg:/, ''), decision: action === 'Approve' ? 'Approved' : 'Rejected', reason: v.reason || '' },
        action === 'Approve' ? 'Change approved. A new baseline version was saved.' : 'Change rejected');
    } else {
      const g = guards[i.projectId];
      if (!g) { setNotice({ text: 'This item changed. Refresh before deciding.', tone: 'at' }); return; }
      /* A closure gate is decided with the workflow's closure actions. */
      const sent = i.kind === 'Stage gate' ? (action === 'Approve' ? 'Approve Closure' : action === 'Return' ? 'Return Closure' : '') : action;
      if (!sent) { setNotice({ text: 'A closure review is approved or returned.', tone: 'at' }); return; }
      ok = await post('/api/projects/review', {
        projectId: i.projectId, action: sent, reason: v.reason || '', comment: action === 'Delegate' ? (v.until || '') : (v.comment || ''), delegateTo: v.delegateTo || '',
        expectedStage: g.stage, expectedStatus: g.status, expectedHistoryLength: g.historyLength,
      }, { Approve: 'Approved', Return: 'Returned to the requester', Reject: 'Rejected', Delegate: `Delegated to ${v.delegateTo}` }[action]);
    }
    if (ok) await load();
  }, [guards, post, load, setNotice]);

  /* Average decision time: from submission to the first approval step, over the last 90 days. */
  const avgDays = useMemo(() => {
    const since = new Date(Date.parse(`${today}T00:00:00Z`) - 90 * 86400000).toISOString();
    const spans: number[] = [];
    for (const p of projects) {
      let h: { action?: string; date?: string }[] = [];
      try { const x = typeof p.workflowHistory === 'string' ? JSON.parse(p.workflowHistory) : p.workflowHistory; if (Array.isArray(x)) h = x; } catch { /* none */ }
      const sub = h.find(s => s.action === 'Submit' || s.action === 'Resubmit');
      const dec = h.find(s => ['Approve', 'Reject', 'Return'].includes(String(s.action)) && String(s.date || '') >= since);
      if (sub?.date && dec?.date && dec.date > sub.date) spans.push((Date.parse(dec.date) - Date.parse(sub.date)) / 86400000);
    }
    return spans.length ? spans.reduce((a, b) => a + b, 0) / spans.length : NaN;
  }, [projects, today]);

  const config = useMemo<PageConfig<InboxItem>>(() => ({
    title: 'Approvals',
    purpose: 'Projects · project approvals, stage gates, change requests, payments and timesheets waiting for a decision',
    crumb: 'Approvals',
    home: HOME,
    reportSection: 'Projects',
    icon: 'checks',
    titleFirst: true,
    idOf: i => i.id,
    detailRef: i => i.ref,
    detailTitle: i => i.title,
    statusOf: i => i.status,
    statusTone: TONE,
    flow: FLOW,
    flowAt: i => (i.stage === 'Final Approval' ? 'Final Approval' : FLOW.includes(i.stage) ? i.stage : i.status === 'Approved' ? 'Final Approval' : 'Submitted'),
    searchText: i => [i.title, i.ref, i.project, i.requestedBy, i.kind].join(' '),
    listTitle: 'Waiting',
    emptyText: 'Nothing waiting for a decision.',
    columns: [
      { key: 'title', label: 'Item' },
      { key: 'kind', label: 'Type' },
      { key: 'project', label: 'Project' },
      { key: 'amount', label: 'Amount', kind: 'money', value: i => (i.amount ? aed(i.amount) : '—') },
      { key: 'requestedBy', label: 'Requested by', kind: 'person', value: i => i.requestedBy || '—' },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    kpis: list => {
      const mine = list.filter(i => i.status === 'Waiting for me');
      const late = mine.filter(i => i.bucket === 'Overdue');
      const others = list.filter(i => i.status === 'With others');
      const approved = list.filter(i => i.status === 'Approved');
      const returned = list.filter(i => i.status === 'Returned');
      const value = [...mine, ...others].reduce((s, i) => s + (i.amount || 0), 0);
      return [
        { label: 'Waiting for me', value: String(mine.length), note: late.length ? `${late.length} past due` : mine.length ? 'None past due' : 'Nothing to decide', tone: late.length ? 'cr' : mine.length ? 'at' : 'ok', icon: 'inbox', tab: 'Waiting for me' },
        { label: 'With others', value: String(others.length), note: 'At another approver', tone: 'in', icon: 'users', tab: 'With others' },
        { label: 'Approved this month', value: String(approved.length), note: 'Last 31 days', tone: 'ok', icon: 'check', tab: 'Approved' },
        { label: 'Returned', value: String(returned.length), note: returned.length ? 'Back with the requester' : 'None returned', tone: returned.length ? 'at' : 'nu', icon: 'undo', tab: 'Returned' },
        { label: 'Average time', value: Number.isNaN(avgDays) ? '—' : `${avgDays.toFixed(1)} days`, note: 'Submission to decision · 90 days', tone: 'nu', icon: 'clock' },
        { label: 'Value waiting', value: value ? aedShort(value) : '—', note: 'Projects and changes still open', tone: 'nu', icon: 'wallet' },
      ];
    },
    panels: list => {
      const mine = list.filter(i => i.status === 'Waiting for me');
      const order = ['Overdue', 'Today', 'Within 4 days', 'Later', 'No due date'];
      return (
        <article className="pn" style={{ gridColumn: '1 / -1' }}>
          <header className="ph"><span className="pic"><Icon name="clock" size={19} /></span><div><h3>Waiting</h3><p>{covering.length ? `Yours, and ${covering.join(', ')} while you cover them` : 'Yours, by due date'}</p></div></header>
          {mine.length ? (
            <ul className="ls">
              {mine.slice().sort((a, b) => order.indexOf(a.bucket) - order.indexOf(b.bucket)).slice(0, 6).map(i => (
                <li key={i.id}><span className={`li ${BUCKET_TONE[i.bucket]}`}><Icon name="flag" size={17} /></span>
                  <div className="lt"><strong>{i.title}</strong><small>{i.kind} · {i.stage}{i.onBehalfOf ? ` · for ${i.onBehalfOf}` : ''}</small></div>
                  <span className={`pill ${BUCKET_TONE[i.bucket]}`}>{i.bucket === 'No due date' ? 'No due date' : `${i.bucket}${i.due ? ' · ' + dayText(i.due) : ''}`}</span></li>
              ))}
            </ul>
          ) : <p className="muted">Nothing is waiting for you.</p>}
        </article>
      );
    },
    tabs: ['Waiting for me', 'With others', 'Approved', 'Returned'].map(s => ({ label: s, match: (i: InboxItem) => i.status === s })),
    filters: [
      { key: 'kind', label: 'Type', value: i => i.kind },
      { key: 'project', label: 'Project', value: i => i.project },
      { key: 'amount', label: 'Amount', value: i => (i.amount >= 1_000_000 ? 'AED 1M or more' : i.amount >= 100_000 ? 'AED 100K to 1M' : i.amount > 0 ? 'Under AED 100K' : 'No amount'), options: ['Under AED 100K', 'AED 100K to 1M', 'AED 1M or more', 'No amount'] },
    ],
    more: i => [
      ['Waiting', i.bucket === 'No due date' ? 'No due date' : `${i.bucket} · due ${dayText(i.due)}`],
      ['Ref', i.ref],
      ['Approval chain', `${i.chain.join(' → ')} · now at ${i.stage}`],
      ['Approver', i.approver || '—'],
      ...(i.onBehalfOf ? [['Covering for', i.onBehalfOf] as [string, string]] : []),
    ],
    actions: [
      { label: 'Approve', tone: 'primary', show: i => i.status === 'Waiting for me', run: i => void decide(i, 'Approve') },
      { label: 'Return', show: i => i.status === 'Waiting for me' && i.kind !== 'Change request',
        ask: { title: 'Return to the requester', submit: 'Return', fields: [{ name: 'reason', label: 'What needs fixing?', kind: 'textarea', required: true }] },
        run: (i, v) => void decide(i, 'Return', v) },
      { label: 'Reject', tone: 'danger', show: i => i.status === 'Waiting for me' && i.kind !== 'Stage gate',
        ask: { title: 'Reject', submit: 'Reject', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true }] },
        run: (i, v) => void decide(i, 'Reject', v) },
      { label: 'Delegate', show: i => i.status === 'Waiting for me' && i.kind === 'Project',
        ask: { title: 'Delegate this approval', submit: 'Delegate', note: 'The person must hold the same approver role. After the until date the role decides again.',
          fields: [
            { name: 'delegateTo', label: 'Delegate to (name or username)', required: true },
            { name: 'until', label: 'Until', kind: 'date', required: true },
            { name: 'reason', label: 'Reason', kind: 'textarea' },
          ] },
        run: (i, v) => void decide(i, 'Delegate', v) },
      { label: 'Open project', run: i => navigateTo('/projects/projects?project=' + encodeURIComponent(i.projectId)) },
    ],
    extraButtons: [{ label: 'Out of office', icon: 'cal', run: () => openOutOfOffice() }],
    canEdit: () => false,
    canDelete: () => 'Approvals are decided, not deleted.',
    notes: [
      ...notesFrom(notice),
      { text: 'Payment certificates and timesheets join this inbox with Phase 2 (Budget, Resources).', tone: 'in' as Tone },
    ],
    onRefresh: load,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [items, guards, covering, notice, avgDays]);

  return (
    <ProtoV2 label="Approvals" theme="projects">
      <PageV2 config={config} rows={items} loading={loading} />
    </ProtoV2>
  );
}
