'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, useDecision, DecisionDialog, RecordForm, Panel, EvBadge, Kpi, Toolbar,
  EmptyRow, Pager, usePaged, formatMoney, shortMoney, toNum, today, uid, nextRef, pct,
  COST_CATEGORIES, BUDGET_STATUSES, statusColor,
} from './shared';
import type { DestinationBudget, FieldDef } from './shared';

/**
 * Department budget ("My Budget").
 * Lines are allocated per destination + cost category. Revisions are submitted
 * and approved through the server approval endpoint; commitments, actual and
 * paid amounts are derived by the Finance reconciliation so the same money is
 * never counted twice.
 */
export default function BudgetView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const decide = useDecision();
  const [q, setQ] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState<{ mode: 'new' | 'edit'; row?: DestinationBudget } | null>(null);
  const [revision, setRevision] = useState<DestinationBudget | null>(null);
  const [decision, setDecision] = useState<DestinationBudget | null>(null);
  const { page, size, skip, setPage } = usePaged(12);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const rows = useMemo(() => d.budgets.rows.filter(b =>
    (!q || `${b.budgetNo} ${b.destName} ${b.category} ${b.budgetOwner} ${b.costCenter}`.toLowerCase().includes(q.toLowerCase())) &&
    (!destFilter || b.destId === destFilter) && (!status || b.status === status)
  ).sort((a, b) => String(a.destName).localeCompare(String(b.destName)) || String(a.category).localeCompare(String(b.category))), [d.budgets.rows, q, destFilter, status]);
  const paged = rows.slice(skip, skip + size);

  const live = rows.filter(b => b.status !== 'Rejected' && b.status !== 'Draft');
  const planned = live.reduce((s, b) => s + toNum(b.revised || b.planned), 0);
  const committed = rows.reduce((s, b) => s + toNum(b.committed), 0);
  const actual = rows.reduce((s, b) => s + toNum(b.actual), 0);
  const paid = rows.reduce((s, b) => s + toNum(b.paid), 0);
  const outstanding = rows.reduce((s, b) => s + toNum(b.outstanding), 0);
  const pending = rows.filter(b => b.status === 'Submitted').length;

  const util = (b: DestinationBudget): number => pct(toNum(b.actual) + toNum(b.committed), toNum(b.revised || b.planned));
  const threshold = (b: DestinationBudget): { label: string; color: string } | null => {
    const u = util(b);
    if (u >= 100) return { label: '100% exceeded', color: '#A32A22' };
    if (u >= 90) return { label: '90% alert', color: '#C46A35' };
    if (u >= 75) return { label: '75% watch', color: '#C2A96B' };
    return null;
  };
  const alerts = rows.filter(b => util(b) >= 75);

  const fields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'category', label: 'Budget category', type: 'select', options: COST_CATEGORIES, required: true },
    { key: 'planned', label: 'Planned allocation', type: 'money', required: true },
    { key: 'budgetOwner', label: 'Budget owner', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'costCenter', label: 'Cost centre / GL reference' },
    { key: 'status', label: 'Status', type: 'select', options: BUDGET_STATUSES },
  ];

  const save = (data: Record<string, unknown>) => {
    const existing = form?.mode === 'edit' ? form.row : undefined;
    const dest = dests.find(x => x.id === data.destId);
    const duplicate = d.budgets.rows.find(b => b.id !== existing?.id && b.destId === data.destId && b.category === data.category && b.status !== 'Rejected');
    if (duplicate) { ctx.toast(`A ${data.category} budget line already exists for ${dest?.name || 'this destination'}. Edit that line instead.`); return; }
    const row: DestinationBudget = {
      ...(existing || {} as DestinationBudget),
      id: existing?.id || `BUD-${uid()}`, budgetNo: existing?.budgetNo || nextRef(d.budgets.rows, 'budgetNo', 'BUD-'),
      destId: String(data.destId || ''), destName: dest?.name || '', category: String(data.category || ''),
      planned: toNum(data.planned), revised: existing?.revised || 0, committed: existing?.committed || 0,
      actual: existing?.actual || 0, paid: existing?.paid || 0, outstanding: existing?.outstanding || 0,
      budgetOwner: String(data.budgetOwner || ''), status: existing?.status || 'Draft',
      approvedBy: existing?.approvedBy || '', approvedDate: existing?.approvedDate || '',
      costCenter: String(data.costCenter || ''), createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.budgets.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.budgets.pushRow(row);
    ctx.audit(existing ? 'Budget line updated' : 'Budget line created', 'destination_budgets', row.id, `${row.budgetNo} · ${row.category} · ${formatMoney(row.planned)}`);
    ctx.toast(existing ? 'Budget line updated.' : 'Budget line created as draft.');
    setForm(null);
  };

  const submit = (b: DestinationBudget) => {
    d.budgets.mutateField(b.id, { status: 'Submitted', updatedDate: today() } as Partial<DestinationBudget>);
    ctx.audit('Budget line submitted', 'destination_budgets', b.id, `${b.budgetNo} · ${formatMoney(toNum(b.revised || b.planned))}`);
    ctx.notify('Budget', `Budget ${b.budgetNo} submitted`, `${b.destName} · ${b.category} · ${formatMoney(toNum(b.revised || b.planned))}`, b.id, 'destination_budgets');
    ctx.toast('Budget line submitted for approval.');
  };

  const revisionFields: FieldDef[] = [
    { key: 'revised', label: 'Revised allocation', type: 'money', required: true },
    { key: 'reason', label: 'Revision justification', type: 'textarea', required: true },
  ];

  const saveRevision = (data: Record<string, unknown>) => {
    if (!revision) return;
    const revised = toNum(data.revised);
    if (revised <= 0) { ctx.toast('Revised allocation must be greater than zero.'); return; }
    d.budgets.mutateField(revision.id, { revised, status: 'Submitted', updatedDate: today() } as Partial<DestinationBudget>);
    ctx.audit('Budget revision submitted', 'destination_budgets', revision.id, `${revision.budgetNo} · ${formatMoney(toNum(revision.planned))} → ${formatMoney(revised)} · ${String(data.reason).slice(0, 160)}`);
    ctx.notify('Budget', `Budget revision ${revision.budgetNo}`, `${revision.destName}: ${formatMoney(revised)} requested. ${String(data.reason).slice(0, 100)}`, revision.id, 'destination_budgets');
    ctx.toast('Revision submitted for approval.');
    setRevision(null);
  };

  const applyDecision = (kind: 'Approved' | 'Rejected' | 'Returned for Revision', comments: string) => {
    if (!decision) return;
    if (!ctx.canFinance) { ctx.toast('Budget approval requires a finance role.'); return; }
    const ok = decide({
      table: 'destination_budgets', id: decision.id, entity: 'budget line', entityId: decision.budgetNo,
      destId: decision.destId, destName: decision.destName, decision: kind,
      previousStatus: decision.status, newStatus: kind === 'Approved' ? 'Approved' : kind === 'Rejected' ? 'Rejected' : 'Draft',
      comments, submittedBy: decision.createdBy,
      patch: { status: kind === 'Approved' ? 'Approved' : kind === 'Rejected' ? 'Rejected' : 'Draft' },
      apply: () => {
        d.budgets.mutateField(decision.id, { status: kind === 'Approved' ? 'Approved' : kind === 'Rejected' ? 'Rejected' : 'Draft', updatedDate: today() } as Partial<DestinationBudget>);
        if (kind === 'Approved') ctx.notify('Budget', `Budget ${decision.budgetNo} approved`, `${decision.destName}: ${formatMoney(toNum(decision.revised || decision.planned))} available.`, decision.id, 'destination_budgets');
      },
    });
    if (ok) setDecision(null);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>My Budget</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Allocation, revisions, commitments and utilisation with 75% / 90% / 100% alerts.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={() => ctx.exportCsv('destination-budget', rows, b => ({ Budget: b.budgetNo, Destination: b.destName, Category: b.category, Planned: toNum(b.planned), Revised: toNum(b.revised), Committed: toNum(b.committed), Actual: toNum(b.actual), Paid: toNum(b.paid), Outstanding: toNum(b.outstanding), Status: b.status, Utilisation: util(b) }))}>Export CSV</button>
          <button className="btn-submit" onClick={() => setForm({ mode: 'new' })}>+ New Budget Line</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(125px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Allocation" value={shortMoney(planned)} hint={formatMoney(planned)} />
        <Kpi label="Committed" value={shortMoney(committed)} hint={formatMoney(committed)} />
        <Kpi label="Actual" value={shortMoney(actual)} hint={formatMoney(actual)} />
        <Kpi label="Paid" value={shortMoney(paid)} hint={formatMoney(paid)} />
        <Kpi label="Outstanding" value={shortMoney(outstanding)} warn={outstanding > 0} hint={formatMoney(outstanding)} />
        <Kpi label="Available" value={shortMoney(Math.max(0, planned - actual - committed))} warn={planned > 0 && actual + committed > planned} />
        <Kpi label="Utilisation" value={`${pct(actual + committed, planned)}%`} warn={pct(actual + committed, planned) >= 90} />
        <Kpi label="Awaiting approval" value={pending} warn={pending > 0} />
      </div>

      {!!alerts.length && (
        <div className="card" style={{ padding: 10, marginBottom: 10, borderLeft: '4px solid #C46A35' }}>
          <strong style={{ fontSize: 12 }}>Budget alerts ({alerts.length})</strong>
          {alerts.map(b => {
            const t = threshold(b)!;
            return (
              <div key={b.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, padding: '4px 0', borderBottom: '1px solid var(--border-color, #e2e8f0)' }}>
                <span style={{ flex: 1 }}>{b.destName} · {b.category} — {util(b)}% utilised</span>
                <span style={{ color: t.color, fontWeight: 600 }}>{t.label}</span>
                <span className="badge badge-gray" style={{ fontSize: 9 }}>{formatMoney(toNum(b.revised || b.planned))}</span>
              </div>
            );
          })}
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 6 }}>Rates are calculated on actual + committed spend against the approved allocation.</div>
        </div>
      )}

      <div className="card" style={{ padding: 10 }}>
        <Toolbar>
          <input className="form-input" placeholder="Search budget lines…" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} style={{ minWidth: 220 }} />
          <select className="form-select" value={destFilter} onChange={e => { setDestFilter(e.target.value); setPage(0); }}>
            <option value="">All destinations</option>
            {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <select className="form-select" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}>
            <option value="">All statuses</option>
            {BUDGET_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </Toolbar>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['Budget', 'Destination', 'Category', 'Allocation', 'Committed', 'Actual', 'Paid', 'Outstanding', 'Utilisation', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
            <tbody>
              {paged.map(b => {
                const t = threshold(b);
                return (
                  <tr key={b.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}>
                    <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{b.budgetNo}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{b.costCenter || '—'}</div></td>
                    <td style={{ padding: 6, fontSize: 11 }}>{b.destName}</td>
                    <td style={{ padding: 6, fontSize: 11 }}>{b.category}</td>
                    <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(b.revised || b.planned))}{toNum(b.revised) > 0 && <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>orig. {formatMoney(toNum(b.planned))}</div>}</td>
                    <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(b.committed))}</td>
                    <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(b.actual))}</td>
                    <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(b.paid))}</td>
                    <td style={{ padding: 6, fontSize: 11 }}>{formatMoney(toNum(b.outstanding))}</td>
                    <td style={{ padding: 6, fontSize: 11, color: t?.color }}>
                      {util(b)}%{t && <div style={{ fontSize: 9 }}>{t.label}</div>}
                    </td>
                    <td style={{ padding: 6 }}><EvBadge s={b.status} /></td>
                    <td style={{ padding: 6, whiteSpace: 'nowrap' }}>
                      {b.status === 'Draft' && <button className="btn-sm" onClick={() => submit(b)}>Submit</button>}{' '}
                      {b.status === 'Submitted' && <button className="btn-sm" onClick={() => setDecision(b)}>Decide</button>}{' '}
                      <button className="btn-sm" onClick={() => setRevision(b)}>Revise</button>{' '}
                      <button className="btn-sm" onClick={() => setForm({ mode: 'edit', row: b })}>Edit</button>
                    </td>
                  </tr>
                );
              })}
              {!paged.length && <EmptyRow colSpan={11} msg="No budget lines. Create an allocation to begin tracking expenditure." />}
            </tbody>
          </table>
        </div>
        <Pager page={page} size={size} total={rows.length} setPage={setPage} />
      </div>

      <div style={{ height: 10 }} />
      <Panel title="Budget by destination">
        {dests.filter(x => rows.some(b => b.destId === x.id)).map(x => {
          const own = rows.filter(b => b.destId === x.id);
          const alloc = own.reduce((s, b) => s + toNum(b.revised || b.planned), 0);
          const spend = own.reduce((s, b) => s + toNum(b.actual) + toNum(b.committed), 0);
          const p = pct(spend, alloc);
          return (
            <div key={x.id} style={{ marginBottom: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
                <span>{x.name}</span>
                <span>{formatMoney(spend)} / {formatMoney(alloc)} · {p}%</span>
              </div>
              <div style={{ height: 8, background: 'var(--input-bg)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ width: `${Math.min(100, p)}%`, height: '100%', background: p >= 100 ? '#A32A22' : p >= 90 ? '#C46A35' : p >= 75 ? '#C2A96B' : '#2E6B4F' }} />
              </div>
            </div>
          );
        })}
        {!dests.some(x => rows.some(b => b.destId === x.id)) && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No budget lines yet.</div>}
      </Panel>

      {form && <RecordForm title={form.mode === 'edit' ? `Edit ${form.row?.budgetNo}` : 'New budget line'} fields={fields}
        initial={form.mode === 'edit' && form.row ? { ...form.row } : { destId: destFilter, status: 'Draft' }}
        onSubmit={save} onClose={() => setForm(null)} width={700} />}

      {revision && <RecordForm title={`Revise ${revision.budgetNo}`} fields={revisionFields}
        initial={{ revised: revision.revised || revision.planned }} onSubmit={saveRevision} onClose={() => setRevision(null)} submitLabel="Submit revision" />}

      {decision && (
        <DecisionDialog title={`Budget approval — ${decision.budgetNo}`} previous={decision.status} next="Approved"
          description={<>{decision.destName} · {decision.category}<br />Requested allocation {formatMoney(toNum(decision.revised || decision.planned))} (original {formatMoney(toNum(decision.planned))})</>}
          warn={!ctx.canFinance ? 'Budget approval requires a finance role.' : undefined}
          onClose={() => setDecision(null)} onDecision={applyDecision} />
      )}
    </div>
  );
}
