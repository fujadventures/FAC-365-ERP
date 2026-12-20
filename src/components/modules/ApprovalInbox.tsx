'use client';

import { useEffect, useMemo, useState } from 'react';
import ModuleHeader from '@/components/ui/ModuleHeader';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { DataTable } from '@/components/ui/DataTable';
import { apiJson } from '@/lib/api-client';
import { navigateTo } from '@/lib/erp-routes';
import ActionCentre from '@/components/ui/ActionCentre';
import type { InboxItem } from '@/app/api/approvals/inbox/route';

const amount = (value: number | null) => value === null ? '—'
  : new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED' }).format(value);

/**
 * Everything waiting on this account, in one list.
 *
 * The server builds it from the same predicates each module uses to accept a
 * decision, so a row here is always a decision the person may actually take.
 * Deciding still happens in the owning module - this screen does not have a
 * second approve button that could disagree with it.
 */
export default function ApprovalInbox() {
  const [rows, setRows] = useState<InboxItem[]>([]);
  const [error, setError] = useState('');
  const [module, setModule] = useState('');
  const [search, setSearch] = useState('');

  useEffect(() => {
    apiJson<{ items: InboxItem[] }>('/api/approvals/inbox')
      .then(result => setRows(result?.items || []))
      .catch(() => setError('The approval inbox could not be loaded.'));
  }, []);

  const modules = useMemo(() => [...new Set(rows.map(row => row.module))].sort(), [rows]);
  const visible = useMemo(() => rows
    .filter(row => !module || row.module === module)
    .filter(row => !search || [row.title, row.kind, row.submittedBy, row.status].some(value => String(value).toLowerCase().includes(search.toLowerCase()))),
  [rows, module, search]);
  const selfPrepared = rows.filter(row => row.preparedByMe).length;

  return <div className="module-content">
    <ModuleHeader moduleId="approvals-inbox" />
    <div className="card" style={{ marginBottom: 12 }}>
      <PageActionBar title="My Approvals" count={visible.length}>
        <ActionSearch value={search} onChange={setSearch} placeholder="Search title, person or type…" />
        <select className="form-select" style={{ maxWidth: 190 }} value={module} onChange={event => setModule(event.target.value)}>
          <option value="">All modules</option>
          {modules.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </PageActionBar>
      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 6 }}>
        {rows.length === 0 ? 'Nothing is waiting on your decision.'
          : `${rows.length} item(s) waiting. ` + (selfPrepared ? `${selfPrepared} of them you prepared yourself - the module will ask somebody else to decide those.` : '')}
      </div>
      {!!error && <div className="badge badge-red" style={{ display: 'block', padding: 6, marginTop: 8 }}>{error}</div>}
    </div>

    <div className="card" style={{ marginBottom: 12, padding: 14 }}>
      <ActionCentre only="notifications" />
    </div>

    <DataTable
      title="Waiting on me"
      rows={visible}
      columns={[
        { key: 'module', label: 'Module' },
        { key: 'kind', label: 'Type' },
        { key: 'title', label: 'Subject' },
        { key: 'amount', label: 'Amount', numeric: true, align: 'right', render: value => amount(value as number | null) },
        {
          key: 'status', label: 'Next step',
          render: (value: unknown, row: InboxItem) => <>{String(value || '')}{row.onBehalfOf
            ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Covering for {row.onBehalfOf}</div> : null}</>,
        },
        { key: 'submittedBy', label: 'Raised by' },
        {
          key: 'submittedAt', label: 'Date',
          render: value => String(value || '').slice(0, 10) || '—',
        },
        {
          key: 'open', label: '',
          render: (_: unknown, row: InboxItem) => <button className="btn-sm btn-outline"
            onClick={() => navigateTo(row.href)}>Decide in {row.module}</button>,
        },
      ]}
      emptyMessage="No approvals are waiting on this account."
      defaultDense
      exportSection="Administration"
    />
  </div>;
}
