'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '@/components/ui/DataTable';
import { apiJson } from '@/lib/api-client';

const url = '/api/projects/finance';
const amount = (value: number) => new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED' }).format(value || 0);
const short = (value: string) => (value ? value.slice(0, 10) : '—');

type CommandName = 'allocate' | 'verify' | 'release' | 'return' | 'linkLpo' | 'unlinkLpo' | 'close';

interface Command { action: CommandName; title: string; hint: string; fields: ('budgetId' | 'amount' | 'remarks' | 'reason' | 'lpoKey')[] }

interface LpoOption { key: string; number: string; supplier: string; amount: number }
interface ProjectLpo extends LpoOption { status: string; paymentStatus: string; committed: number; actual: number }

interface GateData {
  project?: { id: string; name: string; dept: string; status: string; currency: string; budget: number };
  roles: { financeStaff: boolean; financeManager: boolean; mainManager: boolean };
  allocation: {
    budgetId: string; amount: number; status: string; remarks: string;
    verifiedBy: string; verifiedDate: string; releasedBy: string; releasedDate: string;
    settlementStatus: string; closedBy: string; closedDate: string;
  } | null;
  history: { revisionNo: number; budgetId: string; amount: number; status: string; reason: string; createdBy: string; createdDate: string; verifiedBy: string; releasedBy: string }[];
  totals: { ceiling: number; actual: number; committed: number; available: number };
  settlement: { closed: boolean; blockers: string[]; openCommitments: number; unpostedLpos: number; unpaidLpos: number };
  lpos: ProjectLpo[];
  budgets: { id: string; label: string; unallocated: number }[];
  availableLpos: LpoOption[];
}

/** Every command the current account may run against the released ceiling. */
function commandsFor(data: GateData): Command[] {
  const status = data.allocation?.status || '';
  const released = status === 'Released' && data.allocation?.settlementStatus !== 'Closed';
  const list: Command[] = [];
  if (data.roles.financeStaff) list.push({
    action: 'allocate', title: 'Propose Budget', hint: 'The ceiling is reserved against the Finance budget you choose.',
    fields: ['budgetId', 'amount', 'remarks'],
  });
  if (data.roles.financeManager && status === 'Proposed') list.push({ action: 'verify', title: 'Verify Budget', hint: 'Confirms the funds are still available.', fields: [] });
  if (data.roles.mainManager && status === 'Verified') list.push({
    action: 'release', title: 'Release & Approve Start', hint: 'The project may pass Finance review and start once released.', fields: [],
  });
  if ((data.roles.financeManager || data.roles.mainManager) && ['Proposed', 'Verified'].includes(status)) list.push({
    action: 'return', title: 'Return for Revision', hint: 'Sends the proposal back with a reason.', fields: ['reason'],
  });
  if (data.roles.financeStaff && released) {
    list.push({ action: 'linkLpo', title: 'Link LPO', hint: 'Commits an existing LPO against this project.', fields: ['lpoKey'] });
  }
  if (data.roles.financeManager && released && !data.settlement.closed) list.push({
    action: 'close', title: 'Close Financially', hint: 'Freezes the project finances once every commitment is settled.', fields: [],
  });
  return list;
}

const UNLINK: Command = {
  action: 'unlinkLpo', title: 'Unlink LPO', hint: 'Removes the commitment from this project.', fields: ['lpoKey', 'reason'],
};

const STATE_COPY: Record<string, string> = {
  '': 'No Finance budget has been checked against this project.',
  Proposed: 'Finance has proposed a ceiling. It awaits verification.',
  Verified: 'Finance verified the ceiling. It awaits the release that approves the project to start.',
  Released: 'Finance released the ceiling. The project is approved to spend it.',
  Returned: 'Finance returned this budget for revision.',
};

export function ProjectFinanceGate({ projectId }: { projectId: string }) {
  const [data, setData] = useState<GateData | null>(null);
  const [error, setError] = useState('');
  const [command, setCommand] = useState<Command | null>(null);
  const [busy, setBusy] = useState(false);
  // The same form may be retried after a lost response, so its operation ID stays.
  const [operationId, setOperationId] = useState('');
  const [form, setForm] = useState({ budgetId: '', amount: '', remarks: '', reason: '', lpoKey: '' });

  const refresh = useCallback(async () => {
    setError('');
    try { setData(await apiJson<GateData>(url + '?project=' + encodeURIComponent(projectId))); }
    catch (cause) { setData(null); setError(cause instanceof Error ? cause.message : 'Could not load the project budget gate.'); }
  }, [projectId]);
  useEffect(() => { setData(null); void refresh(); }, [refresh]);

  const open = (next: Command, lpoKey = '') => {
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    setOperationId([hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-'));
    setForm({ budgetId: data?.allocation?.budgetId || '', amount: '', remarks: '', reason: '', lpoKey });
    setCommand(next);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !command) return;
    setBusy(true);
    setError('');
    try {
      await apiJson(url, { method: 'POST', body: JSON.stringify({ projectId, action: command.action, operationId, ...form }) });
      setCommand(null);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save the project finance action.'); }
    finally { setBusy(false); }
  };

  if (!projectId) return <p>Select a project to see its Finance budget gate.</p>;
  if (!data) return <p>{error || 'Loading the Finance budget gate…'}</p>;

  const allocation = data.allocation;
  const commands = commandsFor(data);
  const linkedKeys = new Set(data.lpos.map(row => row.key));
  const choices = data.availableLpos.filter(row => !linkedKeys.has(row.key));
  const options: LpoOption[] = command?.action === 'unlinkLpo' ? data.lpos : choices;
  const canUnlink = !!allocation && allocation.status === 'Released' && allocation.settlementStatus !== 'Closed' && data.roles.financeStaff;

  return <section className="card" style={{ padding: 12, display: 'grid', gap: 12 }}>
    <div>
      <strong>Finance budget gate</strong>
      <p style={{ margin: '4px 0 0' }}>{STATE_COPY[allocation?.status || '']} Current status: <b>{allocation?.status || 'Not proposed'}</b>.</p>
      {allocation?.remarks && <p style={{ margin: '4px 0 0', fontSize: 12 }}>Finance remarks: {allocation.remarks}</p>}
    </div>
    <dl style={{ display: 'flex', gap: 20, flexWrap: 'wrap', margin: 0 }}>
      <div><dt>Released Ceiling</dt><dd>{amount(data.totals.ceiling)}</dd></div>
      <div><dt>Committed</dt><dd>{amount(data.totals.committed)}</dd></div>
      <div><dt>Posted &amp; Reconciled</dt><dd>{amount(data.totals.actual)}</dd></div>
      <div><dt>Available</dt><dd>{amount(data.totals.available)}</dd></div>
      <div><dt>Verified By</dt><dd>{allocation?.verifiedBy || '—'} {allocation?.verifiedBy ? short(allocation.verifiedDate) : ''}</dd></div>
      <div><dt>Released By</dt><dd>{allocation?.releasedBy || '—'} {allocation?.releasedBy ? short(allocation.releasedDate) : ''}</dd></div>
    </dl>
    {!!data.settlement.blockers.length && <p role="alert" style={{ margin: 0 }}>
      Settlement is incomplete: {data.settlement.blockers.join('; ')}.
    </p>}
    {allocation?.settlementStatus === 'Closed' && <p style={{ margin: 0 }}>
      Financially closed by {allocation.closedBy} on {short(allocation.closedDate)}. No further money may move.
    </p>}
    <div className="page-action-bar">
      {commands.map(row => <button key={row.action} className="btn-sm btn-outline" onClick={() => open(row)}>{row.title}</button>)}
      {!commands.length && <span style={{ fontSize: 12 }}>No Finance action is available to you at this stage.</span>}
    </div>
    {error && <p role="alert">{error}</p>}
    {command && <form onSubmit={submit}>
      <p style={{ margin: '0 0 6px', fontSize: 12 }}>{command.hint}</p>
      <div className="form-row">
        {command.fields.includes('budgetId') && <label>Finance budget
          <select className="form-select" required value={form.budgetId} onChange={event => setForm({ ...form, budgetId: event.target.value })}>
            <option value="">Choose a budget</option>
            {data.budgets.map(row => <option key={row.id} value={row.id}>{row.label} · {amount(row.unallocated)} unallocated</option>)}
          </select></label>}
        {command.fields.includes('amount') && <label>Ceiling (AED)
          <input className="form-input" type="number" min="0.01" step="0.01" required value={form.amount}
            onChange={event => setForm({ ...form, amount: event.target.value })} /></label>}
        {command.fields.includes('lpoKey') && <label>LPO
          <select className="form-select" required value={form.lpoKey} onChange={event => setForm({ ...form, lpoKey: event.target.value })}>
            <option value="">Choose an LPO</option>
            {options.map(row => <option key={row.key} value={row.key}>{row.number} · {row.supplier} · {amount(row.amount)}</option>)}
          </select></label>}
      </div>
      {command.fields.includes('remarks') && <label>Remarks for Finance <input className="form-input" value={form.remarks}
        onChange={event => setForm({ ...form, remarks: event.target.value })} maxLength={500} /></label>}
      {command.fields.includes('reason') && <label>Reason <input className="form-input" required value={form.reason}
        onChange={event => setForm({ ...form, reason: event.target.value })} maxLength={500} /></label>}
      <div className="form-actions">
        <button type="button" className="btn-sm" onClick={() => setCommand(null)}>Cancel</button>
        <button className="btn-sm btn-submit btn-primary" disabled={busy}>{command.title}</button>
      </div>
    </form>}
    <DataTable title="Project LPOs & Commitments" rows={data.lpos} columns={[
      { key: 'number', label: 'LPO No.' }, { key: 'supplier', label: 'Supplier' },
      { key: 'amount', label: 'LPO Amount', numeric: true, align: 'right', render: value => amount(Number(value)) },
      { key: 'committed', label: 'Committed', numeric: true, align: 'right', render: value => amount(Number(value)) },
      { key: 'actual', label: 'Invoice Actual', numeric: true, align: 'right', render: value => amount(Number(value)) },
      { key: 'status', label: 'LPO Status' }, { key: 'paymentStatus', label: 'Payment' },
      { key: 'actions', label: 'Actions', render: (_: unknown, row: ProjectLpo) => canUnlink &&
        <button className="btn-sm btn-outline" onClick={() => open(UNLINK, row.key)}>Unlink</button> },
    ]} emptyMessage="No LPO is committed to this project yet." defaultDense exportSection="Projects" />
    {!!data.history.length && <details>
      <summary style={{ cursor: 'pointer', fontSize: 12 }}>Budget version history ({data.history.length})</summary>
      <DataTable title="Budget Revisions" rows={data.history.map(row => ({ ...row, amount: row.amount / 100 }))} columns={[
        { key: 'revisionNo', label: 'Rev' }, { key: 'amount', label: 'Ceiling', numeric: true, align: 'right', render: value => amount(Number(value)) },
        { key: 'status', label: 'Status' }, { key: 'createdBy', label: 'Proposed By' },
        { key: 'createdDate', label: 'Date', render: value => short(String(value)) },
        { key: 'reason', label: 'Return Reason' },
      ]} defaultDense exportSection="Projects" />
    </details>}
  </section>;
}
