'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch, apiJson } from '@/lib/api-client';
import { DashboardMetricGrid, DashboardStat } from '@/components/ui/DashboardPrimitives';
import FileUpload, { type Attachment } from '@/components/ui/FileUpload';
import { EmptyRow, EvBadge, Modal, Panel, tdStyle, thStyle } from '@/components/modules/events/shared';
import type { EventAdvance, EventBill, EventBucket, EventFinanceTotals, EventLpo, EventAllocation, EventAllocationVersion, EventSettlement } from '@/lib/event-finance';

const endpoint = '/api/finance/event-finance';
const currency = new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED' });
const format = (amount: number) => currency.format(amount);

interface EventRow {
  id: string; title: string; coordinator: string; date: string; status: string; totals: EventFinanceTotals;
}
interface Advance extends Omit<EventAdvance, 'cashAccount' | 'advanceAccount'> {
  approved: number; outstanding: number; receipts: EventBill[]; mine: boolean;
}
interface Detail extends EventRow {
  allocation?: EventAllocation;
  revision?: EventAllocationVersion;
  history: EventAllocationVersion[];
  settlement?: EventSettlement;
  finance: boolean;
  financeManager: boolean;
  mainManager: boolean;
  budgetOfficer: boolean;
  coordinatorAccess: boolean;
  approved: boolean;
  /** Where the event stands in its approval chain, and whether the field work is done. */
  approvalStage?: string;
  operationalStatus?: string;
  lpos: EventLpo[];
  eventAdvances: Advance[];
  availableLpos: EventLpo[];
  budgets: { id: string; label: string; active: boolean; unallocated: number }[];
  ledgers: { id: string; code: string; name: string; type: string }[];
}
type Values = Record<string, string>;
type Field = { name: string; label: string; type?: 'amount' | 'file'; min?: string; initial?: string; options?: { value: string; label: string }[] };
type Action = { action: string; title: string; fields?: Field[]; values?: Values };

function useEventFinance<T>(url: string) {
  const [result, setResult] = useState<{ url: string; data?: T; error?: string }>();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        const data = await apiJson<T>(url, { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ url, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ url, error: error instanceof Error ? error.message : 'Could not load event finance.' });
      } finally { loading = false; }
    };
    void refresh();
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [url, version]);

  return { ...(result?.url === url ? result : {}), refresh: () => setVersion(value => value + 1) };
}

function Cards({ totals }: { totals: EventFinanceTotals }) {
  return <DashboardMetricGrid>
    <DashboardStat label="Total Budget" value={format(totals.budget)} />
    <DashboardStat label="Actual Spent" value={format(totals.actual)} />
    <DashboardStat label="LPO Committed" value={format(totals.committed)} />
    <DashboardStat label="Reserved for advances" value={format(totals.reserved)} />
    <DashboardStat label="Available Balance" value={format(totals.available)} warn={totals.available < 0} />
  </DashboardMetricGrid>;
}

/** Workflow D: LPO and cash advance limits are separate pools and never borrow from each other. */
function AllocationSplit({ totals }: { totals: EventFinanceTotals }) {
  if (!totals.split) return <p style={{ fontSize: 11, color: 'var(--muted)', margin: '0 0 12px' }}>
    This allocation has no separate LPO and cash advance limits. Edit the allocation to split it.
  </p>;
  const cell = (label: string, bucket: EventBucket) => <div style={{ flex: '1 1 240px', border: '1px solid var(--border)',
    borderRadius: 8, padding: '8px 10px' }}>
    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{label}</div>
    <strong style={{ fontSize: 13 }}>{format(bucket.available)} available</strong>
    <div style={{ fontSize: 11, color: 'var(--muted)' }}>
      of {format(bucket.allocated)} · used {format(bucket.consumed)}
      {bucket.available < 0 && <span className="text-danger" style={{ fontWeight: 600 }}> · over limit</span>}
    </div>
  </div>;
  return <div role="group" aria-label="Category allocations" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '0 0 12px' }}>
    {cell('LPO allocation', totals.lpo)}
    {cell('Cash advance allocation', totals.advance)}
  </div>;
}

/** Workflow A: Finance proposes the event budget and only the Main Manager releases it for spending. */
function BudgetApproval({ allocation, revision, history, canDecide, show }: {
  allocation?: EventAllocation;
  revision?: EventAllocationVersion;
  history?: EventAllocationVersion[];
  canDecide: boolean;
  show: (action: string, title: string, fields?: Field[], values?: Values) => void;
}) {
  if (!allocation) return null;
  const proposed = (row: EventAllocationVersion) =>
    `${format(row.amount / 100)} (LPO ${format(row.lpoAllocation / 100)} / advance ${format(row.advanceAllocation / 100)})`;
  const releasedRevision = allocation.status === 'Approved' ? revision : undefined;
  const versions = history || [];
  const lastReturn = [...versions].reverse().find(row => row.status === 'Returned');
  // Workflow E: a returned revision leaves the released budget in force, so its
  // reason has to be read back out of the history instead of the status line.
  const newest = versions.at(-1);
  const returnedRevision = allocation.status === 'Approved' && !revision && newest?.status === 'Returned' ? newest : undefined;
  const copy: Record<string, string> = {
    Pending: `awaiting Main Manager approval${revision ? ` — Finance proposed ${proposed(revision)}` : ''}. ` +
      'LPOs and advances stay blocked until it is released.',
    Approved: releasedRevision
      ? `revision ${releasedRevision.revisionNo} proposes ${proposed(releasedRevision)} and awaits the Main Manager. ` +
        'The released budget stays in force until it is approved.'
      : 'released by the Main Manager' + (allocation.reviewedBy ? ` (${allocation.reviewedBy})` : '') + '.' +
        (returnedRevision ? ` Revision ${returnedRevision.revisionNo} of ${proposed(returnedRevision)} was returned` +
          `${returnedRevision.reason ? `: ${returnedRevision.reason}` : ''}. Allocate a revised budget to continue.` : ''),
    Returned: `returned to Finance for revision${lastReturn?.reason ? `: ${lastReturn.reason}` : ''}. ` +
      'Allocate a revised budget to continue.',
  };
  return <>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '0 0 12px' }}>
      <span role="status" style={{ fontSize: 11, color: allocation.status === 'Approved' ? 'var(--muted)' : 'var(--text-main)', fontWeight: 600 }}>
        Budget {copy[allocation.status]}
      </span>
      {allocation.remarks && <span style={{ fontSize: 11, color: 'var(--muted)' }}>Finance remarks: {allocation.remarks}</span>}
      {canDecide && (allocation.status === 'Pending' || revision) && <>
        {button('Release budget', () => show('releaseAllocation', 'Release event budget'))}
        {button('Return for revision', () => show('returnAllocation', 'Return budget for revision',
          [{ name: 'reason', label: 'Reason for return' }]))}
      </>}
    </div>
    {versions.length > 0 && <EventTable label="Budget version history"
      columns={['Revision', 'Date', 'Total', 'LPO', 'Advance', 'Status', 'Prepared by', 'Decided by', 'Remarks']}>
      {versions.map(version => <tr key={version.id} style={{ borderBottom: '1px solid var(--border)' }}>
        <td style={{ ...tdStyle, fontWeight: 600 }}>{version.revisionNo}</td>
        <td style={tdStyle}>{(version.createdDate || version.reviewDate || '').slice(0, 10)}</td>
        <td style={{ ...tdStyle, textAlign: 'right' }}>{format(version.amount / 100)}</td>
        <td style={{ ...tdStyle, textAlign: 'right' }}>{format(version.lpoAllocation / 100)}</td>
        <td style={{ ...tdStyle, textAlign: 'right' }}>{format(version.advanceAllocation / 100)}</td>
        <td style={tdStyle}><EvBadge s={version.status} /></td>
        <td style={tdStyle}>{version.createdBy}</td>
        <td style={tdStyle}>{version.reviewedBy || '—'}</td>
        <td style={tdStyle}>{version.reason || version.remarks || '—'}</td>
      </tr>)}
    </EventTable>}
  </>;
}

export function EventOverviewFinanceCards(props: { requestId: string } | { eventId: string }) {
  const query = 'requestId' in props ? new URLSearchParams({ requestId: props.requestId }) : new URLSearchParams({ eventId: props.eventId, summary: '1' });
  const { data, error } = useEventFinance<{ totals: EventFinanceTotals; converted: boolean }>(
    endpoint + '?' + query,
  );
  return data ? <>
    <Cards totals={data.totals} />
    {data.totals.budget > 0 && <AllocationSplit totals={data.totals} />}
    {!data.converted && <p>Finance can allocate a budget after this request is converted to an event.</p>}
  </> : <p role={error ? 'alert' : 'status'}>{error || 'Loading event finances…'}</p>;
}

const amountField = (label = 'Amount (AED)', initial?: string): Field => ({ name: 'amount', label, type: 'amount', initial });
const bucketField = (name: string, label: string, initial?: string): Field => ({ name, label, type: 'amount', min: '0', initial });
const reasonField: Field = { name: 'reason', label: 'Reason (shown to the requester)' };

function ActionForm({ command, eventId, onClose, onSaved }: {
  command: Action; eventId: string; onClose: () => void; onSaved: () => void;
}) {
  const [files, setFiles] = useState<Attachment[]>([]);
  // The same form may be retried after a lost response. Keep its operation ID.
  const [operationId] = useState(() => {
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError('');
    try {
      await apiJson(endpoint, { method: 'POST', body: JSON.stringify({
        ...data, ...command.values, eventId, operationId, action: command.action, fileName: files[0]?.name, fileData: files[0]?.data,
      }) });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this action.');
      setPending(false);
    }
  }

  return <Modal title={command.title} onClose={() => { if (!pending) onClose(); }} width={540}>
    <form onSubmit={submit}>
      {command.fields?.map(field => field.type === 'file'
        ? <div key={field.name}><FileUpload files={files} setFiles={setFiles} maxFiles={1} /><small>PDF, JPEG or PNG up to 5 MB.</small></div>
        : <label key={field.name} className="form-group" style={{ display: 'block' }}>
          <span className="form-label">{field.label}</span>
          {field.options ? <select className="form-input" name={field.name} defaultValue={field.initial || ''} required>
            <option value="">Select…</option>
            {field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select> : <input className="form-input" name={field.name} defaultValue={field.initial} required
            type={field.type === 'amount' ? 'number' : 'text'} min={field.type === 'amount' ? field.min ?? '0.01' : undefined}
            step={field.type === 'amount' ? '0.01' : undefined} maxLength={field.type === 'amount' ? undefined : 500} />}
        </label>)}
      {error && <p role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn-cancel" disabled={pending} onClick={onClose}>Cancel</button>
        <button className="btn-submit" disabled={pending || (command.fields?.some(field => field.type === 'file') && !files.length)}>
          {pending ? 'Saving…' : command.title}
        </button>
      </div>
    </form>
  </Modal>;
}

function EventTable({ columns, children, label }: { columns: string[]; children: React.ReactNode; label: string }) {
  return <div style={{ overflowX: 'auto' }}>
    <table aria-label={label} style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead><tr>{columns.map(column => <th key={column} scope="col" style={thStyle}>{column}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

const button = (title: string, click: () => void) => <button type="button" className="btn-sm btn-outline" onClick={click}>{title}</button>;

export function EventFinanceDetail({ eventId, embedded = false }: { eventId: string; embedded?: boolean }) {
  const url = endpoint + '?eventId=' + encodeURIComponent(eventId);
  const { data, error, refresh } = useEventFinance<Detail>(url);
  const [command, setCommand] = useState<Action>();
  const [downloadError, setDownloadError] = useState('');
  const [addEntryOpen, setAddEntryOpen] = useState(false);

  async function download(bill: EventBill) {
    setDownloadError('');
    try {
      const response = await apiFetch(url + '&bill=' + encodeURIComponent(bill.id));
      if (!response.ok) throw new Error('Could not download this receipt.');
      const blob = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = blob;
      link.download = bill.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(blob), 1000);
    } catch {
      setDownloadError('Could not download this receipt.');
    }
  }

  if (!data) return <p role={error ? 'alert' : 'status'}>{error || 'Loading event finances…'}</p>;

  const allocation = data.allocation;
  const closed = data.settlement?.closed;
  const budget = data.budgets.find(item => item.id === allocation?.budgetId);
  const show = (action: string, title: string, fields?: Field[], values?: Values) => setCommand({ action, title, fields, values });
  const ledgers = (type: string) => data.ledgers.filter(row => row.type === type)
    .map(row => ({ value: row.id, label: row.code + ' · ' + row.name }));
  const canAllocate = data.budgetOfficer && data.approved && !closed && data.status !== 'Cancelled';
  // Unsplit allocations still draw on the shared balance; split ones are capped per category.
  const headroom = (bucket: EventBucket) => Math.round(((data.totals.split ? bucket.available : data.totals.available) + Number.EPSILON) * 100);
  const exhausted = (label: string) => data.totals.split
    ? `The ${label} allocation is fully committed.` : 'The event has no available balance.';
  const released = allocation?.status === 'Approved';
  const held = (kind: string) => `The Main Manager must release the event budget before you can ${kind}.`;
  const canRequest = !!(data.coordinatorAccess && released && !closed && data.status !== 'Cancelled');
  const requestHint = !canRequest
    ? (closed ? 'The event is financially closed.'
      : !allocation ? 'Allocate a budget first'
      : !released ? held('request an advance')
      : data.status === 'Cancelled' ? 'This event is cancelled'
      : 'Only the event coordinator can request an advance')
    : headroom(data.totals.advance) > 0 ? undefined : exhausted('cash advance');
  const linkHint = closed ? 'The event is financially closed.'
    : !allocation ? 'Allocate a budget first'
    : !released ? held('link an LPO')
    : headroom(data.totals.lpo) > 0 ? (!data.availableLpos.length ? 'Create an LPO in Finance → LPO Documents first' : undefined)
    : exhausted('LPO');

  const entries = [
    ...data.lpos.map(lpo => ({
      kind: 'LPO', ref: lpo.number, description: `${lpo.supplier}`,
      amount: lpo.amount, status: lpo.status, payment: lpo.paymentStatus,
    })),
    ...data.eventAdvances.map(advance => ({
      kind: 'Cash advance', ref: advance.facRef || advance.id, description: `${advance.purpose} · ${advance.requester}`,
      amount: advance.amount / 100, status: advance.status, payment: '',
    })),
  ];
  const totalEntries = entries.reduce((sum, entry) => sum + entry.amount, 0);

  return <>
    <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', margin: '0 0 8px' }}>
      {[data.title, data.coordinator, data.date, data.status].filter(Boolean).join(' · ')}
    </p>
    <Cards totals={data.totals} />
    {allocation && <AllocationSplit totals={data.totals} />}
    <BudgetApproval allocation={allocation} revision={data.revision} history={data.history}
      canDecide={data.mainManager} show={show} />

    {!embedded && <>
      <Panel title="Event LPOs"
        action={data.finance ? <button type="button" className="btn-sm btn-primary"
          disabled={!!linkHint}
          title={linkHint}
          onClick={() => show('linkLpo', 'Link existing LPO', [{ name: 'lpoKey', label: 'LPO', options: data.availableLpos.map(lpo => ({
            value: lpo.key, label: [lpo.number, lpo.supplier, format(lpo.amount)].join(' · '),
          })) }])}>Link existing LPO</button> : undefined}>
        <EventTable label="Event LPOs" columns={['LPO', 'Supplier', 'Amount', 'Status', 'Payment status']}>
          {!data.lpos.length && <EmptyRow colSpan={5} msg="No linked LPOs." />}
          {data.lpos.map((lpo, index) => <tr key={lpo.key} style={{ borderBottom: '1px solid var(--border)', background: index % 2 ? 'rgba(0,0,0,0.015)' : 'transparent' }}>
            <td style={{ ...tdStyle, fontWeight: 600 }}>{lpo.number}</td><td style={tdStyle}>{lpo.supplier}</td><td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600 }}>{format(lpo.amount)}</td>
            <td style={tdStyle}>{lpo.status}</td><td style={tdStyle}>{lpo.paymentStatus}</td>
          </tr>)}
        </EventTable>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>
            {data.finance
              ? (data.availableLpos.length ? `${data.availableLpos.length} available LPO(s) ready to link.` : 'No available LPOs. Create one in Finance → LPO Documents first.')
              : 'Finance users can link LPOs here.'}
          </span>
          <strong style={{ fontSize: 11 }}>Total committed: {format(data.lpos.reduce((sum, lpo) => sum + (lpo.committed || lpo.amount || 0), 0))}</strong>
        </div>
      </Panel>
    </>}

    {(!embedded || data.coordinatorAccess || data.eventAdvances.length > 0) &&
      <Panel title="Cash Advance & Bills"
        action={<div style={{ display: 'flex', gap: 6 }}>
          {data.finance && <button type="button" className="btn-sm btn-primary"
            disabled={!canAllocate}
            title={!canAllocate ? (!data.approved ? 'Approve the event first (Events → Approvals)' : data.status === 'Cancelled' ? 'Cancelled events cannot be allocated' : 'Finance Manager access required') : undefined}
            onClick={() => show('allocate', 'Save allocation', [
              { name: 'budgetId', label: 'Finance budget', initial: allocation?.budgetId, options: data.budgets.filter(item => item.active)
                .map(item => ({ value: item.id, label: item.label + ' · ' + format(item.unallocated) + ' unallocated' })) },
              amountField('Total event budget (AED)', allocation ? String(allocation.amount / 100) : undefined),
              bucketField('lpoAmount', 'LPO allocation (AED)', allocation ? String(allocation.lpoAllocation / 100) : '0'),
              bucketField('advanceAmount', 'Cash advance allocation (AED)', allocation ? String(allocation.advanceAllocation / 100) : '0'),
              { name: 'remarks', label: 'Remarks for the Main Manager' },
            ])}>{allocation ? 'Edit allocation' : 'Allocate budget'}</button>}
          <button type="button" className="btn-sm btn-primary"
            disabled={!canRequest || headroom(data.totals.advance) <= 0}
            title={requestHint}
            onClick={() => show('request', 'Request advance', [amountField(), { name: 'purpose', label: 'Purpose' }])}>Request advance</button>
        </div>}>
        {downloadError && <p role="alert">{downloadError}</p>}
        {data.finance && data.eventAdvances.some(advance => advance.status === 'Approved') && !ledgers('Advance').length &&
          <p>Set up an active AED staff advance asset ledger in Accounting before issuing cash.</p>}
        <EventTable label="Cash advances"
          columns={['Reference', 'Purpose', 'Requester', 'Advance', 'Approved bills', 'Returned', 'Outstanding', 'Status', 'Actions']}>
          {!data.eventAdvances.length && <EmptyRow colSpan={9} msg="No cash advances to display." />}
          {data.eventAdvances.map((advance, index) => {
            const values = { advanceId: advance.id };
            const canProcess = data.finance && !advance.mine;
            const canVerify = data.financeManager && !advance.mine;
            const canDecide = data.mainManager && !advance.mine;
            const open = advance.status === 'Issued';
            const hasPending = advance.receipts.some(bill => bill.status === 'Submitted');
            return <tr key={advance.id} style={{ borderBottom: '1px solid var(--border)', background: index % 2 ? 'rgba(0,0,0,0.015)' : 'transparent' }}>
              <td style={{ ...tdStyle, fontWeight: 600 }}>{advance.facRef || advance.id}</td>
              <td style={{ ...tdStyle, fontWeight: 600 }}>{advance.purpose}</td>
              <td style={tdStyle}>{advance.requester}</td>
              <td style={{ ...tdStyle, textAlign: 'right' }}>{format(advance.amount / 100)}</td>
              <td style={{ ...tdStyle, textAlign: 'right' }}>{format(advance.approved / 100)}</td>
              <td style={{ ...tdStyle, textAlign: 'right' }}>{format(advance.returned / 100)}</td>
              <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600 }}>{format(advance.outstanding / 100)}</td>
              <td style={tdStyle}><EvBadge s={advance.status} />
                {advance.status === 'Rejected' && advance.reason && <div style={{ fontSize: 10, color: 'var(--muted)' }}>
                  Reason: {advance.reason}{advance.decisionBy ? ` — ${advance.decisionBy}` : ''}
                </div>}
              </td>
              <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                {canVerify && advance.status === 'Requested' && <>
                  {button('Verify', () => show('verify', 'Verify advance', [], values))}
                  {button('Reject', () => show('rejectAdvance', 'Reject advance', [reasonField], values))}
                </>}
                {canDecide && advance.status === 'Verified' && <>
                  {button('Approve', () => show('approve', 'Approve advance', [], values))}
                  {button('Reject', () => show('rejectAdvance', 'Reject advance', [reasonField], values))}
                </>}
                {canDecide && advance.status === 'Approved' &&
                  button('Cancel', () => show('rejectAdvance', 'Cancel unissued advance', [reasonField], values))}
                {canProcess && advance.status === 'Approved' && data.status !== 'Cancelled' && ledgers('Advance').length > 0 &&
                  button('Issue cash', () => show('issue', 'Issue cash', [
                    { name: 'cashAccount', label: 'Cash or bank ledger', options: ledgers('Cash') },
                    { name: 'advanceAccount', label: 'Staff advance ledger', options: ledgers('Advance') },
                  ], values))}
                {/* Receipts are filed by whoever holds them: Finance, or the
                    officer who ran the event. Verification is always somebody
                    else, so an invoice cannot clear itself. */}
                {open && (canProcess || canRequest) && advance.outstanding > 0 &&
                  button('Upload bill', () => show('submitBill', 'Upload bill', [
                    { name: 'invoiceNo', label: 'Supplier invoice number' },
                    amountField(), { name: 'description', label: 'Description' }, { name: 'attachment', label: 'Receipt', type: 'file' },
                  ], values))}
                {open && canProcess && !hasPending && (advance.outstanding > 0
                  ? button('Record return', () => show('returnCash', 'Record cash return', [
                    amountField('Cash returned (AED)', String(advance.outstanding / 100)),
                  ], values))
                  : button('Close settlement', () => show('settle', 'Close settlement', [], values)))}
              </td>
            </tr>;
          })}
        </EventTable>
        {data.eventAdvances.map(advance => advance.receipts.length > 0 && <div key={advance.id} style={{ marginTop: 14 }}>
          <EventTable label={'Bills for ' + advance.purpose} columns={['Reference', 'Bill', 'Amount', 'Status', 'Receipt', 'Review']}>
            {advance.receipts.map((bill, index) => {
              const values = { advanceId: advance.id };
              const canProcess = data.finance && !advance.mine;
              const open = advance.status === 'Issued';
              return <tr key={bill.id} style={{ borderBottom: '1px solid var(--border)', background: index % 2 ? 'rgba(0,0,0,0.015)' : 'transparent' }}>
                <td style={{ ...tdStyle, fontWeight: 600 }}>{bill.facRef || bill.id}</td>
                <td style={tdStyle}>{bill.description}</td><td style={{ ...tdStyle, textAlign: 'right' }}>{format(bill.amount / 100)}</td>
                <td style={tdStyle}>{bill.status}{bill.status === 'Rejected' && bill.reason
                  ? <div style={{ fontSize: 10, color: 'var(--muted)' }}>Reason: {bill.reason}</div> : null}</td>
                <td style={tdStyle}>{button(bill.fileName, () => void download(bill))}</td>
                <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{canProcess && open && bill.status === 'Submitted' && <>
                  {button('Verify bill', () => show('verifyBill', 'Approve bill', [
                    { name: 'expenseAccount', label: 'Expense ledger', options: ledgers('Expense') },
                  ], { ...values, billId: bill.id }))}
                  {button('Reject bill', () => show('rejectBill', 'Reject bill', [reasonField], { ...values, billId: bill.id }))}
                </>}</td>
              </tr>;
            })}
          </EventTable>
        </div>)}
      </Panel>
    }

    {data.settlement && <Panel title="Financial settlement"
      action={<div style={{ display: 'flex', gap: 6 }}>
        {/* Running the event and settling its money are two different answers. */}
        {data.coordinatorAccess && !data.settlement.closed && data.operationalStatus !== 'Completed' &&
          <button type="button" className="btn-sm" onClick={() => show('completeOperations', 'Mark operations complete')}>Operations complete</button>}
        {data.financeManager ? <button type="button" className="btn-sm btn-primary"
          disabled={data.settlement.closed || data.settlement.blockers.length > 0 || data.operationalStatus !== 'Completed'}
          title={data.settlement.closed ? 'This event is already financially closed.'
            : data.operationalStatus !== 'Completed' ? 'Mark the event operationally complete first.'
              : data.settlement.blockers.join('; ') || undefined}
          onClick={() => show('closeEvent', 'Close event financially')}>Close financially</button> : undefined}
      </div>}>
      <EventTable label="Settlement verification"
        columns={['Actual LPO expense', 'Actual cash expense', 'Total actual expense', 'Cash to return',
          'Open advances', 'Bills to verify', 'Unpaid LPOs', 'Status']}>
        <tr>
          <td style={{ ...tdStyle, textAlign: 'right' }}>{format(data.settlement.actualLpo)}</td>
          <td style={{ ...tdStyle, textAlign: 'right' }}>{format(data.settlement.actualCash)}</td>
          <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 700 }}>{format(data.settlement.totalActual)}</td>
          <td style={{ ...tdStyle, textAlign: 'right' }}>{format(data.settlement.outstandingCash)}</td>
          <td style={tdStyle}>{data.settlement.openAdvances}</td>
          <td style={tdStyle}>{data.settlement.pendingBills}</td>
          <td style={tdStyle}>{data.settlement.unpaidLpos}</td>
          <td style={tdStyle}><EvBadge s={data.settlement.closed ? 'Closed' : 'Open'} /></td>
        </tr>
      </EventTable>
      <p style={{ fontSize: 11, color: 'var(--muted)', margin: '10px 0 0' }}>
        {data.settlement.closed
          ? `Closed by ${data.settlement.closedBy} on ${String(data.settlement.closedDate).slice(0, 10)}. Further event finance is blocked.`
          : data.settlement.blockers.length
            ? 'Outstanding: ' + data.settlement.blockers.join('; ') + '.'
            : 'All settlement requirements are resolved; Finance can close the event.'}
      </p>
    </Panel>}


    {addEntryOpen && <Modal title="Add entry" onClose={() => setAddEntryOpen(false)} width={440}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <p style={{ fontSize: 11, color: 'var(--muted)', margin: 0 }}>Choose the entry type. LPOs are created in Finance → LPO Documents first; cash advances need a budget allocation and the event coordinator.</p>
        <button type="button" className="btn-primary"
          disabled={!data.finance || !!linkHint}
          title={!data.finance ? 'Finance access required' : linkHint}
          onClick={() => { setAddEntryOpen(false); show('linkLpo', 'Link existing LPO', [{ name: 'lpoKey', label: 'LPO', options: data.availableLpos.map(lpo => ({ value: lpo.key, label: [lpo.number, lpo.supplier, format(lpo.amount)].join(' · ') })) }]); }}>
          Link existing LPO
        </button>
        <button type="button" className="btn-outline"
          disabled={!canRequest || headroom(data.totals.advance) <= 0}
          title={requestHint}
          onClick={() => { setAddEntryOpen(false); show('request', 'Request advance', [amountField(), { name: 'purpose', label: 'Purpose' }]); }}>
          Request cash advance
        </button>
        <div className="form-actions">
          <button type="button" className="btn-cancel" onClick={() => setAddEntryOpen(false)}>Cancel</button>
        </div>
      </div>
    </Modal>}

    {command && <ActionForm command={command} eventId={eventId} onClose={() => setCommand(undefined)} onSaved={() => {
      setCommand(undefined);
      refresh();
    }} />}
  </>;
}

export default function EventFinance() {
  const [selected, setSelected] = useState<EventRow>();
  const [search, setSearch] = useState('');
  const { data, error, refresh } = useEventFinance<{ events: EventRow[] }>(endpoint);
  const rows = data?.events.filter(event => [event.title, event.coordinator, event.status]
    .some(value => String(value || '').toLowerCase().includes(search.trim().toLowerCase()))) || [];

  if (selected) return <>
    {button('Back to all events', () => { setSelected(undefined); refresh(); })}
    <h2>{selected.title}</h2>
    <EventFinanceDetail key={selected.id} eventId={selected.id} />
  </>;

  return <Panel title="Event Finance" action={<input className="form-input" placeholder="Find an event" aria-label="Find an event"
    value={search} onChange={event => setSearch(event.target.value)} />}>
    {error && <p role="alert">{error}</p>}
    <EventTable label="All events" columns={['Event', 'Coordinator', 'Date', 'Total Budget', 'Actual Spent', 'LPO Committed', 'Available Balance', 'Status', 'Details']}>
      {!rows.length && <EmptyRow colSpan={9} msg={data ? 'No events found.' : error ? 'Events unavailable.' : 'Loading events…'} />}
      {rows.map(event => <tr key={event.id}>
        <td style={tdStyle}>{event.title}</td><td style={tdStyle}>{event.coordinator || '—'}</td><td style={tdStyle}>{event.date || '—'}</td>
        <td style={tdStyle}>{format(event.totals.budget)}</td><td style={tdStyle}>{format(event.totals.actual)}</td>
        <td style={tdStyle}>{format(event.totals.committed)}</td><td style={tdStyle}>{format(event.totals.available)}</td>
        <td style={tdStyle}><EvBadge s={event.status} /></td><td style={tdStyle}>{button('View details', () => setSelected(event))}</td>
      </tr>)}
    </EventTable>
  </Panel>;
}

