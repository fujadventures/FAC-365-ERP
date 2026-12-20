/*
 * Campaigns — listing, create/edit form, detail workspace with lifecycle.
 * Status transitions are validated in one place (transition helper) and every
 * change is stamped into the campaign history + module activity log.
 */
import { PageSummary, type SummaryItem, count, sum, n0, withinDays, aedShort } from '@/components/ui/PageSummary';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { ProgressBar } from '@/components/ui/Progress';
import { Ctx, selStyle, inputStyle, Empty, ReasonPrompt, AttachmentList, FileField, StatusChip, nextId, useUnsavedGuard, EMPLOYEE_NAMES, Kpi, Panel } from './shared';
import {
  CampaignRec, CampaignStatus, CAMPAIGN_STATUSES, CAMPAIGN_CATEGORIES, CAMPAIGN_TYPES,
  CHANNELS, PRIORITIES, HistoryEntry, fmtMoney, fmtDate, today, nowStr, isEndingSoon, isOverdue, exportCsv, uid,
} from '@/data/marketing-entities';
import { APPROVER_USERNAMES } from './shared';
import type { Attachment } from '@/components/ui/FileUpload';

type Tab = 'overview' | 'objectives' | 'channels' | 'social' | 'budget' | 'documents' | 'approvals' | 'history';

const EMPTY: CampaignRec = {
  id: '', name: '', desc: '', category: CAMPAIGN_CATEGORIES[0], type: CAMPAIGN_TYPES[0],
  priority: 'Medium', objective: '', audience: '', market: '', owner: '', team: [],
  channels: [], startDate: '', endDate: '', plannedBudget: 0, approvedBudget: 0,
  spent: 0, leads: 0, status: 'Draft', targets: [], attachments: [], history: [],
  notes: '', createdBy: '', createdAt: '', updatedAt: '',
};

/* All valid status transitions: from → allowed targets */
const CAN_TRANSITION = (from: CampaignStatus, to: CampaignStatus): boolean => {
  const map: Partial<Record<CampaignStatus, CampaignStatus[]>> = {
    'Draft': ['Pending Approval', 'Cancelled'],
    'Pending Approval': ['Approved', 'Draft', 'Cancelled'],
    'Approved': ['Active', 'Draft', 'Cancelled'],
    'Active': ['Paused', 'Completed', 'Cancelled'],
    'Paused': ['Active', 'Completed', 'Cancelled'],
  };
  return (map[from] || []).includes(to);
};

export default function CampaignsView({ m }: { m: Ctx }) {
  const [search, setSearch] = useState('');
  const [typeF, setTypeF] = useState('all');
  const [channelF, setChannelF] = useState('all');
  const [ownerF, setOwnerF] = useState('all');
  const [statusF, setStatusF] = useState('all');
  const [fromF, setFromF] = useState('');
  const [toF, setToF] = useState('');
  const [archivedF, setArchivedF] = useState(false);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' }>({ key: 'createdAt', dir: 'desc' });
  const [detailId, setDetailId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<CampaignRec>(EMPTY);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [teamText, setTeamText] = useState('');
  const [chanText, setChanText] = useState('');
  const [targets, setTargets] = useState<{ metric: string; target: string; actual: string }[]>([]);
  const [reasonModal, setReasonModal] = useState<{ open: boolean; to: CampaignStatus; decision: 'Rejected' | 'Returned' | 'Cancelled' }>({ open: false, to: 'Draft', decision: 'Returned' });
  const PAGE = 10;

  /* Dashboard drill-down → preset status filter */
  useEffect(() => {
    if (m.intent.nonce === 0 || m.intent.view !== 'campaigns') return;
    if (m.intent.filters.status) setStatusF(m.intent.filters.status);
    if (m.intent.action === 'create') openCreate();
  }, [m.intent.nonce]);

  const openCreate = () => {
    setEditId(null);
    const id = nextId(m.campaigns.map(c => c.id), m.settings.refPrefix || 'MC');
    setForm({ ...EMPTY, id, status: m.settings.defaultCampaignStatus || 'Draft' });
    setFiles([]); setTeamText(''); setChanText(''); setTargets([]);
    setFormOpen(true);
  };

  const openEdit = (c: CampaignRec) => {
    setEditId(c.id);
    setForm(c);
    setFiles(c.attachments || []);
    setTeamText((c.team || []).join(', '));
    setChanText((c.channels || []).join(', '));
    setTargets((c.targets || []).map(t => ({ metric: t.metric, target: String(t.target), actual: String(t.actual) })));
    setFormOpen(true);
  };

  const dirty = formOpen && (form.name !== '' || form.startDate !== '' || form.plannedBudget > 0);
  const guard = useUnsavedGuard(dirty, () => setFormOpen(false));

  const save = (submitForApproval: boolean) => {
    if (!form.name.trim()) { alert('Campaign Name is required.'); return; }
    if (!form.startDate || !form.endDate) { alert('Start and End dates are required.'); return; }
    if (form.endDate < form.startDate) { alert('End date cannot be before the start date.'); return; }
    if (submitForApproval && !form.owner) { alert('Campaign Owner is required before submitting for approval.'); return; }
    const magnetic: CampaignRec = {
      ...form,
      name: form.name.trim(),
      team: teamText.split(',').map(s => s.trim()).filter(Boolean),
      channels: chanText.split(',').map(s => s.trim()).filter(Boolean),
      attachments: files,
      targets: targets.filter(t => t.metric.trim()).map(t => ({ metric: t.metric.trim(), target: Number(t.target) || 0, actual: Number(t.actual) || 0 })),
      status: submitForApproval ? 'Pending Approval' : (editId ? form.status : form.status),
      history: [
        ...(form.history || []),
        { time: nowStr(), user: m.userName, action: editId ? 'Updated campaign' : 'Created campaign', details: submitForApproval ? 'Submitted for approval' : (form.status === 'Draft' ? 'Saved as draft' : undefined) },
      ],
      createdBy: editId ? form.createdBy : m.me,
      createdAt: editId ? form.createdAt : today(),
      updatedAt: today(),
    };
    m.setCampaigns(prev => editId ? prev.map(c => c.id === editId ? magnetic : c) : [...prev, magnetic]);
    m.addActivity('Campaign', magnetic.id, editId ? 'Campaign updated' : (submitForApproval ? 'Campaign submitted for approval' : 'Campaign draft saved'), magnetic.name);
    if (submitForApproval) {
      m.addApproval({ refType: 'Campaign', refId: magnetic.id, refTitle: magnetic.name, requester: m.me, amount: magnetic.plannedBudget, stage: 'Campaign approval', decision: 'Approved', actor: '', reason: '', date: today() });
      APPROVER_USERNAMES.forEach(u => m.notify(u, `Campaign "${magnetic.name}" (${magnetic.id}) submitted for approval by ${m.userName}`, magnetic.id));
    }
    m.toast(editId ? 'Campaign updated' : submitForApproval ? 'Campaign submitted for approval' : 'Campaign saved');
    setFormOpen(false);
  };

  /* ─── Lifecycle action ─── */
  const transition = (c: CampaignRec, to: CampaignStatus, opts?: { approve?: boolean; reason?: string; archive?: boolean }) => {
    if (opts?.approve || to === 'Approved' || to === 'Pending Approval') {
      if (!m.canApprove) { alert('You do not have permission to approve campaigns.'); return; }
      if ((to === 'Approved') && c.createdBy === m.me) { alert('Separation of duties: you cannot approve your own campaign submission.'); return; }
    }
    if (!CAN_TRANSITION(c.status, to) && !opts?.archive) { alert(`Transition ${c.status} → ${to} is not allowed.`); return; }
    const entry: HistoryEntry = { time: nowStr(), user: m.userName, action: `Status: ${c.status} → ${to}`, details: opts?.approve || to === 'Approved' ? 'Approved by ' + m.userName : opts?.reason };
    const updated: CampaignRec = {
      ...c,
      status: to,
      approvedBudget: to === 'Approved' ? (c.approvedBudget || c.plannedBudget) : c.approvedBudget,
      archived: opts?.archive ? true : c.archived,
      history: [...(c.history || []), entry],
      updatedAt: today(),
    };
    m.setCampaigns(prev => prev.map(x => x.id === c.id ? updated : x));
    m.addActivity('Campaign', c.id, `Campaign status changed to ${to}`, c.name);
    if (to === 'Approved') {
      m.addApproval({ refType: 'Campaign', refId: c.id, refTitle: c.name, requester: c.createdBy || c.owner, amount: c.plannedBudget, stage: 'Campaign approval', decision: 'Approved', actor: m.userName, reason: '—', date: today() });
      m.notify(c.createdBy || c.owner, `Your campaign "${c.name}" has been approved by ${m.userName}`, c.id);
    }
    if (to === 'Cancelled' && opts?.reason) {
      m.addApproval({ refType: 'Campaign', refId: c.id, refTitle: c.name, requester: c.createdBy || c.owner, amount: c.plannedBudget, stage: 'Campaign cancellation', decision: 'Rejected', actor: m.userName, reason: opts.reason, date: today() });
      m.notify(c.createdBy || c.owner, `Your campaign "${c.name}" was cancelled by ${m.userName}: ${opts.reason}`, c.id);
    }
    if (to === 'Draft' && opts?.reason) {
      m.notify(c.createdBy || c.owner, `Campaign "${c.name}" returned for revision by ${m.userName}: ${opts.reason}`, c.id);
    }
    m.toast(`Campaign ${to.toLowerCase()}`);
  };

  const decide = (decision: 'Rejected' | 'Returned') => {
    const to: CampaignStatus = decision === 'Returned' ? 'Draft' : 'Cancelled';
    setReasonModal({ open: true, to, decision });
  };

  /* ─── Listing ─── */
  const listing = useMemo(() => {
    let rows = m.campaigns.filter(c => archivedF ? c.archived : !c.archived);
    if (search.trim()) {
      const q = search.toLowerCase();
      rows = rows.filter(c => c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q) || (c.owner || '').toLowerCase().includes(q));
    }
    if (typeF !== 'all') rows = rows.filter(c => c.type === typeF);
    if (channelF !== 'all') rows = rows.filter(c => (c.channels || []).includes(channelF) || c.type === channelF);
    if (ownerF !== 'all') rows = rows.filter(c => c.owner === ownerF);
    if (statusF !== 'all') rows = rows.filter(c => c.status === statusF);
    if (fromF) rows = rows.filter(c => c.endDate >= fromF);
    if (toF) rows = rows.filter(c => c.startDate <= toF);
    rows = [...rows].sort((a, b) => {
      const k = sort.key as keyof CampaignRec;
      const av = String(a[k] ?? ''), bv = String(b[k] ?? '');
      const n = Number(a[k]), n2 = Number(b[k]);
      const cmp = !isNaN(n) && !isNaN(n2) && k !== 'id' ? n - n2 : av.localeCompare(bv);
      return sort.dir === 'asc' ? cmp : -cmp;
    });
    return rows;
  }, [m.campaigns, search, typeF, channelF, ownerF, statusF, fromF, toF, archivedF, sort]);

  const pages = Math.max(1, Math.ceil(listing.length / PAGE));
  useEffect(() => { if (page > pages) setPage(1); }, [pages, page]);
  const pageRows = listing.slice((page - 1) * PAGE, page * PAGE);

  const detail = m.campaigns.find(c => c.id === detailId) || null;
  const owners = Array.from(new Set(m.campaigns.map(c => c.owner).filter(Boolean)));
  const detailPosts = detail ? m.posts.filter(p => p.campaignId === detail.id) : [];
  const detailExpenses = detail ? m.expenses.filter(e => e.campaignId === detail.id || e.campaignName === detail.name) : [];
  const detailBudgets = detail ? m.budgets.filter(b => b.campaignId === detail.id || b.campaignName === detail.name) : [];
  const detailApprovals = detail ? m.approvalsLog.filter(a => a.refId === detail.id) : [];
  const detailActivity = detail ? m.activity.filter(a => a.refId === detail.id) : [];

  const th = (key: string, label: string, align: 'left' | 'right' = 'left') => (
    <th style={{ padding: '8px 10px', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.3, color: 'var(--fac-text-sub)', cursor: 'pointer', borderBottom: '1px solid var(--fac-line)', textAlign: align, whiteSpace: 'nowrap', position: 'sticky' as const, top: 0, background: 'var(--fac-surface-2)', zIndex: 1 }}
      onClick={() => setSort(s => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }))}>
      {label} {sort.key === key ? (sort.dir === 'asc' ? '▲' : '▼') : ''}
    </th>
  );

  const approveBlocked = detail && detail.createdBy === m.me;

  return (
    <div>
      <div className="page-toolbar">
        <div style={{ minWidth: 0 }}>
          <h2 style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-main)', margin: 0 }}>Campaigns</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>Marketing · {listing.length} campaigns</div>
        </div>
        <div className="page-toolbar-actions">
          <button className="btn-outline btn-sm" onClick={() => { exportCsv('marketing-campaigns', CAMPAIGN_CSV_COLS, listing as unknown as Record<string, unknown>[]); m.toast('Campaign list exported'); }}>Export CSV</button>
          <button className="btn-primary btn-sm" onClick={openCreate}>+ New Campaign</button>
        </div>
      </div>

      <PageSummary label="Campaigns summary" items={(() => {
        const live = m.campaigns.filter(c => !c.archived);
        const running = live.filter(c => /active|live|running|in progress|launched/i.test(String(c.status)));
        const appr = sum(live, c => n0(c.approvedBudget)), spent = sum(live, c => n0(c.spent));
        const overSpent = live.filter(c => n0(c.approvedBudget) > 0 && n0(c.spent) > n0(c.approvedBudget));
        return [
          { label: 'Running now', value: running.length, caption: `${live.length} campaigns on record` },
          { label: 'Waiting for approval', value: count(live, c => /submitted|pending|review/i.test(String(c.status))), caption: 'Submitted, not yet approved', tone: count(live, c => /submitted|pending|review/i.test(String(c.status))) ? 'warn' : undefined },
          { label: 'Starting in 30 days', value: count(live, c => withinDays(c.startDate, 30)), caption: 'Prepare content and assets' },
          { label: 'Budget used', value: appr ? `${Math.round(spent / appr * 100)}%` : '—', caption: `${aedShort(spent)} of ${aedShort(appr)} approved` },
          { label: 'Over budget', value: overSpent.length, caption: 'Spent more than approved', tone: overSpent.length ? 'crit' : 'ok' },
          { label: 'Leads', value: sum(live, c => n0(c.leads)), caption: 'Recorded on campaigns' },
        ] as SummaryItem[];
      })()} />

      {/* Filters */}
      <div className="page-toolbar">
        <div className="page-toolbar-filters">
          <input placeholder="Search name, ID or owner…" value={search} onChange={e => setSearch(e.target.value)} style={{ ...inputStyle, minWidth: 190, flex: '1 1 190px', maxWidth: 260 }} />
          <select value={typeF} onChange={e => setTypeF(e.target.value)} style={selStyle}><option value="all">All Types</option>{CAMPAIGN_TYPES.map(t => <option key={t}>{t}</option>)}</select>
          <select value={channelF} onChange={e => setChannelF(e.target.value)} style={selStyle}><option value="all">All Channels</option>{CHANNELS.map(t => <option key={t}>{t}</option>)}</select>
          <select value={ownerF} onChange={e => setOwnerF(e.target.value)} style={selStyle}><option value="all">All Owners</option>{owners.map(o => <option key={o}>{o}</option>)}</select>
          <select value={statusF} onChange={e => setStatusF(e.target.value)} style={selStyle}><option value="all">All Statuses</option>{CAMPAIGN_STATUSES.map(s => <option key={s}>{s}</option>)}</select>
          <input type="date" value={fromF} onChange={e => setFromF(e.target.value)} title="Ends on/after" style={{ ...selStyle, width: 148 }} />
          <input type="date" value={toF} onChange={e => setToF(e.target.value)} title="Starts on/before" style={{ ...selStyle, width: 148 }} />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--text-sub)' }}>
            <input type="checkbox" checked={archivedF} onChange={e => setArchivedF(e.target.checked)} /> Show archived
          </label>
        </div>
      </div>

      {/* Table */}
      <div style={{ background: 'var(--card)', borderRadius: 14, border: '1px solid var(--border)', boxShadow: '0 1px 2px rgba(40,35,19,0.03), 0 8px 24px rgba(40,35,19,0.05)', overflow: 'auto', maxHeight: 'calc(100vh - 350px)' }}>
        {pageRows.length ? (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr>{th('id', 'Campaign ID')}{th('name', 'Name')}{th('type', 'Type')}{th('channels', 'Channel')}{th('owner', 'Owner')}{th('startDate', 'Start')}{th('endDate', 'End')}{th('status', 'Status')}{th('plannedBudget', 'Planned', 'right')}{th('spent', 'Spent', 'right')}{th('leads', 'Perf', 'right')}<th style={thPlain()}>Actions</th></tr>
            </thead>
            <tbody>
              {pageRows.map(c => (
                <tr key={c.id} style={{ borderBottom: '1px solid #F6F4EF' }}>
                  <td style={td()}><span style={{ fontFamily: 'monospace', color: 'var(--fac-text-sub)' }}>{c.id}</span></td>
                  <td style={td()}>
                    <span onClick={() => { setDetailId(c.id); setTab('overview'); }} style={{ fontWeight: 600, color: 'var(--fac-text)', cursor: 'pointer', textDecoration: 'underline', textDecorationColor: '#C8D6DF' }}>{c.name}</span>
                    {isEndingSoon(c.endDate) && c.status === 'Active' && <span style={{ marginLeft: 6 }}><Badge status="Expiring" /></span>}
                  </td>
                  <td style={td()}>{c.type}</td>
                  <td style={td()}>{(c.channels && c.channels[0]) || c.type || '—'}</td>
                  <td style={td()}>{c.owner || '—'}</td>
                  <td style={td()}>{fmtDate(c.startDate)}</td>
                  <td style={td()}>{fmtDate(c.endDate)}</td>
                  <td style={td()}><Badge status={c.status} /></td>
                  <td style={td(true)}>{fmtMoney(c.plannedBudget, m.settings.currency)}</td>
                  <td style={td(true)}>{fmtMoney(c.spent, m.settings.currency)}</td>
                  <td style={td(true)}>{c.leads || 0}</td>
                  <td style={td()}>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button className="btn-ghost btn-xs" onClick={() => { setDetailId(c.id); setTab('overview'); }}>View</button>
                      <button className="btn-ghost btn-xs" onClick={() => openEdit(c)}>Edit</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty text={m.campaigns.length ? 'No campaigns match the filters' : 'No campaigns yet — create your first campaign'} />}
      </div>

      {/* Pagination */}
      {pages > 1 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', marginTop: 10 }}>
          <button className="btn-ghost btn-xs" disabled={page <= 1} onClick={() => setPage(p => p - 1)} style={{ opacity: page <= 1 ? 0.4 : 1 }}>← Prev</button>
          <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Page {page} of {pages}</span>
          <button className="btn-ghost btn-xs" disabled={page >= pages} onClick={() => setPage(p => p + 1)} style={{ opacity: page >= pages ? 0.4 : 1 }}>Next →</button>
        </div>
      )}

      {/* ─── Create / Edit modal ─── */}
      {formOpen && (
        <Modal open={formOpen} onClose={guard.ask} title={editId ? `Edit Campaign — ${form.id}` : `New Campaign — ${form.id}`} size="lg" footer={
          <>
            <button className="btn-outline btn-sm" onClick={guard.ask}>Cancel</button>
            <button className="btn-secondary btn-sm" onClick={() => save(false)}>Save Draft</button>
            <button className="btn-primary btn-sm" onClick={() => save(true)}>Submit for Approval</button>
          </>
        }>
          <FormSections form={form} setForm={setForm} files={files} setFiles={setFiles} teamText={teamText} setTeamText={setTeamText} chanText={chanText} setChanText={setChanText} targets={targets} setTargets={setTargets} />
        </Modal>
      )}

      {/* ─── Detail modal ─── */}
      {detail && (
        <Modal open={!!detail} onClose={() => setDetailId(null)} title={`Campaign ${detail.id} — ${detail.name}`} size="lg" footer={
          <>
            {detail.status === 'Draft' && <button className="btn-secondary btn-sm" onClick={() => { transition(detail, 'Pending Approval'); setDetailId(null); }}>Submit for Approval</button>}
            {detail.status === 'Pending Approval' && m.canApprove && (
              <>
                <button className="btn-primary btn-sm" disabled={!!approveBlocked} title={approveBlocked ? 'Separation of duties: you cannot approve your own submission' : undefined} style={approveBlocked ? { opacity: 0.5 } : undefined} onClick={() => transition(detail, 'Approved', { approve: true })}>Approve</button>
                <button className="btn-outline btn-sm" onClick={() => decide('Returned')}>Return for Revision</button>
                <button className="btn-danger btn-sm" onClick={() => decide('Rejected')}>Reject</button>
              </>
            )}
            {detail.status === 'Approved' && <button className="btn-primary btn-sm" onClick={() => transition(detail, 'Active')}>Activate</button>}
            {detail.status === 'Active' && (
              <>
                <button className="btn-secondary btn-sm" onClick={() => transition(detail, 'Paused')}>Pause</button>
                <button className="btn-primary btn-sm" onClick={() => transition(detail, 'Completed')}>Complete</button>
              </>
            )}
            {detail.status === 'Paused' && (
              <>
                <button className="btn-primary btn-sm" onClick={() => transition(detail, 'Active')}>Resume</button>
                <button className="btn-primary btn-sm" onClick={() => transition(detail, 'Completed')}>Complete</button>
              </>
            )}
            {['Draft', 'Pending Approval', 'Approved', 'Active', 'Paused'].includes(detail.status) && (
              <button className="btn-danger btn-sm" onClick={() => { setReasonModal({ open: true, to: 'Cancelled', decision: 'Cancelled' }); }}>Cancel</button>
            )}
            {(detail.status === 'Completed' || detail.status === 'Cancelled') && !detail.archived && (
              <button className="btn-secondary btn-sm" onClick={() => transition(detail, detail.status, { archive: true })}>Archive</button>
            )}
            {(detail.status === 'Completed' || detail.status === 'Cancelled') && detail.archived && (
              <button className="btn-secondary btn-sm" onClick={() => { m.setCampaigns(prev => prev.map(x => x.id === detail.id ? { ...x, archived: false, updatedAt: today(), history: [...(x.history || []), { time: nowStr(), user: m.userName, action: 'Restored from archive' }] } : x)); m.toast('Campaign restored'); }}>Restore</button>
            )}
            <button className="btn-ghost btn-sm" onClick={() => { m.setCampaigns(prev => {
              const id = nextId(m.campaigns.map(c => c.id), m.settings.refPrefix || 'MC');
              const copy: CampaignRec = { ...detail, id, name: `${detail.name} (Copy)`, status: 'Draft', spent: 0, approvedBudget: 0, archived: false, createdAt: today(), updatedAt: today(), createdBy: m.me, history: [{ time: nowStr(), user: m.userName, action: 'Duplicated as draft from ' + detail.id }] };
              return [...prev, copy];
            }); m.addActivity('Campaign', detail.id, 'Campaign duplicated as draft'); m.toast('Duplicated as new draft'); setDetailId(null); }}>Duplicate as Draft</button>
          </>
        }>
          {/* Status header strip */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', background: 'var(--fac-surface-2)', border: '1px solid #EBF2F6', borderRadius: 10, padding: '8px 12px', marginBottom: 12 }}>
            <Badge status={detail.status} />
            <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Owner: <b>{detail.owner || '—'}</b></span>
            <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>{fmtDate(detail.startDate)} → {fmtDate(detail.endDate)}</span>
            <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Budget: <b>{fmtMoney(detail.plannedBudget, m.settings.currency)}</b>{detail.approvedBudget ? <> · Approved <b>{fmtMoney(detail.approvedBudget, m.settings.currency)}</b></> : null}</span>
            {isOverdue(detail.endDate) && ['Active', 'Approved'].includes(detail.status) && <Badge status="Overdue" />}
          </div>

          {/* Tabs */}
          <div style={{ display: 'flex', gap: 2, borderBottom: '2px solid #EBF2F6', marginBottom: 12, flexWrap: 'wrap' }}>
            {(['overview', 'objectives', 'channels', 'social', 'budget', 'documents', 'approvals', 'history'] as Tab[]).map(t => (
              <button key={t} onClick={() => setTab(t)} style={{
                padding: '7px 12px', fontSize: 12, fontWeight: 600, border: 'none', background: 'none', cursor: 'pointer',
                color: tab === t ? '#005172' : '#5F5B50', borderBottom: tab === t ? '2px solid #005172' : '2px solid transparent', marginBottom: -2,
              }}>{t === 'budget' ? 'Budget & Expenses' : t === 'social' ? 'Social Posts' : t === 'objectives' ? 'Objectives & Targets' : t[0].toUpperCase() + t.slice(1)}</button>
            ))}
          </div>

          {tab === 'overview' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Fieldk label="Description"><p style={{ fontSize: 12, color: 'var(--fac-text-sub)', margin: 0, whiteSpace: 'pre-wrap' }}>{detail.desc || '—'}</p></Fieldk>
              <Fieldk label="Business Objective"><p style={{ fontSize: 12, color: 'var(--fac-text-sub)', margin: 0 }}>{detail.objective || '—'}</p></Fieldk>
              <Fieldk label="Type / Category"><p style={{ fontSize: 12, margin: 0 }}>{detail.type} · {detail.category}</p></Fieldk>
              <Fieldk label="Priority"><Badge status={detail.priority} /></Fieldk>
              <Fieldk label="Target Audience"><p style={{ fontSize: 12, margin: 0 }}>{detail.audience || '—'}</p></Fieldk>
              <Fieldk label="Target Market / Region"><p style={{ fontSize: 12, margin: 0 }}>{detail.market || '—'}</p></Fieldk>
              <Fieldk label="Team"><p style={{ fontSize: 12, margin: 0 }}>{(detail.team || []).join(', ') || '—'}</p></Fieldk>
              <Fieldk label="Ledger"><p style={{ fontSize: 12, margin: 0 }}>Spent {fmtMoney(detail.spent, m.settings.currency)} of {fmtMoney(detail.plannedBudget, m.settings.currency)}</p>
                <ProgressBar label="Budget used" value={detail.plannedBudget ? Math.min(100, Math.round((detail.spent / detail.plannedBudget) * 100)) : 0} color="#005172" />
              </Fieldk>
              <div style={{ gridColumn: '1 / -1' }}><Fieldk label="Internal Notes"><p style={{ fontSize: 12, margin: 0 }}>{detail.notes || '—'}</p></Fieldk></div>
            </div>
          )}

          {tab === 'objectives' && (
            (detail.targets || []).length ? (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead><tr><th style={thP()}>Metric</th><th style={thP(true)}>Target</th><th style={thP(true)}>Actual</th><th style={thP(true)}>Achievement</th></tr></thead>
                <tbody>
                  {detail.targets.map((t, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid #F6F4EF' }}>
                      <td style={td()}>{t.metric}</td>
                      <td style={td(true)}>{t.target.toLocaleString()}</td>
                      <td style={td(true)}>{t.actual.toLocaleString()}</td>
                      <td style={td(true)}>{t.target ? `${Math.min(999, Math.round((t.actual / t.target) * 100))}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty text="No performance targets defined — add targets when editing the campaign" />
          )}

          {tab === 'channels' && (
            (detail.channels || []).length ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {detail.channels.map(ch => (
                  <span key={ch} style={{ padding: '5px 12px', background: '#EEF5F9', border: '1px solid #CEE0EB', borderRadius: 14, fontSize: 12, fontWeight: 600, color: 'var(--fac-primary)' }}>{ch}</span>
                ))}
              </div>
            ) : <Empty text="No channels selected — edit the campaign to add marketing channels" />
          )}

          {tab === 'social' && (
            detailPosts.length ? (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead><tr><th style={thP()}>Post</th><th style={thP()}>Platform</th><th style={thP()}>Scheduled</th><th style={thP()}>Status</th></tr></thead>
                <tbody>{detailPosts.map(p => (
                  <tr key={p.id} style={{ borderBottom: '1px solid #F6F4EF' }}>
                    <td style={td()}>{p.title}</td><td style={td()}>{p.platform}</td>
                    <td style={td()}>{p.scheduledDate ? `${fmtDate(p.scheduledDate)} ${p.scheduledTime}` : '—'}</td>
                    <td style={td()}><StatusChip status={p.status} /></td>
                  </tr>
                ))}</tbody>
              </table>
            ) : <Empty text="No social posts linked to this campaign yet" />
          )}

          {tab === 'budget' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Budget Lines</div>
                {detailBudgets.length ? (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead><tr><th style={thP()}>ID</th><th style={thP()}>Category</th><th style={thP(true)}>Approved</th><th style={thP()}>Status</th></tr></thead>
                    <tbody>{detailBudgets.map(b => (
                      <tr key={b.id} style={{ borderBottom: '1px solid #F6F4EF' }}>
                        <td style={td()}>{b.id}</td><td style={td()}>{b.category}</td>
                        <td style={td(true)}>{fmtMoney(b.approved || b.requested, m.settings.currency)}</td>
                        <td style={td()}><StatusChip status={b.status} /></td>
                      </tr>
                    ))}</tbody>
                  </table>
                ) : <Empty text="No budget lines linked — request budget from the Marketing Budget page" />}
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Expenses</div>
                {detailExpenses.length ? (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead><tr><th style={thP()}>ID</th><th style={thP()}>Category</th><th style={thP(true)}>Total</th><th style={thP()}>Status</th></tr></thead>
                    <tbody>{detailExpenses.map(e => (
                      <tr key={e.id} style={{ borderBottom: '1px solid #F6F4EF' }}>
                        <td style={td()}>{e.id}</td><td style={td()}>{e.category}</td>
                        <td style={td(true)}>{fmtMoney(e.total, m.settings.currency)}</td>
                        <td style={td()}><StatusChip status={e.status} /></td>
                      </tr>
                    ))}</tbody>
                  </table>
                ) : <Empty text="No marketing expenses linked to this campaign" />}
              </div>
            </div>
          )}

          {tab === 'documents' && <AttachmentList files={detail.attachments || []} />}

          {tab === 'approvals' && (
            detailApprovals.length ? (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead><tr><th style={thP()}>Date</th><th style={thP()}>Stage</th><th style={thP()}>Decision</th><th style={thP()}>Actor</th><th style={thP()}>Reason</th></tr></thead>
                <tbody>{detailApprovals.map(a => (
                  <tr key={a.id} style={{ borderBottom: '1px solid #F6F4EF' }}>
                    <td style={td()}>{a.date}</td><td style={td()}>{a.stage}</td>
                    <td style={td()}><StatusChip status={a.decision === 'Rejected' ? 'Rejected' : a.decision} /></td>
                    <td style={td()}>{a.actor || '—'}</td><td style={td()}>{a.reason || '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
            ) : <Empty text="No approval decisions recorded yet" />
          )}

          {tab === 'history' && (
            (detail.history || []).concat(detailActivity.map(a => ({ time: `${a.date} (activity)`, user: a.user, action: a.action, details: a.details }))).length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 320, overflow: 'auto' }}>
                {[...(detail.history || [])].reverse().map((h, i) => (
                  <div key={i} style={{ fontSize: 12, padding: '6px 8px', background: 'var(--fac-surface-2)', borderRadius: 6 }}>
                    <span style={{ fontWeight: 700 }}>{h.user}</span> · <span>{h.action}</span>{h.details ? <span style={{ color: 'var(--fac-text-sub)' }}> — {h.details}</span> : null}
                    <span style={{ color: 'var(--fac-text-mute)' }}> · {h.time}</span>
                  </div>
                ))}
              </div>
            ) : <Empty text="No history recorded yet" />
          )}
        </Modal>
      )}

      {/* Rejection / return reason */}
      <ReasonPrompt
        open={reasonModal.open}
        title={reasonModal.decision === 'Cancelled' ? 'Cancel Campaign' : reasonModal.decision === 'Rejected' ? 'Reject Campaign' : 'Return for Revision'}
        onClose={() => setReasonModal(r => ({ ...r, open: false }))}
        onConfirm={reason => {
          if (detailId) {
            const c = m.campaigns.find(x => x.id === detailId);
            if (c) transition(c, reasonModal.to, { reason });
          }
          setReasonModal(r => ({ ...r, open: false }));
          setDetailId(null);
        }}
      />
      {guard.modal}
    </div>
  );
}

/* ─── Form field groups ─── */
function FormSections({ form, setForm, files, setFiles, teamText, setTeamText, chanText, setChanText, targets, setTargets }: {
  form: CampaignRec; setForm: React.Dispatch<React.SetStateAction<CampaignRec>>;
  files: Attachment[]; setFiles: (f: Attachment[] | ((p: Attachment[]) => Attachment[])) => void;
  teamText: string; setTeamText: (v: string) => void; chanText: string; setChanText: (v: string) => void;
  targets: { metric: string; target: string; actual: string }[]; setTargets: React.Dispatch<React.SetStateAction<{ metric: string; target: string; actual: string }[]>>;
}) {
  const S = (k: keyof CampaignRec, label: string, extra?: React.CSSProperties, children?: React.ReactNode) => (
    <div style={{ ...extra }}>
      <label style={lblK}>{label}</label>
      {children ?? (
        <input
          value={String(form[k] ?? '')}
          onChange={e => setForm(f => ({ ...f, [k]: typeof form[k] === 'number' ? Number(e.target.value) : e.target.value }))}
          style={inpK}
        />
      )}
    </div>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '62vh', overflow: 'auto', paddingRight: 4 }}>
      <Section title="Basic Information">
        <div style={grid2}>
          {S('id', 'Campaign ID (auto)', undefined, <input value={form.id} readOnly style={{ ...inpK, background: 'var(--fac-surface-2)', color: 'var(--fac-text-sub)' }} />)}
          {S('name', 'Campaign Name *')}
          {S('desc', 'Description', { gridColumn: '1 / -1' }, <textarea rows={2} value={form.desc} onChange={e => setForm(f => ({ ...f, desc: e.target.value }))} style={{ ...inpK, resize: 'vertical' }} />)}
          {S('category', 'Category', undefined, Sel(form.category, CAMPAIGN_CATEGORIES, v => setForm(f => ({ ...f, category: v }))))}
          {S('type', 'Campaign Type', undefined, Sel(form.type, CAMPAIGN_TYPES, v => setForm(f => ({ ...f, type: v }))))}
          {S('objective', 'Business Objective', { gridColumn: '1 / -1' })}
        </div>
        <div style={grid4}>
          {S('priority', 'Priority', undefined, Sel(form.priority, PRIORITIES, v => setForm(f => ({ ...f, priority: v as CampaignRec['priority'] })), false))}
          {S('audience', 'Target Audience')}
          {S('market', 'Target Market')}
          {S('owner', 'Campaign Owner *', undefined, Sel(form.owner, [form.owner, ...EMPLOYEE_NAMES].filter((v, i, a) => v && a.indexOf(v) === i), v => setForm(f => ({ ...f, owner: v }))))}
        </div>
        <div style={grid2}>
          {S('startDate', 'Start Date *', undefined, <input type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} style={inpK} />)}
          {S('endDate', 'End Date *', undefined, <input type="date" value={form.endDate} min={form.startDate || undefined} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} style={inpK} />)}
        </div>
      </Section>
      <Section title="Planning">
        <div style={grid2}>
          <div><label style={lblK}>Team Members (comma separated)</label>
            <input value={teamText} onChange={e => setTeamText(e.target.value)} list="mkt-employees" style={inpK} />
            <datalist id="mkt-employees">{EMPLOYEE_NAMES.map(n => <option key={n} value={n} />)}</datalist>
          </div>
          <div><label style={lblK}>Marketing Channels (comma separated)</label>
            <input value={chanText} onChange={e => setChanText(e.target.value)} list="mkt-channels" style={inpK} placeholder="e.g. Instagram, Google Ads" />
            <datalist id="mkt-channels">{CHANNELS.map(n => <option key={n} value={n} />)}</datalist>
          </div>
        </div>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <label style={lblK}>Performance Targets</label>
            <button type="button" className="btn-ghost btn-xs" onClick={() => setTargets(t => [...t, { metric: '', target: '', actual: '' }])}>+ Add Target</button>
          </div>
          {targets.length === 0 && <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>No targets added — e.g. Leads, Impressions</div>}
          {targets.map((t, i) => (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr auto', gap: 6, marginBottom: 6 }}>
              <input placeholder="Metric (e.g. Leads)" value={t.metric} onChange={e => setTargets(a => a.map((x, j) => j === i ? { ...x, metric: e.target.value } : x))} style={inpK} />
              <input placeholder="Target" type="number" value={t.target} onChange={e => setTargets(a => a.map((x, j) => j === i ? { ...x, target: e.target.value } : x))} style={inpK} />
              <input placeholder="Actual so far" type="number" value={t.actual} onChange={e => setTargets(a => a.map((x, j) => j === i ? { ...x, actual: e.target.value } : x))} style={inpK} />
              <button type="button" className="btn-ghost btn-xs" onClick={() => setTargets(a => a.filter((_, j) => j !== i))} aria-label="Remove target">✕</button>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Financial">
        <div style={grid4}>
          {S('plannedBudget', 'Planned Budget', undefined, <input type="number" min={0} value={form.plannedBudget || ''} onChange={e => setForm(f => ({ ...f, plannedBudget: Number(e.target.value) || 0 }))} style={inpK} />)}
          {S('approvedBudget', 'Approved Budget', undefined, <input type="number" min={0} value={form.approvedBudget || ''} onChange={e => setForm(f => ({ ...f, approvedBudget: Number(e.target.value) || 0 }))} style={inpK} />)}
          {S('spent', 'Actual Spending', undefined, <input type="number" min={0} value={form.spent || ''} onChange={e => setForm(f => ({ ...f, spent: Number(e.target.value) || 0 }))} style={inpK} />)}
          {S('leads', 'Leads (metrics)', undefined, <input type="number" min={0} value={form.leads || ''} onChange={e => setForm(f => ({ ...f, leads: Number(e.target.value) || 0 }))} style={inpK} />)}
        </div>
        <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>Actual spending should be reconciled with Marketing Expenses; the Approved Budget is set automatically when the campaign is approved.</div>
      </Section>
      <Section title="Resources">
        <FileField files={files} setFiles={setFiles} />
        {S('notes', 'Internal Notes', { gridColumn: '1 / -1' }, <textarea rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} style={{ ...inpK, resize: 'vertical' }} />)}
      </Section>
    </div>
  );
}

/* ─── tiny style helpers ─── */
const lblK: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 700, color: '#405866', marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.2 };
const inpK: React.CSSProperties = { width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid #E0E9EF', fontSize: 12, outline: 'none', background: '#fff', color: '#1D1707', fontWeight: 500 };
const grid2: React.CSSProperties = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 };
const grid4: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginTop: 10 };
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ border: '1px solid #EBF2F6', borderRadius: 10, padding: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-primary)', marginBottom: 10 }}>{title}</div>
      {children}
    </div>
  );
}
function Sel(value: string, opts: string[], onChange: (v: string) => void, searchable = true) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} style={inpK}>
      {(searchable ? opts.filter(o => o) : opts).map(o => <option key={o}>{o}</option>)}
    </select>
  );
}
export function Fieldk({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-mute)', marginBottom: 3, textTransform: 'uppercase' }}>{label}</div>{children}</div>;
}

export const thP = (right = false): React.CSSProperties => ({ padding: '7px 10px', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: '#5F5B50', borderBottom: '1px solid #E0E9EF', textAlign: right ? 'right' : 'left', whiteSpace: 'nowrap' });

export function td(right = false): React.CSSProperties {
  return { padding: '8px 10px', verticalAlign: 'top', textAlign: right ? 'right' : 'left', color: '#2B4452' };
}

const thPlain = (): React.CSSProperties => ({ padding: '8px 10px', fontSize: 12, textTransform: 'uppercase', color: '#5F5B50', borderBottom: '1px solid #E0E9EF', whiteSpace: 'nowrap', position: 'sticky' as const, top: 0, background: '#FBFAF5', zIndex: 1 });

const CAMPAIGN_CSV_COLS = [
  { key: 'id', label: 'Campaign ID' }, { key: 'name', label: 'Name' }, { key: 'type', label: 'Type' },
  { key: 'category', label: 'Category' }, { key: 'owner', label: 'Owner' }, { key: 'startDate', label: 'Start' },
  { key: 'endDate', label: 'End' }, { key: 'status', label: 'Status' }, { key: 'plannedBudget', label: 'Planned Budget' },
  { key: 'approvedBudget', label: 'Approved Budget' }, { key: 'spent', label: 'Actual Spending' }, { key: 'leads', label: 'Leads' },
];

export { Kpi, selStyle, Panel };
