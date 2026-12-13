/*
 * IT service desk — ticket management, SLA timers, problem management,
 * knowledge base & service catalogue, change management (Part 3 + 9).
 * All records persist to the real `tickets` + `it_*` tables via /api/data.
 */
'use client';
import React, { useState, useMemo, useEffect } from 'react';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import ResizableTable, { type ResizableColumn } from '@/components/ui/ResizableTable';
import { exportToPdf } from '@/lib/pdf-export';
import { useIt, ITBadge as B, usePaged, IT_TICKET_TYPES, IT_TICKET_STATUSES, IT_PRIORITIES,
  IT_IMPACT, IT_CHANGE_TYPES, IT_CHANGE_STATUSES, itPriorityColor,
  uid, today, nowStr, nextRef, slaDueDate, daysUntil, thStyle, tdStyle } from './shared';
import type { ITTicket, ITTicketComment, ITWorkLog, ITSLAPolicy, ITSLAEvent,
  ITProblem, ITKbArticle, ITServiceItem, ITChangeRequest, ITApplication } from './shared';

import { useItProjectsSnapshot } from './DashboardView';
import { useItAssets } from './AssetsView';
import { TICKET_TRANSITIONS, CHANGE_TRANSITIONS } from '@/lib/it-workflow';
import { saveNewItRecord, useItRecordId } from './shared';

export default function TicketsView(): React.ReactElement {
  const it = useIt();
  const tickets = it.datasets.tickets;
  const [filters, setFilters] = useState({ q: '', status: '', priority: '', category: '', assignee: '', sla: '' });
  const recordId = useItRecordId();
  const [selId, setSelId] = useState<string | null>(recordId || null);
  const [subtab, setSubtab] = useState<'tickets' | 'problems' | 'knowledge'>('tickets');
  const [showTicketForm, setShowTicketForm] = useState(false);
  const pg = usePaged(12);

  /* ─── Permission scoping ─── */
  const isEmployeePortal = !it.isItAdmin;
  const ticketColumns: ResizableColumn[] = [
    { id: 'id', label: '#', width: 112 },
    { id: 'subject', label: 'Subject', width: 360, minWidth: 160 },
    { id: 'requester', label: 'Requester', width: 175 },
    { id: 'priority', label: 'Priority', width: 100, align: 'center' },
    { id: 'assignee', label: 'Assignee', width: 135, align: 'center' },
    { id: 'created', label: 'Created', width: 120, align: 'center' },
    { id: 'due', label: 'Due', width: 120, align: 'center' },
    { id: 'sla', label: 'SLA', width: 125, align: 'center' },
    { id: 'status', label: 'Status', width: 125, align: 'center' },
    ...(!isEmployeePortal ? [{ id: 'actions', label: 'Actions', width: 145, align: 'center' as const }] : []),
  ];
  const myName = it.currentUser?.name || '';
  const myDept = it.currentUser?.dept || '';
  const scopedTickets = useMemo(() => {
    if (!isEmployeePortal) return tickets.rows;
    return tickets.rows.filter(t => t.requester === myName || t.dept === myDept || t.createdBy === it.currentUser?.username);
  }, [tickets.rows, isEmployeePortal, myName, myDept, it.currentUser?.username]);

  const filtered = useMemo(() => scopedTickets.filter(t =>
    (!filters.status || t.status === filters.status) &&
    (!filters.priority || t.priority === filters.priority) &&
    (!filters.category || t.category === filters.category) &&
    (!filters.assignee || t.assignee === filters.assignee) &&
    (!filters.sla || (t.slaStatus || '') === filters.sla) &&
    (!filters.q || `${t.id} ${t.title} ${t.desc} ${t.requester}`.toLowerCase().includes(filters.q.toLowerCase()))
  ), [scopedTickets, filters]);

  const sorted = useMemo(() =>
    [...filtered].sort((a, b) => (b.createdDate || '').localeCompare(a.createdDate || '') || a.id.localeCompare(b.id)),
  [filtered]);

  /* SLA policy lookup by priority */
  const slaFor = (priority: string): ITSLAPolicy | undefined =>
    it.datasets.slaPolicies.rows.find(p => p.priority === priority && p.active);

  /* KPI stats */
  const stats = useMemo(() => {
    const open = scopedTickets.filter(t => !['Closed', 'Cancelled', 'Resolved'].includes(t.status));
    return {
      open: open.length,
      unassigned: open.filter(t => !t.assignee || t.assignee === 'IT Support' || t.status === 'New').length,
      inProgress: scopedTickets.filter(t => t.status === 'In Progress').length,
      awaitingUser: scopedTickets.filter(t => t.status === 'Pending User').length,
      awaitingVendor: scopedTickets.filter(t => t.status === 'Pending Vendor').length,
      resolved: scopedTickets.filter(t => t.status === 'Resolved').length,
      closed: scopedTickets.filter(t => t.status === 'Closed').length,
      reopened: scopedTickets.reduce((s, t) => s + (t.reopenedCount || 0), 0),
      overdue: open.filter(t => t.dueDate && daysUntil(t.dueDate) !== null && (daysUntil(t.dueDate) as number) < 0).length,
      breached: open.filter(t => t.slaStatus === 'Breached').length,
      urgent: open.filter(t => t.priority === 'Critical' || t.priority === 'High').length,
    };
  }, [scopedTickets]);

  /* ─── Actions ─── */
  const updateTicket = async (id: string, fields: Partial<ITTicket>) => {
    const row = tickets.rows.find(ticket => ticket.id === id);
    if (!row) return;
    const patch = await it.workflow({ kind: 'ticket', id, expected: row.status, action: 'Update ticket', fields });
    if (patch) tickets.setRows(prev => prev.map(ticket => ticket.id === id ? { ...ticket, ...patch } : ticket));
  };

  const createTicket = async (data: {
    title: string; desc: string; category: string; subcategory: string; priority: string;
    impact: string; urgency: string; assetRef: string; projectRef: string; location: string; files: Attachment[];
  }) => {
    const id = 'TKT-' + uid().toUpperCase();
    const policy = slaFor(data.priority);
    const businessHours = policy ? policy.businessHoursOnly === 1 : true;
    const responseDue = policy ? slaDueDate(nowStr(), policy.responseHours, businessHours) : '';
    const resolutionDue = policy ? slaDueDate(nowStr(), policy.resolutionHours, businessHours) : '';
    const t: ITTicket = {
      id, title: data.title, desc: data.desc, category: data.category, subcategory: data.subcategory,
      priority: data.priority, impact: data.impact, urgency: data.urgency === 'Medium' ? data.priority : data.urgency,
      status: 'New', requester: myName || 'Unknown', requesterDept: myDept, dept: myDept,
      assignee: '', location: data.location, assetRef: data.assetRef, projectRef: data.projectRef,
      createdDate: today(), dueDate: resolutionDue, responseDue, resolutionDue,
      slaStatus: 'On Track', files: data.files, createdBy: it.currentUser?.username || myName,
      updatedDate: nowStr(), updatedBy: myName,
    };
    try { await saveNewItRecord('tickets', t); }
    catch (error) { it.toast(error instanceof Error ? error.message : 'Could not create the ticket.'); return; }
    tickets.setRows(prev => [t, ...prev]);
    const ev: ITSLAEvent = { id: `ITSLE-${uid()}`, ticketId: id, event: 'created', date: nowStr(), details: 'SLA timer started' };
    it.datasets.slaEvents.setRows(prev => [...prev, ev]);
    it.datasets.slaEvents.pushRow(ev);
    it.audit('ticket created', 'tickets', id, data.title);
    it.notify('Ticket Updates', 'Ticket created', `${id} — ${data.title}`, id, 'tickets');
    setShowTicketForm(false);
  };

  const sel = tickets.rows.find(t => t.id === selId) || null;

  /* ── Render ── */
  return (
    <div>
      {/* Sub-nav */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
        {([['tickets', 'Ticket Queue'], ['problems', 'Problems'], ['knowledge', 'Knowledge Base']] as const).map(([id, label]) => (
          <button key={id} className={`btn-sm ${subtab === id ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setSubtab(id)}>{label}</button>
        ))}
      </div>

      {subtab === 'tickets' && <>
        {/* KPI row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 10, marginBottom: 14 }}>
          <div className="kpi-card k1" style={{ textAlign: 'center' }} onClick={() => setFilters(f => ({ ...f, status: '' }))}><div className="kpi-value" style={{ fontSize: 20 }}>{stats.open}</div><div className="kpi-label">Open Tickets</div></div>
          <div className="kpi-card k2" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 20 }}>{stats.unassigned}</div><div className="kpi-label">Unassigned</div></div>
          <div className="kpi-card k3" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 20 }}>{stats.inProgress}</div><div className="kpi-label">In Progress</div></div>
          <div className="kpi-card k4" style={{ textAlign: 'center' }}><div className="kpi-value" style={{ fontSize: 20 }}>{stats.awaitingUser + stats.awaitingVendor}</div><div className="kpi-label">Awaiting User/Vendor</div></div>
          <div className="kpi-card k5" style={{ textAlign: 'center', ...(stats.overdue > 0 ? { border: '2px solid #C46A35' } : {}) }}><div className="kpi-value" style={{ fontSize: 20, color: stats.overdue > 0 ? '#C46A35' : undefined }}>{stats.overdue}</div><div className="kpi-label">Overdue</div></div>
          <div className="kpi-card k6" style={{ textAlign: 'center', ...(stats.breached > 0 ? { border: '2px solid var(--fac-danger)' } : {}) }}><div className="kpi-value" style={{ fontSize: 20, color: stats.breached > 0 ? '#A32A22' : undefined }}>{stats.breached}</div><div className="kpi-label">SLA Breached</div></div>
        </div>

        {/* Toolbar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input className="form-input" style={{ width: 200, fontSize: 12, padding: '4px 8px' }} placeholder="Search #, subject, requester…"
              value={filters.q} onChange={e => setFilters(f => ({ ...f, q: e.target.value }))} />
            <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={filters.status} onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}>
              <option value="">All Status</option>{IT_TICKET_STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
            <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={filters.priority} onChange={e => setFilters(f => ({ ...f, priority: e.target.value }))}>
              <option value="">All Priority</option>{IT_PRIORITIES.map(s => <option key={s}>{s}</option>)}
            </select>
            <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={filters.category} onChange={e => setFilters(f => ({ ...f, category: e.target.value }))}>
              <option value="">All Categories</option>{IT_TICKET_TYPES.map(s => <option key={s}>{s}</option>)}
            </select>
            <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={filters.sla} onChange={e => setFilters(f => ({ ...f, sla: e.target.value }))}>
              <option value="">All SLA</option>{['On Track', 'Warning', 'Breached'].map(s => <option key={s}>{s}</option>)}
            </select>
            {!isEmployeePortal && <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={filters.assignee} onChange={e => setFilters(f => ({ ...f, assignee: e.target.value }))}>
              <option value="">All Technicians</option>
              {Array.from(new Set(tickets.rows.map(t => t.assignee).filter(Boolean))).map(a => <option key={a}>{a}</option>)}
            </select>}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn-sm" onClick={() => it.exportCsv('tickets', filtered, tsv => ({ '#' : tsv.id, Subject: tsv.title, Requester: tsv.requester, Dept: tsv.requesterDept || tsv.dept || '', Category: tsv.category, Priority: tsv.priority, Assignee: tsv.assignee, Created: tsv.createdDate, Due: tsv.dueDate || '', SLA: tsv.slaStatus || '', Status: tsv.status }))}>⇩ Export CSV</button>
            <button className="btn-sm" onClick={() => exportToPdf({ title: 'IT Tickets', subtitle: `Service desk register · ${filtered.length} records`, columns: [{ header: '#', key: 'id', width: 90 }, { header: 'Subject', key: 'title', width: 200 }, { header: 'Requester', key: 'requester', width: 110 }, { header: 'Priority', key: 'priority', width: 70, align: 'center' }, { header: 'Assignee', key: 'assignee', width: 100, align: 'center' }, { header: 'Created', key: 'createdDate', width: 90, align: 'center' }, { header: 'Due', key: 'dueDate', width: 90, align: 'center' }, { header: 'SLA', key: 'slaStatus', width: 90, align: 'center' }, { header: 'Status', key: 'status', width: 90, align: 'center' }], rows: filtered as any, filename: `it-tickets-${new Date().toISOString().slice(0,10)}.pdf` })}>⇩ Export PDF</button>
            <button className="btn-primary" onClick={() => setShowTicketForm(true)}>+ New Ticket</button>
          </div>
        </div>

        {/* Listing */}
        <p style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 8 }}>Drag a column border to resize. Double-click to reset its width.</p>
        <div className="table-wrap"><ResizableTable columns={ticketColumns} data-testid="it-tickets-table">
          <tbody>{sorted.slice(pg.skip, pg.skip + pg.size).map(t => (
            <tr key={t.id} style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }} onClick={() => setSelId(t.id)}>
              <td style={tdStyle}><span className="badge" style={{ background: '#13262D', color: '#fff', fontSize: 12 }}>{t.id}</span></td>
              <td title={t.title} style={{ ...tdStyle, fontWeight: 600 }}>{t.title}</td>
              <td title={`${t.requester} · ${t.requesterDept || t.dept || ''}`} style={tdStyle}>{t.requester}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{t.requesterDept || t.dept}</div></td>
              <td style={{ ...tdStyle, textAlign: 'center' }}><span style={{ background: itPriorityColor(t.priority) + '18', color: itPriorityColor(t.priority), padding: '2px 8px', borderRadius: 10, fontSize: 12, fontWeight: 700 }}>{t.priority}</span></td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>{t.assignee || <span style={{ color: '#C46A35', fontSize: 12 }}>Unassigned</span>}</td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12 }}>{t.createdDate}</td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12, color: t.dueDate && (daysUntil(t.dueDate) || 0) < 0 && !['Resolved', 'Closed'].includes(t.status) ? '#A32A22' : 'var(--text-main)' }}>{t.dueDate || '—'}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>
                {['Pending User', 'Pending Vendor', 'Pending Change'].includes(t.status)
                  ? <B s="SLA Paused" color="badge-gold" />
                  : t.slaStatus ? <B s={t.slaStatus} /> : '—'}
              </td>
              <td style={{ ...tdStyle, textAlign: 'center' }}><B s={t.status} color={`badge-${t.status === 'Resolved' || t.status === 'Closed' ? 'green' : t.status === 'Cancelled' ? 'gray' : 'gold'}`} /></td>
              {!isEmployeePortal && (
                <td style={{ ...tdStyle, textAlign: 'center' }}>
                  {!t.assignee && (
                    <select className="form-select" style={{ padding: '2px 4px', fontSize: 12, width: 110 }} onClick={e => e.stopPropagation()}
                      value="" onChange={e => { e.stopPropagation(); if (e.target.value) void updateTicket(t.id, { assignee: e.target.value, status: t.status === 'New' ? 'Assigned' : t.status }); }}>
                      <option value="">Assign to…</option>
                      {it.technicians.map(a => <option key={a}>{a}</option>)}
                    </select>
                  )}
                  {t.assignee && t.status === 'New' && (
                    <button className="btn-sm" style={{ fontSize: 12, padding: '2px 6px' }} onClick={e => { e.stopPropagation(); void updateTicket(t.id, { status: 'Assigned' }); }}>Start</button>
                  )}
                </td>
              )}
            </tr>
          ))}</tbody>
        </ResizableTable></div>
        <PaginationBar
          total={sorted.length}
          page={pg.page}
          pageSize={pg.size}
          onPage={(p) => pg.setPage(p)}
        />
        {filtered.length === 0 && (
          <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>
            {isEmployeePortal ? 'No tickets found — use the Requests page to raise one; it becomes a tracked ticket automatically.' : 'No tickets match the current filters.'}
          </div>
        )}
      </>}

      {subtab === 'problems' && <ProblemsPanel />}
      {subtab === 'knowledge' && <KnowledgePanel />}

      {/* Ticket detail workspace */}
      {sel && <TicketDetail ticket={sel} onClose={() => setSelId(null)} />}

      {/* New ticket form */}
      {showTicketForm && <TicketForm onSubmit={createTicket} onClose={() => setShowTicketForm(false)} />}
    </div>
  );
}

/* ═══════════════ Pagination helper ═══════════════ */
export function PaginationBar({ total, page, pageSize, onPage }: { total: number; page: number; pageSize: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div style={{ display: 'flex', gap: 4, justifyContent: 'center', padding: '10px 0' }}>
      {Array.from({ length: pages }, (_, i) => (
        <button key={i} className={`btn-sm ${page + 1 === i + 1 ? 'btn-primary' : 'btn-secondary'}`} style={{ padding: '2px 8px' }} onClick={() => onPage(i)}>{i + 1}</button>
      ))}
      <span style={{ fontSize: 12, color: 'var(--text-sub)', alignSelf: 'center' }}>{total} records</span>
    </div>
  );
}

/* ═══════════════ Ticket detail workspace ═══════════════
   Tabs: Overview / Conversation / Work Logs / SLA / Related / Resolution / Approvals */
function TicketDetail({ ticket, onClose }: { ticket: ITTicket; onClose: () => void }) {
  const it = useIt();
  const [tab, setTab] = useState<'overview' | 'conversation' | 'worklogs' | 'sla' | 'related' | 'resolution' | 'approvals'>('overview');
  const [comment, setComment] = useState('');
  const [isInternal, setIsInternal] = useState(true);
  const [hours, setHours] = useState(0.5);
  const [workDesc, setWorkDesc] = useState('');
  const comments = it.datasets.comments.rows.filter(c => c.ticketId === ticket.id) as ITTicketComment[];
  const worklogs = it.datasets.workLogs.rows.filter(w => w.ticketId === ticket.id) as ITWorkLog[];
  const slaEvents = it.datasets.slaEvents.rows.filter(e => e.ticketId === ticket.id);
  const slaPolicy = it.datasets.slaPolicies.rows.find(p => p.priority === ticket.priority);
  const relatedChanges = it.datasets.changes.rows.filter((c: ITChangeRequest) => (c.relatedTickets || "").includes(ticket.id));
  const relatedProblems = it.datasets.problems.rows.filter((p: ITProblem) => (p.relatedTickets || []).includes(ticket.id));
  const paused = ['Pending User', 'Pending Vendor', 'Pending Change'].includes(ticket.status);
  const canEscalate = it.isItAdmin && ticket.priority !== 'Critical';

  const linkedRequest = it.datasets.requests.rows.find(request => request.fulfilmentRef === ticket.id);
  const [rootCause, setRootCause] = useState(ticket.rootCause || '');
  const [resolutionNotes, setResolutionNotes] = useState(ticket.resolutionNotes || '');
  const [saving, setSaving] = useState(false);
  const nextStates = TICKET_TRANSITIONS[ticket.status] || [];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 760, padding: 0, borderRadius: 14, maxHeight: '86vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ background: '#2C3E50', color: '#fff', padding: '12px 16px', borderRadius: '12px 12px 0 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge" style={{ background: '#13262D', color: '#fff', fontSize: 12 }}>{ticket.id}</span>
              <strong style={{ fontSize: 14 }}>{ticket.title}</strong>
              <B s={ticket.status} />
              <B s={ticket.priority} />
              {paused && <B s="SLA Paused" color="badge-gold" />}
            </div>
            <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#fff', fontSize: 16 }}>✕</button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 4, padding: '8px 16px 0', flexWrap: 'wrap' }}>
          {([['overview', 'Overview'], ['conversation', `Conversation (${comments.length})`], ['worklogs', `Work Logs (${worklogs.length})`], ['sla', 'SLA & Timelines'], ['related', 'Related Records'], ['resolution', 'Resolution'], ['approvals', `Approvals (${relatedChanges.length})`]] as const).map(([id, label]) => (
            <button key={id} className={`btn-sm ${tab === id ? 'btn-primary' : 'btn-secondary'}`} style={{ fontSize: 12 }} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        <div style={{ padding: 16, overflow: 'auto' }}>
          {tab === 'overview' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px', fontSize: 12 }}>
              <span style={{ color: 'var(--text-sub)' }}>Requester:</span><strong>{ticket.requester} {ticket.requesterDept ? `(${ticket.requesterDept})` : ''}</strong>
              <span style={{ color: 'var(--text-sub)' }}>Category:</span><span>{ticket.category}{ticket.subcategory ? ` / ${ticket.subcategory}` : ''}</span>
              <span style={{ color: 'var(--text-sub)' }}>Impact / Urgency:</span><span>{ticket.impact || '—'} · {ticket.urgency || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Assignee:</span><span>{ticket.assignee || 'Unassigned'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Created:</span><span>{ticket.createdDate}{ticket.createdBy ? ` by ${ticket.createdBy}` : ''}</span>
              <span style={{ color: 'var(--text-sub)' }}>Due / SLA:</span><span>{ticket.dueDate || '—'} · {ticket.slaStatus || '—'}</span>
              {(ticket.location || ticket.assetRef || ticket.projectRef) && <span style={{ color: 'var(--text-sub)' }}>Links:</span>}
              {(ticket.location || ticket.assetRef || ticket.projectRef) && <span>{ticket.location || '—'}{ticket.assetRef && <> · <a href={'/it/assets?record=' + encodeURIComponent(ticket.assetRef)}>Asset {ticket.assetRef}</a></>}{ticket.projectRef ? ` · Project: ${ticket.projectRef}` : ''}</span>}
              <span style={{ color: 'var(--text-sub)' }}>Description:</span><span style={{ padding: 8, background: 'var(--input-bg)', borderRadius: 10 }}>{ticket.desc}</span>
              {ticket.files && ticket.files.length > 0 && <><span style={{ color: 'var(--text-sub)' }}>Attachments:</span><span>{ticket.files.map((f, i) => <div key={i} style={{ fontSize: 12 }}>📎 {f.name} ({(f.size / 1024).toFixed(0)} KB)</div>)}</span></>}

              <span style={{ color: 'var(--text-sub)' }}>Assign / Priority:</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {it.isItAdmin && <>
                  <select className="form-select" style={{ fontSize: 12, padding: '2px 4px', width: 130 }} value={ticket.assignee}
                    onChange={e => { it.datasets.tickets.mutateField(ticket.id, { assignee: e.target.value, status: ticket.status === 'New' ? 'Assigned' : ticket.status }, 'assigned'); }}>
                    <option value="">— Unassigned —</option>
                    {it.technicians.map(a => <option key={a}>{a}</option>)}
                  </select>
                  <select className="form-select" style={{ fontSize: 12, padding: '2px 4px', width: 100 }} value={ticket.priority}
                    onChange={e => { it.datasets.tickets.mutateField(ticket.id, { priority: e.target.value }, 'priority changed'); }}>
                    {IT_PRIORITIES.map(p => <option key={p}>{p}</option>)}
                  </select>
                  {canEscalate && <button className="btn-sm" style={{ background: 'var(--fac-danger)', color: '#fff', fontSize: 12 }} onClick={() => {
                    it.datasets.tickets.mutateField(ticket.id, { priority: 'Critical' }, 'escalated');
                    it.notify('Ticket Updates', `Ticket escalated: ${ticket.id}`, ticket.title, ticket.id, 'tickets');
                  }}>⚠ Escalate</button>}
                </>}
              </div>

              <span style={{ color: 'var(--text-sub)' }}>Status:</span>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {it.isItAdmin ? nextStates.map(s => (
                  <button key={s} className="btn-sm btn-ghost" style={{ fontSize: 12 }} onClick={() => s === 'Resolved' ? setTab('resolution') : changeStatusFromDetail(ticket, s)}>{s}</button>
                )) : <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>Status changes are handled by the IT team.</span>}
              </div>
            </div>
          )}

          {tab === 'conversation' && (
            <div>
              {comments.map(c => (
                <div key={c.id} style={{ marginBottom: 10, padding: 10, borderRadius: 10, border: `1px solid ${c.role === 'internal' ? '#BFDBFE' : '#BBF7D0'}`, background: c.role === 'internal' ? '#EFF6FF' : '#F0FDF4' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                    <strong>{c.author}{c.role !== 'public' && <span style={{ color: '#1e40af', fontSize: 12, fontWeight: 700 }}> · INTERNAL NOTE — not visible to requester</span>}{c.role === 'public' && <span style={{ color: '#2E6B4F', fontSize: 12, fontWeight: 700 }}> · public reply</span>}</strong>
                    <span style={{ color: 'var(--text-sub)', fontSize: 12 }}>{c.date}</span>
                  </div>
                  <div style={{ fontSize: 12 }}>{c.body}</div>
                </div>
              ))}
              {comments.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-sub)', textAlign: 'center', padding: 16 }}>No messages yet.</div>}
              <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input type="checkbox" checked={isInternal} onChange={e => setIsInternal(e.target.checked)} /> Internal note (hide from requester)
                </label>
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <input className="form-input" style={{ flex: 1, fontSize: 12 }} placeholder={isInternal ? 'Internal note…' : 'Public reply to requester…'} value={comment} onChange={e => setComment(e.target.value)} />
                <button className="btn-sm" style={{ background: 'var(--fac-primary)', color: '#fff' }} onClick={() => {
                  if (!comment.trim()) return;
                  const c: ITTicketComment = { id: `ITC-${uid()}`, ticketId: ticket.id, author: myAuthor(), role: isInternal ? 'internal' : 'public', body: comment, date: nowStr() };
                  it.datasets.comments.setRows(prev => [...prev, c]);
                  it.datasets.comments.pushRow(c);
                  setComment('');
                  updateTicketRemote(ticket.id, { firstResponded: ticket.firstResponded ? ticket.firstResponded : nowStr() });
                }}>Send</button>
              </div>
            </div>
          )}

          {tab === 'worklogs' && (
            <div>
              <div className="table-wrap" style={{ marginBottom: 12 }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr style={{ background: 'var(--table-head)' }}><th style={thStyle}>Date</th><th style={thStyle}>Technician</th><th style={{ ...thStyle, textAlign: 'center' }}>Hours</th><th style={thStyle}>Work Performed</th></tr></thead>
                <tbody>{worklogs.map(w => (
                  <tr key={w.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={tdStyle}>{w.date}</td><td style={tdStyle}>{w.technician}</td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>{w.hours.toFixed(1)}</td>
                    <td style={tdStyle}>{w.description}</td>
                  </tr>
                ))}</tbody>
              </table></div>
              {worklogs.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-sub)', textAlign: 'center', padding: 12, marginBottom: 8 }}>No work logged yet.</div>}
              {it.isItAdmin && <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <input type="number" min={0.5} step={0.5} value={hours} onChange={e => setHours(Number(e.target.value))} className="form-input" style={{ width: 70, fontSize: 12 }} />
                <input className="form-input" placeholder="What was done…" style={{ flex: 1, fontSize: 12 }} value={workDesc} onChange={e => setWorkDesc(e.target.value)} />
                <button className="btn-sm" style={{ background: 'var(--fac-primary)', color: '#fff' }} onClick={() => {
                  if (!workDesc.trim()) return;
                  const w: ITWorkLog = { id: `ITW-${uid()}`, ticketId: ticket.id, technician: myAuthor(), date:today(), hours, description: workDesc };
                  it.datasets.workLogs.setRows(prev => [...prev, w]);
                  it.datasets.workLogs.pushRow(w);
                  it.audit('work log added', 'it_work_logs', ticket.id, `${hours}h`);
                  setWorkDesc('');
                }}>+ Log Work</button>
              </div>}
            </div>
          )}

          {tab === 'sla' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px', fontSize: 12, marginBottom: 12 }}>
                <span style={{ color: 'var(--text-sub)' }}>Policy ({ticket.priority}):</span>
                <span>{slaPolicy ? `Respond ${slaPolicy.responseHours}h · Resolve ${slaPolicy.resolutionHours}h${slaPolicy.businessHoursOnly ? ' (business hours only)' : ''}` : 'No policy configured'}</span>
                <span style={{ color: 'var(--text-sub)' }}>Respond by:</span><span>{ticket.responseDue || '—'}</span>
                <span style={{ color: 'var(--text-sub)' }}>Resolve by:</span><span>{ticket.resolutionDue || ticket.dueDate || '—'}</span>
                <span style={{ color: 'var(--text-sub)' }}>State:</span><span>{paused ? 'Paused (waiting on user / vendor / change)' : ticket.slaStatus || '—'}</span>
                <span style={{ color: 'var(--text-sub)' }}>First response:</span><span>{ticket.firstResponded || 'Not yet responded'}</span>
                <span style={{ color: 'var(--text-sub)' }}>Reopened:</span><span>{ticket.reopenedCount || 0} time(s)</span>
              </div>
              <strong style={{ fontSize: 12 }}>Timeline</strong>
              <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {slaEvents.map(e => (
                  <div key={e.id} style={{ fontSize: 12, padding: '4px 10px', background: 'var(--input-bg)', borderRadius: 6, display: 'flex', justifyContent: 'space-between' }}>
                    <span>{e.event}</span><span style={{ color: 'var(--text-sub)' }}>{e.date}{e.details ? ` · ${e.details}` : ''}</span>
                  </div>
                ))}
                {slaEvents.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No SLA events recorded.</div>}
              </div>
            </div>
          )}

          {tab === 'related' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div>
                <strong style={{ fontSize: 12 }}>Problems linking this ticket</strong>
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {relatedProblems.map((p: ITProblem) => (
                    <div key={p.id} className="card-sm" style={{ padding: 8, fontSize: 12 }}>
                      <strong>{p.problemNo}</strong> — {p.title}
                      <div style={{ color: 'var(--text-sub)' }}>{p.status}</div>
                    </div>
                  ))}
                  {relatedProblems.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Not linked to any problem record.</div>}
                </div>
              </div>
              <div>
                <strong style={{ fontSize: 12 }}>Change requests referencing this ticket</strong>
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {relatedChanges.map((c: ITChangeRequest) => (
                    <div key={c.id} className="card-sm" style={{ padding: 8, fontSize: 12 }}>
                      <strong>{c.changeNo}</strong> — {c.title}
                      <div style={{ color: 'var(--text-sub)' }}>{c.status}</div>
                    </div>
                  ))}
                  {linkedRequest && <p><a href={'/it/requests?record=' + encodeURIComponent(linkedRequest.id)}>Open request {linkedRequest.requestNo}</a></p>}
              {relatedChanges.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No linked changes.</div>}
                </div>
              </div>
            </div>
          )}

          {tab === 'resolution' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="form-label">Root Cause *</label>
                <textarea className="form-input" rows={2} style={{ fontSize: 12 }} value={rootCause} onChange={e => setRootCause(e.target.value)} placeholder="What caused the issue?" />
              </div>
              <div>
                <label className="form-label">Resolution / prevention notes *</label>
                <textarea className="form-input" rows={3} style={{ fontSize: 12 }} value={resolutionNotes} onChange={e => setResolutionNotes(e.target.value)} placeholder="How it was fixed and how to prevent recurrence" />
              </div>
              <button className="btn-sm" disabled={saving} onClick={() => void updateTicketRemote(ticket.id, { rootCause, resolutionNotes })}>Save resolution notes</button>
              <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                Resolving a ticket requires both fields. Members of the requester side can reopen a resolved ticket.
              </div>
              {it.isItAdmin && (ticket.rootCause || '') && (ticket.resolutionNotes || '') && ticket.status !== 'Resolved' && ticket.status !== 'Closed' && (
                <button className="btn-primary" style={{ alignSelf: 'flex-start', fontSize: 12 }} onClick={() => changeStatusFromDetail(ticket, 'Resolved')}>✓ Mark Resolved</button>
              )}
            </div>
          )}

          {tab === 'approvals' && (
            <div style={{ fontSize: 12 }}>
              {relatedChanges.length === 0 && <div style={{ color: 'var(--text-sub)', padding: 12 }}>No change-approvals reference this ticket yet. Create one under Change Management.</div>}
              {relatedChanges.map((c: ITChangeRequest) => (
                <div key={c.id} className="card-sm" style={{ padding: 12, marginBottom: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{c.changeNo} — {c.title}</strong><B s={c.status} />
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>
                    {c.type} · Owner {c.owner} · Planned {c.plannedStart || '—'} → {c.plannedEnd || '—'}
                    {c.approvedBy ? ` · Approved by ${c.approvedBy} (${c.approvedDate})` : ' · Not approved yet'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  /* helpers bound to detail scope */
  function myAuthor(): string { return it.currentUser?.name || 'IT'; }
  async function updateTicketRemote(id: string, fields: Partial<ITTicket>) {
    setSaving(true);
    const patch = await it.workflow({ kind: 'ticket', id, expected: ticket.status, action: 'Update ticket', fields });
    if (patch) it.datasets.tickets.setRows(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row));
    setSaving(false);
    return !!patch;
  }

  async function changeStatusFromDetail(t: ITTicket, next: string) {
    if (saving) return;
    if (next === 'Resolved' && (!rootCause.trim() || !resolutionNotes.trim())) {
      it.toast('Add root cause and resolution notes first.');
      setTab('resolution');
      return;
    }
    const changed = await updateTicketRemote(t.id, { status: next, ...(next === 'Resolved' ? { rootCause, resolutionNotes } : {}) });
    if (changed && ['Closed', 'Cancelled'].includes(next)) onClose();
  }
}

/* ═══════════════ New ticket form ═══════════════ */
function TicketForm({ onSubmit, onClose }: { onSubmit: (d: { title: string; desc: string; category: string; subcategory: string; priority: string; impact: string; urgency: string; assetRef: string; projectRef: string; location: string; files: Attachment[] }) => void; onClose: () => void }) {
  const assets = useItAssets().rows;
  const [f, setF] = useState({
    title: '', desc: '', priority: 'Medium' as string, impact: 'Individual' as string,
    urgency: 'Medium' as string, category: IT_TICKET_TYPES[0] as string, subcategory: '',
    assetRef: '', projectRef: '', location: '', files: [] as Attachment[],
  });
  const valid = f.title.trim() && f.desc.trim();
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">New Support Ticket</div><button className="form-close" onClick={onClose}>✕</button></div>
        <div className="form-body" style={{ maxHeight: '70vh', overflow: 'auto' }}>
          <div className="form-group"><label className="form-label">Subject *</label>
            <input className="form-input" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Short one-line issue summary" /></div>
          <div className="form-group"><label className="form-label">Description *</label>
            <textarea className="form-input" rows={3} value={f.desc} onChange={e => setF({ ...f, desc: e.target.value })} placeholder="Describe the issue in detail (steps, error messages…)" /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Category</label>
              <select className="form-select" value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>{IT_TICKET_TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
            <div className="form-group"><label className="form-label">Subcategory</label>
              <input className="form-input" value={f.subcategory} onChange={e => setF({ ...f, subcategory: e.target.value })} placeholder="Optional" /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Priority *</label>
              <select className="form-select" value={f.priority} onChange={e => setF({ ...f, priority: e.target.value })}>{IT_PRIORITIES.map(p => <option key={p}>{p}</option>)}</select></div>
            <div className="form-group"><label className="form-label">Impact</label>
              <select className="form-select" value={f.impact} onChange={e => setF({ ...f, impact: e.target.value })}>{IT_IMPACT.map(i => <option key={i}>{i}</option>)}</select></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Urgency</label>
              <select className="form-select" value={f.urgency} onChange={e => setF({ ...f, urgency: e.target.value })} title="Defaults to the selected priority when left Medium">{['Low', ...IT_PRIORITIES.filter(p => p !== 'Low')].map(u => <option key={u}>{u}</option>)}</select></div>
            <div className="form-group"><label className="form-label">Location</label>
              <input className="form-input" value={f.location} onChange={e => setF({ ...f, location: e.target.value })} placeholder="Floor / office (optional)" /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Related asset ref</label>
              <input className="form-input" value={f.assetRef} onChange={e => setF({ ...f, assetRef: e.target.value })} list="it-ticket-asset-options" placeholder="Search the IT Asset Register" />
              <datalist id="it-ticket-asset-options">{assets.map(asset => <option key={asset.id} value={asset.id}>{asset.name} {asset.assetTag || ''}</option>)}</datalist></div>
            <div className="form-group"><label className="form-label">Related project ref</label>
              <input className="form-input" value={f.projectRef} onChange={e => setF({ ...f, projectRef: e.target.value })} placeholder="Optional" /></div>
          </div>
          <div className="form-group"><label className="form-label">Diagnostic attachments</label>
            <FileUpload files={f.files} setFiles={fn => setF(s => ({ ...s, files: typeof fn === 'function' ? fn(s.files) : fn }))} color="#13262D" /></div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>The ticket number is generated automatically. SLA response/resolution targets follow the configured policy for the selected priority.</div>
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="button" className="btn-submit" disabled={!valid} onClick={() => valid && onSubmit(f)}>Submit Ticket</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════ Problem management panel ═══════════════ */
function ProblemsPanel(): React.ReactElement {
  const it = useIt();
  const ds = it.datasets.problems;
  const tickets = it.datasets.tickets.rows;
  const doneState = ['Fixed', 'Closed'];
  const [showForm, setShowForm] = useState(false);
  const [sel, setSel] = useState<ITProblem | null>(null);
  const [f, setF] = useState({ title: '', rootCause: '', impactedServices: '', workaround: '', owner: '' });

  const create = () => {
    if (!f.title.trim()) return;
    const problemNo = nextRef(ds.rows as unknown as Record<string, unknown>[], 'problemNo', 'PRB-');
    const row: ITProblem = {
      id: `ITP-${uid()}`, problemNo, title: f.title, rootCause: f.rootCause, impactedServices: f.impactedServices,
      owner: f.owner || it.currentUser?.name || '', workaround: f.workaround, permanentFix: '',
      knownError: 0, prevention: '', status: 'Open', relatedTickets: [], createdDate: today(), resolutionDate: '',
    };
    ds.setRows(prev => [row, ...prev]); ds.pushRow(row);
    it.audit('problem created', 'it_problems', problemNo, f.title);
    setShowForm(false); setF({ title: '', rootCause: '', impactedServices: '', workaround: '', owner: '' });
  };

  const upd = (p: ITProblem, patch: Partial<ITProblem>) => {
    ds.setRows(prev => prev.map(x => x.id === p.id ? { ...x, ...patch } : x));
    ds.pushRow({ ...p, ...patch } as ITProblem);
    it.audit('problem updated', 'it_problems', p.problemNo, Object.keys(patch).join(','));
  };

  const openLinkTicket = (p: ITProblem) => {
    const id = typeof window !== 'undefined' ? window.prompt('Ticket number to link (e.g. TKT-0001):', '') || '' : '';
    if (!id) return;
    const exists = tickets.some(t => t.id.toLowerCase() === id.trim().toLowerCase());
    if (!exists) { it.toast(`Ticket ${id} does not exist in the queue.`); return; }
    if ((p.relatedTickets || []).includes(id)) { it.toast('Ticket already linked.'); return; }
    upd(p, { relatedTickets: [...(p.relatedTickets || []), id] });
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div>
          <div className="section-label" style={{ margin: 0 }}>Problem Management ({ds.rows.length})</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 2 }}>Recurring incidents analysed into problem records; multiple tickets link to one problem.</div>
        </div>
        <button className="btn-primary" onClick={() => setShowForm(true)}>+ New Problem</button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {ds.rows.map(p => {
          const linked = (p.relatedTickets || []).map(id => tickets.find(t => t.id === id)).filter(Boolean) as ITTicket[];
          return (
            <div key={p.id} className="card" style={{ cursor: 'pointer', borderLeft: `4px solid ${p.knownError ? '#A32A22' : '#005172'}` }} onClick={() => setSel(p)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{p.problemNo} — {p.title} {p.knownError === 1 && <span className="badge badge-red" style={{ fontSize: 12 }}>Known Error</span>}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Owner: {p.owner} · Since {p.createdDate} · {p.rootCause ? `Root cause: ${p.rootCause}` : 'Root cause pending'}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>Impacts: {p.impactedServices || '—'}{p.workaround ? ` · Workaround available` : ''}</div>
                  <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                    {linked.map(t => <span key={t.id} className="badge" style={{ background: '#13262D', color: '#fff', fontSize: 12 }}>{t.id}</span>)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <B s={p.status} />
                  {it.isItAdmin && <button className="btn-sm" style={{ fontSize: 12 }} onClick={e => { e.stopPropagation(); openLinkTicket(p); }}>+ Link Ticket</button>}
                  {it.isItAdmin && !doneState.includes(p.status) && <button className="btn-sm" style={{ background: '#2E6B4F', color: '#fff', fontSize: 12 }} onClick={e => { e.stopPropagation(); upd(p, { status: 'Fixed', resolutionDate: today(), permanentFix: p.permanentFix || f.rootCause || 'See root cause' }); }}>✓ Fix</button>}
                </div>
              </div>
            </div>
          );
        })}
        {ds.rows.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No problem records yet — analyse recurring incident patterns here.</div>}
      </div>

      {sel && (
        <div className="modal-overlay" onClick={() => setSel(null)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 560, padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <strong>{sel.problemNo} — {sel.title}</strong>
              <button style={{ background: 'none', border: 'none', cursor: 'pointer' }} onClick={() => setSel(null)}>✕</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px', fontSize: 12 }}>
              <span style={{ color: 'var(--text-sub)' }}>Impacted services:</span><span>{sel.impactedServices || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Workaround:</span><span>{sel.workaround || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Permanent fix:</span><span>{sel.permanentFix || 'Pending'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Prevention:</span><span>{sel.prevention || '—'}</span>
            </div>
            {it.isItAdmin && <div style={{ marginTop: 10 }}>
              <label className="form-label">Prevention actions</label>
              <textarea className="form-input" rows={2} style={{ fontSize: 12 }} defaultValue={sel.prevention}
                onBlur={e => upd(sel, { prevention: e.target.value })} />
              <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                {['Open', 'Known Error', 'Fixed', 'Closed'].map(s => <button key={s} className="btn-sm btn-ghost" style={{ fontSize: 12 }}
                  onClick={() => upd(sel, { status: s, knownError: s === 'Known Error' ? 1 : 0, resolutionDate: s === 'Closed' ? today() : sel.resolutionDate })}>{s}</button>)}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                <button className="btn-sm" style={{ fontSize: 12 }} onClick={() => openLinkTicket(sel)}>+ Link Ticket</button>
                {(sel.relatedTickets || []).length > 0 && <button className="btn-sm btn-ghost" style={{ fontSize: 12 }} onClick={() => unlinkFirst(sel)}>Unlink last ticket</button>}
              </div>
            </div>}
          </div>
        </div>
      )}

      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
            <div className="form-head"><div className="form-title">New Problem Record</div><button className="form-close" onClick={() => setShowForm(false)}>✕</button></div>
            <div className="form-body">
              <div className="form-group"><label className="form-label">Title *</label><input className="form-input" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Root cause (initial analysis)</label><input className="form-input" value={f.rootCause} onChange={e => setF({ ...f, rootCause: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Impacted services</label><input className="form-input" value={f.impactedServices} onChange={e => setF({ ...f, impactedServices: e.target.value })} placeholder="ERP, Email, VPN…" /></div>
              <div className="form-group"><label className="form-label">Workaround</label><input className="form-input" value={f.workaround} onChange={e => setF({ ...f, workaround: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Investigation owner</label><input className="form-input" value={f.owner} onChange={e => setF({ ...f, owner: e.target.value })} placeholder={it.currentUser?.name || ''} /></div>
              <div className="form-actions"><button className="btn-cancel" onClick={() => setShowForm(false)}>Cancel</button>
                <button className="btn-submit" disabled={!f.title.trim()} onClick={create}>Create</button></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  function unlinkFirst(p: ITProblem) {
    const arr = [...(p.relatedTickets || [])];
    arr.pop();
    upd(p, { relatedTickets: arr });
  }
}

/* ═══════════════ Knowledge base + service catalogue ═══════════════ */
export function KnowledgePanel({ catalogueOnly = false }: { catalogueOnly?: boolean }): React.ReactElement {
  const it = useIt();
  const articles = it.datasets.kb.rows as ITKbArticle[];
  const items = it.datasets.catalogue.rows as ITServiceItem[];
  const kbTab = catalogueOnly ? 'catalogue' : 'articles';
  const [q, setQ] = useState('');
  const [showArticle, setShowArticle] = useState(false);
  const [showItem, setShowItem] = useState(false);
  const [f, setF] = useState({ title: '', category: 'Troubleshooting', type: 'Guide', body: '', tags: '', reviewDate: '' });

  const createArticle = () => {
    if (!f.title.trim()) return;
    const articleNo = nextRef(articles as unknown as Record<string, unknown>[], 'articleNo', 'KB-');
    const a: ITKbArticle = {
      id: `ITKB-${uid()}`, articleNo, title: f.title, category: f.category, type: f.type, body: f.body,
      tags: f.tags, status: it.isItAdmin ? 'Approved' : 'Draft', version: 1, reviewDate: f.reviewDate,
      author: it.currentUser?.name || '', updatedDate: nowStr(),
    };
    it.datasets.kb.setRows(prev => [a, ...prev]); it.datasets.kb.pushRow(a);
    it.audit('knowledge article created', 'it_kb_articles', articleNo, f.title);
    setShowArticle(false); setF({ title: '', category: 'Troubleshooting', type: 'Guide', body: '', tags: '', reviewDate: '' });
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
        <div style={{ flex: 1 }} />
        <input className="form-input" style={{ width: 180, fontSize: 12, padding: '4px 8px' }} placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} />
        {kbTab === 'articles'
          ? <button className="btn-primary" onClick={() => setShowArticle(true)}>+ New Article</button>
          : it.isItAdmin && <button className="btn-primary" onClick={() => setShowItem(true)}>+ Catalogue Item</button>}
      </div>

      {kbTab === 'articles' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 12 }}>
          {articles.filter(a => (!q || `${a.title} ${a.tags} ${a.body}`.toLowerCase().includes(q.toLowerCase()))).map(a => (
            <div key={a.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, gap: 6 }}>
                <span className="badge" style={{ background: '#13262D', color: '#fff', fontSize: 12 }}>{a.articleNo}</span>
                <div style={{ display: 'flex', gap: 4 }}><B s={a.status} /><span className="badge badge-gray" style={{ fontSize: 12 }}>v{a.version}</span></div>
              </div>
              <div style={{ fontWeight: 700, fontSize: 13 }}>{a.title}</div>
              <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 6 }}>{a.type} · {a.category}{a.reviewDate ? ` · Review due ${a.reviewDate}` : ''}</div>
              <div style={{ fontSize: 12, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{a.body}</div>
              {a.tags && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>🏷 {a.tags}</div>}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>By {a.author} · {a.updatedDate}</span>
                {it.isItAdmin && a.status === 'Draft' && (
                  <button className="btn-sm" style={{ fontSize: 12, background: '#2E6B4F', color: '#fff' }} onClick={() => {
                    it.datasets.kb.setRows(prev => prev.map(x => x.id === a.id ? { ...x, status: 'Approved' } : x));
                    it.datasets.kb.pushRow({ ...a, status: 'Approved' } as ITKbArticle);
                  }}>✓ Approve</button>
                )}
              </div>
            </div>
          ))}
          {articles.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12, gridColumn: '1/-1' }}>No knowledge articles yet. Approved articles become searchable self-service content for employees.</div>}
        </div>
      )}

      {kbTab === 'catalogue' && (
        <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
            <th style={thStyle}>Item</th><th style={thStyle}>Description</th><th style={thStyle}>Owner</th><th style={thStyle}>Eligibility</th><th style={{ ...thStyle, textAlign: 'center' }}>State</th>
          </tr></thead>
          <tbody>{items.filter(i => (!q || `${i.name} ${i.description}`.toLowerCase().includes(q.toLowerCase()))).map(i => (
            <tr key={i.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ ...tdStyle, fontWeight: 600 }}>{i.catalogueNo} {i.name}</td>
              <td style={{ ...tdStyle, color: 'var(--text-sub)' }}>{i.description}</td>
              <td style={tdStyle}>{i.owner}</td>
              <td style={tdStyle}>{i.eligibility}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>{i.active ? <B s="Active" /> : <B s="Inactive" />}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}

      {showArticle && (
        <div className="modal-overlay" onClick={() => setShowArticle(false)}>
          <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
            <div className="form-head"><div className="form-title">New Knowledge Article</div><button className="form-close" onClick={() => setShowArticle(false)}>✕</button></div>
            <div className="form-body">
              <div className="form-group"><label className="form-label">Title *</label><input className="form-input" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Type</label>
                  <select className="form-select" value={f.type} onChange={e => setF({ ...f, type: e.target.value })}><option>Guide</option><option>FAQ</option><option>Internal Technical</option></select></div>
                <div className="form-group"><label className="form-label">Review date</label>
                  <input className="form-input" type="date" value={f.reviewDate} onChange={e => setF({ ...f, reviewDate: e.target.value })} /></div>
              </div>
              <div className="form-group"><label className="form-label">Body *</label><textarea className="form-input" rows={6} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Tags</label><input className="form-input" value={f.tags} onChange={e => setF({ ...f, tags: e.target.value })} placeholder="vpn, printer, email" /></div>
              <div className="form-actions"><button className="btn-cancel" onClick={() => setShowArticle(false)}>Cancel</button>
                <button className="btn-submit" disabled={!f.title.trim() || !f.body.trim()} onClick={createArticle}>Create</button></div>
            </div>
          </div>
        </div>
      )}

      {showItem && (
        <div className="modal-overlay" onClick={() => setShowItem(false)}>
          <div className="form-window" style={{ width: 460 }} onClick={e => e.stopPropagation()}>
            <div className="form-head"><div className="form-title">New Catalogue Item</div><button className="form-close" onClick={() => setShowItem(false)}>✕</button></div>
            <div className="form-body">
              <div className="form-group"><label className="form-label">Name *</label><input className="form-input" id="ci-name" /></div>
              <div className="form-group"><label className="form-label">Description</label><input className="form-input" id="ci-desc" /></div>
              <div className="form-group"><label className="form-label">Service owner</label><input className="form-input" id="ci-owner" /></div>
              <div className="form-group"><label className="form-label">Eligibility</label><input className="form-input" id="ci-elig" placeholder="All staff / IT dept only…" /></div>
              <div className="form-actions"><button className="btn-cancel" onClick={() => setShowItem(false)}>Cancel</button>
                <button className="btn-submit" onClick={() => {
                  const name = (document.getElementById('ci-name') as HTMLInputElement)?.value || '';
                  if (!name.trim()) return;
                  const catalogueNo = nextRef(items as unknown as Record<string, unknown>[], 'catalogueNo', 'CAT-');
                  const row: ITServiceItem = {
                    id: `ITCAT-${uid()}`, catalogueNo, name,
                    description: (document.getElementById('ci-desc') as HTMLInputElement)?.value || '',
                    owner: (document.getElementById('ci-owner') as HTMLInputElement)?.value || '',
                    eligibility: (document.getElementById('ci-elig') as HTMLInputElement)?.value || '',
                    workflow: 'Standard fulfillment via IT Requests', active: 1,
                  };
                  it.datasets.catalogue.setRows(prev => [row, ...prev]); it.datasets.catalogue.pushRow(row);
                  setShowItem(false);
                }}>Create</button></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════ Change management panel ═══════════════ */
export function ChangesPanel(): React.ReactElement {
  const it = useIt();
  const ds = it.datasets.changes;
  const rows = ds.rows as ITChangeRequest[];
  const apps = it.datasets.apps.rows as ITApplication[];
  const projects = useItProjectsSnapshot().rows;
  const [showForm, setShowForm] = useState(false);
  const recordId = useItRecordId();
  const [selId, setSelId] = useState(recordId);
  const sel = rows.find(change => change.id === selId) || null;
  const [review, setReview] = useState('');
  const [saving, setSaving] = useState(false);
  const [windowOverride, setWindowOverride] = useState<{ start: string; end: string } | null>(null);
  const empty = { title: '', type: 'Normal Change' as string, owner: it.currentUser?.name || '', systems: '', justification: '', riskAssessment: 'Low', impactAssessment: 'Department', plannedStart: '', plannedEnd: '', implementationPlan: '', testingPlan: '', backoutPlan: '', relatedTicket: '', projectRef: '' };
  const [f, setF] = useState(empty);

  /* Conflict detection: same affected system window overlap */
  const conflictWith = (startISO: string, endISO: string, systems: string): ITChangeRequest | null => {
    if (!startISO || !endISO) return null;
    const s = new Date(startISO).getTime(), e = new Date(endISO).getTime();
    const sys = systems.toLowerCase();
    return rows.find(c =>
      c.status !== 'Closed' && c.status !== 'Cancelled' &&
      (c.systems || '').toLowerCase().split(',').map(x => x.trim()).some(x => x && sys.includes(x)) &&
      (c.plannedStart && c.plannedEnd) &&
      s <= new Date(c.plannedEnd).getTime() && e >= new Date(c.plannedStart).getTime(),
    ) || null;
  };

  const create = async () => {
    if (!f.title.trim()) return;
    const conflict = conflictWith(f.plannedStart, f.plannedEnd, f.systems);
    if (conflict) {
      if (!window.confirm(`⚠ Window conflict with ${conflict.changeNo} ("${conflict.title}" · ${conflict.plannedStart}–${conflict.plannedEnd}) on overlapping system "${conflict.systems}". Create anyway?`)) return;
    }
    const changeNo = nextRef(rows as unknown as Record<string, unknown>[], 'changeNo', 'CHG-');
    const { relatedTicket, ...form } = f;
    const row: ITChangeRequest = {
      id: `ITCHG-${uid()}`, changeNo, ...form, status: 'Submitted', relatedTickets: relatedTicket ? [relatedTicket] : [], releaseRef: '',
      approvals: '', approvedBy: '', approvedDate: '', createdBy: it.currentUser?.username || '',
      createdDate: today(), updatedDate: nowStr(), review: '',
    };
    try { await saveNewItRecord('it_change_requests', row); }
    catch (error) { it.toast(error instanceof Error ? error.message : 'Could not create the change.'); return; }
    ds.setRows(prev => [row, ...prev]);
    it.audit('change created', 'it_change_requests', changeNo, `${f.type}: ${f.title}`);
    it.notify('Change Approvals', 'Change pending approval', `${row.changeNo} — ${row.title}`, row.changeNo, 'changes');
    setShowForm(false); setF(empty);
  };

  const advance = async (change: ITChangeRequest, action: string) => {
    setSaving(true);
    const patch = await it.workflow({ kind: 'change', id: change.id, expected: change.status, action, review, window: windowOverride });
    if (patch) ds.setRows(items => items.map(item => item.id === change.id ? { ...item, ...patch } : item));
    setSaving(false);
  };

  const relevantStates = rows.filter(c => !['Closed', 'Cancelled', 'Completed', 'Failed'].includes(c.status));
  const nextWindow = rows.filter(c => c.status === 'Scheduled' && c.plannedStart)
    .sort((a, b) => (a.plannedStart || '').localeCompare(b.plannedStart || ''));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="section-label" style={{ margin: 0 }}>Change Management ({relevantStates.length} active)</div>
        <button className="btn-primary" onClick={() => setShowForm(true)}>+ New Change Request</button>
      </div>

      {nextWindow.length > 0 && (
        <div style={{ marginBottom: 12, padding: '8px 12px', background: 'var(--input-bg)', borderRadius: 10, fontSize: 12 }}>
          <strong>Change calendar (scheduled):</strong>{' '}
          {nextWindow.map(c => <span key={c.id} style={{ marginRight: 10 }}>{c.changeNo} {c.plannedStart} → {c.plannedEnd}</span>)}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map(c => (
          <div key={c.id} className="card" style={{ borderLeft: `4px solid ${c.type === 'Emergency Change' ? '#A32A22' : c.type === 'Standard Change' ? '#2E6B4F' : '#005172'}`, cursor: 'pointer' }} onClick={() => { setSelId(c.id); setReview(c.review || ''); setWindowOverride(null); }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{c.changeNo} — {c.title} <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-sub)' }}>({c.type})</span></div>
                <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Owner {c.owner} · Systems {c.systems || '—'} · Planned {c.plannedStart || '—'} → {c.plannedEnd || '—'}</div>
              </div>
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <B s={c.status} />
                {c.approvedBy && <span style={{ fontSize: 12, color: '#2E6B4F' }}>✓ {c.approvedBy}</span>}
              </div>
            </div>
          </div>
        ))}
        {rows.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No change requests yet. Production changes follow the approval workflow (Draft → Submitted → Risk Review → Pending Approval → Scheduled → Implementation → Validation → Completed/Failed → Closed).</div>}
      </div>

      {sel && (
        <div className="modal-overlay" onClick={() => setSelId('')}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 640, padding: 16, maxHeight: '84vh', overflow: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong>{sel.changeNo} — {sel.title}</strong>
              <button style={{ background: 'none', border: 'none', cursor: 'pointer' }} onClick={() => setSelId('')}>✕</button>
            </div>
            <B s={sel.status} /> <B s={sel.type} />
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px', fontSize: 12, margin: '10px 0' }}>
              <span style={{ color: 'var(--text-sub)' }}>Justification:</span><span>{sel.justification || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Risk / Impact:</span><span>{sel.riskAssessment || '—'} · {sel.impactAssessment || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Implementation:</span><span>{sel.implementationPlan || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Testing plan:</span><span>{sel.testingPlan || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Backout plan:</span><span>{sel.backoutPlan || '—'}</span>
              <span style={{ color: 'var(--text-sub)' }}>Related tickets:</span><span>{(sel.relatedTickets || []).map(id => <a key={id} href={'/it/tickets?record=' + encodeURIComponent(id)}>{id} </a>)}</span>
              {sel.projectRef && <><span>IT project:</span><a href={'/it/projects?record=' + encodeURIComponent(sel.projectRef)}>{projects.find(project => project.id === sel.projectRef)?.name || sel.projectRef}</a></>}
              <span style={{ color: 'var(--text-sub)' }}>Release ref:</span><span>{sel.releaseRef || '—'}</span>
              {sel.approvedBy && <><span style={{ color: 'var(--text-sub)' }}>Approved by:</span><span>{sel.approvedBy} · {sel.approvedDate}</span></>}
            </div>
            {it.isItAdmin && (
              <div>
                <strong style={{ fontSize: 12 }}>Workflow</strong>
                <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                  {sel.status === 'Pending Approval' && <div style={{ display: 'flex', gap: 8 }}>
                    <label>Start <input type="datetime-local" value={windowOverride?.start ?? sel.plannedStart ?? ''} onChange={e => setWindowOverride({ start: e.target.value, end: windowOverride?.end ?? sel.plannedEnd ?? '' })} /></label>
                    <label>End <input type="datetime-local" value={windowOverride?.end ?? sel.plannedEnd ?? ''} onChange={e => setWindowOverride({ start: windowOverride?.start ?? sel.plannedStart ?? '', end: e.target.value })} /></label>
                  </div>}
                  {['Implementation', 'Validation'].includes(sel.status) && <label>Validation or failure result <textarea className="form-input" value={review} onChange={e => setReview(e.target.value)} /></label>}
                  {(CHANGE_TRANSITIONS[sel.status] || []).map(s => (
                    <button key={s} className="btn-sm" style={{ fontSize: 12 }} disabled={saving || (s === 'Scheduled' && sel.createdBy === it.currentUser?.username)} onClick={() => void advance(sel, s)}>{s === 'Scheduled' ? 'Approve & schedule' : s}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="form-window" style={{ width: 560 }} onClick={e => e.stopPropagation()}>
            <div className="form-head"><div className="form-title">New Change Request</div><button className="form-close" onClick={() => setShowForm(false)}>✕</button></div>
            <div className="form-body" style={{ maxHeight: '66vh', overflow: 'auto' }}>
              <label className="form-label">Related support ticket <select className="form-select" value={f.relatedTicket} onChange={e => setF({ ...f, relatedTicket: e.target.value })}>
                <option value="">None</option>
                {it.datasets.tickets.rows.map(ticket => <option key={ticket.id} value={ticket.id}>{ticket.id} · {ticket.title}</option>)}
              </select></label>
              <label className="form-label">Related IT project <select className="form-select" value={f.projectRef} onChange={e => setF({ ...f, projectRef: e.target.value })}>
                <option value="">None</option>
                {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select></label>
              <div className="form-group"><label className="form-label">Change title *</label><input className="form-input" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Type</label>
                  <select className="form-select" value={f.type} onChange={e => setF({ ...f, type: e.target.value })}>{IT_CHANGE_TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
                <div className="form-group"><label className="form-label">Owner</label><input className="form-input" value={f.owner} onChange={e => setF({ ...f, owner: e.target.value })} /></div>
              </div>
              <div className="form-group"><label className="form-label">Affected systems</label><input className="form-input" value={f.systems} onChange={e => setF({ ...f, systems: e.target.value })} placeholder="Comma-separated app names (used for conflict detection)" /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Planned start</label><input className="form-input" type="datetime-local" value={f.plannedStart} onChange={e => setF({ ...f, plannedStart: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Planned end</label><input className="form-input" type="datetime-local" value={f.plannedEnd} onChange={e => setF({ ...f, plannedEnd: e.target.value })} /></div>
              </div>
              <div className="form-group"><label className="form-label">Business justification</label><input className="form-input" value={f.justification} onChange={e => setF({ ...f, justification: e.target.value })} /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Risk assessment</label>
                  <select className="form-select" value={f.riskAssessment} onChange={e => setF({ ...f, riskAssessment: e.target.value })}>{['Low', 'Medium', 'High', 'Critical'].map(r => <option key={r}>{r}</option>)}</select></div>
                <div className="form-group"><label className="form-label">Impact assessment</label>
                  <select className="form-select" value={f.impactAssessment} onChange={e => setF({ ...f, impactAssessment: e.target.value })}>{IT_IMPACT.map(i => <option key={i}>{i}</option>)}</select></div>
              </div>
              <div className="form-group"><label className="form-label">Implementation plan</label><textarea className="form-input" rows={2} value={f.implementationPlan} onChange={e => setF({ ...f, implementationPlan: e.target.value })} /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Testing plan</label><textarea className="form-input" rows={2} value={f.testingPlan} onChange={e => setF({ ...f, testingPlan: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">Backout plan</label><textarea className="form-input" rows={2} value={f.backoutPlan} onChange={e => setF({ ...f, backoutPlan: e.target.value })} /></div>
              </div>
              {conflictWith(f.plannedStart, f.plannedEnd, f.systems) &&
                <div className="form-group"><div className="badge badge-gold">⚠ Planned window overlaps change {conflictWith(f.plannedStart, f.plannedEnd, f.systems)?.changeNo} on a shared system</div></div>}
              <div className="form-actions"><button className="btn-cancel" onClick={() => setShowForm(false)}>Cancel</button>
                <button className="btn-submit" disabled={!f.title.trim()} onClick={create}>Submit for Approval</button></div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
