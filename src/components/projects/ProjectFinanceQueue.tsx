'use client';

import { useEffect, useState } from 'react';
import { DataTable } from '@/components/ui/DataTable';
import { apiJson } from '@/lib/api-client';
import { ProjectFinanceGate } from './ProjectFinanceGate';

const url = '/api/projects/finance';
const amount = (value: number) => new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED' }).format(value || 0);

interface ProjectRow {
  id: string;
  name: string;
  dept: string;
  status: string;
  workflowStage?: string;
  budget: number;
  allocation: { status: string; amount: number; settlementStatus: string } | null;
  awaitingFinance?: boolean;
  blockers?: string[];
}

/**
 * The project budget queue inside Finance.
 *
 * Finance already prepares project budgets from inside the project; this is the
 * same engine seen from the Finance side, so a department is not chased around
 * the app and Finance is not told about money by a chat message. Opening a row
 * reuses the existing budget panel - there is no second project finance model.
 */
export function ProjectFinanceQueue() {
  const [rows, setRows] = useState<ProjectRow[]>([]);
  const [roles, setRoles] = useState<{ financeStaff: boolean; financeManager: boolean; mainManager: boolean }>({ financeStaff: false, financeManager: false, mainManager: false });
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [onlyWaiting, setOnlyWaiting] = useState(false);

  const load = () => apiJson<{ projects: ProjectRow[]; roles: typeof roles }>(url)
    .then(data => {
      if (!data || !Array.isArray(data.projects)) return;
      setRows(data.projects);
      setRoles(data.roles || roles);
    })
    .catch(() => setError('The project budgets could not be loaded.'));

  useEffect(() => { load(); }, []);

  const waiting = (row: ProjectRow) => !row.allocation || row.allocation.status === 'Proposed' || row.allocation.status === 'Returned';
  const visible = onlyWaiting ? rows.filter(waiting) : rows;

  return <section style={{ padding: 12 }}>
    <div className="card" style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <div className="card-title">Project Budget Requests</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
            Finance reviews the estimate, proposes a ceiling against a Finance budget, and the General Manager releases it before the project may commit money.
          </div>
        </div>
        <label style={{ marginLeft: 'auto', fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" checked={onlyWaiting} onChange={event => setOnlyWaiting(event.target.checked)} />
          Awaiting Finance only
        </label>
      </div>
    </div>

    {!!error && <div className="badge badge-red" style={{ display: 'block', padding: 8, marginBottom: 10 }}>{error}</div>}

    <DataTable title="Projects" rows={visible} columns={[
      { key: 'name', label: 'Project' },
      { key: 'dept', label: 'Department' },
      { key: 'status', label: 'Project Status' },
      { key: 'budget', label: 'Estimated', numeric: true, align: 'right', render: value => amount(Number(value)) },
      {
        key: 'allocation', label: 'Finance Budget',
        render: (_: unknown, row: ProjectRow) => row.allocation
          ? `${amount(row.allocation.amount)} · ${row.allocation.status}${row.allocation.settlementStatus === 'Closed' ? ' · closed' : ''}`
          : 'Not allocated',
      },
      {
        key: 'waiting', label: 'Next Step', render: (_: unknown, row: ProjectRow) => {
          if (!roles.financeStaff && !roles.financeManager && !roles.mainManager) return '—';
          if (!row.allocation) return 'Finance to propose';
          if (row.allocation.status === 'Proposed' || row.allocation.status === 'Returned') return 'General Manager to release';
          if (row.allocation.status === 'Verified') return 'General Manager to release';
          if (row.blockers?.length) return row.blockers[0];
          return 'Committed against the ceiling';
        },
      },
      {
        key: 'open', label: '', render: (_: unknown, row: ProjectRow) =>
          <button className="btn-sm btn-outline" onClick={() => setSelected(selected === row.id ? '' : row.id)}>
            {selected === row.id ? 'Close' : 'Open budget'}
          </button>,
      },
    ]} emptyMessage="No project has reached Finance for a budget yet." defaultDense exportSection="Projects" />

    {selected && <div style={{ marginTop: 14 }}>
      <ProjectFinanceGate key={selected} projectId={selected} />
    </div>}
  </section>;
}
