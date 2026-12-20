/*
 * Marketing Requests — internal request management with the workflow
 * Submitted → Under Review → Approved/Rejected → Assigned → In Progress →
 * Completed, comments, attachments, activity log and convert-to-campaign.
 */
import { PageSummary, type SummaryItem, count, withinDays, isPast } from '@/components/ui/PageSummary';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import {
  Ctx, selStyle, inputStyle, Empty, ReasonPrompt, StatusChip, nextId,
  useUnsavedGuard, FileField, AttachmentList, EMPLOYEE_NAMES,
} from './shared';
import { thP, td, Fieldk } from './CampaignsView';
import {
  MktRequestRec, MktRequestStatus, REQUEST_TYPES, fmtMoney, fmtDate, today,
  nowStr, isOverdue, exportCsv, RequestComment, CampaignRec, uid,
} from '@/data/marketing-entities';
import { APPROVER_USERNAMES } from './shared';
import type { Attachment } from '@/components/ui/FileUpload';

const EMPTY: MktRequestRec = {
  id: '', title: '', type: REQUEST_TYPES[0], requester: '', dept: 'Marketing',
  purpose: '', deliverables: '', priority: 'Medium', requiredDate: '',
  estimate: 0, assignedTo: '', status: 'Submitted', attachments: [],
  comments: [], history: [], createdBy: '', createdAt: '', notes: '',
};

const CAN_REQ_TRANSITION = (from: MktRequestStatus, to: MktRequestStatus): boolean => {
  const map: Partial<Record<MktRequestStatus, MktRequestStatus[]>> = {
    'Submitted': ['Under Review', 'Rejected'],
    'Under Review': ['Approved', 'Rejected', 'Submitted'],
    'Approved': ['Assigned', 'In Progress'],
    'Assigned': ['In Progress'],
    'In Progress': ['Completed', 'Assigned'],
  };
  return (map[from] || []).includes(to);
};

export default function RequestsView({ m }: { m: Ctx }) {
  const [search, setSearch] = useState('');
  const [typeF, setTypeF] = useState('all');
  const [statusF, setStatusF] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<MktRequestRec>(EMPTY);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [reasonModal, setReasonModal] = useState<{ open: boolean; to: MktRequestStatus; decision: 'Rejected' | 'Returned' }>({ open: false, to: 'Submitted', decision: 'Rejected' });
  const [assignModal, setAssignModal] = useState<{ open: boolean; person: string }>({ open: false, person: '' });
  const [comment, setComment] = useState('');

  useEffect(() => {
    if (m.intent.nonce === 0 || m.intent.view !== 'requests') return;
    if (m.intent.filters.status) setStatusF(m.intent.filters.status);
    if (m.intent.action === 'create') openCreate();
  }, [m.intent.nonce]);

  const openCreate = () => {
    setEditId(null);
    setForm({ ...EMPTY, id: nextId(m.requests.map(r => r.id), 'MR'), requester: m.userName, createdBy: m.me });
    setFiles([]);
    setFormOpen(true);
  };

  const openEdit = (r: MktRequestRec) => {
    setEditId(r.id);
    setForm(r);
    setFiles(r.attachments || []);
    setFormOpen(true);
  };

  const dirty = formOpen && (form.title !== '' || form.purpose !== '');
  const guard = useUnsavedGuard(dirty, () => setFormOpen(false));

  const save = () => {
    if (!form.title.trim()) { alert('Request Title is required.'); return; }
    if (!form.purpose.trim()) { alert('Business Purpose is required.'); return; }
    if (!form.deliverables.trim()) { alert('Required Deliverables are required.'); return; }
    if (!form.requiredDate) { alert('Requested Completion Date is required.'); return; }
    const rec: MktRequestRec = {
      ...form,
      title: form.title.trim(),
      attachments: files,
      history: [...(form.history || []), { time: nowStr(), user: m.userName, action: editId ? 'Request updated' : 'Request submitted' }],
      status: editId ? form.status : 'Submitted',
      createdBy: editId ? form.createdBy : m.me,
      createdAt: editId ? form.createdAt : today(),
    };
    m.setRequests(prev => editId ? prev.map(r => r.id === editId ? rec : r) : [...prev, rec]);
    m.addActivity('Marketing Request', rec.id, editId ? 'Request updated' : 'Request submitted', rec.title);
    if (!editId) {
      APPROVER_USERNAMES.filter(u => u !== m.me).forEach(u => m.notify(u, `New marketing request "${rec.title}" (${rec.id}) from ${m.userName}`, rec.id));
    }
    m.toast(editId ? 'Request updated' : 'Request submitted');
    setFormOpen(false);
  };

  const transition = (r: MktRequestRec, to: MktRequestStatus, opts?: { reason?: string; assignee?: string }) => {
    if (['Under Review', 'Approved', 'Rejected'].includes(to) && to !== 'Under Review' && !m.canApprove && to === 'Approved') {
      alert('You do not have permission to approve requests.'); return;
    }
    if (to === 'Approved' && r.createdBy === m.me) { alert('Separation of duties: you cannot approve your own request.'); return; }
    if (!CAN_REQ_TRANSITION(r.status, to)) { alert(`Transition ${r.status} → ${to} is not allowed.`); return; }
    const updated: MktRequestRec = {
      ...r,
      status: to,
      assignedTo: opts?.assignee !== undefined ? opts.assignee : r.assignedTo,
      history: [...(r.history || []), { time: nowStr(), user: m.userName, action: `Status: ${r.status} → ${to}`, details: opts?.reason }],
    };
    m.setRequests(prev => prev.map(x => x.id === r.id ? updated : x));
    m.addActivity('Marketing Request', r.id, `Request status changed to ${to}`, r.title);
    if (to === 'Approved') {
      m.addApproval({ refType: 'Marketing Request', refId: r.id, refTitle: r.title, requester: r.createdBy, amount: r.estimate, stage: 'Request approval', decision: 'Approved', actor: m.userName, reason: '—', date: today() });
      m.notify(r.createdBy, `Your marketing request "${r.title}" was approved by ${m.userName}`, r.id);
    }
    if (to === 'Rejected' && opts?.reason) {
      m.addApproval({ refType: 'Marketing Request', refId: r.id, refTitle: r.title, requester: r.createdBy, amount: r.estimate, stage: 'Request approval', decision: 'Rejected', actor: m.userName, reason: opts.reason, date: today() });
      m.notify(r.createdBy, `Your marketing request "${r.title}" was rejected by ${m.userName}: ${opts.reason}`, r.id);
    }
    if (to === 'Under Review') m.notify(r.createdBy, `Request "${r.title}" is now under review`, r.id);
    if (to === 'Assigned' && opts?.assignee) m.notify(opts.assignee, `Marketing request "${r.title}" (${r.id}) has been assigned to you by ${m.userName}`, r.id);
    m.toast(`Request ${to.toLowerCase()}`);
  };

  const addComment = () => {
    const r = m.requests.find(x => x.id === detailId);
    if (!r || !comment.trim()) return;
    const c: RequestComment = { author: m.userName, text: comment.trim(), date: today() };
    m.setRequests(prev => prev.map(x => x.id === r.id ? { ...x, comments: [...(x.comments || []), c] } : x));
    m.addActivity('Marketing Request', r.id, 'Comment added', c.text.slice(0, 60));
    setComment('');
    m.toast('Comment added');
  };

  const convertToCampaign = (r: MktRequestRec) => {
    const id = nextId(m.campaigns.map(c => c.id), m.settings.refPrefix || 'MC');
    const camp: CampaignRec = {
      id, name: r.title, desc: `${r.type} request ${r.id} — ${r.purpose}`,
      category: 'Other', type: r.type.includes('Digital') ? 'Digital' : r.type.includes('Social') ? 'Social Media' : 'Other',
      priority: r.priority, objective: r.purpose, audience: '', market: '',
      owner: m.userName, team: [], channels: [], startDate: today(), endDate: r.requiredDate || today(),
      plannedBudget: r.estimate || 0, approvedBudget: 0, spent: 0, leads: 0,
      status: 'Draft', targets: [], attachments: r.attachments || [],
      history: [{ time: nowStr(), user: m.userName, action: `Created from marketing request ${r.id}` }],
      notes: `Converted from request ${r.id}`, createdBy: m.me, createdAt: today(), updatedAt: today(),
    };
    m.setCampaigns(prev => [...prev, camp]);
    m.setRequests(prev => prev.map(x => x.id === r.id ? { ...x, notes: `${x.notes ? x.notes + ' · ' : ''}Converted to campaign ${id}`, history: [...(x.history || []), { time: nowStr(), user: m.userName, action: `Converted to campaign ${id}` }] } : x));
    m.addActivity('Marketing Request', r.id, `Converted to campaign ${id}`);
    m.toast(`Campaign ${id} created from the request (draft)`);
    setDetailId(null);
  };

  const listing = useMemo(() => {
    let rows = m.requests;
    if (search.trim()) { const q = search.toLowerCase(); rows = rows.filter(r => r.title.toLowerCase().includes(q) || r.id.toLowerCase().includes(q) || r.requester.toLowerCase().includes(q)); }
    if (typeF !== 'all') rows = rows.filter(r => r.type === typeF);
    if (statusF !== 'all') rows = rows.filter(r => r.status === statusF);
    return [...rows].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [m.requests, search, typeF, statusF]);

  const stat = (s: MktRequestStatus) => m.requests.filter(r => r.status === s).length;
  const detail = m.requests.find(r => r.id === detailId) || null;

  const CSV_COLS = [
    { key: 'id', label: 'Request ID' }, { key: 'title', label: 'Title' }, { key: 'type', label: 'Type' },
    { key: 'requester', label: 'Requester' }, { key: 'dept', label: 'Department' }, { key: 'priority', label: 'Priority' },
    { key: 'requiredDate', label: 'Required Date' }, { key: 'assignedTo', label: 'Assigned To' },
    { key: 'status', label: 'Status' }, { key: 'estimate', label: 'Estimated Budget' },
  ];

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--fac-text)', margin: 0 }}>Marketing Requests</h2>
          <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 2 }}>Home / Marketing / Requests · {listing.length} requests</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-outline btn-sm" onClick={() => { exportCsv('marketing-requests', CSV_COLS, listing as unknown as Record<string, unknown>[]); m.toast('Requests exported'); }}>Export CSV</button>
          <button className="btn-primary btn-sm" onClick={openCreate}>+ New Marketing Request</button>
        </div>
      </div>

      <PageSummary label="Marketing requests summary" items={(() => {
        const r = m.requests;
        const open = r.filter(x => !/completed|delivered|rejected|cancel|closed/i.test(String(x.status)));
        return [
          { label: 'Open requests', value: open.length, caption: `${r.length} received in total` },
          { label: 'Not assigned', value: count(open, x => !x.assignedTo), caption: 'Waiting for an owner', tone: count(open, x => !x.assignedTo) ? 'warn' : 'ok' },
          { label: 'Due in 7 days', value: count(open, x => withinDays(x.requiredDate, 7)), caption: 'By the required date' },
          { label: 'Overdue', value: count(open, x => isPast(x.requiredDate)), caption: 'Past the required date', tone: count(open, x => isPast(x.requiredDate)) ? 'crit' : 'ok' },
          { label: 'Urgent or high', value: count(open, x => x.priority === 'Urgent' || x.priority === 'High'), caption: 'Open with high priority' },
        ] as SummaryItem[];
      })()} />

      {/* Toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <input placeholder="🔍 Search requests…" value={search} onChange={e => setSearch(e.target.value)} style={{ ...inputStyle, minWidth: 200 }} />
        <select value={typeF} onChange={e => setTypeF(e.target.value)} style={selStyle}><option value="all">All Types</option>{REQUEST_TYPES.map(t => <option key={t}>{t}</option>)}</select>
        <select value={statusF} onChange={e => setStatusF(e.target.value)} style={selStyle}><option value="all">All Statuses</option>{['Submitted', 'Under Review', 'Approved', 'Rejected', 'Assigned', 'In Progress', 'Completed'].map(s => <option key={s}>{s}</option>)}</select>
      </div>

      {/* Table */}
      <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #E6ECEF', boxShadow: '0 1px 2px rgba(2,44,64,0.04)', overflow: 'auto', maxHeight: 'calc(100vh - 350px)' }}>
        {listing.length ? (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr>{['Request ID', 'Title', 'Type', 'Requester', 'Priority', 'Required Date', 'Assigned', 'Status', 'Est. Budget', 'Actions'].map(h => (
              <th key={h} style={{ padding: '8px 10px', fontSize: 12, textTransform: 'uppercase', color: 'var(--fac-text-sub)', borderBottom: '1px solid var(--fac-line)', textAlign: 'left', whiteSpace: 'nowrap', position: 'sticky' as const, top: 0, background: 'var(--fac-surface-2)' }}>{h}</th>
            ))}</tr></thead>
            <tbody>
              {listing.map(r => (
                <tr key={r.id} style={{ borderBottom: '1px solid #F6F4EF' }}>
                  <td style={td()}><span style={{ fontFamily: 'monospace', color: 'var(--fac-text-sub)' }}>{r.id}</span></td>
                  <td style={td()}>
                    <span onClick={() => setDetailId(r.id)} style={{ fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', textDecorationColor: '#C8D6DF' }}>{r.title}</span>
                    {isOverdue(r.requiredDate) && !['Completed', 'Rejected'].includes(r.status) && <span style={{ marginLeft: 6 }}><Badge status="Overdue" /></span>}
                  </td>
                  <td style={td()}>{r.type}</td>
                  <td style={td()}>{r.requester || '—'}<div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>{r.dept}</div></td>
                  <td style={td()}><Badge status={r.priority} /></td>
                  <td style={td()}>{fmtDate(r.requiredDate)}</td>
                  <td style={td()}>{r.assignedTo || '—'}</td>
                  <td style={td()}><Badge status={r.status} /></td>
                  <td style={td(true)}>{r.estimate ? fmtMoney(r.estimate, m.settings.currency) : '—'}</td>
                  <td style={td()}>
                    <button className="btn-ghost btn-xs" onClick={() => setDetailId(r.id)}>View</button>
                    <button className="btn-ghost btn-xs" onClick={() => openEdit(r)}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty text={m.requests.length ? 'No requests match the filters' : 'No marketing requests yet — submit the first request'} />}
      </div>

      {/* Create / Edit */}
      {formOpen && (
        <Modal open onClose={guard.ask} title={editId ? `Edit Request — ${form.id}` : `New Marketing Request — ${form.id}`} size="lg" footer={
          <>
            <button className="btn-outline btn-sm" onClick={guard.ask}>Cancel</button>
            <button className="btn-primary btn-sm" onClick={save}>{editId ? 'Save Changes' : 'Submit Request'}</button>
          </>
        }>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '62vh', overflow: 'auto', paddingRight: 4 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Fieldk label="Request ID (auto)"><input value={form.id} readOnly style={{ ...inputStyle, width: '100%', background: 'var(--fac-surface-2)', color: 'var(--fac-text-sub)' }} /></Fieldk>
              <Fieldk label="Request Title *"><input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></Fieldk>
              <Fieldk label="Request Type"><select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>{REQUEST_TYPES.map(t => <option key={t}>{t}</option>)}</select></Fieldk>
              <Fieldk label="Department"><input value={form.dept} onChange={e => setForm(f => ({ ...f, dept: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></Fieldk>
              <Fieldk label="Requester *"><input value={form.requester} onChange={e => setForm(f => ({ ...f, requester: e.target.value }))} list="mkt-req-emp" style={{ ...inputStyle, width: '100%' }} /><datalist id="mkt-req-emp">{EMPLOYEE_NAMES.map(n => <option key={n} value={n} />)}</datalist></Fieldk>
              <Fieldk label="Priority"><select value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value as MktRequestRec['priority'] }))} style={{ ...inputStyle, width: '100%' }}>{['Low', 'Medium', 'High', 'Urgent'].map(p => <option key={p}>{p}</option>)}</select></Fieldk>
              <Fieldk label="Requested Completion Date *"><input type="date" value={form.requiredDate} onChange={e => setForm(f => ({ ...f, requiredDate: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></Fieldk>
              <Fieldk label="Estimated Budget (AED)"><input type="number" min={0} value={form.estimate || ''} onChange={e => setForm(f => ({ ...f, estimate: Number(e.target.value) || 0 }))} style={{ ...inputStyle, width: '100%' }} /></Fieldk>
            </div>
            <Fieldk label="Business Purpose *"><textarea rows={2} value={form.purpose} onChange={e => setForm(f => ({ ...f, purpose: e.target.value }))} style={{ ...inputStyle, width: '100%', resize: 'vertical' }} /></Fieldk>
            <Fieldk label="Required Deliverables *"><textarea rows={2} value={form.deliverables} onChange={e => setForm(f => ({ ...f, deliverables: e.target.value }))} style={{ ...inputStyle, width: '100%', resize: 'vertical' }} /></Fieldk>
            <FileField files={files} setFiles={setFiles} />
            <Fieldk label="Internal Comments"><textarea rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} style={{ ...inputStyle, width: '100%', resize: 'vertical' }} /></Fieldk>
          </div>
        </Modal>
      )}

      {/* Detail */}
      {detail && (
        <Modal open onClose={() => setDetailId(null)} title={`Request ${detail.id} — ${detail.title}`} size="lg" footer={
          <>
            {detail.status === 'Submitted' && <button className="btn-secondary btn-sm" onClick={() => transition(detail, 'Under Review')}>Start Review</button>}
            {detail.status === 'Under Review' && m.canApprove && (
              <>
                <button className="btn-primary btn-sm" disabled={detail.createdBy === m.me} title={detail.createdBy === m.me ? 'Separation of duties' : undefined} style={detail.createdBy === m.me ? { opacity: 0.5 } : undefined} onClick={() => transition(detail, 'Approved')}>Approve</button>
                <button className="btn-outline btn-sm" onClick={() => setReasonModal({ open: true, to: 'Rejected', decision: 'Rejected' })}>Reject</button>
                <button className="btn-ghost btn-sm" onClick={() => transition(detail, 'Submitted')}>Back to Submitted</button>
              </>
            )}
            {detail.status === 'Approved' && (
              <>
                <button className="btn-primary btn-sm" onClick={() => setAssignModal({ open: true, person: detail.assignedTo || '' })}>Assign Employee</button>
                <button className="btn-ghost btn-sm" onClick={() => convertToCampaign(detail)}>Convert to Campaign</button>
              </>
            )}
            {detail.status === 'Assigned' && <button className="btn-primary btn-sm" onClick={() => transition(detail, 'In Progress')}>Start Work</button>}
            {detail.status === 'In Progress' && <button className="btn-primary btn-sm" onClick={() => transition(detail, 'Completed')}>Mark Completed</button>}
            {detail.status === 'Assigned' && (
              <button className="btn-ghost btn-sm" onClick={() => setAssignModal({ open: true, person: detail.assignedTo || '' })}>Reassign</button>
            )}
            <button className="btn-ghost btn-sm" onClick={() => { setDetailId(null); openEdit(detail); }}>Edit</button>
          </>
        }>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', background: 'var(--fac-surface-2)', border: '1px solid #EBF2F6', borderRadius: 10, padding: '8px 12px', marginBottom: 12 }}>
            <Badge status={detail.status} />
            <Badge status={detail.priority} />
            <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Type: <b>{detail.type}</b></span>
            <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Requester: <b>{detail.requester || '—'}</b> ({detail.dept})</span>
            <span style={{ fontSize: 12, color: isOverdue(detail.requiredDate) ? '#B6241E' : '#405866' }}>Due {fmtDate(detail.requiredDate)}{isOverdue(detail.requiredDate) && !['Completed', 'Rejected'].includes(detail.status) ? ' · overdue' : ''}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Fieldk label="Business Purpose"><p style={{ fontSize: 12, color: 'var(--fac-text-sub)', margin: 0, whiteSpace: 'pre-wrap' }}>{detail.purpose || '—'}</p></Fieldk>
            <Fieldk label="Required Deliverables"><p style={{ fontSize: 12, color: 'var(--fac-text-sub)', margin: 0, whiteSpace: 'pre-wrap' }}>{detail.deliverables || '—'}</p></Fieldk>
            <Fieldk label="Assigned To"><p style={{ fontSize: 12, margin: 0 }}>{detail.assignedTo || 'Not assigned yet'}</p></Fieldk>
            <Fieldk label="Estimated Budget"><p style={{ fontSize: 12, margin: 0 }}>{detail.estimate ? fmtMoney(detail.estimate, m.settings.currency) : '—'}</p></Fieldk>
            <div style={{ gridColumn: '1 / -1' }}><Fieldk label="Attachments"><AttachmentList files={detail.attachments || []} /></Fieldk></div>
            <div style={{ gridColumn: '1 / -1' }}>
              <Fieldk label="Comments">
                {(detail.comments || []).length ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                    {detail.comments.map((c, i) => (
                      <div key={i} style={{ fontSize: 12, background: 'var(--fac-surface-2)', borderRadius: 6, padding: '6px 8px' }}>
                        <b>{c.author}</b> <span style={{ color: 'var(--fac-text-mute)' }}>· {c.date}</span>
                        <div style={{ color: 'var(--fac-text-sub)' }}>{c.text}</div>
                      </div>
                    ))}
                  </div>
                ) : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginBottom: 8 }}>No comments yet</div>}
                <div style={{ display: 'flex', gap: 6 }}>
                  <input value={comment} onChange={e => setComment(e.target.value)} placeholder="Add a comment…" style={{ ...inputStyle, flex: 1 }} />
                  <button className="btn-secondary btn-sm" onClick={addComment} disabled={!comment.trim()} style={!comment.trim() ? { opacity: 0.5 } : undefined}>Post</button>
                </div>
              </Fieldk>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <Fieldk label="Activity & Workflow History">
                {[...(detail.history || [])].length ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflow: 'auto' }}>
                    {[...(detail.history || [])].reverse().map((h, i) => (
                      <div key={i} style={{ fontSize: 12, background: 'var(--fac-surface-2)', borderRadius: 6, padding: '5px 8px', color: 'var(--fac-text-sub)' }}>
                        <b>{h.user}</b> · {h.action}{h.details ? <> — <span style={{ color: 'var(--fac-text-sub)' }}>{h.details}</span></> : null} <span style={{ color: 'var(--fac-text-mute)' }}>· {h.time}</span>
                      </div>
                    ))}
                  </div>
                ) : <Empty text="No history recorded yet" />}
              </Fieldk>
            </div>
          </div>
        </Modal>
      )}

      {/* Assign employee */}
      <Modal open={assignModal.open} onClose={() => setAssignModal(a => ({ ...a, open: false }))} title="Assign / Reassign Employee" size="sm" footer={
        <>
          <button className="btn-outline btn-sm" onClick={() => setAssignModal(a => ({ ...a, open: false }))}>Cancel</button>
          <button className="btn-primary btn-sm" disabled={!assignModal.person} style={!assignModal.person ? { opacity: 0.5 } : undefined}
            onClick={() => {
              const r = m.requests.find(x => x.id === detailId);
              if (r) transition(r, 'Assigned', { assignee: assignModal.person });
              setAssignModal(a => ({ ...a, open: false }));
            }}>Assign</button>
        </>
      }>
        <p style={{ fontSize: 12, color: 'var(--fac-text-sub)', margin: '0 0 8px' }}>The selected employee will be notified and the request moves to <b>Assigned</b>.</p>
        <select value={assignModal.person} onChange={e => setAssignModal(a => ({ ...a, person: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>
          <option value="">— select employee —</option>
          {EMPLOYEE_NAMES.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </Modal>

      {/* Reject reason */}
      <ReasonPrompt
        open={reasonModal.open}
        title={reasonModal.decision === 'Rejected' ? 'Reject Request' : 'Return Request'}
        onClose={() => setReasonModal(r => ({ ...r, open: false }))}
        onConfirm={reason => {
          const r = m.requests.find(x => x.id === detailId);
          if (r) transition(r, reasonModal.to, { reason });
          setReasonModal(r => ({ ...r, open: false }));
          setDetailId(null);
        }}
      />
      {guard.modal}
    </div>
  );
}
