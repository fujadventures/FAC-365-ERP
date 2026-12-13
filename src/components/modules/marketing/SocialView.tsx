/*
 * Social Media — unified content workspace. No platform integration is
 * connected, so publishing is recorded as an explicit manual confirmation
 * (never simulated automatically). Statuses follow the configured workflow.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import {
  Ctx, selStyle, inputStyle, Empty, ReasonPrompt, Kpi, MiniBar, StatusChip, nextId, Panel,
  useUnsavedGuard, FileField, AttachmentList, EMPLOYEE_NAMES, ICONS,
} from './shared';
import {
  SocialPostRec, PostStatus, PLATFORMS, fmtMoney, fmtDate, today, nowStr,
  isOverdue, exportCsv, PostMetrics,
} from '@/data/marketing-entities';
import { APPROVER_USERNAMES } from './shared';
import type { Attachment } from '@/components/ui/FileUpload';

const EMPTY: SocialPostRec = {
  id: '', title: '', platform: PLATFORMS[0], account: '', campaignId: '', campaignName: '',
  content: '', hashtags: '', attachments: [], cta: '', destinationUrl: '',
  owner: '', reviewer: '', scheduledDate: '', scheduledTime: '', publishedDate: '',
  status: 'Draft', metrics: { reach: 0, clicks: 0, conversions: 0 }, history: [],
  notes: '', createdBy: '', createdAt: '', updatedAt: '',
};

const CAN_POST_TRANSITION = (from: PostStatus, to: PostStatus): boolean => {
  const map: Partial<Record<PostStatus, PostStatus[]>> = {
    'Draft': ['Pending Approval', 'Scheduled', 'Cancelled'],
    'Pending Approval': ['Approved', 'Draft', 'Scheduled', 'Cancelled'],
    'Approved': ['Scheduled', 'Draft', 'Cancelled'],
    'Scheduled': ['Publishing', 'Approved', 'Failed', 'Cancelled'],
    'Publishing': ['Published', 'Failed'],
    'Failed': ['Scheduled', 'Draft', 'Cancelled'],
    'Published': [],
  };
  return (map[from] || []).includes(to);
};

export default function SocialView({ m }: { m: Ctx }) {
  const [search, setSearch] = useState('');
  const [platformF, setPlatformF] = useState('all');
  const [campaignF, setCampaignF] = useState('all');
  const [ownerF, setOwnerF] = useState('all');
  const [statusF, setStatusF] = useState('all');
  const [dateF, setDateF] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<SocialPostRec>(EMPTY);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [reasonModal, setReasonModal] = useState<{ open: boolean; to: PostStatus; decision: 'Rejected' | 'Returned' | 'Cancelled' }>({ open: false, to: 'Draft', decision: 'Returned' });
  const [publishModal, setPublishModal] = useState<{ open: boolean; post: SocialPostRec | null; metrics: PostMetrics }>({ open: false, post: null, metrics: { reach: 0, clicks: 0, conversions: 0 } });
  const [preview, setPreview] = useState(false);

  /* Dashboard drill / quick actions */
  useEffect(() => {
    if (m.intent.nonce === 0 || m.intent.view !== 'social') return;
    if (m.intent.filters.status) setStatusF(m.intent.filters.status);
    if (m.intent.action === 'create' || m.intent.action === 'schedule') openCreate(m.intent.action === 'schedule');
  }, [m.intent.nonce]);

  const openCreate = (schedule = false) => {
    setEditId(null);
    setForm({ ...EMPTY, id: nextId(m.posts.map(p => p.id), 'MP'), status: schedule ? 'Scheduled' : (m.settings.defaultCampaignStatus === 'Draft' ? 'Draft' : 'Draft') });
    setFiles([]);
    setFormOpen(true);
  };

  const openEdit = (p: SocialPostRec) => {
    setEditId(p.id);
    setForm(p);
    setFiles(p.attachments || []);
    setFormOpen(true);
  };

  const dirty = formOpen && (form.title !== '' || form.content !== '');
  const guard = useUnsavedGuard(dirty, () => setFormOpen(false));

  const save = (submit: boolean, schedule: boolean) => {
    if (!form.title.trim()) { alert('Post Title is required.'); return; }
    if (!form.content.trim()) { alert('Caption / content is required.'); return; }
    if (!form.owner) { alert('Content Owner is required.'); return; }
    if (schedule || form.status === 'Scheduled') {
      if (!form.scheduledDate) { alert('Scheduled date is required to schedule the post.'); return; }
    }
    const status: PostStatus = schedule ? 'Scheduled' : submit ? 'Pending Approval' : (editId ? form.status : 'Draft');
    if (!CAN_POST_TRANSITION(form.status, status) && editId) {
      alert(`Transition ${form.status} → ${status} is not allowed from the editor. Use the post workflow actions.`); return;
    }
    const rec: SocialPostRec = {
      ...form,
      title: form.title.trim(),
      campaignName: m.campaigns.find(c => c.id === form.campaignId)?.name || '',
      attachments: files,
      status,
      history: [...(form.history || []), { time: nowStr(), user: m.userName, action: editId ? 'Updated post' : 'Created post', details: status !== form.status ? `Status → ${status}` : undefined }],
      createdBy: editId ? form.createdBy : m.me,
      createdAt: editId ? form.createdAt : today(),
      updatedAt: today(),
    };
    m.setPosts(prev => editId ? prev.map(p => p.id === editId ? rec : p) : [...prev, rec]);
    m.addActivity('Social Post', rec.id, editId ? 'Social post updated' : (schedule ? 'Post scheduled' : submit ? 'Post submitted for approval' : 'Post draft saved'), rec.title);
    if (submit || schedule) {
      APPROVER_USERNAMES.filter(u => u !== m.me).forEach(u => m.notify(u, `Social post "${rec.title}" (${rec.id}) ${schedule ? 'scheduled' : 'needs approval'} — submitted by ${m.userName}`, rec.id));
      m.notify(form.owner, `Social post "${rec.title}" ${schedule ? 'was scheduled' : 'was submitted for approval'}`, rec.id);
    }
    m.toast(editId ? 'Post updated' : schedule ? 'Post scheduled' : 'Post saved');
    setFormOpen(false);
  };

  const transition = (p: SocialPostRec, to: PostStatus, opts?: { reason?: string; metrics?: PostMetrics }) => {
    if (to === 'Approved' && !m.canApprove) { alert('You do not have permission to approve posts.'); return; }
    if (to === 'Approved' && p.createdBy === m.me) { alert('Separation of duties: you cannot approve your own post.'); return; }
    if (!CAN_POST_TRANSITION(p.status, to)) { alert(`Transition ${p.status} → ${to} is not allowed.`); return; }
    const updated: SocialPostRec = {
      ...p,
      status: to,
      publishedDate: to === 'Published' ? today() : p.publishedDate,
      metrics: opts?.metrics || p.metrics || { reach: 0, clicks: 0, conversions: 0 },
      history: [...(p.history || []), { time: nowStr(), user: m.userName, action: `Status: ${p.status} → ${to}`, details: opts?.reason }],
      reviewer: to === 'Approved' ? m.userName : p.reviewer,
      updatedAt: today(),
    };
    m.setPosts(prev => prev.map(x => x.id === p.id ? updated : x));
    m.addActivity('Social Post', p.id, `Post status changed to ${to}`, p.title);
    if (to === 'Approved') {
      m.addApproval({ refType: 'Social Post', refId: p.id, refTitle: p.title, requester: p.createdBy, amount: 0, stage: 'Content approval', decision: 'Approved', actor: m.userName, reason: '—', date: today() });
      m.notify(p.createdBy, `Your social post "${p.title}" was approved by ${m.userName}`, p.id);
      m.notify(p.owner || p.createdBy, `Post "${p.title}" is approved — ready to schedule or publish`, p.id);
    }
    if (to === 'Cancelled' || to === 'Rejected') {
      m.addApproval({ refType: 'Social Post', refId: p.id, refTitle: p.title, requester: p.createdBy, amount: 0, stage: 'Content ' + (to === 'Rejected' ? 'approval' : 'workflow'), decision: to === 'Rejected' ? 'Rejected' : 'Returned', actor: m.userName, reason: opts?.reason || '—', date: today() });
      m.notify(p.createdBy, `Post "${p.title}" was ${to === 'Rejected' ? 'rejected' : 'cancelled'} by ${m.userName}: ${opts?.reason || ''}`, p.id);
    }
    m.toast(`Post ${to.toLowerCase()}`);
  };

  const markPublished = (metrics: PostMetrics) => {
    const p = publishModal.post;
    if (!p) return;
    const updated: SocialPostRec = {
      ...p, status: 'Published', publishedDate: today(),
      metrics,
      history: [...(p.history || []), { time: nowStr(), user: m.userName, action: 'Status: Scheduled → Published', details: 'Published manually — no platform integration connected. Metrics recorded manually.' }],
      updatedAt: today(),
    };
    m.setPosts(prev => prev.map(x => x.id === p.id ? updated : x));
    m.addActivity('Social Post', p.id, 'Post published (manual confirmation)', `${p.title} · reach ${metrics.reach}, clicks ${metrics.clicks}, conversions ${metrics.conversions}`);
    m.toast('Post marked as published (manual entry)');
    setPublishModal({ open: false, post: null, metrics: { reach: 0, clicks: 0, conversions: 0 } });
  };

  const listing = useMemo(() => {
    let rows = m.posts;
    if (search.trim()) { const q = search.toLowerCase(); rows = rows.filter(p => p.title.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)); }
    if (platformF !== 'all') rows = rows.filter(p => p.platform === platformF);
    if (campaignF !== 'all') rows = rows.filter(p => p.campaignId === campaignF);
    if (ownerF !== 'all') rows = rows.filter(p => p.owner === ownerF);
    if (statusF !== 'all') rows = rows.filter(p => p.status === statusF);
    if (dateF) rows = rows.filter(p => p.scheduledDate === dateF);
    return [...rows].sort((a, b) => {
      const ak = `${a.scheduledDate}${a.scheduledTime}`, bk = `${b.scheduledDate}${b.scheduledTime}`;
      if (ak && bk) return ak.localeCompare(bk);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [m.posts, search, platformF, campaignF, ownerF, statusF, dateF]);

  const totalP = m.posts.length;
  const stat = (s: PostStatus) => m.posts.filter(p => p.status === s).length;
  const detail = m.posts.find(p => p.id === detailId) || null;
  const owners = Array.from(new Set(m.posts.map(p => p.owner).filter(Boolean)));
  const platformRows = PLATFORMS.map(pl => ({ label: pl, value: m.posts.filter(p => p.platform === pl).length })).filter(r => r.value > 0);
  const overdue = (p: SocialPostRec) => p.status === 'Scheduled' && p.scheduledDate && isOverdue(p.scheduledDate);

  const POST_CSV_COLS = [
    { key: 'id', label: 'Post ID' }, { key: 'title', label: 'Title' }, { key: 'platform', label: 'Platform' },
    { key: 'campaignName', label: 'Campaign' }, { key: 'owner', label: 'Owner' }, { key: 'scheduledDate', label: 'Scheduled' },
    { key: 'status', label: 'Status' }, { key: 'publishedDate', label: 'Published' },
  ];

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--fac-text)', margin: 0 }}>Social Media</h2>
          <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 2 }}>Home / Marketing / Social Media · {totalP} posts</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-outline btn-sm" onClick={() => { exportCsv('social-posts', POST_CSV_COLS, listing as unknown as Record<string, unknown>[]); m.toast('Posts exported'); }}>Export CSV</button>
          <button className="btn-primary btn-sm" onClick={() => openCreate()}>+ New Post</button>
        </div>
      </div>

      {/* Manual-publishing notice (real limitation, not decoration) */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: '#92400E', marginBottom: 12 }}>
        <b>Integration status:</b> no social platform API is connected — publishing is recorded manually after it happens. Posts are marked Published only via explicit confirmation with metrics entry.
      </div>

      {/* Overview stats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10, marginBottom: 12 }}>
        <Kpi label="Total Posts" value={totalP} onClick={() => { setStatusF('all'); }} />
        <Kpi label="Draft" value={stat('Draft')} color="#4D5F64" onClick={() => setStatusF('Draft')} />
        <Kpi label="Pending Approval" value={stat('Pending Approval')} color="#B45309" onClick={() => setStatusF('Pending Approval')} />
        <Kpi label="Scheduled" value={stat('Scheduled')} color="#1D4ED8" onClick={() => setStatusF('Scheduled')} />
        <Kpi label="Published" value={stat('Published')} color="#15803D" onClick={() => setStatusF('Published')} />
        <Kpi label="Failed" value={stat('Failed')} color="#B91C1C" onClick={() => setStatusF('Failed')} />
      </div>

      {platformRows.length > 0 && (
        <Panel title="Platform Distribution" style={{ marginBottom: 12, maxWidth: 420 }}>
          <MiniBar rows={platformRows} onClick={l => setPlatformF(l)} color="#1D4ED8" />
        </Panel>
      )}

      {/* Toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <input placeholder="🔍 Search posts…" value={search} onChange={e => setSearch(e.target.value)} style={{ ...inputStyle, minWidth: 180 }} />
        <select value={platformF} onChange={e => setPlatformF(e.target.value)} style={selStyle}><option value="all">All Platforms</option>{PLATFORMS.map(x => <option key={x}>{x}</option>)}</select>
        <select value={campaignF} onChange={e => setCampaignF(e.target.value)} style={selStyle}><option value="all">All Campaigns</option>{m.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select value={ownerF} onChange={e => setOwnerF(e.target.value)} style={selStyle}><option value="all">All Owners</option>{owners.map(o => <option key={o}>{o}</option>)}</select>
        <select value={statusF} onChange={e => setStatusF(e.target.value)} style={selStyle}>{['all', 'Draft', 'Pending Approval', 'Approved', 'Scheduled', 'Publishing', 'Published', 'Failed', 'Rejected', 'Cancelled'].map(s => <option key={s} value={s}>{s === 'all' ? 'All Statuses' : s}</option>)}</select>
        <input type="date" value={dateF} onChange={e => setDateF(e.target.value)} style={selStyle} title="Scheduled on" />
      </div>

      {/* Table */}
      <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #E7EBF0', boxShadow: '0 1px 2px rgba(16,42,67,0.04)', overflow: 'auto', maxHeight: 'calc(100vh - 430px)' }}>
        {listing.length ? (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr>{['Post ID', 'Title', 'Platform', 'Campaign', 'Owner', 'Scheduled', 'Status', 'Published', 'Actions'].map(h => (
              <th key={h} style={{ padding: '8px 10px', fontSize: 12, textTransform: 'uppercase', color: 'var(--fac-text-sub)', borderBottom: '1px solid var(--fac-line)', textAlign: 'left', whiteSpace: 'nowrap', position: 'sticky' as const, top: 0, background: 'var(--fac-surface-2)' }}>{h}</th>
            ))}</tr></thead>
            <tbody>
              {listing.map(p => (
                <tr key={p.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                  <td style={{ padding: '8px 10px', fontFamily: 'monospace', color: 'var(--fac-text-sub)' }}>{p.id}</td>
                  <td style={{ padding: '8px 10px' }}>
                    <span onClick={() => setDetailId(p.id)} style={{ fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', textDecorationColor: '#CBD5E1' }}>{p.title}</span>
                    {overdue(p) && <span style={{ marginLeft: 6 }}><Badge status="Overdue" /></span>}
                  </td>
                  <td style={{ padding: '8px 10px' }}>{p.platform}</td>
                  <td style={{ padding: '8px 10px' }}>{p.campaignName || '—'}</td>
                  <td style={{ padding: '8px 10px' }}>{p.owner || '—'}</td>
                  <td style={{ padding: '8px 10px' }}>{p.scheduledDate ? `${fmtDate(p.scheduledDate)} ${p.scheduledTime}` : '—'}</td>
                  <td style={{ padding: '8px 10px' }}><Badge status={p.status} /></td>
                  <td style={{ padding: '8px 10px' }}>{p.publishedDate ? fmtDate(p.publishedDate) : '—'}</td>
                  <td style={{ padding: '8px 10px' }}>
                    <button className="btn-ghost btn-xs" onClick={() => setDetailId(p.id)}>View</button>
                    <button className="btn-ghost btn-xs" onClick={() => openEdit(p)}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty text={m.posts.length ? 'No posts match the filters' : 'No social posts yet — compose your first post'} />}
      </div>

      {/* Create/Edit composer */}
      {formOpen && (
        <Modal open onClose={guard.ask} title={editId ? `Edit Post — ${form.id}` : `New Post — ${form.id}`} size="lg" footer={
          <>
            <button className="btn-outline btn-sm" onClick={guard.ask}>Cancel</button>
            <button className="btn-secondary btn-sm" onClick={() => setPreview(p => !p)}>{preview ? 'Edit' : 'Preview'}</button>
            <button className="btn-secondary btn-sm" onClick={() => save(false, false)}>Save Draft</button>
            {form.status === 'Approved' || editId === null || form.status === 'Draft' ? (
              <button className="btn-primary btn-sm" onClick={() => save(false, true)}>Schedule</button>
            ) : null}
            <button className="btn-primary btn-sm" onClick={() => save(true, false)}>Submit for Approval</button>
          </>
        }>
          {preview ? <PostPreview post={form} /> : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '62vh', overflow: 'auto', paddingRight: 4 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <FieldL label="Post ID (auto)"><input value={form.id} readOnly style={{ ...inputStyle, width: '100%', background: 'var(--fac-surface-2)', color: 'var(--fac-text-sub)' }} /></FieldL>
                <FieldL label="Post Title *"><input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></FieldL>
                <FieldL label="Platform *">
                  <select value={form.platform} onChange={e => setForm(f => ({ ...f, platform: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>
                    {PLATFORMS.map(x => <option key={x}>{x}</option>)}
                  </select>
                </FieldL>
                <FieldL label="Connected Account"><input value={form.account} onChange={e => setForm(f => ({ ...f, account: e.target.value }))} placeholder="e.g. @fujairahadventures" style={{ ...inputStyle, width: '100%' }} /></FieldL>
                <FieldL label="Associated Campaign">
                  <select value={form.campaignId} onChange={e => setForm(f => ({ ...f, campaignId: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>
                    <option value="">— none —</option>
                    {m.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </FieldL>
                <FieldL label="Content Owner *">
                  <select value={form.owner} onChange={e => setForm(f => ({ ...f, owner: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>
                    <option value="">— select —</option>
                    {[form.owner, ...EMPLOYEE_NAMES].filter((v, i, a) => v && a.indexOf(v) === i).map(o => <option key={o}>{o}</option>)}
                  </select>
                </FieldL>
                <FieldL label="Reviewer">
                  <select value={form.reviewer} onChange={e => setForm(f => ({ ...f, reviewer: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>
                    <option value="">— none —</option>
                    {[form.reviewer, ...EMPLOYEE_NAMES].filter((v, i, a) => v && a.indexOf(v) === i).map(o => <option key={o}>{o}</option>)}
                  </select>
                </FieldL>
                <FieldL label="Destination URL"><input value={form.destinationUrl} onChange={e => setForm(f => ({ ...f, destinationUrl: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></FieldL>
                <FieldL label="Scheduled Date"><input type="date" value={form.scheduledDate} onChange={e => setForm(f => ({ ...f, scheduledDate: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></FieldL>
                <FieldL label="Scheduled Time"><input type="time" value={form.scheduledTime} onChange={e => setForm(f => ({ ...f, scheduledTime: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></FieldL>
                <FieldL label="Call to Action"><input value={form.cta} onChange={e => setForm(f => ({ ...f, cta: e.target.value }))} placeholder="e.g. Book now" style={{ ...inputStyle, width: '100%' }} /></FieldL>
                <FieldL label="Timezone (module default)"><input value={m.settings.timezone || 'Asia/Dubai'} readOnly style={{ ...inputStyle, width: '100%', background: 'var(--fac-surface-2)', color: 'var(--fac-text-sub)' }} /></FieldL>
              </div>
              <FieldL label="Caption / Content *"><textarea rows={4} value={form.content} onChange={e => setForm(f => ({ ...f, content: e.target.value }))} style={{ ...inputStyle, width: '100%', resize: 'vertical' }} />
                <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 2 }}>
                  Character limit check: {form.content.length} chars {form.platform === 'X' ? (form.content.length > 280 ? '— exceeds X limit (280)' : '— within X limit (280)') : '(Instagram/Facebook allow longer captions)'}
                </div>
              </FieldL>
              <FieldL label="Hashtags"><input value={form.hashtags} onChange={e => setForm(f => ({ ...f, hashtags: e.target.value }))} placeholder="#adventure #fujairah" style={{ ...inputStyle, width: '100%' }} /></FieldL>
              <FileField files={files} setFiles={setFiles} />
              <FieldL label="Internal Notes"><textarea rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} style={{ ...inputStyle, width: '100%', resize: 'vertical' }} /></FieldL>
            </div>
          )}
        </Modal>
      )}

      {/* Detail + workflow */}
      {detail && (
        <Modal open onClose={() => setDetailId(null)} title={`Post ${detail.id} — ${detail.title}`} size="lg" footer={
          <>
            {detail.status === 'Draft' && <><button className="btn-secondary btn-sm" onClick={() => transition(detail, 'Pending Approval')}>Submit for Approval</button>{detail.scheduledDate && <button className="btn-primary btn-sm" onClick={() => transition(detail, 'Scheduled')}>Schedule</button>}</>}
            {detail.status === 'Pending Approval' && m.canApprove && (
              <>
                <button className="btn-primary btn-sm" disabled={detail.createdBy === m.me} title={detail.createdBy === m.me ? 'Separation of duties' : undefined} style={detail.createdBy === m.me ? { opacity: 0.5 } : undefined} onClick={() => transition(detail, 'Approved')}>Approve</button>
                <button className="btn-outline btn-sm" onClick={() => setReasonModal({ open: true, to: 'Draft', decision: 'Returned' })}>Return for Revision</button>
                <button className="btn-danger btn-sm" onClick={() => setReasonModal({ open: true, to: 'Rejected', decision: 'Rejected' })}>Reject</button>
              </>
            )}
            {detail.status === 'Approved' && (
              <>
                <button className="btn-primary btn-sm" onClick={() => { openEdit(detail); setDetailId(null); }}>Schedule / Reschedule</button>
                <button className="btn-outline btn-sm" onClick={() => { transition(detail, 'Scheduled'); setDetailId(null); }}>Confirm Schedule{detail.scheduledDate ? '' : ' (date required)'}</button>
              </>
            )}
            {detail.status === 'Scheduled' && (
              <>
                <button className="btn-primary btn-sm" onClick={() => { openEdit(detail); setDetailId(null); }}>Reschedule</button>
                <button className="btn-outline btn-sm" onClick={() => setPublishModal({ open: true, post: detail, metrics: detail.metrics || { reach: 0, clicks: 0, conversions: 0 } })}>Mark Published (manual)</button>
                <button className="btn-danger btn-sm" onClick={() => transition(detail, 'Cancelled')}>Cancel Schedule</button>
              </>
            )}
            {detail.status === 'Failed' && (
              <>
                <button className="btn-primary btn-sm" onClick={() => transition(detail, 'Scheduled')}>Retry — Move to Scheduled</button>
                <button className="btn-ghost btn-sm" onClick={() => transition(detail, 'Draft')}>Back to Draft</button>
              </>
            )}
            <button className="btn-ghost btn-sm" onClick={() => { setPreview(true); openEdit(detail); setDetailId(null); }}>Preview</button>
            {detail.status !== 'Published' && detail.status !== 'Cancelled' && <button className="btn-ghost btn-sm" onClick={() => transition(detail, 'Cancelled')}>Cancel</button>}
          </>
        }>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', background: 'var(--fac-surface-2)', border: '1px solid #EDF1F7', borderRadius: 10, padding: '8px 12px', marginBottom: 12 }}>
            <Badge status={detail.status} />
            <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>{detail.platform}{detail.account ? ` · ${detail.account}` : ''}</span>
            <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Owner: <b>{detail.owner || '—'}</b></span>
            {detail.scheduledDate && <span style={{ fontSize: 12, color: overdue(detail) ? '#B91C1C' : '#475569' }}>Scheduled {fmtDate(detail.scheduledDate)} {detail.scheduledTime}{overdue(detail) ? ' · overdue' : ''}</span>}
            {detail.publishedDate && <span style={{ fontSize: 12, color: '#15803D' }}>Published {fmtDate(detail.publishedDate)}</span>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
            <div>
              <FieldL label="Caption"><p style={{ fontSize: 12, color: '#334155', margin: 0, whiteSpace: 'pre-wrap' }}>{detail.content || '—'}</p></FieldL>
              <div style={{ height: 10 }} />
              <FieldL label="Hashtags"><p style={{ fontSize: 12, color: 'var(--fac-primary)', margin: 0, fontWeight: 600 }}>{detail.hashtags || '—'}</p></FieldL>
              <div style={{ height: 10 }} />
              <FieldL label="Call to Action / Destination"><p style={{ fontSize: 12, margin: 0 }}>{detail.cta || '—'} {detail.destinationUrl ? <a href={detail.destinationUrl} style={{ color: '#1D4ED8' }}>{detail.destinationUrl}</a> : null}</p></FieldL>
              <div style={{ height: 10 }} />
              <FieldL label="Attachments"><AttachmentList files={detail.attachments || []} /></FieldL>
              <div style={{ height: 10 }} />
              <FieldL label="Publishing History">
                {(detail.history || []).length ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 180, overflow: 'auto' }}>
                    {[...(detail.history || [])].reverse().map((h, i) => (
                      <div key={i} style={{ fontSize: 12, color: 'var(--fac-text-sub)', background: 'var(--fac-surface-2)', borderRadius: 6, padding: '5px 8px' }}>
                        <b>{h.user}</b> · {h.action}{h.details ? <> — <span style={{ color: 'var(--fac-text-sub)' }}>{h.details}</span></> : null} <span style={{ color: 'var(--fac-text-mute)' }}>· {h.time}</span>
                      </div>
                    ))}
                  </div>
                ) : <Empty text="No history yet" />}
              </FieldL>
            </div>
            <div>
              <PostPreview post={detail} compact />
              {detail.status === 'Published' && (
                <>
                  <div style={{ height: 10 }} />
                  <FieldL label="Recorded Performance (manual)">
                    <div style={{ fontSize: 12, color: '#334155' }}>
                      Reach: <b>{(detail.metrics?.reach || 0).toLocaleString()}</b><br />
                      Clicks: <b>{(detail.metrics?.clicks || 0).toLocaleString()}</b><br />
                      Conversions: <b>{(detail.metrics?.conversions || 0).toLocaleString()}</b>
                    </div>
                  </FieldL>
                </>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Publish confirmation with metrics */}
      {publishModal.open && publishModal.post && (
        <Modal open onClose={() => setPublishModal({ open: false, post: null, metrics: { reach: 0, clicks: 0, conversions: 0 } })}
          title="Mark as Published (manual)" size="md" footer={
            <>
              <button className="btn-outline btn-sm" onClick={() => setPublishModal({ open: false, post: null, metrics: { reach: 0, clicks: 0, conversions: 0 } })}>Cancel</button>
              <button className="btn-primary btn-sm" onClick={() => markPublished(publishModal.metrics)}>Confirm — Published</button>
            </>
          }>
          <p style={{ fontSize: 12, color: '#92400E', background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 10, padding: '8px 10px' }}>
            No platform API is connected. Confirming marks the post as <b>manually published on {publishModal.post.platform}</b> with today's date. Enter the actual metrics from the platform, then confirm.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <FieldL label="Reach"><input type="number" min={0} value={publishModal.metrics.reach || ''} onChange={e => setPublishModal(s => ({ ...s, metrics: { ...s.metrics, reach: Number(e.target.value) || 0 } }))} style={{ ...inputStyle, width: '100%' }} /></FieldL>
            <FieldL label="Clicks"><input type="number" min={0} value={publishModal.metrics.clicks || ''} onChange={e => setPublishModal(s => ({ ...s, metrics: { ...s.metrics, clicks: Number(e.target.value) || 0 } }))} style={{ ...inputStyle, width: '100%' }} /></FieldL>
            <FieldL label="Conversions"><input type="number" min={0} value={publishModal.metrics.conversions || ''} onChange={e => setPublishModal(s => ({ ...s, metrics: { ...s.metrics, conversions: Number(e.target.value) || 0 } }))} style={{ ...inputStyle, width: '100%' }} /></FieldL>
          </div>
        </Modal>
      )}

      <ReasonPrompt
        open={reasonModal.open}
        title={reasonModal.decision === 'Rejected' ? 'Reject Post' : reasonModal.decision === 'Cancelled' ? 'Cancel Post' : 'Return for Revision'}
        onClose={() => setReasonModal(r => ({ ...r, open: false }))}
        onConfirm={reason => {
          const code = m.posts.find(p => p.id === detailId);
          if (code) transition(code, reasonModal.to, { reason });
          setReasonModal(r => ({ ...r, open: false }));
          setDetailId(null);
        }}
      />
      {guard.modal}
    </div>
  );
}

function PostPreview({ post, compact = false }: { post: SocialPostRec; compact?: boolean }) {
  const platformColors: Record<string, string> = {
    Instagram: '#E1306C', Facebook: '#1877F2', LinkedIn: '#0A66C2', TikTok: '#010101', YouTube: '#FF0000', X: '#111111',
  };
  const color = platformColors[post.platform] || '#4D5F64';
  return (
    <div style={{ border: '1px solid var(--fac-line)', borderRadius: 10, overflow: 'hidden', maxWidth: compact ? '100%' : 320 }}>
      <div style={{ background: color, color: '#fff', padding: '8px 12px', fontSize: 12, fontWeight: 700 }}>{post.platform} · preview{post.account ? ` — ${post.account}` : ''}</div>
      <div style={{ padding: 12, background: '#fff' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', marginBottom: 4 }}>{post.title}</div>
        <div style={{ fontSize: 12, color: '#334155', whiteSpace: 'pre-wrap' }}>{post.content || '—'}</div>
        {post.hashtags && <div style={{ fontSize: 12, color, fontWeight: 600, marginTop: 6 }}>{post.hashtags}</div>}
        {post.cta && (
          <div style={{ marginTop: 10, background: color, color: '#fff', borderRadius: 6, padding: '6px 10px', fontSize: 12, fontWeight: 700, display: 'inline-block' }}>{post.cta}</div>
        )}
        {(post.attachments || []).length > 0 && (
          <div style={{ marginTop: 8, fontSize: 12, color: 'var(--fac-text-sub)' }}>{post.attachments.length} media file(s) attached</div>
        )}
      </div>
    </div>
  );
}

export function FieldL({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', letterSpacing: 0.2 }}>{label}:</label>
      {children}
    </div>
  );
}
