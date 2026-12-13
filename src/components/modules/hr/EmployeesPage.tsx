'use client';

import { useMemo, useState, type ReactNode } from 'react';
import './hr-prototype.css';
import './hr-employees.css';
import EmployeeFolders from './EmployeeFolders';
import HRRegister from './HRRegister';
import type { Employee, EmployeeDocument } from '@/types';

/*
 * HR → Employee Management, following
 * design-mockups/prototype-v2/04-HR--employees-new.html:
 *   header + 5 KPI cards + Profiles / Register / Org chart / Emiratisation.
 * Real ERP data; the existing EmployeeFolders cards and HR register are reused.
 */

type Tab = 'profiles' | 'register' | 'org' | 'emiratisation';

const TABS: { id: Tab; label: string }[] = [
  { id: 'profiles', label: 'Profiles' },
  { id: 'register', label: 'Register' },
  { id: 'org', label: 'Org chart' },
  { id: 'emiratisation', label: 'Emiratisation' },
];

const initials = (name: string) => name.split(' ').map(w => w[0]).slice(0, 2).join('');
const AVATAR = ['#004D72', '#A75623', '#4A4A33', '#5E5555', '#00618f', '#7a3c14'];
const avatarColor = (name: string) => {
  let s = 0;
  for (let i = 0; i < name.length; i++) s += name.charCodeAt(i);
  return AVATAR[s % AVATAR.length];
};
const daysUntil = (date?: string): number | null => {
  if (!date) return null;
  const t = Date.parse(date);
  if (!Number.isFinite(t)) return null;
  return Math.ceil((t - Date.now()) / 86_400_000);
};
const isUae = (e: Employee) => /^(uae|united arab emirates)$/i.test((e.nationality || '').trim());

const I = (p: ReactNode, size = 16) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p}</svg>
);
const ICONS = {
  users: <><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 9M22 21a6 6 0 0 0-4-5.6" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 2.5 2.5L16 9" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  alert: <><path d="M10.3 4 2.7 17.5A2 2 0 0 0 4.4 20.5h15.2a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0z" /><path d="M12 9.5v4M12 17h.01" /></>,
  flag: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
};

export default function EmployeesPage({
  employees,
  departments,
  documents,
  canEdit,
  initialDepartment = '',
  onAdd,
  onEdit,
  onDocuments,
  onPrint,
}: {
  employees: Employee[];
  departments: string[];
  documents: EmployeeDocument[];
  canEdit: boolean;
  initialDepartment?: string;
  onAdd: () => void;
  onEdit: (employee: Employee) => void;
  onDocuments: (employee: Employee) => void;
  onPrint: () => void;
}) {
  const [tab, setTab] = useState<Tab>('profiles');

  const kpi = useMemo(() => {
    const active = employees.filter(e => e.status === 'Active').length;
    const probation = employees.filter(e => {
      const n = daysUntil(e.probationEnd);
      return n !== null && n >= 0 && n <= 60;
    }).length;
    const papers = documents.filter(d => {
      const n = daysUntil(d.expiryDate);
      return n !== null && n >= 0 && n <= 30;
    }).length;
    const uae = employees.filter(isUae).length;
    const uaePct = employees.length ? (uae / employees.length) * 100 : 0;
    return { active, probation, papers, uae, uaePct: uaePct.toFixed(1) };
  }, [employees, documents]);

  const byDept = useMemo(() => {
    const map = new Map<string, Employee[]>();
    for (const e of employees) {
      const dept = e.dept || 'Unassigned';
      if (!map.has(dept)) map.set(dept, []);
      map.get(dept)!.push(e);
    }
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [employees]);

  const registerColumns = [
    { key: 'name', label: 'Employee' },
    { key: 'id', label: 'ID' },
    { key: 'dept', label: 'Department' },
    { key: 'role', label: 'Role' },
    {
      key: 'status', label: 'Status',
      render: (_: unknown, e: Employee) => (
        <span className={`badge ${e.status === 'Active' ? 'badge-green' : 'badge-gray'}`}>{e.status}</span>
      ),
    },
    { key: 'email', label: 'Email' },
    { key: 'phone', label: 'Phone' },
    { key: 'join', label: 'Joined' },
  ];

  const kpis = [
    { label: 'Employees', value: employees.length, sub: '', icon: ICONS.users, tone: '' },
    { label: 'Active', value: kpi.active, sub: '', icon: ICONS.check, tone: '' },
    { label: 'On Probation', value: kpi.probation, sub: 'review due', icon: ICONS.clock, tone: 'at' },
    { label: 'Papers Expiring', value: kpi.papers, sub: 'within 30 days', icon: ICONS.alert, tone: 'cr' },
    { label: 'UAE Nationals', value: `${kpi.uaePct}%`, sub: 'Nafis target 6%', icon: ICONS.flag, tone: 'at' },
  ];

  return (
    <div className="hrp">
      <div className="crumb2"><b>Human Resources</b> <span aria-hidden="true">›</span> Employees &amp; Org chart</div>

      <div className="head">
        <div className="ht">
          <span className="hic">{I(ICONS.users, 26)}</span>
          <div>
            <h1>Employee Management</h1>
            <p>Employee profile folders, the full register and the org chart</p>
          </div>
        </div>
        <div className="hf">
          <button type="button" className="hb hb-s" onClick={onPrint}>Print directory</button>
          {canEdit && <button type="button" className="hb hb-p" onClick={onAdd}>+ Add Employee</button>}
        </div>
      </div>

      <section className="hr-kpis" aria-label="Workforce indicators">
        {kpis.map(k => (
          <article className="pn k6" key={k.label}>
            <div className="k6t">
              <span className={`li ${k.tone}`}>{I(k.icon)}</span>
              <i className={`k6d ${k.tone}`} />
            </div>
            <div className="k6l">{k.label}</div>
            <div className="k6v">{k.value}</div>
            <div className="yoy">{k.sub}</div>
          </article>
        ))}
      </section>

      <div className="tabs2 rtabs" role="tablist" aria-label="Employee views">
        {TABS.map(t => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
            className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>

      {tab === 'profiles' && (
        <article className="pn hr-folders-panel">
          <div className="ph">
            <span className="pic">{I(ICONS.folder, 18)}</span>
            <div>
              <h3>Employee folders</h3>
              <p>{employees.length} employees</p>
            </div>
          </div>
          <EmployeeFolders
            initialDepartment={initialDepartment}
            employees={employees}
            departments={departments}
            documentCount={id => documents.filter(d => d.empId === id).length}
            canEdit={canEdit}
            onEdit={onEdit}
            onDocuments={onDocuments}
          />
        </article>
      )}

      {tab === 'register' && (
        <HRRegister<Employee>
          title="Employees"
          ariaLabel="Employee register"
          exportName="Employees"
          exportSection="HR"
          ownDownloads
          defaultDense
          rows={employees}
          rowKey="id"
          columns={registerColumns}
        />
      )}

      {tab === 'org' && (
        <article className="pn" style={{ padding: 16 }}>
          <div className="ph">
            <div>
              <h3>Organisation chart</h3>
              <p>{byDept.length} departments · {employees.length} employees</p>
            </div>
          </div>
          <div className="hr-org">
            {byDept.map(([dept, list]) => (
              <div className="hr-org-dept" key={dept}>
                <h3>{dept}</h3>
                <small>{list.length} employee{list.length === 1 ? '' : 's'}</small>
                <ul className="hr-org-list">
                  {list.slice(0, 5).map(e => (
                    <li key={e.id}>
                      <span className="hr-org-dot" style={{ background: avatarColor(e.name) }}>{initials(e.name)}</span>
                      <span>{e.name}</span>
                    </li>
                  ))}
                  {list.length > 5 && <li><small>+{list.length - 5} more</small></li>}
                </ul>
              </div>
            ))}
          </div>
        </article>
      )}

      {tab === 'emiratisation' && (
        <div className="hr-emir">
          <article className="pn">
            <div className="ph">
              <div>
                <h3>Emiratisation</h3>
                <p>UAE nationals in the workforce</p>
              </div>
            </div>
            <div className="hr-emir-big">{kpi.uaePct}%</div>
            <div className="hr-emir-bar"><i style={{ width: `${Math.min(100, Number(kpi.uaePct))}%` }} /></div>
            <p style={{ fontSize: 13, color: 'var(--mute)' }}>
              {kpi.uae} of {employees.length} employees · Nafis target 6%
            </p>
          </article>
          <article className="pn">
            <div className="ph">
              <div>
                <h3>By department</h3>
                <p>UAE nationals / total</p>
              </div>
            </div>
            {byDept.map(([dept, list]) => {
              const uae = list.filter(isUae).length;
              return (
                <div className="hr-emir-row" key={dept}>
                  <span>{dept}</span><b>{uae} / {list.length}</b>
                </div>
              );
            })}
          </article>
        </div>
      )}
    </div>
  );
}
