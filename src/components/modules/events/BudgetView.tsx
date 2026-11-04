/*
 * Event budgets — line-item budget planning with committed/actual/paid tracking,
 * submission and approval (server-enforced segregation of duties) and revision
 * control. Persisted to `event_budgets`.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, EvBadge, RecordForm, Toolbar, Kpi, EmptyRow, Panel, BarRow, useDecision,
  thStyle, tdStyle, formatMoney, nextRef, uid, today, nowStr,
  BUDGET_CATEGORIES,
} from './shared';
import type { EventBudget } from './shared';

const STATUSES = ['Draft', 'Submitted', 'Approved', 'Rejected', 'Revised'];

export default function BudgetView() {
  const ctx = useEvents();
  const ds = ctx.datasets.budgets;
  const expenses = ctx.datasets.expenses;
  const decide = useDecision();

  const [eventFilter, setEventFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;

  const rows = useMemo(() => ds.rows
    .filter(b => !eventFilter || b.eventId === eventFilter)
    .filter(b => !statusFilter || b.status === statusFilter)
    .filter(b => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [b.budgetNo, b.category, b.budgetOwner, eventTitle(b.eventId)].some(x => String(x || '').toLowerCase().includes(q));
    }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [ds.rows, eventFilter, statusFilter, search, ctx.eventOptions]);

  const planned = rows.reduce((s, b) => s + (Number(b.revised) || Number(b.planned) || 0), 0);
  const committed = rows.reduce((s, b) => s + (Number(b.committed) || 0), 0);
  const actual = rows.reduce((s, b) => s + (Number(b.actual) || 0), 0);
  const paid = rows.reduce((s, b) => s + (Number(b.paid) || 0), 0);
  const outstanding = Math.max(0, actual - paid);
  const pending = rows.filter(b => b.status === 'Submitted');

  const byCategory = useMemo(() => {
    const m = new Map<string, { planned: number; actual: number }>();
    rows.forEach(b => {
      const cur = m.get(b.category) || { planned: 0, actual: 0 };
      cur.planned += Number(b.revised) || Number(b.planned) || 0;
      cur.actual += Number(b.actual) || 0;
      m.set(b.category, cur);
    });
    return Array.from(m.entries()).sort((a, b) => b[1].planned - a[1].planned);
  }, [rows]);
  const maxCat = Math.max(1, ...byCategory.map(([, v]) => v.planned));

  const save = (data: Record<string, unknown>) => {
    const isNew = !data.id;
    const base = editing || {};
    const eventId = String(data.eventId || base.eventId || '');
    const plannedN = Number(data.planned) || 0;
    const revisedN = Number(data.revised) || 0;
    const paidN = Number(data.paid) || 0;
    const rec: EventBudget = {
      ...(base as unknown as EventBudget),
      ...(data as unknown as EventBudget),
      id: isNew ? uid() : String(data.id),
      budgetNo: String(base.budgetNo || nextRef(ds.rows as unknown as Record<string, unknown>[], 'budgetNo', 'BUD-')),
      eventId, eventTitle: eventTitle(eventId),
      planned: plannedN, revised: revisedN,
      committed: Number(data.committed) || 0,
      actual: Number(data.actual) || 0,
      paid: paidN,
      outstanding: Math.max(0, (revisedN || plannedN) - paidN),
      status: String(data.status || base.status || 'Draft'),
      approvedBy: String(base.approvedBy || ''),
      approvedDate: String(base.approvedDate || ''),
      createdBy: String(base.createdBy || ctx.currentUser?.name || ''),
      createdDate: String(base.createdDate || nowStr()),
      updatedDate: nowStr(),
    };
    if (isNew) ds.setRows(prev => [rec, ...prev]); else ds.setRows(prev => prev.map(x => x.id === rec.id ? rec : x));
    ds.pushRow(rec);
    ctx.audit(isNew ? 'Budget line created' : 'Budget line updated', 'event_budgets', rec.id, `${rec.budgetNo} · ${rec.category}`);
    ctx.toast(isNew ? 'Budget line created.' : 'Budget line updated.');
    setEditing(null);
  };

  const submit = (b: EventBudget) => {
    const patch = { status: 'Submitted', updatedDate: nowStr() };
    ds.setRows(prev => prev.map(x => x.id === b.id ? { ...x, ...patch } : x));
    ds.pushRow({ ...b, ...patch });
    ctx.audit('Budget line submitted', 'event_budgets', b.id, b.budgetNo);
    ctx.notify('Budget', 'Budget line submitted', `${b.budgetNo} (${b.category}) submitted for approval.`, b.id, 'event_budgets', 'High');
    ctx.toast('Budget line submitted for approval.');
  };

  const decideBudget = (b: EventBudget, action: 'Approved' | 'Rejected' | 'Returned for Revision') => {
    let status = 'Approved';
    if (action === 'Rejected') status = 'Rejected';
    if (action === 'Returned for Revision') status = 'Draft';
    const ok = decide({
      table: 'event_budgets', id: b.id, patch: { status },
      entity: 'Budget line', entityId: b.id, eventId: b.eventId, eventTitle: b.eventTitle,
      decision: action, previousStatus: b.status, newStatus: status, submittedBy: b.budgetOwner || b.createdBy,
      apply: () => {
        const patch = { status, approvedBy: ctx.currentUser?.name || '', approvedDate: today(), updatedDate: nowStr() };
        ds.setRows(prev => prev.map(x => x.id === b.id ? { ...x, ...patch } : x));
        ctx.audit(`Budget line ${action.toLowerCase()}`, 'event_budgets', b.id, b.budgetNo);
      },
    });
    if (ok) ctx.toast(`Budget line ${action.toLowerCase()}.`);
  };

  const revise = (b: EventBudget) => {
    const value = window.prompt(`New revised amount for ${b.budgetNo} (current: ${b.revised || b.planned}):`, String(b.revised || b.planned || 0));
    if (value === null) return;
    const revisedN = Number(value);
    if (!Number.isFinite(revisedN) || revisedN < 0) { ctx.toast('Enter a valid amount.'); return; }
    const reason = window.prompt('Revision reason (recorded in the audit trail):', b.revisionReason || '');
    if (reason === null) return;
    const patch = {
      revised: revisedN, revisionReason: reason, status: 'Revised',
      outstanding: Math.max(0, revisedN - (Number(b.paid) || 0)), updatedDate: nowStr(),
    };
    ds.setRows(prev => prev.map(x => x.id === b.id ? { ...x, ...patch } : x));
    ds.pushRow({ ...b, ...patch });
    ctx.audit('Budget line revised', 'event_budgets', b.id, `${b.budgetNo} → ${revisedN}. ${reason}`);
    ctx.toast('Budget line revised.');
  };

  const linkedExpenses = (b: EventBudget) => expenses.rows.filter(e => e.eventId === b.eventId && e.category === b.category);

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Event Budget</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Line-item planning with committed, actual and paid tracking. Approved lines feed the event P&L.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv('event-budgets', rows, b => ({
              Ref: b.budgetNo, Event: b.eventTitle, Category: b.category, Planned: b.planned, Revised: b.revised,
              Committed: b.committed, Actual: b.actual, Paid: b.paid, Outstanding: b.outstanding, Owner: b.budgetOwner, Status: b.status,
            }))}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }} onClick={() => setEditing({ eventId: eventFilter || ctx.eventOptions[0]?.id || '', category: BUDGET_CATEGORIES[0], status: 'Draft', budgetOwner: ctx.currentUser?.name || '' })}>+ New Budget Line</button>
        </div>
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Planned (revised)" value={formatMoney(planned)} />
        <Kpi label="Committed" value={formatMoney(committed)} />
        <Kpi label="Actual spend" value={formatMoney(actual)} />
        <Kpi label="Paid" value={formatMoney(paid)} />
        <Kpi label="Outstanding" value={formatMoney(outstanding)} warn={outstanding > 0} />
        <Kpi label="Utilisation" value={`${planned > 0 ? Math.round((actual / planned) * 100) : 0}%`} warn={planned > 0 && actual > planned} />
        <Kpi label="Awaiting approval" value={pending.length} warn={pending.length > 0} onClick={() => ctx.goto('approvals')} />
        <Kpi label="Budget lines" value={ds.rows.length} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 320px', gap: 12 }}>
        <div>
          <Toolbar>
            <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
              <option value="">All events</option>
              {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
            </select>
            <select className="form-select" style={{ maxWidth: 150 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">All statuses</option>
              {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <input className="form-input" style={{ maxWidth: 190 }} placeholder="Search lines…" value={search} onChange={e => setSearch(e.target.value)} />
          </Toolbar>

          <div className="table-wrap">
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={thStyle}>Ref</th><th style={thStyle}>Event / category</th><th style={thStyle}>Planned</th>
                  <th style={thStyle}>Committed</th><th style={thStyle}>Actual</th><th style={thStyle}>Paid</th>
                  <th style={thStyle}>Status</th><th style={thStyle}>Actions</th>
                </tr></thead>
                <tbody>
                  {rows.length === 0 && <EmptyRow colSpan={8} msg="No budget lines yet." />}
                  {rows.map(b => (
                    <tr key={b.id}>
                      <td style={tdStyle}><strong>{b.budgetNo}</strong><div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{b.budgetOwner || '—'}</div></td>
                      <td style={tdStyle}><div style={{ fontWeight: 600 }}>{b.eventTitle || eventTitle(b.eventId)}</div><div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{b.category}</div></td>
                      <td style={tdStyle}>{formatMoney(Number(b.revised) || Number(b.planned) || 0)}{Number(b.revised) > 0 && <div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>orig. {formatMoney(Number(b.planned) || 0)}</div>}</td>
                      <td style={tdStyle}>{formatMoney(Number(b.committed) || 0)}</td>
                      <td style={tdStyle}>{formatMoney(Number(b.actual) || 0)}</td>
                      <td style={tdStyle}>{formatMoney(Number(b.paid) || 0)}</td>
                      <td style={tdStyle}><EvBadge s={b.status} /></td>
                      <td style={tdStyle}>
                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                          {(b.status === 'Draft' || b.status === 'Rejected') && (ctx.isEventsAdmin || b.createdBy === ctx.currentUser?.name) && (
                            <button className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 10 }} onClick={() => submit(b)}>Submit</button>
                          )}
                          {b.status === 'Submitted' && ctx.canApprove && <>
                            <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 10 }} onClick={() => decideBudget(b, 'Approved')}>Approve</button>
                            <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 10 }} onClick={() => decideBudget(b, 'Rejected')}>Reject</button>
                          </>}
                          {b.status === 'Approved' && ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => revise(b)}>Revise</button>}
                          {b.status !== 'Approved' && <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => setEditing(b as unknown as Record<string, unknown>)}>Edit</button>}
                        </div>
                        {b.revisionReason && <div style={{ fontSize: 9, color: 'var(--text-sub)', marginTop: 2 }}>Revision: {b.revisionReason}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Panel title="Plan vs actual by category">
            {byCategory.length === 0 ? <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>No budget data.</div> : byCategory.map(([cat, v]) => (
              <div key={cat} style={{ marginBottom: 6 }}>
                <BarRow label={cat} value={v.planned} max={maxCat} color="#005172" />
                <BarRow label="" value={v.actual} max={maxCat} color="#A85622" />
              </div>
            ))}
          </Panel>
          <Panel title="Expense linkage" action={`${expenses.rows.length} expense(s)`}>
            <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>
              Actual spend is reconciled against recorded expenses by event and category.
              {rows.length > 0 && <div style={{ marginTop: 6 }}>
                Lines with linked expenses: <strong>{rows.filter(b => linkedExpenses(b).length > 0).length}</strong>
              </div>}
            </div>
          </Panel>
        </div>
      </div>

      {editing && (
        <RecordForm title={editing.id ? 'Edit budget line' : 'New budget line'} fields={[
          { key: 'eventId', label: 'Event', type: 'select', required: true, span: 2, optionPairs: ctx.eventOptions.map(e => ({ value: e.id, label: e.title })) },
          { key: 'category', label: 'Category', type: 'select', options: BUDGET_CATEGORIES, required: true },
          { key: 'budgetOwner', label: 'Budget owner', type: 'text' },
          { key: 'planned', label: 'Planned (AED)', type: 'money', required: true },
          { key: 'revised', label: 'Revised (AED)', type: 'money' },
          { key: 'committed', label: 'Committed (AED)', type: 'money' },
          { key: 'actual', label: 'Actual (AED)', type: 'money' },
          { key: 'paid', label: 'Paid (AED)', type: 'money' },
          { key: 'status', label: 'Status', type: 'select', options: STATUSES },
          { key: 'revisionReason', label: 'Revision reason', type: 'textarea' },
        ]} initial={editing} onSubmit={save} onClose={() => setEditing(null)} submitLabel={editing.id ? 'Save line' : 'Create line'} width={700} />
      )}
    </div>
  );
}
