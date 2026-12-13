/*
 * Approvals — centralized Marketing approval workspace. Aggregates pending
 * campaigns, social posts, requests, expenses and budgets into one queue with
 * mandatory-reason reject/return, separation of duties, and an audit trail
 * (marketing_approvals) plus history view.
 */
import React, { useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import {
  Ctx, selStyle, inputStyle, Empty, Kpi, Panel, StatusChip, ReasonPrompt, MiniBar,
} from './shared';
import { thP, td } from './CampaignsView';
import {
  MktApprovalRec, CampaignRec, SocialPostRec, MktRequestRec, MktExpenseRec,
  MktBudgetRec, exportCsv, fmtMoney, fmtDate, today,
} from '@/data/marketing-entities';

interface QueueItem {
  refType: 'Campaign' | 'Social Post' | 'Marketing Request' | 'Expense' | 'Budget';
  id: string;
  title: string;
  requester: string;
  submitted: string;
  amount: number;
  stage: string;
  self: boolean;
}

export default function ApprovalsView({ m }: { m: Ctx }) {
  const [typeF, setTypeF] = useState('all');
  const [requesterF, setRequesterF] = useState('all');
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState<QueueItem | null>(null);
  const [reasonModal, setReasonModal] = useState<{ open: boolean; item: QueueItem | null; decision: 'Rejected' | 'Returned' }>({ open: false, item: null, decision: 'Rejected' });
  const [tab, setTab] = useState<'queue' | 'history'>('queue');

  /* ─── Build the unified queue from live datasets ─── */
  const queue = useMemo<QueueItem[]>(() => {
    const items: QueueItem[] = [];
    m.campaigns.filter((c: CampaignRec) => c.status === 'Pending Approval' && !c.archived).forEach(c => items.push({ refType: 'Campaign', id: c.id, title: c.name, requester: c.createdBy || c.owner || '—', submitted: c.updatedAt || c.createdAt, amount: c.plannedBudget || 0, stage: 'Campaign approval', self: c.createdBy === m.me }));
    m.posts.filter((p: SocialPostRec) => p.status === 'Pending Approval').forEach(p => items.push({ refType: 'Social Post', id: p.id, title: p.title, requester: p.createdBy || p.owner || '—', submitted: p.updatedAt || p.createdAt, amount: 0, stage: 'Content approval', self: p.createdBy === m.me }));
    m.requests.filter((r: MktRequestRec) => r.status === 'Under Review').forEach(r => items.push({ refType: 'Marketing Request', id: r.id, title: r.title, requester: r.createdBy || r.requester || '—', submitted: r.updatedAt || r.createdAt, amount: r.estimate || 0, stage: 'Request review', self: r.createdBy === m.me }));
    m.expenses.filter((e: MktExpenseRec) => e.status === 'Pending Approval').forEach(e => items.push({ refType: 'Expense', id: e.id, title: e.description, requester: e.submittedBy || '—', submitted: e.date || e.createdAt, amount: e.total || 0, stage: 'Expense approval', self: e.submittedBy === m.me }));
    m.budgets.filter((b: MktBudgetRec) => b.status === 'Pending Approval').forEach(b => items.push({ refType: 'Budget', id: b.id, title: `${b.category} — ${b.period}`, requester: b.requestedBy || '—', submitted: b.createdAt, amount: b.requested || 0, stage: 'Budget approval', self: b.requestedBy === m.me }));
    return items;
  }, [m.campaigns, m.posts, m.requests, m.expenses, m.budgets, m.me]);

  /* ─── KPIs ─── */
  const myPending = queue.filter(q => q.self === false).length; // approvable by me (not my own)
  const approvedThisMonth = m.approvalsLog.filter(a => a.decision === 'Approved' && a.date >= today().slice(0, 7) + '-01').length;
  const rejectedThisMonth = m.approvalsLog.filter(a => a.decision === 'Rejected' && a.date >= today().slice(0, 7) + '-01').length;
  const overdue = queue.filter(q => q.submitted && q.submitted.slice(0, 10) < today()) .length;
  /* Average approval time — computed from actual decision timestamps only */
  const avgDays = useMemo(() => {
    const decisions = m.approvalsLog.filter(a => a.decision === 'Approved' && a.date);
    if (decisions.length < 5) return null; // insufficient data → don't fabricate
    const times = decisions.map(a => {
      const src = [
        ...m.campaigns.filter(c => c.id === a.refId).map(c => c.createdAt),
        ...m.posts.filter(p => p.id === a.refId).map(p => p.createdAt),
        ...m.requests.filter(r => r.id === a.refId).map(r => r.createdAt),
        ...m.expenses.filter(e => e.id === a.refId).map(e => e.createdAt),
        ...m.budgets.filter(b => b.id === a.refId).map(b => b.createdAt),
      ].filter(Boolean)[0];
      if (!src) return null;
      const d = (new Date(a.date).getTime() - new Date(src).getTime()) / 86400000;
      return d >= 0 ? d : null;
    }).filter((x): x is number => x !== null);
    if (!times.length) return null;
    return Math.round((times.reduce((s, x) => s + x, 0) / times.length) * 10) / 10;
  }, [m.approvalsLog, m.campaigns, m.posts, m.requests, m.expenses, m.budgets]);

  /* ─── Decisions ─── */
  const approve = (q: QueueItem) => {
    if (!m.canApprove) { alert('You do not have permission to approve.'); return; }
    if (m.me === q.requester) { alert('Separation of duties: you cannot approve your own submission.'); return; }
    switch (q.refType) {
      case 'Campaign':
        m.setCampaigns(prev => prev.map((c: CampaignRec) => c.id === q.id ? {
          ...c, status: 'Approved', approvedBudget: c.plannedBudget, updatedAt: today(),
          history: [...(c.history || []), { time: `${today()} (approvals)`, user: m.userName, action: 'Status: Pending Approval → Approved', details: `Approved by ${m.userName}` }],
        } : c));
        break;
      case 'Social Post':
        m.setPosts(prev => prev.map((p: SocialPostRec) => p.id === q.id ? {
          ...p, status: 'Approved', reviewer: m.userName, updatedAt: today(),
          history: [...(p.history || []), { time: `${today()} (approvals)`, user: m.userName, action: 'Status: Pending Approval → Approved' }],
        } : p));
        break;
      case 'Expense':
        m.setExpenses(prev => prev.map((e: MktExpenseRec) => e.id === q.id ? {
          ...e, status: 'Approved', approver: m.userName, paymentStatus: 'Sent to Finance', decisionReason: '',
          history: [...(e.history || []), { time: `${today()} (approvals)`, user: m.userName, action: 'Status: Pending Approval → Approved' }],
        } : e));
        break;
      case 'Budget':
        m.setBudgets(prev => prev.map((b: MktBudgetRec) => b.id === q.id ? {
          ...b, status: 'Approved', approved: b.approved || b.requested, approvedBy: m.userName,
          history: [...(b.history || []), { time: `${today()} (approvals)`, user: m.userName, action: 'Budget request approved' }],
        } : b));
        break;
      default:
        return; // Marketing Requests require the Requests workspace (assign flow)
    }
    m.addApproval({ refType: q.refType, refId: q.id, refTitle: q.title, requester: q.requester, amount: q.amount, stage: q.stage, decision: 'Approved', actor: m.userName, reason: '—', date: today() });
    m.addActivity(q.refType, q.id, `Approved from Approvals workspace by ${m.userName}`);
    m.notify(q.requester, `Your ${q.refType.toLowerCase()} "${q.title}" (${q.id}) was approved by ${m.userName}`, q.id);
    m.toast(`${q.refType} ${q.id} approved`);
    setDetail(null);
  };

  const rejectOrReturn = (q: QueueItem, decision: 'Rejected' | 'Returned', reason: string) => {
    if (!reason.trim()) { alert('A reason is required.'); return; }
    if (m.me === q.requester) { alert('Separation of duties: you cannot make a decision on your own submission.'); return; }
    switch (q.refType) {
      case 'Campaign':
        m.setCampaigns(prev => prev.map((c: CampaignRec) => c.id === q.id ? {
          ...c, status: decision === 'Rejected' ? 'Cancelled' : 'Draft', updatedAt: today(),
          history: [...(c.history || []), { time: `${today()} (approvals)`, user: m.userName, action: decision === 'Rejected' ? 'Status: Pending Approval → Cancelled (rejected)' : 'Status: Pending Approval → Draft (returned)', details: reason }],
        } : c));
        break;
      case 'Social Post':
        m.setPosts(prev => prev.map((p: SocialPostRec) => p.id === q.id ? {
          ...p, status: decision === 'Rejected' ? 'Rejected' : 'Draft', updatedAt: today(),
          history: [...(p.history || []), { time: `${today()} (approvals)`, user: m.userName, action: decision === 'Rejected' ? 'Status: Pending Approval → Rejected' : 'Status: Pending Approval → Draft (returned)', details: reason }],
        } : p));
        break;
      case 'Marketing Request':
        m.setRequests(prev => prev.map((r: MktRequestRec) => r.id === q.id ? {
          ...r, status: decision === 'Rejected' ? 'Rejected' : 'Submitted',
          history: [...(r.history || []), { time: `${today()} (approvals)`, user: m.userName, action: decision === 'Rejected' ? 'Request rejected' : 'Request returned', details: reason }],
        } : r));
        break;
      case 'Expense':
        m.setExpenses(prev => prev.map((e: MktExpenseRec) => e.id === q.id ? {
          ...e, status: decision === 'Rejected' ? 'Rejected' : 'Draft', decisionReason: reason,
          history: [...(e.history || []), { time: `${today()} (approvals)`, user: m.userName, action: decision === 'Rejected' ? 'Expense rejected' : 'Expense returned', details: reason }],
        } : e));
        break;
      case 'Budget':
        m.setBudgets(prev => prev.map((b: MktBudgetRec) => b.id === q.id ? {
          ...b, status: decision === 'Rejected' ? 'Rejected' : 'Draft',
          history: [...(b.history || []), { time: `${today()} (approvals)`, user: m.userName, action: decision === 'Rejected' ? 'Budget request rejected' : 'Budget request returned', details: reason }],
        } : b));
        break;
    }
    m.addApproval({ refType: q.refType, refId: q.id, refTitle: q.title, requester: q.requester, amount: q.amount, stage: q.stage, decision, actor: m.userName, reason, date: today() });
    m.addActivity(q.refType, q.id, `${decision === 'Rejected' ? 'Rejected' : 'Returned'} from Approvals workspace by ${m.userName}: ${reason}`);
    m.notify(q.requester, `Your ${q.refType.toLowerCase()} "${q.title}" (${q.id}) was ${decision.toLowerCase()} by ${m.userName}: ${reason}`, q.id);
    m.toast(`${q.refType} ${q.id} ${decision.toLowerCase()}`);
    setReasonModal(r => ({ ...r, open: false }));
    setDetail(null);
  };

  /* ─── Filters & derived ─── */
  const filtered = queue.filter(q =>
    (typeF === 'all' || q.refType === typeF) &&
    (requesterF === 'all' || q.requester === requesterF) &&
    (!search.trim() || q.title.toLowerCase().includes(search.toLowerCase().trim()) || q.id.toLowerCase().includes(search.toLowerCase().trim()))
  );
  const requesters = Array.from(new Set(queue.map(q => q.requester)));
  const myStance = m.canApprove ? (m.me ? `Approvals enabled — ${m.approvalsLog.filter(a => a.actor === m.me).length} decisions recorded` : '') : 'View-only (no approving role)';

  const CSV_COLS = [
    { key: 'id', label: 'Reference' }, { key: 'refType', label: 'Type' }, { key: 'title', label: 'Title' },
    { key: 'requester', label: 'Requester' }, { key: 'submitted', label: 'Submitted' }, { key: 'amount', label: 'Amount' },
    { key: 'stage', label: 'Stage' }, { key: 'self', label: 'Own Submission' },
  ];

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--fac-text)', margin: 0 }}>Approvals</h2>
          <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 2 }}>Home / Marketing / Approvals · campaigns, posts, requests, expenses & budgets · {myStance}</div>
        </div>
        <button className="btn-outline btn-sm" onClick={() => { exportCsv('marketing-pending-approvals', CSV_COLS, (tab === 'queue' ? filtered : m.approvalsLog) as unknown as Record<string, unknown>[]); m.toast('Approvals exported'); }}>Export CSV</button>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10, marginBottom: 12 }}>
        <Kpi label="Pending Approvals" value={queue.length} color="#B45309" />
        <Kpi label="Approvable by Me" value={m.canApprove ? myPending : 0} color="#1D4ED8" sub={m.canApprove ? 'Others’ submissions' : 'No approving role'} />
        <Kpi label="Approved This Month" value={approvedThisMonth} color="#15803D" />
        <Kpi label="Rejected This Month" value={rejectedThisMonth} color="#B91C1C" />
        <Kpi label="Overdue (submitted >1d)" value={overdue} color="#B91C1C" />
        <Kpi label="Avg Approval Time" value={avgDays !== null ? `${avgDays} days` : '—'} sub={avgDays === null ? 'Insufficient data — shown once ≥5 decisions carry dates' : undefined} />
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 2, borderBottom: '2px solid #EDF1F7', marginBottom: 12 }}>
        {(['queue', 'history'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            padding: '7px 14px', fontSize: 12, fontWeight: 600, border: 'none', background: 'none', cursor: 'pointer',
            color: tab === t ? '#005172' : '#4D5F64', borderBottom: tab === t ? '2px solid #005172' : '2px solid transparent', marginBottom: -2,
          }}>{t === 'queue' ? `Approval Queue (${queue.length})` : 'Decision History'}</button>
        ))}
      </div>

      {tab === 'queue' ? (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            <input placeholder="🔍 Search…" value={search} onChange={e => setSearch(e.target.value)} style={{ ...inputStyle, minWidth: 180 }} />
            <select value={typeF} onChange={e => setTypeF(e.target.value)} style={selStyle}>
              <option value="all">All Types</option>
              {['Campaign', 'Social Post', 'Marketing Request', 'Expense', 'Budget'].map(t => <option key={t}>{t}</option>)}
            </select>
            <select value={requesterF} onChange={e => setRequesterF(e.target.value)} style={selStyle}>
              <option value="all">All Requesters</option>
              {requesters.map(r => <option key={r}>{r}</option>)}
            </select>
          </div>

          <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #E7EBF0', boxShadow: '0 1px 2px rgba(16,42,67,0.04)', overflow: 'auto', maxHeight: 'calc(100vh - 420px)', marginBottom: 14 }}>
            {filtered.length ? (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead><tr>{['Reference', 'Type', 'Title', 'Requester', 'Submitted', 'Amount', 'Stage', 'Status', 'Actions'].map(h => (
                  <th key={h} style={{ padding: '8px 10px', fontSize: 12, textTransform: 'uppercase', color: 'var(--fac-text-sub)', borderBottom: '1px solid var(--fac-line)', textAlign: /Amount/.test(h) ? 'right' : 'left', whiteSpace: 'nowrap', position: 'sticky' as const, top: 0, background: 'var(--fac-surface-2)' }}>{h}</th>
                ))}</tr></thead>
                <tbody>
                  {filtered.map(q => (
                    <tr key={q.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={td()}><span style={{ fontFamily: 'monospace', color: 'var(--fac-text-sub)' }}>{q.id}</span></td>
                      <td style={td()}>{q.refType}</td>
                      <td style={td()}>
                        <span onClick={() => setDetail(q)} style={{ fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', textDecorationColor: '#CBD5E1' }}>{q.title}</span>
                      </td>
                      <td style={td()}>{q.requester}{q.self ? <span style={{ color: 'var(--fac-text-mute)' }}> (you)</span> : null}</td>
                      <td style={td()}>{q.submitted ? fmtDate(q.submitted.slice(0, 10)) : '—'}</td>
                      <td style={td(true)}>{q.amount ? fmtMoney(q.amount, m.settings.currency) : '—'}</td>
                      <td style={td()}>{q.stage}</td>
                      <td style={td()}><Badge status="Pending Approval" /></td>
                      <td style={td()}>
                        {q.refType === 'Marketing Request' ? (
                          <button className="btn-ghost btn-xs" onClick={() => setDetail(q)}>Open in detail</button>
                        ) : (
                          <>
                            <button className="btn-primary btn-xs" disabled={!m.canApprove || q.self} title={q.self ? 'You cannot approve your own submission' : !m.canApprove ? 'No approving role' : undefined} style={!m.canApprove || q.self ? { opacity: 0.5 } : undefined} onClick={() => approve(q)}>Approve</button>
                            <button className="btn-danger btn-xs" onClick={() => setReasonModal({ open: true, item: q, decision: 'Rejected' })} disabled={!m.canApprove && !q.self}>Reject</button>
                            <button className="btn-ghost btn-xs" onClick={() => setReasonModal({ open: true, item: q, decision: 'Returned' })}>Return</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty text={queue.length ? 'Nothing matches the filters' : 'Nothing is awaiting approval — all caught up'} />}
          </div>
        </>
      ) : (
        /* ─── Decision history ─── */
        <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #E7EBF0', boxShadow: '0 1px 2px rgba(16,42,67,0.04)', overflow: 'auto', maxHeight: 'calc(100vh - 380px)', marginBottom: 14 }}>
          {m.approvalsLog.length ? (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr>{['Date', 'Reference', 'Type', 'Title', 'Requester', 'Amount', 'Decision', 'Actor', 'Reason'].map(h => (
                <th key={h} style={thP(/Amount/.test(h) ? true : undefined)}>{h}</th>
              ))}</tr></thead>
              <tbody>
                {[...m.approvalsLog].sort((a, b) => (b.date || '').localeCompare(a.date || '')).map((a: MktApprovalRec) => (
                  <tr key={a.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={td()}>{a.date}</td>
                    <td style={td()}><span style={{ fontFamily: 'monospace', color: 'var(--fac-text-sub)' }}>{a.refId}</span></td>
                    <td style={td()}>{a.refType}</td>
                    <td style={td()}>{a.refTitle}</td>
                    <td style={td()}>{a.requester || '—'}</td>
                    <td style={td(true)}>{a.amount ? fmtMoney(a.amount, m.settings.currency) : '—'}</td>
                    <td style={td()}><StatusChip status={a.decision === 'Returned' ? 'Pending' : a.decision === 'Approved' ? 'Approved' : 'Rejected'} />{a.decision === 'Returned' ? <span style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}> returned</span> : null}</td>
                    <td style={td()}>{a.actor || '—'}</td>
                    <td style={td()}>{a.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty text="No approval decisions recorded yet — decisions appear here from all workspaces" />}
        </div>
      )}

      {/* Notes */}
      <Panel title="Approval Policy" style={{ marginBottom: 14 }}>
        <ul style={{ fontSize: 12, color: 'var(--fac-text-sub)', margin: 0, paddingLeft: 18, lineHeight: 1.7 }}>
          <li>Users cannot approve their own submissions (separation of duties is enforced on every decision).</li>
          <li>Rejecting or returning a submission requires a recorded reason, which is sent to the requester.</li>
          <li>Marketing Request approvals continue in the Requests workspace, where assignment is required.</li>
          <li>Approving a campaign sets its Approved Budget; approving a budget request activates commitment tracking.</li>
        </ul>
      </Panel>

      {/* Detail */}
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `Approval — ${detail.refType} ${detail.id}` : ''} size="md" footer={
        detail && detail.refType === 'Marketing Request' ? (
          <button className="btn-outline btn-sm" onClick={() => { setDetail(null); m.go('requests', { status: 'Under Review' }); }}>Open in Requests</button>
        ) : (
          <>
            <button className="btn-outline btn-sm" onClick={() => setDetail(null)}>Close</button>
            {detail && m.canApprove && !detail.self && (
              <>
                <button className="btn-primary btn-sm" onClick={() => approve(detail)}>Approve</button>
                <button className="btn-danger btn-sm" onClick={() => setReasonModal({ open: true, item: detail, decision: 'Rejected' })}>Reject</button>
                <button className="btn-ghost btn-sm" onClick={() => setReasonModal({ open: true, item: detail, decision: 'Returned' })}>Return</button>
              </>
            )}
          </>
        )
      }>
        {detail && (
          <div style={{ fontSize: 12, color: '#334155' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 10 }}>
              <tbody>
                {[
                  ['Reference', `${detail.refType} · ${detail.id}`],
                  ['Title', detail.title],
                  ['Requester', detail.requester + (detail.self ? ' (your own submission — approval blocked)' : '')],
                  ['Submitted', detail.submitted ? fmtDate(detail.submitted.slice(0, 10)) : '—'],
                  ['Amount', detail.amount ? fmtMoney(detail.amount, m.settings.currency) : '—'],
                  ['Stage', detail.stage],
                ].map(([k, v]) => (
                  <tr key={k} style={{ borderBottom: '1px solid #F1F5F9' }}><td style={{ ...td(), width: 110 }}><b>{k}</b></td><td style={td()}>{v}</td></tr>
                ))}
              </tbody>
            </table>
            <b>Previous decisions on this record:</b>
            {(() => {
              const prior = m.approvalsLog.filter(a => a.refId === detail.id);
              return prior.length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
                  {prior.map(a => (
                    <div key={a.id} style={{ fontSize: 12, background: 'var(--fac-surface-2)', borderRadius: 6, padding: '5px 8px' }}>
                      <StatusChip status={a.decision === 'Approved' ? 'Approved' : 'Rejected'} /> <b>{a.actor}</b> · {a.date}{a.reason ? ` — ${a.reason}` : ''}
                    </div>
                  ))}
                </div>
              ) : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 4 }}>No previous decisions</div>;
            })()}
            {(detail.refType === 'Expense' || detail.refType === 'Budget') && detail.amount > 0 && (
              <div style={{ marginTop: 10, background: '#EEF5F8', border: '1px solid #CDE1EA', borderRadius: 10, padding: 10 }}>
                <MiniBar rows={[{ label: `${detail.refType} amount`, value: Math.round(detail.amount) }]} format={v => fmtMoney(v, m.settings.currency)} color="#005172" />
              </div>
            )}
          </div>
        )}
      </Modal>

      <ReasonPrompt
        open={reasonModal.open}
        title={reasonModal.decision === 'Rejected' ? 'Reject Submission' : 'Return for Revision'}
        onClose={() => setReasonModal(r => ({ ...r, open: false }))}
        onConfirm={reason => { if (reasonModal.item) rejectOrReturn(reasonModal.item, reasonModal.decision, reason); else setReasonModal(r => ({ ...r, open: false })); }}
      />
    </div>
  );
}
