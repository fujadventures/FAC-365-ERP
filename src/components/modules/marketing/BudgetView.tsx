/*
 * Marketing Budget — dedicated financial workspace.
 *
 * Calculation rules (no double counting):
 *   Committed = Σ totals of expenses that are still commitments
 *               (Pending Approval + Approved — not yet disbursed)
 *   Actual    = Σ totals of disbursed expenses
 *               (Sent to Finance / Partially Paid / Paid)
 *   Available = Approved − Committed − Actual
 *   Utilization = Actual ÷ Approved × 100
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import {
  Ctx, selStyle, inputStyle, Empty, ReasonPrompt, StatusChip, nextId,
  useUnsavedGuard, Kpi, Panel, MiniBar, EMPLOYEE_NAMES,
} from './shared';
import { thP, td } from './CampaignsView';
import {
  MktBudgetRec, BudgetType, BudgetStatus, BUDGET_CATEGORIES, fmtMoney, fmtDate,
  today, nowStr, exportCsv,
} from '@/data/marketing-entities';
import { APPROVER_USERNAMES } from './shared';
import type { Attachment } from '@/components/ui/FileUpload';

const YEARS: string[] = [String(new Date().getFullYear() - 1), String(new Date().getFullYear()), String(new Date().getFullYear() + 1)];
const PERIODS = ['Annual', `Q1 ${new Date().getFullYear()}`, `Q2 ${new Date().getFullYear()}`, `Q3 ${new Date().getFullYear()}`, `Q4 ${new Date().getFullYear()}`, 'Monthly'];

const EMPTY: MktBudgetRec = {
  id: '', year: String(new Date().getFullYear()), period: 'Annual', category: BUDGET_CATEGORIES[0],
  campaignId: '', campaignName: '', requested: 0, approved: 0, committed: 0, spent: 0,
  type: 'New Budget', justification: '', requestedBy: '', approvedBy: '', status: 'Pending Approval',
  attachments: [], history: [], createdAt: '', notes: '',
};

export default function BudgetView({ m }: { m: Ctx }) {
  const [search, setSearch] = useState('');
  const [yearF, setYearF] = useState('all');
  const [statusF, setStatusF] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<MktBudgetRec>(EMPTY);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [reasonModal, setReasonModal] = useState<{ open: boolean; decision: 'Rejected' | 'Returned' }>({ open: false, decision: 'Rejected' });

  useEffect(() => {
    if (m.intent.nonce === 0 || m.intent.view !== 'budget') return;
    if (m.intent.action === 'create') openCreate();
  }, [m.intent.nonce]);

  const openCreate = () => {
    setForm({ ...EMPTY, id: nextId(m.budgets.map(b => b.id), 'MB'), requestedBy: m.userName, status: 'Pending Approval' });
    setFiles([]);
    setFormOpen(true);
  };

  const dirty = formOpen && (form.justification !== '' || form.requested > 0);
  const guard = useUnsavedGuard(dirty, () => setFormOpen(false));

  /* Committed/actual recomputed live from the expense ledger */
  const computed = useMemo(() => {
    const committedFor = (b: MktBudgetRec) => {
      const linked = m.expenses.filter(e => e.budgetId === b.id || (b.campaignId && e.campaignId === b.campaignId) || (b.campaignName && e.campaignName === b.campaignName));
      return linked.filter(e => e.status === 'Pending Approval' || e.status === 'Approved').reduce((s, e) => s + (e.total || 0), 0);
    };
    const spentFor = (b: MktBudgetRec) => {
      const linked = m.expenses.filter(e => e.budgetId === b.id || (b.campaignId && e.campaignId === b.campaignId) || (b.campaignName && e.campaignName === b.campaignName));
      return linked.filter(e => e.status === 'Sent to Finance' || e.status === 'Partially Paid' || e.status === 'Paid').reduce((s, e) => s + (e.total || 0), 0);
    };
    return { committedFor, spentFor };
  }, [m.expenses]);

  const en = (b: MktBudgetRec) => {
    const committed = computed.committedFor(b);
    const spent = computed.spentFor(b);
    const available = (b.approved || 0) - committed - spent;
    const utilization = b.approved ? Math.round((spent / b.approved) * 100) : 0;
    return { committed, spent, available, utilization };
  };

  const save = () => {
    if (!form.justification.trim()) { alert('Business Justification is required.'); return; }
    if (!form.requested || form.requested <= 0) { alert('Requested Amount must be greater than zero.'); return; }
    const rec: MktBudgetRec = {
      ...form,
      campaignName: m.campaigns.find(c => c.id === form.campaignId)?.name || '',
      history: [{ time: nowStr(), user: m.userName, action: `Budget request submitted (${form.type})` }],
      requestedBy: m.userName,
      createdAt: today(),
    };
    m.setBudgets(prev => [...prev, rec]);
    m.addActivity('Budget', rec.id, `Budget request submitted (${rec.type})`, `${rec.category} — ${fmtMoney(rec.requested, m.settings.currency)}`);
    APPROVER_USERNAMES.filter(u => u !== m.me).forEach(u => m.notify(u, `Marketing budget request ${rec.id} (${rec.category}, ${fmtMoney(rec.requested, m.settings.currency)}) requires approval`, rec.id));
    m.toast('Budget request submitted for approval');
    setFormOpen(false);
  };

  const decide = (b: MktBudgetRec, decision: 'Approved' | 'Rejected' | 'Returned', reason: string) => {
    if (decision === 'Approved' && !m.canApprove) { alert('You do not have permission to approve budget requests.'); return; }
    if (decision === 'Approved' && b.createdBy === m.me) { alert('Separation of duties: you cannot approve your own budget request.'); return; }
    if (decision !== 'Approved' && !reason.trim()) { alert('A reason is required when rejecting or returning a budget request.'); return; }
    const nextStatus: BudgetStatus = decision === 'Approved' ? 'Approved' : decision === 'Rejected' ? 'Rejected' : 'Draft';
    const updated: MktBudgetRec = {
      ...b,
      status: nextStatus,
      approved: decision === 'Approved' ? (b.approved || b.requested) : b.approved,
      approvedBy: decision === 'Approved' ? m.userName : b.approvedBy,
      history: [...(b.history || []), { time: nowStr(), user: m.userName, action: `Budget request ${decision.toLowerCase()}`, details: reason }],
    };
    m.setBudgets(prev => prev.map(x => x.id === b.id ? updated : x));
    m.addApproval({
      refType: 'Budget', refId: b.id, refTitle: `${b.category} — ${b.period}`,
      requester: b.requestedBy, amount: b.requested, stage: 'Budget approval',
      decision, actor: m.userName, reason: reason || '—', date: today(),
    });
    m.addActivity('Budget', b.id, `Budget request ${decision.toLowerCase()}`);
    m.notify(b.requestedBy || b.createdBy || m.me, `Budget request ${b.id} (${b.category}) was ${decision.toLowerCase()} by ${m.userName}${reason ? `: ${reason}` : ''}`, b.id);
    m.toast(`Budget request ${decision.toLowerCase()}`);
  };

  const listing = useMemo(() => {
    let rows = m.budgets;
    if (search.trim()) { const q = search.toLowerCase(); rows = rows.filter(b => b.id.toLowerCase().includes(q) || b.category.toLowerCase().includes(q) || b.period.toLowerCase().includes(q)); }
    if (yearF !== 'all') rows = rows.filter(b => b.year === yearF);
    if (statusF !== 'all') rows = rows.filter(b => b.status === statusF);
    return [...rows].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [m.budgets, search, yearF, statusF]);

  const cur = m.settings.currency;
  const totals = m.budgets.reduce((a, b) => {
    const x = en(b);
    a.requested += b.requested || 0;
    if (b.status === 'Approved') { a.approved += b.approved || 0; }
    if (b.status === 'Pending Approval') a.pending += 1;
    a.committed += x.committed;
    a.spent += x.spent;
    return a;
  }, { requested: 0, approved: 0, committed: 0, spent: 0, pending: 0, available: 0 });
  totals.available = Math.max(0, totals.approved - totals.committed - totals.spent);
  const utilization = totals.approved ? Math.round((totals.spent / totals.approved) * 100) : 0;
  const crossed = m.settings.budgetThresholds.filter(t => utilization >= t);
  const highest = crossed.length ? Math.max(...crossed) : null;

  const detail = m.budgets.find(b => b.id === detailId) || null;
  const catRows = BUDGET_CATEGORIES.map(c => ({ label: c, value: Math.round(m.budgets.filter(b => b.status === 'Approved' && b.category === c).reduce((s, b) => s + (b.approved || 0), 0)) })).filter(r => r.value > 0);

  const CSV_COLS = [
    { key: 'id', label: 'Budget ID' }, { key: 'year', label: 'Year' }, { key: 'period', label: 'Period' },
    { key: 'category', label: 'Category' }, { key: 'campaignName', label: 'Campaign' }, { key: 'requested', label: 'Requested' },
    { key: 'approved', label: 'Approved' }, { key: 'committed', label: 'Committed' }, { key: 'spent', label: 'Actual' },
    { key: 'available', label: 'Available' }, { key: 'utilization', label: 'Utilization %' }, { key: 'status', label: 'Status' },
  ];

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--fac-text)', margin: 0 }}>Marketing Budget</h2>
          <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 2 }}>Home / Marketing / Budget · FY {m.settings.fiscalYear} · Available = Approved − Committed − Actual</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-outline btn-sm" onClick={() => { exportCsv('marketing-budgets', CSV_COLS, listing.map(b => ({ ...b, ...en(b) })) as unknown as Record<string, unknown>[]); m.toast('Budget list exported'); }}>Export CSV</button>
          <button className="btn-primary btn-sm" onClick={openCreate}>+ Request Budget</button>
        </div>
      </div>

      {/* KPI cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10, marginBottom: 12 }}>
        <Kpi label="Total Requested" value={fmtMoney(totals.requested, cur)} />
        <Kpi label="Approved Budget" value={fmtMoney(totals.approved, cur)} color="#7C3AED" />
        <Kpi label="Committed" value={fmtMoney(totals.committed, cur)} color="#1D4ED8" sub="Pending / approved expenses" />
        <Kpi label="Actual Spending" value={fmtMoney(totals.spent, cur)} color="#B91C1C" sub="Disbursed expenses" />
        <Kpi label="Available Budget" value={fmtMoney(totals.available, cur)} color={totals.available > 0 ? '#15803D' : '#B91C1C'} />
        <Kpi label="Pending Requests" value={totals.pending} color="#B45309" onClick={() => setStatusF('Pending Approval')} />
        <Kpi label="Budget Utilization" value={`${utilization}%`} color={utilization >= 90 ? '#B91C1C' : utilization >= 75 ? '#B45309' : '#005172'} sub="Actual ÷ Approved" />
      </div>

      {highest !== null ? (
        <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: 'var(--fac-danger)', marginBottom: 12 }}>
          ⚠ Budget utilization reached <b>{utilization}%</b> — thresholds crossed: {crossed.join('%, ')}%. Configure thresholds in Settings.
        </div>
      ) : totals.approved > 0 ? (
        <div style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: '#15803D', marginBottom: 12 }}>
          ✓ Utilization {utilization}% — all configured thresholds ({m.settings.budgetThresholds.join('%, ')}%) are clear.
        </div>
      ) : (
        <div style={{ background: 'var(--fac-surface-2)', border: '1px solid var(--fac-line)', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: 'var(--fac-text-sub)', marginBottom: 12 }}>
          No approved marketing budget lines yet — submit a budget request to start tracking.
        </div>
      )}

      {/* Approved by category */}
      {catRows.length > 0 && (
        <Panel title="Approved Budget by Category" style={{ marginBottom: 12, maxWidth: 420 }}>
          <MiniBar rows={catRows} format={v => fmtMoney(v, cur)} color="#7C3AED" onClick={() => setSearch('')} />
        </Panel>
      )}

      {/* Toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <input placeholder="🔍 Search id, category or period…" value={search} onChange={e => setSearch(e.target.value)} style={{ ...inputStyle, minWidth: 200 }} />
        <select value={yearF} onChange={e => setYearF(e.target.value)} style={selStyle}><option value="all">All Years</option>{YEARS.map(y => <option key={y}>{y}</option>)}</select>
        <select value={statusF} onChange={e => setStatusF(e.target.value)} style={selStyle}><option value="all">All Statuses</option>{['Draft', 'Pending Approval', 'Approved', 'Rejected'].map(s => <option key={s}>{s}</option>)}</select>
      </div>

      {/* Table */}
      <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #E7EBF0', boxShadow: '0 1px 2px rgba(16,42,67,0.04)', overflow: 'auto', maxHeight: 'calc(100vh - 430px)', marginBottom: 14 }}>
        {listing.length ? (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr>
              {['Budget ID', 'Year', 'Period', 'Category', 'Campaign', 'Requested', 'Approved', 'Committed', 'Actual', 'Available', 'Status', 'Actions'].map(h => (
                <th key={h} style={{ padding: '8px 10px', fontSize: 12, textTransform: 'uppercase', color: 'var(--fac-text-sub)', borderBottom: '1px solid var(--fac-line)', textAlign: /Requested|Approved|Committed|Actual|Available/.test(h) ? 'right' : 'left', whiteSpace: 'nowrap', position: 'sticky' as const, top: 0, background: 'var(--fac-surface-2)' }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {listing.map(b => {
                const x = en(b);
                return (
                  <tr key={b.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={td()}><span style={{ fontFamily: 'monospace', color: 'var(--fac-text-sub)' }}>{b.id}</span></td>
                    <td style={td()}>{b.year}</td>
                    <td style={td()}>{b.period}</td>
                    <td style={td()}>{b.category}<div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>{b.type}</div></td>
                    <td style={td()}>{b.campaignName || '—'}</td>
                    <td style={td(true)}>{fmtMoney(b.requested, cur)}</td>
                    <td style={td(true)}>{b.approved ? fmtMoney(b.approved, cur) : '—'}</td>
                    <td style={td(true)}>{fmtMoney(x.committed, cur)}</td>
                    <td style={td(true)}>{fmtMoney(x.spent, cur)}</td>
                    <td style={{ ...td(true), color: x.available < 0 ? '#B91C1C' : undefined }}>{fmtMoney(x.available, cur)}</td>
                    <td style={td()}><Badge status={b.status} /></td>
                    <td style={td()}>
                      {b.status === 'Pending Approval' && m.canApprove ? (
                        <button className="btn-ghost btn-xs" onClick={() => setDetailId(b.id)}>Review</button>
                      ) : (
                        <button className="btn-ghost btn-xs" onClick={() => setDetailId(b.id)}>View</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <Empty text={m.budgets.length ? 'No budget lines match the filters' : 'No budget requests yet — submit the first budget request'} />}
      </div>

      {/* Create modal */}
      {formOpen && (
        <Modal open onClose={guard.ask} title={`New Budget Request — ${form.id}`} size="lg" footer={
          <>
            <button className="btn-outline btn-sm" onClick={guard.ask}>Cancel</button>
            <button className="btn-primary btn-sm" onClick={save}>Submit Request</button>
          </>
        }>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '62vh', overflow: 'auto', paddingRight: 4 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Budget Request ID (auto)</label>
                <input value={form.id} readOnly style={{ ...inputStyle, width: '100%', background: 'var(--fac-surface-2)', color: 'var(--fac-text-sub)' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Request Type *</label>
                <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as BudgetType }))} style={{ ...inputStyle, width: '100%' }}>
                  {(['New Budget', 'Additional Budget', 'Revision', 'Transfer'] as BudgetType[]).map(t => <option key={t}>{t}</option>)}
                </select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Financial Year *</label>
                <select value={form.year} onChange={e => setForm(f => ({ ...f, year: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>{YEARS.map(y => <option key={y}>{y}</option>)}</select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Budget Period *</label>
                <select value={form.period} onChange={e => setForm(f => ({ ...f, period: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>{PERIODS.map(p => <option key={p}>{p}</option>)}</select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Cost Category *</label>
                <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>{BUDGET_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Associated Campaign</label>
                <select value={form.campaignId} onChange={e => setForm(f => ({ ...f, campaignId: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>
                  <option value="">— none —</option>
                  {m.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Requested Amount (AED) *</label>
                <input type="number" min={0} value={form.requested || ''} onChange={e => setForm(f => ({ ...f, requested: Number(e.target.value) || 0 }))} style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Requested By</label>
                <input value={m.userName} readOnly style={{ ...inputStyle, width: '100%', background: 'var(--fac-surface-2)', color: 'var(--fac-text-sub)' }} /></div>
            </div>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Business Justification *</label>
              <textarea rows={3} value={form.justification} onChange={e => setForm(f => ({ ...f, justification: e.target.value }))} style={{ ...inputStyle, width: '100%', resize: 'vertical' }} /></div>
            <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>Approver: routed to holders of approving roles ({APPROVER_USERNAMES.slice(0, 3).join(', ')}{APPROVER_USERNAMES.length > 3 ? '…' : ''}). The budget becomes Committed/Actual-tracked through Marketing Expenses.</div>
          </div>
        </Modal>
      )}

      {/* Detail / review */}
      {detail && (
        <Modal open onClose={() => setDetailId(null)} title={`Budget ${detail.id} — ${detail.category}`} size="md" footer={
          detail.status === 'Pending Approval' ? (
            m.canApprove ? (
              <>
                <button className="btn-primary btn-sm" disabled={detail.requestedBy === m.me} title={detail.requestedBy === m.me ? 'Separation of duties: you cannot approve your own request' : undefined} style={detail.requestedBy === m.me ? { opacity: 0.5 } : undefined} onClick={() => { decide(detail, 'Approved', ''); setDetailId(null); }}>Approve</button>
                <button className="btn-outline btn-sm" onClick={() => { setReasonModal({ open: true, decision: 'Returned' }); }}>Return</button>
                <button className="btn-danger btn-sm" onClick={() => { setReasonModal({ open: true, decision: 'Rejected' }); }}>Reject</button>
              </>
            ) : <span style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>Awaiting approval decision</span>
          ) : <button className="btn-outline btn-sm" onClick={() => setDetailId(null)}>Close</button>
        }>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', background: 'var(--fac-surface-2)', border: '1px solid #EDF1F7', borderRadius: 10, padding: '8px 12px', marginBottom: 12 }}>
            <Badge status={detail.status} />
            <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>{detail.type} · {detail.year} · {detail.period}</span>
            <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Campaign: <b>{detail.campaignName || '—'}</b></span>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginBottom: 12 }}>
            <tbody>
              {[
                ['Requested', fmtMoney(detail.requested, cur)],
                ['Approved', detail.approved ? fmtMoney(detail.approved, cur) : '—'],
                ['Committed (pipeline expenses)', fmtMoney(en(detail).committed, cur)],
                ['Actual Spending (disbursed)', fmtMoney(en(detail).spent, cur)],
                ['Available', fmtMoney(en(detail).available, cur)],
                ['Utilization', `${en(detail).utilization}%`],
                ['Requested by', `${detail.requestedBy || '—'} · ${fmtDate(detail.createdAt)}`],
                ['Approved by', detail.approvedBy || '—'],
              ].map(([k, v]) => (
                <tr key={k} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={td()}><b>{k}</b></td>
                  <td style={td()}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginBottom: 10 }}>
            <b>Justification:</b> {detail.justification || '—'}
          </div>
          {(detail.history || []).length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 180, overflow: 'auto' }}>
              {[...(detail.history || [])].reverse().map((h, i) => (
                <div key={i} style={{ fontSize: 12, background: 'var(--fac-surface-2)', borderRadius: 6, padding: '5px 8px', color: 'var(--fac-text-sub)' }}>
                  <b>{h.user}</b> · {h.action}{h.details ? <> — <span style={{ color: 'var(--fac-text-sub)' }}>{h.details}</span></> : null} <span style={{ color: 'var(--fac-text-mute)' }}>· {h.time}</span>
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}

      <ReasonPrompt
        open={reasonModal.open}
        title={reasonModal.decision === 'Rejected' ? 'Reject Budget Request' : 'Return Budget Request'}
        onClose={() => setReasonModal(r => ({ ...r, open: false }))}
        onConfirm={reason => {
          const b = m.budgets.find(x => x.id === detailId);
          if (b) decide(b, reasonModal.decision, reason);
          setReasonModal(r => ({ ...r, open: false }));
          setDetailId(null);
        }}
      />
      {guard.modal}
    </div>
  );
}
