'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, useDecision, DecisionDialog, RecordForm, Modal, Panel, EvBadge, Kpi, Toolbar,
  EmptyRow, Pager, usePaged, formatMoney, toNum, today, uid, nextRef,
  FINE_STATUSES, VIOLATION_CATEGORIES, CURRENCIES, daysUntil,
} from './shared';
import type { Fine, FieldDef } from './shared';

/**
 * Fines & penalties.
 * Draft → Review → Authorized → Issued → Disputed/Overdue → Paid → Closed.
 * Appeal and payment are tracked on the same fine record; payments are
 * penalty income and are never posted to the maintenance cost ledger.
 */
export default function FinesView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const decide = useDecision();
  const [q, setQ] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState<{ mode: 'new' | 'edit'; row?: Fine } | null>(null);
  const [detail, setDetail] = useState<Fine | null>(null);
  const [payment, setPayment] = useState<Fine | null>(null);
  const [appeal, setAppeal] = useState<Fine | null>(null);
  const [decision, setDecision] = useState<{ row: Fine; next: string } | null>(null);
  const { page, size, skip, setPage } = usePaged(12);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const rows = useMemo(() => d.fines.rows.filter(f =>
    (!q || `${f.fineNo} ${f.destName} ${f.issuingOfficer} ${f.violationCategory} ${f.policyReference}`.toLowerCase().includes(q.toLowerCase())) &&
    (!destFilter || f.destId === destFilter) && (!status || f.status === status)
  ).sort((a, b) => String(b.dateTime || b.createdDate).localeCompare(String(a.dateTime || a.createdDate))), [d.fines.rows, q, destFilter, status]);
  const paged = rows.slice(skip, skip + size);

  const issued = rows.filter(f => ['Issued', 'Overdue', 'Disputed'].includes(f.status));
  const collected = rows.reduce((s, f) => s + toNum(f.paidAmount), 0);
  const outstanding = issued.reduce((s, f) => s + Math.max(0, toNum(f.amount) - toNum(f.paidAmount)), 0);
  const appealed = rows.filter(f => f.appealStatus && !['None', 'Rejected', 'Upheld'].includes(f.appealStatus));
  const incidentOptions = useMemo(() => d.incidents.rows.map(i => ({ value: i.id, label: `${i.incidentNo} — ${i.destName} (${i.type})` })), [d.incidents.rows]);

  const fields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'incidentId', label: 'Linked incident', type: 'select', optionPairs: incidentOptions },
    { key: 'violationCategory', label: 'Violation category', type: 'select', options: VIOLATION_CATEGORIES, required: true },
    { key: 'dateTime', label: 'Date & time of violation', type: 'date', required: true },
    { key: 'amount', label: 'Fine amount', type: 'money', required: true },
    { key: 'currency', label: 'Currency', type: 'select', options: CURRENCIES },
    { key: 'issuingOfficer', label: 'Issuing officer', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'policyReference', label: 'Policy / regulation reference', required: true },
    { key: 'evidence', label: 'Evidence references', type: 'textarea' },
    { key: 'resolutionDetails', label: 'Resolution details', type: 'textarea' },
    { key: 'documents', label: 'Supporting document references', type: 'textarea' },
  ];

  const save = (data: Record<string, unknown>) => {
    const existing = form?.mode === 'edit' ? form.row : undefined;
    const dest = dests.find(x => x.id === data.destId);
    const key = `${String(data.policyReference || '').trim().toLowerCase()}|${String(data.incidentId || '')}|${toNum(data.amount)}`;
    const duplicate = d.fines.rows.find(f => f.id !== existing?.id && `${String(f.policyReference || '').trim().toLowerCase()}|${f.incidentId || ''}|${toNum(f.amount)}` === key && f.status !== 'Cancelled');
    if (duplicate) { ctx.toast(`A fine for this incident, policy and amount already exists (${duplicate.fineNo}).`); return; }
    const row: Fine = {
      ...(existing || {} as Fine),
      id: existing?.id || `FINE-${uid()}`, fineNo: existing?.fineNo || nextRef(d.fines.rows, 'fineNo', 'FINE-'),
      destId: String(data.destId || ''), destName: dest?.name || '', incidentId: String(data.incidentId || ''),
      violationCategory: String(data.violationCategory || ''), dateTime: String(data.dateTime || today()),
      evidence: String(data.evidence || ''), policyReference: String(data.policyReference || ''),
      amount: toNum(data.amount), currency: String(data.currency || 'AED'), issuingOfficer: String(data.issuingOfficer || ''),
      status: existing?.status || 'Draft', appealStatus: existing?.appealStatus || 'None',
      paymentStatus: existing?.paymentStatus || 'Unpaid', paidAmount: existing?.paidAmount || 0,
      paymentDate: existing?.paymentDate || '', resolutionDetails: String(data.resolutionDetails || ''),
      documents: String(data.documents || ''), createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.fines.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.fines.pushRow(row);
    ctx.audit(existing ? 'Fine updated' : 'Fine recorded', 'fines', row.id, `${row.fineNo} · ${row.currency} ${row.amount} · ${row.violationCategory}`);
    ctx.toast(existing ? 'Fine updated.' : 'Fine created as draft.');
    setForm(null);
  };

  const submit = (f: Fine) => {
    d.fines.mutateField(f.id, { status: 'Review', updatedDate: today() } as Partial<Fine>);
    ctx.audit('Fine submitted for review', 'fines', f.id, f.fineNo);
    ctx.notify('Finance', `Fine ${f.fineNo} submitted`, `${f.destName}: ${f.currency} ${toNum(f.amount)} · ${f.violationCategory}`, f.id, 'fines');
    ctx.toast('Fine submitted for authorisation.');
  };

  const issue = (f: Fine) => {
    d.fines.mutateField(f.id, { status: 'Issued', updatedDate: today() } as Partial<Fine>);
    ctx.audit('Fine issued', 'fines', f.id, `${f.fineNo} · ${f.currency} ${toNum(f.amount)}`);
    ctx.notify('Finance', `Fine ${f.fineNo} issued`, `${f.destName}: ${f.currency} ${toNum(f.amount)} issued to the offender.`, f.id, 'fines', 'Normal');
    ctx.toast('Fine issued.');
  };

  const applyDecision = (kind: 'Approved' | 'Rejected' | 'Returned for Revision', comments: string) => {
    if (!decision) return;
    if (!ctx.canFinance) { ctx.toast('Fine authorisation requires a finance role.'); return; }
    const { row, next } = decision;
    const newStatus = kind === 'Approved' ? next : kind === 'Rejected' ? 'Cancelled' : row.status;
    const ok = decide({
      table: 'fines', id: row.id, entity: 'fine', entityId: row.fineNo, destId: row.destId, destName: row.destName,
      decision: kind, previousStatus: row.status, newStatus, comments, submittedBy: row.createdBy,
      patch: { status: newStatus },
      apply: () => d.fines.mutateField(row.id, { status: newStatus, updatedDate: today() } as Partial<Fine>),
    });
    if (ok) setDecision(null);
  };

  const paymentFields: FieldDef[] = [
    { key: 'paidAmount', label: 'Amount received', type: 'money', required: true },
    { key: 'paymentDate', label: 'Payment date', type: 'date', required: true },
    { key: 'resolutionDetails', label: 'Receipt / payment reference', type: 'textarea' },
  ];

  const recordPayment = (data: Record<string, unknown>) => {
    if (!payment) return;
    const amount = toNum(data.paidAmount);
    if (amount <= 0) { ctx.toast('Payment amount must be greater than zero.'); return; }
    const paid = Math.min(toNum(payment.amount), toNum(payment.paidAmount) + amount);
    const settled = paid >= toNum(payment.amount);
    d.fines.mutateField(payment.id, {
      paidAmount: paid, paymentDate: String(data.paymentDate || today()),
      paymentStatus: settled ? 'Paid' : 'Partially Paid', status: settled ? 'Paid' : payment.status,
      resolutionDetails: `${payment.resolutionDetails || ''}${data.resolutionDetails ? `\n${data.resolutionDetails}` : ''}`,
      updatedDate: today(),
    } as Partial<Fine>);
    ctx.audit('Fine payment recorded', 'fines', payment.id, `${payment.fineNo} · ${payment.currency} ${amount} · settled ${settled ? 'yes' : 'no'}`);
    ctx.notify('Finance', `Fine payment ${payment.fineNo}`, `${formatMoney(amount)} received${settled ? ' — fine settled' : ' — partial payment'}.`, payment.id, 'fines');
    ctx.toast(settled ? 'Fine settled in full.' : 'Partial payment recorded.');
    setPayment(null);
  };

  const appealFields: FieldDef[] = [
    { key: 'appealStatus', label: 'Appeal outcome', type: 'select', options: ['Submitted', 'Under Review', 'Upheld', 'Rejected', 'Withdrawn'], required: true },
    { key: 'note', label: 'Appeal note / decision rationale', type: 'textarea', required: true },
  ];

  const saveAppeal = (data: Record<string, unknown>) => {
    if (!appeal) return;
    const outcome = String(data.appealStatus || 'Submitted');
    const patch: Partial<Fine> = {
      appealStatus: outcome,
      status: outcome === 'Rejected' || outcome === 'Withdrawn' ? (toNum(appeal.paidAmount) >= toNum(appeal.amount) ? 'Paid' : 'Issued') : outcome === 'Submitted' || outcome === 'Under Review' ? 'Disputed' : appeal.status,
      resolutionDetails: `${appeal.resolutionDetails || ''}\nAppeal (${outcome}): ${String(data.note || '')}`,
      updatedDate: today(),
    };
    d.fines.mutateField(appeal.id, patch);
    ctx.audit('Fine appeal updated', 'fines', appeal.id, `${appeal.fineNo} · ${outcome} · ${String(data.note).slice(0, 140)}`);
    ctx.toast('Appeal status recorded.');
    setAppeal(null);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Fines & Penalties</h2>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Violation register with authorisation, appeals, payment tracking and incident linkage.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={() => ctx.exportCsv('fines-penalties', rows, f => ({ Fine: f.fineNo, Destination: f.destName, Violation: f.violationCategory, Amount: toNum(f.amount), Currency: f.currency, Paid: toNum(f.paidAmount), Status: f.status, Appeal: f.appealStatus, PaymentStatus: f.paymentStatus }))}>Export CSV</button>
          <button className="btn-submit" onClick={() => setForm({ mode: 'new' })}>+ New Fine</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Total fines" value={rows.length} />
        <Kpi label="Issued / overdue" value={issued.length} warn={issued.length > 0} />
        <Kpi label="Fines value" value={formatMoney(rows.reduce((s, f) => s + toNum(f.amount), 0))} />
        <Kpi label="Collected" value={formatMoney(collected)} />
        <Kpi label="Outstanding" value={formatMoney(outstanding)} warn={outstanding > 0} />
        <Kpi label="Under appeal" value={appealed.length} />
      </div>

      <div className="card" style={{ padding: 10 }}>
        <Toolbar>
          <input className="form-input" placeholder="Search fines…" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} style={{ minWidth: 220 }} />
          <select className="form-select" value={destFilter} onChange={e => { setDestFilter(e.target.value); setPage(0); }}>
            <option value="">All destinations</option>
            {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <select className="form-select" value={status} onChange={e => { setStatus(e.target.value); setPage(0); }}>
            <option value="">All statuses</option>
            {FINE_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </Toolbar>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['Fine', 'Destination', 'Violation', 'Incident', 'Amount', 'Paid', 'Appeal', 'Status', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 10, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
            <tbody>
              {paged.map(f => (
                <tr key={f.id} style={{ borderTop: '1px solid var(--border-color, #e2e8f0)', cursor: 'pointer' }} onClick={() => setDetail(f)}>
                  <td style={{ padding: 6, fontSize: 11, fontWeight: 600 }}>{f.fineNo}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{f.dateTime}</div></td>
                  <td style={{ padding: 6, fontSize: 11 }}>{f.destName}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{f.violationCategory}<div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{f.policyReference}</div></td>
                  <td style={{ padding: 6, fontSize: 10.5 }}>{d.incidents.rows.find(i => i.id === f.incidentId)?.incidentNo || '—'}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{f.currency} {toNum(f.amount).toLocaleString()}</td>
                  <td style={{ padding: 6, fontSize: 11 }}>{f.currency} {toNum(f.paidAmount).toLocaleString()}</td>
                  <td style={{ padding: 6, fontSize: 10.5 }}>{f.appealStatus || 'None'}</td>
                  <td style={{ padding: 6 }}><EvBadge s={f.status} /></td>
                  <td style={{ padding: 6, whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}>
                    {f.status === 'Draft' && <button className="btn-sm" onClick={() => submit(f)}>Submit</button>}{' '}
                    {f.status === 'Review' && <button className="btn-sm" onClick={() => setDecision({ row: f, next: 'Authorized' })}>Authorise</button>}{' '}
                    {f.status === 'Authorized' && <button className="btn-sm" onClick={() => issue(f)}>Issue</button>}{' '}
                    {['Issued', 'Overdue', 'Disputed'].includes(f.status) && <button className="btn-sm" onClick={() => setPayment(f)}>Pay</button>}{' '}
                    {['Issued', 'Overdue', 'Disputed'].includes(f.status) && <button className="btn-sm" onClick={() => setAppeal(f)}>Appeal</button>}{' '}
                    <button className="btn-sm" onClick={() => setForm({ mode: 'edit', row: f })}>Edit</button>
                  </td>
                </tr>
              ))}
              {!paged.length && <EmptyRow colSpan={9} msg="No fines recorded. Raise a fine from a violation or incident." />}
            </tbody>
          </table>
        </div>
        <Pager page={page} size={size} total={rows.length} setPage={setPage} />
      </div>

      {form && <RecordForm title={form.mode === 'edit' ? `Edit ${form.row?.fineNo}` : 'New fine'} fields={fields}
        initial={form.mode === 'edit' && form.row ? { ...form.row } : { destId: destFilter, dateTime: today(), currency: 'AED', issuingOfficer: ctx.currentUser?.name || '' }}
        onSubmit={save} onClose={() => setForm(null)} width={740} />}

      {payment && <RecordForm title={`Record fine payment — ${payment.fineNo}`} fields={paymentFields}
        initial={{ paidAmount: Math.max(0, toNum(payment.amount) - toNum(payment.paidAmount)), paymentDate: today() }}
        onSubmit={recordPayment} onClose={() => setPayment(null)} submitLabel="Record payment" />}

      {appeal && <RecordForm title={`Appeal — ${appeal.fineNo}`} fields={appealFields}
        initial={{ appealStatus: appeal.appealStatus === 'None' ? 'Submitted' : appeal.appealStatus }}
        onSubmit={saveAppeal} onClose={() => setAppeal(null)} submitLabel="Save appeal" />}

      {decision && (
        <DecisionDialog title={`Fine authorisation — ${decision.row.fineNo}`} previous={decision.row.status} next={decision.next}
          description={<>{decision.row.destName} · {decision.row.violationCategory}<br />{decision.row.currency} {toNum(decision.row.amount).toLocaleString()} · policy {decision.row.policyReference}</>}
          warn={!ctx.canFinance ? 'Fine authorisation requires a finance role.' : undefined}
          onClose={() => setDecision(null)} onDecision={applyDecision} />
      )}

      {detail && (
        <Modal title={`${detail.fineNo} · ${detail.destName}`} onClose={() => setDetail(null)} width={720}
          footer={<><button className="btn-cancel" onClick={() => setDetail(null)}>Close</button><button className="btn-submit" onClick={() => { setForm({ mode: 'edit', row: detail }); setDetail(null); }}>Edit fine</button></>}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <EvBadge s={detail.status} /><span className="badge badge-gray" style={{ fontSize: 9 }}>{detail.paymentStatus}</span>
            {detail.appealStatus && detail.appealStatus !== 'None' && <span className="badge badge-gold" style={{ fontSize: 9 }}>Appeal: {detail.appealStatus}</span>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {[['Violation', detail.violationCategory], ['Policy reference', detail.policyReference], ['Date', detail.dateTime], ['Issuing officer', detail.issuingOfficer], ['Amount', `${detail.currency} ${toNum(detail.amount).toLocaleString()}`], ['Paid', `${detail.currency} ${toNum(detail.paidAmount).toLocaleString()}`], ['Payment date', detail.paymentDate], ['Linked incident', d.incidents.rows.find(i => i.id === detail.incidentId)?.incidentNo || '—'], ['Evidence', detail.evidence], ['Resolution', detail.resolutionDetails], ['Documents', detail.documents]].map(([k, v]) => (
              <div key={k}><div style={{ fontSize: 9.5, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{k}</div><div style={{ fontSize: 11 }}>{v || '—'}</div></div>
            ))}
          </div>
          <Panel title="Audit trail">
            {d.auditLog.rows.filter(a => a.entityId === detail.id).map(a => (
              <div key={a.id} style={{ fontSize: 10.5, padding: '3px 0' }}><strong>{a.action}</strong> · {a.user} · {a.date}<div style={{ color: 'var(--text-sub)' }}>{a.details}</div></div>
            ))}
            {!d.auditLog.rows.some(a => a.entityId === detail.id) && <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>No audit entries.</div>}
          </Panel>
        </Modal>
      )}
    </div>
  );
}
