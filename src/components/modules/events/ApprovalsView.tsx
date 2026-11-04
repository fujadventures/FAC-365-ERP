/*
 * Central approvals queue — aggregates every Event Management record that is
 * awaiting a decision (events, requests, budgets, expenses, procurement, venue
 * bookings, quotations, resource allocations, evaluations) and exposes the
 * immutable decision trail. Decisions are server-enforced with segregation of
 * duties through the shared `/api/events?action=approve` endpoint.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, Kpi, EmptyRow, Panel, Toolbar, useDecision, Modal,
  thStyle, tdStyle, formatMoney, today, nowStr,
} from './shared';

type Action = 'Approved' | 'Rejected';
interface QueueItem {
  key: string;
  kind: string;
  ref: string;
  title: string;
  event: string;
  submittedBy: string;
  submittedDate: string;
  amount?: number;
  detail: string;
  approve: (comments: string) => void;
  reject: (comments: string) => void;
}

const KINDS = ['Events', 'Requests', 'Budget', 'Expenses', 'Procurement', 'Venues', 'Vendors', 'Resources', 'Evaluations'];

export default function ApprovalsView() {
  const ctx = useEvents();
  const decide = useDecision();
  const ds = ctx.datasets;

  const [kindFilter, setKindFilter] = useState('');
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<{ item: QueueItem; action: Action } | null>(null);
  const [comment, setComment] = useState('');

  const items: QueueItem[] = [];

  /* ── Events awaiting approval ── */
  ds.events.rows
    .filter(e => e.approvalStatus === 'Pending Review' && !Number(e.softDeleted || 0))
    .forEach(e => {
      const make = (action: Action, comments: string) => {
        const approvalStatus = action === 'Approved' ? 'Approved' : 'Rejected';
        const status = action === 'Approved'
          ? (e.status === 'Submitted for Approval' ? 'Planning' : e.status)
          : 'Draft';
        apply({
          comments,
          table: 'events', id: e.id, patch: { approvalStatus, status },
          entity: 'Event', entityId: e.id, eventId: e.id, eventTitle: e.title,
          decision: action, previousStatus: e.approvalStatus, newStatus: approvalStatus,
          submittedBy: e.createdBy || e.eventManager,
          apply: () => {
            const patch = { approvalStatus, status, updatedDate: nowStr() };
            ds.events.setRows(prev => prev.map(x => x.id === e.id ? { ...x, ...patch } : x));
            ctx.audit(`Event ${action.toLowerCase()}`, 'events', e.id, `${e.eventNo} · ${e.title}`);
          },
        });
      };
      items.push({
        key: `event:${e.id}`, kind: 'Events', ref: e.eventNo, title: e.title, event: e.title,
        submittedBy: e.createdBy || e.eventManager || '', submittedDate: e.updatedDate || e.createdDate || '',
        amount: Number(e.budget) || 0, detail: `${e.type || 'Event'} · ${e.startDate || 'no date'} · ${e.venue || 'venue TBC'}`,
        approve: c => make('Approved', c), reject: c => make('Rejected', c),
      });
    });

  /* ── Event requests (submitted / under review) ── */
  ds.requests.rows
    .filter(r => ['Submitted', 'Under Review'].includes(r.status))
    .forEach(r => {
      const make = (action: Action, comments: string) => {
        apply({
          comments,
          table: 'event_requests', id: r.id, patch: { status: action === 'Approved' ? 'Approved' : 'Rejected' },
          entity: 'Event request', entityId: r.id, eventTitle: r.title,
          decision: action, previousStatus: r.status, newStatus: action === 'Approved' ? 'Approved' : 'Rejected',
          submittedBy: r.requestedBy || r.createdBy,
          apply: () => {
            const patch = {
              status: action === 'Approved' ? 'Approved' : 'Rejected',
              decision: action, reviewedBy: ctx.currentUser?.name || '', reviewedDate: today(), updatedDate: nowStr(),
            };
            ds.requests.setRows(prev => prev.map(x => x.id === r.id ? { ...x, ...patch } : x));
            ctx.audit(`Event request ${action.toLowerCase()}`, 'event_requests', r.id, r.requestNo);
          },
        });
      };
      items.push({
        key: `request:${r.id}`, kind: 'Requests', ref: r.requestNo, title: r.title, event: r.title,
        submittedBy: r.requestedBy || r.createdBy || '', submittedDate: r.createdDate || '',
        amount: Number(r.estimatedBudget) || 0, detail: `${r.dept || '—'} · ${r.preferredDate || 'date TBC'} · ${r.expectedAttendees || 0} attendees`,
        approve: c => make('Approved', c), reject: c => make('Rejected', c),
      });
    });

  /* ── Budget lines ── */
  ds.budgets.rows
    .filter(b => b.status === 'Submitted')
    .forEach(b => {
      const make = (action: Action, comments: string) => {
        apply({
          comments,
          table: 'event_budgets', id: b.id, patch: { status: action === 'Approved' ? 'Approved' : 'Rejected' },
          entity: 'Budget line', entityId: b.id, eventId: b.eventId, eventTitle: b.eventTitle,
          decision: action, previousStatus: b.status, newStatus: action === 'Approved' ? 'Approved' : 'Rejected',
          submittedBy: b.budgetOwner || b.createdBy,
          apply: () => {
            const patch = {
              status: action === 'Approved' ? 'Approved' : 'Rejected',
              approvedBy: action === 'Approved' ? (ctx.currentUser?.name || '') : '',
              approvedDate: action === 'Approved' ? today() : '', updatedDate: nowStr(),
            };
            ds.budgets.setRows(prev => prev.map(x => x.id === b.id ? { ...x, ...patch } : x));
            ctx.audit(`Budget line ${action.toLowerCase()}`, 'event_budgets', b.id, `${b.budgetNo} · ${b.category}`);
          },
        });
      };
      items.push({
        key: `budget:${b.id}`, kind: 'Budget', ref: b.budgetNo, title: `${b.category} budget`, event: b.eventTitle,
        submittedBy: b.budgetOwner || b.createdBy || '', submittedDate: b.updatedDate || b.createdDate || '',
        amount: Number(b.revised) || Number(b.planned) || 0, detail: `Planned ${formatMoney(Number(b.planned) || 0)} · committed ${formatMoney(Number(b.committed) || 0)}`,
        approve: c => make('Approved', c), reject: c => make('Rejected', c),
      });
    });

  /* ── Unapproved expenses ── */
  ds.expenses.rows
    .filter(e => !e.approvedBy)
    .forEach(e => {
      const make = (action: Action, comments: string) => {
        apply({
          comments,
          table: 'event_expenses', id: e.id, patch: { approvedDate: action === 'Approved' ? today() : '' },
          entity: 'Expense', entityId: e.id, eventId: e.eventId, eventTitle: e.eventTitle,
          decision: action, previousStatus: 'Pending', newStatus: action,
          submittedBy: e.createdBy,
          apply: () => {
            const patch = action === 'Approved'
              ? { approvedBy: ctx.currentUser?.name || '', approvedDate: today(), updatedDate: nowStr() }
              : { approvedBy: '', approvedDate: '', updatedDate: nowStr() };
            ds.expenses.setRows(prev => prev.map(x => x.id === e.id ? { ...x, ...patch } : x));
            if (action === 'Approved') {
              // Post approved spend to the matching budget line (Finance integration).
              const line = ds.budgets.rows.find(b => b.eventId === e.eventId && b.category === e.category);
              if (line) {
                const actual = (Number(line.actual) || 0) + (Number(e.amount) || 0);
                ds.budgets.setRows(prev => prev.map(x => x.id === line.id ? { ...x, actual } : x));
                ds.budgets.pushRow({ ...line, actual });
              }
            }
            ctx.audit(`Expense ${action.toLowerCase()}`, 'event_expenses', e.id, e.expenseNo);
          },
        });
      };
      items.push({
        key: `expense:${e.id}`, kind: 'Expenses', ref: e.expenseNo, title: e.description, event: e.eventTitle,
        submittedBy: e.createdBy || '', submittedDate: e.createdDate || '',
        amount: Number(e.amount) || 0, detail: `${e.category} · ${e.vendorName || 'no vendor'} · ${e.paymentStatus || 'Pending'}`,
        approve: c => make('Approved', c), reject: c => make('Rejected', c),
      });
    });

  /* ── Purchase requests ── */
  ds.purchaseRequests.rows
    .filter(p => p.status === 'Submitted')
    .forEach(p => {
      const make = (action: Action, comments: string) => {
        apply({
          comments,
          table: 'event_purchase_requests', id: p.id, patch: { status: action === 'Approved' ? 'Approved' : 'Rejected' },
          entity: 'Purchase request', entityId: p.id, eventId: p.eventId, eventTitle: p.eventTitle,
          decision: action, previousStatus: p.status, newStatus: action === 'Approved' ? 'Approved' : 'Rejected',
          submittedBy: p.requestedBy || p.createdBy,
          apply: () => {
            const patch = {
              status: action === 'Approved' ? 'Approved' : 'Rejected',
              approvedBy: action === 'Approved' ? (ctx.currentUser?.name || '') : '',
              approvedDate: action === 'Approved' ? today() : '', updatedDate: nowStr(),
            };
            ds.purchaseRequests.setRows(prev => prev.map(x => x.id === p.id ? { ...x, ...patch } : x));
            ctx.audit(`Purchase request ${action.toLowerCase()}`, 'event_purchase_requests', p.id, p.prNo);
          },
        });
      };
      items.push({
        key: `pr:${p.id}`, kind: 'Procurement', ref: p.prNo, title: p.description, event: p.eventTitle,
        submittedBy: p.requestedBy || p.createdBy || '', submittedDate: p.requestedDate || p.createdDate || '',
        amount: Number(p.estimatedCost) || 0, detail: `${p.category} · available ${formatMoney(Number(p.budgetAvailable) || 0)}`,
        approve: c => make('Approved', c), reject: c => make('Rejected', c),
      });
    });

  /* ── Venue bookings ── */
  ds.bookings.rows
    .filter(b => b.status === 'Requested')
    .forEach(b => {
      const make = (action: Action, comments: string) => {
        apply({
          comments,
          table: 'venue_bookings', id: b.id, patch: { status: action === 'Approved' ? 'Approved' : 'Cancelled' },
          entity: 'Venue booking', entityId: b.id, eventId: b.eventId, eventTitle: b.eventTitle,
          decision: action, previousStatus: b.status, newStatus: action === 'Approved' ? 'Approved' : 'Cancelled',
          submittedBy: b.createdBy,
          apply: () => {
            const patch = {
              status: action === 'Approved' ? 'Approved' : 'Cancelled',
              approvedBy: action === 'Approved' ? (ctx.currentUser?.name || '') : '', updatedDate: nowStr(),
            };
            ds.bookings.setRows(prev => prev.map(x => x.id === b.id ? { ...x, ...patch } : x));
            ctx.audit(`Venue booking ${action.toLowerCase()}`, 'venue_bookings', b.id, b.bookingNo);
          },
        });
      };
      items.push({
        key: `booking:${b.id}`, kind: 'Venues', ref: b.bookingNo, title: b.venueName, event: b.eventTitle,
        submittedBy: b.createdBy || '', submittedDate: b.createdDate || '',
        detail: `${b.startDate || '—'} ${b.startTime || ''} → ${b.endDate || '—'} ${b.endTime || ''}`,
        approve: c => make('Approved', c), reject: c => make('Rejected', c),
      });
    });

  /* ── Vendor quotations ── */
  ds.quotations.rows
    .filter(q => q.status === 'Pending')
    .forEach(q => {
      const make = (action: Action, comments: string) => {
        apply({
          comments,
          table: 'event_quotations', id: q.id, patch: { status: action === 'Approved' ? 'Accepted' : 'Rejected' },
          entity: 'Quotation', entityId: q.id, eventId: q.eventId, eventTitle: q.eventTitle,
          decision: action, previousStatus: q.status, newStatus: action === 'Approved' ? 'Accepted' : 'Rejected',
          submittedBy: q.createdBy,
          apply: () => {
            ds.quotations.setRows(prev => prev.map(x => x.id === q.id
              ? { ...x, status: action === 'Approved' ? 'Accepted' : 'Rejected' }
              : action === 'Approved' && x.eventId === q.eventId && x.id !== q.id && x.status === 'Pending'
                ? { ...x, status: 'Rejected' }
                : x));
            ctx.audit(`Quotation ${action === 'Approved' ? 'accepted' : 'rejected'}`, 'event_quotations', q.id, q.quotationNo);
          },
        });
      };
      items.push({
        key: `quote:${q.id}`, kind: 'Vendors', ref: q.quotationNo, title: q.description, event: q.eventTitle,
        submittedBy: q.createdBy || '', submittedDate: q.createdDate || '',
        amount: Number(q.amount) || 0, detail: `${q.vendorName || 'Vendor'} · valid until ${q.validUntil || '—'}`,
        approve: c => make('Approved', c), reject: c => make('Rejected', c),
      });
    });

  /* ── Resource allocations ── */
  ds.allocations.rows
    .filter(a => a.status === 'Requested')
    .forEach(a => {
      const make = (action: Action, comments: string) => {
        apply({
          comments,
          table: 'event_resource_allocations', id: a.id, patch: { status: action === 'Approved' ? 'Approved' : 'Cancelled' },
          entity: 'Resource allocation', entityId: a.id, eventId: a.eventId, eventTitle: a.eventTitle,
          decision: action, previousStatus: a.status, newStatus: action === 'Approved' ? 'Approved' : 'Cancelled',
          submittedBy: a.createdBy,
          apply: () => {
            const patch = {
              status: action === 'Approved' ? 'Approved' : 'Cancelled',
              approvedBy: action === 'Approved' ? (ctx.currentUser?.name || '') : '', updatedDate: nowStr(),
            };
            ds.allocations.setRows(prev => prev.map(x => x.id === a.id ? { ...x, ...patch } : x));
            ctx.audit(`Resource allocation ${action.toLowerCase()}`, 'event_resource_allocations', a.id, a.allocationNo);
          },
        });
      };
      items.push({
        key: `alloc:${a.id}`, kind: 'Resources', ref: a.allocationNo, title: `${a.quantity} × ${a.resourceName}`, event: a.eventTitle,
        submittedBy: a.createdBy || '', submittedDate: a.createdDate || '',
        detail: `${a.startDate || '—'} → ${a.endDate || '—'}`,
        approve: c => make('Approved', c), reject: c => make('Rejected', c),
      });
    });

  /* ── Evaluations ── */
  ds.evaluations.rows
    .filter(e => e.status === 'Submitted')
    .forEach(e => {
      const make = (action: Action, comments: string) => {
        apply({
          comments,
          table: 'event_evaluations', id: e.id, patch: { status: action },
          entity: 'Evaluation', entityId: e.id, eventId: e.eventId, eventTitle: e.eventTitle,
          decision: action, previousStatus: e.status, newStatus: action,
          submittedBy: e.createdBy,
          apply: () => {
            const patch = {
              status: action,
              approvedBy: action === 'Approved' ? (ctx.currentUser?.name || '') : '',
              approvedDate: action === 'Approved' ? today() : '', updatedDate: nowStr(),
            };
            ds.evaluations.setRows(prev => prev.map(x => x.id === e.id ? { ...x, ...patch } : x));
            ctx.audit(`Evaluation ${action.toLowerCase()}`, 'event_evaluations', e.id, e.evaluationNo);
          },
        });
      };
      items.push({
        key: `eval:${e.id}`, kind: 'Evaluations', ref: e.evaluationNo, title: `Evaluation — ${e.eventTitle}`, event: e.eventTitle,
        submittedBy: e.createdBy || '', submittedDate: e.createdDate || '',
        detail: `Objectives ${e.objectivesAchieved || 0}% · attendance ${e.attendanceVsRegistration || 0}%`,
        approve: c => make('Approved', c), reject: c => make('Rejected', c),
      });
    });

  /* Shared decision wrapper (records the trail through the SoD helper). */
  function apply(p: {
    comments: string;
    table: string; id: string; patch?: Record<string, unknown>;
    entity: string; entityId: string; eventId?: string; eventTitle?: string;
    decision: Action; previousStatus: string; newStatus: string; submittedBy?: string;
    apply: () => void;
  }) {
    const ok = decide({
      table: p.table, id: p.id, patch: p.patch,
      entity: p.entity, entityId: p.entityId, eventId: p.eventId, eventTitle: p.eventTitle,
      decision: p.decision, previousStatus: p.previousStatus, newStatus: p.newStatus,
      comments: p.comments, submittedBy: p.submittedBy, apply: p.apply,
    });
    if (ok) ctx.toast(`${p.entity} ${p.decision.toLowerCase()}.`);
  }

  const openDecision = (item: QueueItem, action: Action) => { setTarget({ item, action }); setComment(''); };
  const confirmDecision = () => {
    if (!target) return;
    if (target.action === 'Approved') target.item.approve(comment); else target.item.reject(comment);
    setTarget(null);
    setComment('');
  };

  const filtered = items
    .filter(i => !kindFilter || i.kind === kindFilter)
    .filter(i => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [i.ref, i.title, i.event, i.submittedBy, i.kind].some(x => String(x || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(b.submittedDate || '').localeCompare(String(a.submittedDate || '')));

  const history = useMemo(() => ds.approvals.rows
    .filter(a => a.decision && a.decision !== 'Pending')
    .sort((a, b) => String(b.timestamp || b.createdDate || '').localeCompare(String(a.timestamp || a.createdDate || ''))),
  [ds.approvals.rows]);

  const countBy = (kind: string) => items.filter(i => i.kind === kind).length;
  const selfBlocked = items.filter(i => !ctx.canDecide(i.submittedBy)).length;

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Approvals</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>
            One queue for every pending Event Management decision. Segregation of duties is enforced server-side.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv('event-approval-queue', filtered, i => ({
              Type: i.kind, Ref: i.ref, Title: i.title, Event: i.event,
              SubmittedBy: i.submittedBy, Submitted: i.submittedDate,
              Amount: i.amount || 0, Detail: i.detail,
            }))}>Export queue</button>
        </div>
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Pending decisions" value={items.length} warn={items.length > 0} />
        <Kpi label="Events" value={countBy('Events')} onClick={() => setKindFilter('Events')} />
        <Kpi label="Finance & procurement" value={countBy('Budget') + countBy('Expenses') + countBy('Procurement')} onClick={() => setKindFilter('Budget')} />
        <Kpi label="Operations" value={countBy('Venues') + countBy('Vendors') + countBy('Resources')} />
        <Kpi label="Requests" value={countBy('Requests')} onClick={() => setKindFilter('Requests')} />
        <Kpi label="Evaluations" value={countBy('Evaluations')} />
        <Kpi label="Self-owned (blocked)" value={selfBlocked} warn={selfBlocked > 0} hint="You cannot approve records you created or own." />
      </div>

      <Toolbar>
        <select className="form-select" style={{ maxWidth: 200 }} value={kindFilter} onChange={e => setKindFilter(e.target.value)}>
          <option value="">All types</option>
          {KINDS.map(k => <option key={k} value={k}>{k}</option>)}
        </select>
        <input className="form-input" style={{ maxWidth: 260 }} placeholder="Search reference / event / submitter…" value={search} onChange={e => setSearch(e.target.value)} />
        <span style={{ fontSize: 11, color: 'var(--text-sub)', marginLeft: 'auto' }}>{filtered.length} awaiting decision</span>
      </Toolbar>

      <div className="table-wrap" style={{ marginBottom: 14 }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={thStyle}>Type</th><th style={thStyle}>Ref</th><th style={thStyle}>Record</th>
              <th style={thStyle}>Event</th><th style={thStyle}>Submitted by</th><th style={thStyle}>Amount</th>
              <th style={thStyle}>Detail</th><th style={thStyle}>Decision</th>
            </tr></thead>
            <tbody>
              {filtered.length === 0 && <EmptyRow colSpan={8} msg="Nothing is awaiting approval." />}
              {filtered.map(i => {
                const blocked = !ctx.canDecide(i.submittedBy);
                return (
                  <tr key={i.key}>
                    <td style={tdStyle}><span className="badge badge-blue" style={{ fontSize: 9.5 }}>{i.kind}</span></td>
                    <td style={tdStyle}><strong>{i.ref}</strong></td>
                    <td style={tdStyle}><div style={{ fontWeight: 600 }}>{i.title}</div><div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{i.submittedDate}</div></td>
                    <td style={tdStyle}>{i.event || '—'}</td>
                    <td style={tdStyle}>{i.submittedBy || '—'}</td>
                    <td style={tdStyle}>{i.amount ? formatMoney(i.amount) : '—'}</td>
                    <td style={tdStyle}><span style={{ display: 'inline-block', maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={i.detail}>{i.detail}</span></td>
                    <td style={tdStyle}>
                      {!ctx.canApprove ? <EvBadge s="Pending" /> : blocked ? (
                        <span style={{ fontSize: 9.5, color: '#A32A22' }}>Self-owned — blocked</span>
                      ) : (
                        <div style={{ display: 'flex', gap: 3 }}>
                          <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 10 }} onClick={() => openDecision(i, 'Approved')}>Approve</button>
                          <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 10 }} onClick={() => openDecision(i, 'Rejected')}>Reject</button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Panel title="Decision trail" action={`${history.length} recorded`}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={thStyle}>Decision</th><th style={thStyle}>Event / record</th><th style={thStyle}>Approver</th>
              <th style={thStyle}>Role</th><th style={thStyle}>Transition</th><th style={thStyle}>Date</th><th style={thStyle}>Comments</th>
            </tr></thead>
            <tbody>
              {history.length === 0 && <EmptyRow colSpan={7} msg="No decisions recorded yet." />}
              {history.slice(0, 100).map(a => (
                <tr key={a.id}>
                  <td style={tdStyle}><EvBadge s={a.decision} /></td>
                  <td style={tdStyle}><div style={{ fontWeight: 600 }}>{a.eventTitle || a.eventId || '—'}</div><div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{a.approvalNo || a.id}</div></td>
                  <td style={tdStyle}>{a.approver || '—'}</td>
                  <td style={tdStyle}>{a.approverRole || '—'}</td>
                  <td style={tdStyle}>{a.previousStatus || '—'} → {a.newStatus || '—'}</td>
                  <td style={tdStyle}>{a.timestamp || a.createdDate}</td>
                  <td style={tdStyle}><span style={{ display: 'inline-block', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={a.comments}>{a.comments || '—'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 8 }}>
          Decisions are append-only. Self-approval is rejected by the server (segregation of duties), and every action is written to the event audit log.
        </div>
      </Panel>

      {target && (
        <Modal title={`${target.action} — ${target.item.ref}`} onClose={() => setTarget(null)} width={520}
          footer={<>
            <button className="btn-cancel" onClick={() => setTarget(null)}>Cancel</button>
            <button className="btn-submit" onClick={confirmDecision}>{target.action === 'Approved' ? 'Confirm approval' : 'Confirm rejection'}</button>
          </>}>
          <div style={{ fontSize: 11, marginBottom: 8 }}>
            <div style={{ fontWeight: 600 }}>{target.item.title}</div>
            <div style={{ color: 'var(--text-sub)' }}>{target.item.kind} · {target.item.event} · submitted by {target.item.submittedBy || 'unknown'}</div>
          </div>
          <label className="form-label">Decision comments</label>
          <textarea className="form-input" style={{ minHeight: 70, width: '100%' }} value={comment} onChange={e => setComment(e.target.value)}
            placeholder="Rationale or conditions (recorded in the immutable approval trail)" />
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 8 }}>
            This decision cannot be edited afterwards. Approving your own submission will be rejected by the server.
          </div>
        </Modal>
      )}
    </div>
  );
}
