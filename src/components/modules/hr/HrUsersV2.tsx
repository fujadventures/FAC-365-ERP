'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { Employee } from '@/types';
import { addDaysISO, todayISO } from '@/lib/attendance';
import { Bars, dayText, Panel } from '../projects/shared';
import TabTable from './TabTable';

export interface HrAccount { username: string; name: string; role: string; dept: string; email: string; status: string; lastLogin: string | null; managerUsername?: string }
type Row = HrAccount & { person?: Employee };

const TONE: Record<string, Tone> = { Active: 'ok', Inactive: 'nu' };
const same = (a?: string, b?: string) => !!a && String(a).trim().toLowerCase() === String(b || '').trim().toLowerCase();

/** Who can sign in, and the departments people work in. Accounts are changed in the Admin Panel only. */
export default function HrUsersV2({ accounts, error, canManage, employees, departments = [], onRetry, onManage, onOpenEmployee }: {
  /** null while they are being read. */
  accounts: HrAccount[] | null; error?: string; canManage: boolean; employees: Employee[]; departments?: { name: string; manager: string; enabled: boolean }[];
  onRetry: () => void; onManage: () => void; onOpenEmployee: (id: string) => void;
}) {
  const rows = useMemo<Row[]>(() => (canManage && accounts ? accounts : []).map(a => ({ ...a, status: a.status || 'Active', person: employees.find(e => same(e.email, a.email) || same(e.id, a.username)) })), [accounts, canManage, employees]);
  const known = canManage && !!accounts && !error;
  const staff = employees.filter(e => e.status === 'Active');
  const linked = new Set(rows.map(r => r.person?.id).filter(Boolean));
  const without = staff.filter(e => !linked.has(e.id));
  const nameOf = (username?: string) => (username ? rows.find(r => same(r.username, username))?.name || username : '—');
  const month = addDaysISO(todayISO(), -30);
  const count = (n: number) => (known ? String(n) : '—');

  const depts = useMemo(() => {
    const names = [...new Set([...departments.filter(d => d.enabled !== false).map(d => d.name), ...employees.map(e => e.dept)].filter(Boolean))].sort();
    return names.map(name => ({
      id: name, name, dept: '', manager: departments.find(d => d.name === name)?.manager || '—',
      people: employees.filter(e => e.dept === name && e.status === 'Active').length, users: rows.filter(r => r.dept === name && r.status === 'Active').length,
    }));
  }, [departments, employees, rows]);

  const config: PageConfig<Row> = {
    title: 'Users & Departments',
    purpose: 'Who can sign in to the ERP, and the departments',
    crumb: 'Users & Departments',
    home: { label: 'HR', href: '/hr' },
    icon: 'users',
    note: canManage ? undefined : 'Managed by system administration. Only a Super Admin can see who can sign in; the departments are open to HR.',
    detailTitle: r => r.name,
    listTitle: 'Users & Departments',
    listSub: canManage ? 'Click a row to open it' : 'People by department',
    emptyText: canManage ? 'No accounts' : 'Managed by system administration',
    columns: [
      { key: 'name', label: 'User', kind: 'person' },
      { key: 'username', label: 'Username' },
      { key: 'role', label: 'Role' },
      { key: 'dept', label: 'Department' },
      { key: 'email', label: 'Email' },
      { key: 'manager', label: 'Manager', value: r => nameOf(r.managerUsername) },
      { key: 'record', label: 'Employee Record', value: r => r.person?.id || 'Not linked' },
      { key: 'lastLogin', label: 'Last Sign-in', value: r => (r.lastLogin ? dayText(r.lastLogin) : 'Not recorded') },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    filters: [
      { key: 'role', label: 'Role', value: r => r.role || '' },
      { key: 'dept', label: 'Department', value: r => r.dept || '' },
      { key: 'record', label: 'Employee record', value: r => (r.person ? 'Linked' : 'Not linked') },
    ],
    statusTone: TONE,
    kpis: () => [
      { label: 'Users', value: count(rows.length), note: 'Accounts in the directory', tone: 'in', icon: 'users' },
      { label: 'Active', value: count(rows.filter(r => r.status === 'Active').length), note: 'Can sign in', tone: 'ok', icon: 'check', tab: canManage ? 'Active' : undefined },
      { label: 'Inactive', value: count(rows.filter(r => r.status !== 'Active').length), note: 'Cannot sign in', tone: 'nu', icon: 'lock', tab: canManage ? 'Inactive' : undefined },
      { label: 'Signed in', value: rows.some(r => r.lastLogin) ? count(rows.filter(r => String(r.lastLogin || '').slice(0, 10) >= month).length) : '—', note: rows.some(r => r.lastLogin) ? 'Last 30 days' : 'Not recorded yet', tone: 'in', icon: 'clock' },
      { label: 'Staff without an account', value: count(without.length), note: 'Matched by email', tone: 'at', icon: 'alert' },
      { label: 'Departments', value: String(depts.length), note: `${staff.length} active employees`, tone: 'ok', icon: 'org', tab: 'Departments' },
    ],
    noAllTab: !canManage,
    firstTab: canManage ? undefined : 'Departments',
    tabs: [
      ...(canManage ? [{ label: 'Active', match: (r: Row) => r.status === 'Active' }, { label: 'Inactive', match: (r: Row) => r.status !== 'Active' }] : []),
      {
        label: 'Departments', render: () => (
          <TabTable title="Departments" who="Department" sub="Active people in each department" file="departments" rows={depts} empty="No department is recorded."
            columns={[
              { label: 'Manager', value: d => d.manager },
              { label: 'Employees', num: true, value: d => d.people },
              ...(known ? [{ label: 'Users', num: true, value: (d: { users: number }) => d.users }] : []),
            ]} />
        ),
      },
    ],
    panels: () => [
      ...(canManage ? [
        <Panel key="roles" title="Users by role" sub="Active accounts" icon="shield" empty={!rows.length && 'No accounts to show.'}>
          <Bars items={[...new Set(rows.map(r => r.role))].map(role => ({ role, n: rows.filter(r => r.role === role && r.status === 'Active').length })).sort((a, b) => b.n - a.n).map(x => ({ label: x.role, share: x.n / (rows.length || 1), text: String(x.n), tone: 'in' as Tone }))} />
        </Panel>,
        <Panel key="without" title="Staff without an account" sub="No account uses the email of these employees" icon="alert" empty={(!known && 'The accounts could not be read yet.') || (!without.length && 'Every active employee has an account.')}>
          <ul className="ls">{without.slice(0, 6).map(e => <li key={e.id}><span>{e.name}</span><span className="muted">{e.dept || '—'}</span></li>)}{without.length > 6 ? <li>and {without.length - 6} more</li> : null}</ul>
        </Panel>,
      ] : []),
    ],
    actions: [{ label: 'Open employee', tone: 'secondary', show: r => !!r.person, run: r => onOpenEmployee(r.person!.id) }],
    extraButtons: canManage ? [{ label: 'Manage accounts', icon: 'settings', run: onManage }] : [],
    onRefresh: onRetry,
    idOf: r => r.username,
    statusOf: r => r.status,
    searchText: r => [r.name, r.username, r.role, r.dept, r.email].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Users & Departments"><PageV2 config={config} rows={rows} loading={canManage && !accounts && !error} error={error || undefined} /></ProtoV2>;
}
