'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChangeHistory } from '@/components/approvals/ChangeHistory';
import type { CSSProperties } from 'react';
import { apiJson } from '@/lib/api-client';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { filterByQuery } from '@/lib/search-filter';
import type { ModuleId } from '@/types';

type Tab = 'overview' | 'modules' | 'users' | 'settings' | 'audit' | 'changes';

interface ModuleRow {
  id: string; label: string; labelAr: string; icon: string; color: string;
  groupName: string; orderIdx: number; enabled: boolean;
  accessRoles: string[]; accessDepts: string[]; componentKey: string; isCore: boolean;
}
interface RoleRow { id: string; name: string; description: string; permissions: Record<string, string[]>; isSystem: boolean; updatedAt: string }
interface UserRow { id: string; username: string; name: string; role: string; dept: string; email: string; status: string; lastLogin: string | null; avatar: string; mfaEnabled: boolean; managerUsername: string; source: string }
interface AuditRow { id: string; action: string; actor: string; module: string; target: string; details: string; ip: string; date: string }

const PERM_ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export', 'config'];

const inputStyle: CSSProperties = {
  height: 'var(--control-h)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)',
  padding: '0 10px', background: 'var(--input-bg)', color: 'var(--text-main)', fontSize: 14,
  width: '100%', boxSizing: 'border-box',
};
const labelStyle: CSSProperties = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-mid)', marginBottom: 4 };
const thStyle: CSSProperties = { textAlign: 'left', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--text-soft)', padding: '8px 10px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' };
const tdStyle: CSSProperties = { padding: '8px 10px', fontSize: 14, borderBottom: '1px solid var(--border)', color: 'var(--text-main)', verticalAlign: 'middle' };

function Switch({ on, disabled, label, onChange }: { on: boolean; disabled?: boolean; label: string; onChange: () => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      style={{
        width: 42, height: 23, borderRadius: 14, border: 'none', cursor: disabled ? 'not-allowed' : 'pointer',
        background: on ? 'var(--success, #1F6E43)' : 'var(--border)', position: 'relative', opacity: disabled ? 0.55 : 1,
      }}
    >
      <span style={{ position: 'absolute', top: 2.5, left: on ? 21 : 2.5, width: 18, height: 18, borderRadius: 10, background: '#fff', transition: 'left .15s' }} />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */
function OverviewTab() {
  const [data, setData] = useState<{ counts: Record<string, number>; recentAudit: AuditRow[]; modules: { id: string; label: string; enabled: boolean; componentKey: string }[] } | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => {
    apiJson<{ ok: boolean; counts: Record<string, number>; recentAudit: AuditRow[]; modules: { id: string; label: string; enabled: boolean; componentKey: string }[] }>('/api/admin/overview')
      .then(d => setData({ counts: d.counts, recentAudit: d.recentAudit, modules: d.modules }))
      .catch(e => setErr(e.message));
  }, []);
  useEffect(load, [load]);
  if (err) return <div className="card"><div style={{ color: 'var(--red)', fontSize: 14 }}>{err}</div></div>;
  if (!data) return <div className="card"><div style={{ color: 'var(--text-soft)', fontSize: 14 }}>Loading overview…</div></div>;
  const cards = [
    { label: 'Employees', value: data.counts.employees ?? 0 },
    { label: 'Accounts', value: data.counts.accounts ?? 0 },
    { label: 'Permits', value: data.counts.permits ?? 0 },
    { label: 'Requests', value: data.counts.requests ?? 0 },
    { label: 'Pending', value: data.counts.pendingRequests ?? 0 },
    { label: 'Roles', value: data.counts.roles ?? 0 },
    { label: 'Modules', value: data.counts.modules ?? 0 },
    { label: 'Enabled', value: data.counts.enabledModules ?? 0 },
    { label: 'Audit Events', value: data.counts.auditEvents ?? 0 },
  ];
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="stat-grid-4">
        {cards.map(c => (
          <div data-inner-kpi key={c.label} className="stat-tile">
            <div data-metric-value style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-main)' }}>{c.value}</div>
            <div data-metric-label style={{ fontSize: 12, color: 'var(--text-mid)' }}>{c.label}</div>
          </div>
        ))}
      </div>
      <div className="card">
        <div className="card-title">Module Status</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {data.modules.map(m => (
            <span key={m.id} className={'badge ' + (m.enabled ? 'badge-green' : 'badge-gray')} title={m.componentKey || 'no component'}>
              {m.label}
            </span>
          ))}
        </div>
      </div>
      <div className="card">
        <div className="card-title">Recent Admin Activity</div>
        {data.recentAudit.length === 0 ? (
          <div style={{ color: 'var(--text-soft)', fontSize: 14 }}>No admin activity recorded yet.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
              <thead>
                <tr><th style={thStyle}>Action</th><th style={thStyle}>Actor</th><th style={thStyle}>Module</th><th style={thStyle}>Target</th><th style={thStyle}>When</th></tr>
              </thead>
              <tbody>
                {data.recentAudit.map(a => (
                  <tr key={a.id}>
                    <td style={tdStyle}><span className="badge badge-blue">{a.action}</span></td>
                    <td style={tdStyle}>{a.actor}</td>
                    <td style={tdStyle}>{a.module}</td>
                    <td style={tdStyle}>{a.target}</td>
                    <td style={tdStyle}>{new Date(a.date).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Module Management                                                   */
/* ------------------------------------------------------------------ */
function ModulesTab() {
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(() => {
    apiJson<{ ok: boolean; modules: ModuleRow[] }>('/api/admin/modules')
      .then(d => setModules(d.modules))
      .catch(e => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  const patch = (id: string, patch: Record<string, unknown>) => {
    setSaving(id); setMsg('');
    apiJson<{ ok: boolean; module: ModuleRow }>('/api/admin/modules', { method: 'PATCH', body: JSON.stringify({ id, ...patch }) })
      .then(d => { setModules(prev => prev.map(m => (m.id === id ? d.module : m))); setMsg('Saved ' + d.module.label); })
      .catch(e => setMsg(e.message))
      .finally(() => setSaving(null));
  };

  const update = (id: string, key: keyof ModuleRow, value: unknown) => {
    setModules(prev => prev.map(m => (m.id === id ? { ...m, [key]: value } as ModuleRow : m)));
  };

  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">Module Registry ({modules.length})</div>
        {msg && <span style={{ fontSize: 12, color: 'var(--text-mid)' }}>{msg}</span>}
      </div>
      {err && <div style={{ color: 'var(--red)', fontSize: 14, marginBottom: 10 }}>{err}</div>}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 780 }}>
          <thead>
            <tr>
              <th style={thStyle}>Module</th>
              <th style={thStyle}>Group</th>
              <th style={thStyle}>Order</th>
              <th style={thStyle}>Component</th>
              <th style={thStyle}>Enabled</th>
              <th style={thStyle}></th>
            </tr>
          </thead>
          <tbody>
            {modules.map(m => (
              <tr key={m.id}>
                <td style={tdStyle}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span dangerouslySetInnerHTML={{ __html: m.icon }} style={{ width: 18, height: 18, color: m.color, display: 'inline-flex', flex: '0 0 auto' }} />
                    <input style={{ ...inputStyle, width: 190 }} value={m.label} onChange={e => update(m.id, 'label', e.target.value)} aria-label={'Label for ' + m.id} />
                  </div>
                  {m.isCore && <span className="badge badge-gold" style={{ marginLeft: 26, marginTop: 4 }}>Core</span>}
                </td>
                <td style={tdStyle}>
                  <select style={{ ...inputStyle, width: 110 }} value={m.groupName} onChange={e => update(m.id, 'groupName', e.target.value)} aria-label={'Group for ' + m.id}>
                    <option value="main">main</option>
                    <option value="system">system</option>
                  </select>
                </td>
                <td style={tdStyle}>
                  <input type="number" style={{ ...inputStyle, width: 70 }} value={m.orderIdx} onChange={e => update(m.id, 'orderIdx', Number(e.target.value) || 0)} aria-label={'Order for ' + m.id} />
                </td>
                <td style={tdStyle}><span className="badge badge-gray">{m.componentKey || '—'}</span></td>
                <td style={tdStyle}>
                  <Switch on={m.enabled} disabled={m.isCore} label={'Toggle ' + m.label} onChange={() => patch(m.id, { enabled: !m.enabled })} />
                </td>
                <td style={tdStyle}>
                  <button className="btn-sm btn-primary" disabled={saving === m.id} onClick={() => patch(m.id, { label: m.label, groupName: m.groupName, orderIdx: m.orderIdx })}>
                    {saving === m.id ? 'Saving…' : 'Save'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
/* ------------------------------------------------------------------ */
/* Users & Roles                                                       */
/* ------------------------------------------------------------------ */
function RoleForm({ initial, modules, onSave, onCancel }: {
  initial: RoleRow | null; modules: ModuleRow[];
  onSave: (r: { name: string; description: string; permissions: Record<string, string[]> }) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [perms, setPerms] = useState<Record<string, string[]>>(initial?.permissions || {});
  const toggle = (mod: string, action: string) => {
    setPerms(prev => {
      const cur = prev[mod] || [];
      const next = cur.includes(action) ? cur.filter(a => a !== action) : [...cur, action];
      const out = { ...prev };
      if (next.length) out[mod] = next; else delete out[mod];
      return out;
    });
  };
  const allMods = ['*', ...modules.map(m => m.id)];
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="card-title">{initial ? 'Edit Role: ' + initial.name : 'New Role'}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
        <div>
          <label style={labelStyle}>Role Name</label>
          <input style={inputStyle} value={name} onChange={e => setName(e.target.value)} />
        </div>
        <div>
          <label style={labelStyle}>Description</label>
          <input style={inputStyle} value={description} onChange={e => setDescription(e.target.value)} />
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 680 }}>
          <thead>
            <tr>
              <th style={thStyle}>Module</th>
              {PERM_ACTIONS.map(a => <th key={a} style={{ ...thStyle, textAlign: 'center' }}>{a}</th>)}
            </tr>
          </thead>
          <tbody>
            {allMods.map(mod => (
              <tr key={mod}>
                <td style={tdStyle}><b>{mod === '*' ? 'All modules' : (modules.find(m => m.id === mod)?.label || mod)}</b></td>
                {PERM_ACTIONS.map(a => {
                  const on = (perms[mod] || []).includes(a);
                  return (
                    <td key={a} style={{ ...tdStyle, textAlign: 'center' }}>
                      <input type="checkbox" checked={on} onChange={() => toggle(mod, a)} aria-label={mod + ' ' + a} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button className="btn-sm btn-primary" onClick={() => onSave({ name, description, permissions: perms })}>Save Role</button>
        <button className="btn-sm btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function UserForm({ initial, roles, onSave, onCancel }: {
  initial: UserRow | null; roles: RoleRow[];
  onSave: (u: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const [username, setUsername] = useState(initial?.username || '');
  const [name, setName] = useState(initial?.name || '');
  const [dept, setDept] = useState(initial?.dept || '');
  const [role, setRole] = useState(initial?.role || 'Employee');
  const [email, setEmail] = useState(initial?.email || '');
  const [status, setStatus] = useState(initial?.status || 'Active');
  const [password, setPassword] = useState('');
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="card-title">{initial ? 'Edit User: ' + initial.username : 'New User'}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
        <div>
          <label style={labelStyle}>Username</label>
          <input style={inputStyle} value={username} onChange={e => setUsername(e.target.value)} disabled={!!initial} />
        </div>
        <div>
          <label style={labelStyle}>Full Name</label>
          <input style={inputStyle} value={name} onChange={e => setName(e.target.value)} />
        </div>
        <div>
          <label style={labelStyle}>Department</label>
          <input style={inputStyle} value={dept} onChange={e => setDept(e.target.value)} />
        </div>
        <div>
          <label style={labelStyle}>Role</label>
          <select style={inputStyle} value={role} onChange={e => setRole(e.target.value)}>
            {roles.map(r => <option key={r.id} value={r.name}>{r.name}</option>)}
          </select>
        </div>
        <div>
          <label style={labelStyle}>Email</label>
          <input style={inputStyle} value={email} onChange={e => setEmail(e.target.value)} />
        </div>
        <div>
          <label style={labelStyle}>Status</label>
          <select style={inputStyle} value={status} onChange={e => setStatus(e.target.value)}>
            <option>Active</option>
            <option>Inactive</option>
          </select>
        </div>
        <div>
          <label style={labelStyle}>{initial ? 'New Password (optional)' : 'Password'}</label>
          <input type="password" style={inputStyle} value={password} onChange={e => setPassword(e.target.value)} />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button className="btn-sm btn-primary" onClick={() => onSave({ username, name, dept, role, email, status, ...(password ? { password } : {}) })}>Save User</button>
        <button className="btn-sm btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function UsersRolesTab() {
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [editingRole, setEditingRole] = useState<RoleRow | null>(null);
  const [showRoleForm, setShowRoleForm] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [showUserForm, setShowUserForm] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback(() => {
    apiJson<{ ok: boolean; roles: RoleRow[] }>('/api/admin/roles').then(d => setRoles(d.roles)).catch(e => setErr(e.message));
    apiJson<{ ok: boolean; users: UserRow[] }>('/api/admin/users').then(d => setUsers(d.users)).catch(e => setErr(e.message));
    apiJson<{ ok: boolean; modules: ModuleRow[] }>('/api/admin/modules').then(d => setModules(d.modules)).catch(e => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  /* One action line for the whole tab: its search drives both lists and the
     download exports the user register. */
  const shownRoles = filterByQuery(roles, query);
  const shownUsers = filterByQuery(users, query);
  useFinanceReport(() => financeReport('Users', shownUsers, [
    ['Name', 'name'], ['Username', 'username'], ['Department', 'dept'], ['Role', 'role'],
    ['Status', 'status'], ['Last Login', 'lastLogin'],
    ['MFA', (u: UserRow) => (u.mfaEnabled ? 'Enabled' : 'Disabled')],
  ]));

  const saveRole = (r: { name: string; description: string; permissions: Record<string, string[]> }) => {
    apiJson<{ ok: boolean; role: RoleRow }>('/api/admin/roles', {
      method: 'POST',
      body: JSON.stringify({ id: editingRole?.id, name: r.name, description: r.description, permissions: r.permissions }),
    })
      .then(() => { setMsg('Role saved'); setShowRoleForm(false); setEditingRole(null); load(); })
      .catch(e => setMsg(e.message));
  };

  const deleteRole = (r: RoleRow) => {
    if (!window.confirm('Delete role "' + r.name + '"?')) return;
    apiJson<{ ok: boolean }>('/api/admin/roles?id=' + encodeURIComponent(r.id), { method: 'DELETE' })
      .then(() => { setMsg('Role deleted'); load(); })
      .catch(e => setMsg(e.message));
  };

  const saveUser = (u: Record<string, unknown>) => {
    apiJson<{ ok: boolean; user: UserRow }>('/api/admin/users', { method: 'POST', body: JSON.stringify(u) })
      .then(() => { setMsg('User saved'); setShowUserForm(false); setEditingUser(null); load(); })
      .catch(e => setMsg(e.message));
  };

  const deleteUser = (u: UserRow) => {
    if (!window.confirm('Delete user "' + u.username + '"?')) return;
    apiJson<{ ok: boolean }>('/api/admin/users?username=' + encodeURIComponent(u.username), { method: 'DELETE' })
      .then(() => { setMsg('User deleted'); load(); })
      .catch(e => setMsg(e.message));
  };

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {err && <div className="card"><div style={{ color: 'var(--red)', fontSize: 14 }}>{err}</div></div>}
      {msg && <div className="card"><div style={{ color: 'var(--text-mid)', fontSize: 14 }}>{msg}</div></div>}
      <PageActionBar>
        <ActionSearch value={query} onChange={setQuery} placeholder="Search users and roles…" />
        <button className="btn-primary btn-sm" onClick={() => { setEditingRole(null); setShowRoleForm(true); }}>New Role</button>
        <button className="btn-primary btn-sm" onClick={() => { setEditingUser(null); setShowUserForm(true); }}>New User</button>
      </PageActionBar>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 1fr) 2fr', gap: 14, alignItems: 'start' }}>
        {/* Roles */}
        <div className="card">
          <div className="card-header">
            <div className="card-title">Roles ({shownRoles.length})</div>
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            {shownRoles.map(r => (
              <div key={r.id} style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '10px 12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <b style={{ fontSize: 14, color: 'var(--text-main)' }}>{r.name}</b>
                    {r.isSystem && <span className="badge badge-gold" style={{ marginLeft: 6 }}>System</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn-xs btn-secondary" onClick={() => { setEditingRole(r); setShowRoleForm(true); }}>Edit</button>
                    {!r.isSystem && <button className="btn-xs btn-danger" onClick={() => deleteRole(r)}>Delete</button>}
                  </div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-soft)', marginTop: 4 }}>
                  {r.description || 'No description'} · {Object.keys(r.permissions).length} module(s) configured
                </div>
              </div>
            ))}
          </div>
          {showRoleForm && (
            <RoleForm initial={editingRole} modules={modules} onSave={saveRole} onCancel={() => { setShowRoleForm(false); setEditingRole(null); }} />
          )}
        </div>

        {/* Users */}
        <div className="card">
          <div className="card-header">
            <div className="card-title">Users ({shownUsers.length})</div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
              <thead>
                <tr>
                  <th style={thStyle}>Name</th>
                  <th style={thStyle}>Username</th>
                  <th style={thStyle}>Dept</th>
                  <th style={thStyle}>Role</th>
                  <th style={thStyle}>Status</th>
                  <th style={thStyle}>MFA</th>
                  <th style={thStyle}></th>
                </tr>
              </thead>
              <tbody>
                {shownUsers.map(u => (
                  <tr key={u.username}>
                    <td style={tdStyle}><b>{u.name}</b></td>
                    <td style={tdStyle}>{u.username}</td>
                    <td style={tdStyle}>{u.dept}</td>
                    <td style={tdStyle}>{u.role}</td>
                    <td style={tdStyle}>
                      <span className={'badge ' + (u.status === 'Active' ? 'badge-green' : 'badge-red')}>{u.status}</span>
                    </td>
                    <td style={tdStyle}>{u.mfaEnabled ? 'Yes' : '—'}</td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn-xs btn-secondary" onClick={() => { setEditingUser(u); setShowUserForm(true); }}>Edit</button>
                        {u.source === 'db' && <button className="btn-xs btn-danger" onClick={() => deleteUser(u)}>Delete</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {showUserForm && (
            <UserForm initial={editingUser} roles={roles} onSave={saveUser} onCancel={() => { setShowUserForm(false); setEditingUser(null); }} />
          )}
        </div>
      </div>
    </div>
  );
}
/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */
const SETTING_FIELDS: Record<string, { label: string; type: 'text' | 'number' | 'select' | 'bool'; options?: string[] }> = {
  orgName: { label: 'Organization Name', type: 'text' },
  appName: { label: 'Application Name', type: 'text' },
  loginHeading: { label: 'Login Heading', type: 'text' },
  currency: { label: 'Currency', type: 'select', options: ['AED', 'USD', 'EUR', 'GBP', 'SAR', 'OMR', 'KWD', 'BHD'] },
  timezone: { label: 'Timezone', type: 'select', options: ['Asia/Dubai', 'Asia/Riyadh', 'Asia/Kuwait', 'Asia/Muscat', 'Asia/Manama', 'Asia/Qatar', 'UTC'] },
  language: { label: 'Language', type: 'select', options: ['en', 'ar'] },
  dateFormat: { label: 'Date Format', type: 'select', options: ['dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd', 'dd-MM-yyyy'] },
  fiscalYear: { label: 'Fiscal Year', type: 'text' },
  maintenanceMode: { label: 'Maintenance Mode', type: 'bool' },
  sessionTimeoutMin: { label: 'Session Timeout (min)', type: 'number' },
  passwordMinLength: { label: 'Min Password Length', type: 'number' },
  paginationSize: { label: 'Pagination Size', type: 'number' },
  tableDensity: { label: 'Table Density', type: 'select', options: ['compact', 'comfortable', 'spacious'] },
  emailNotifications: { label: 'Email Notifications', type: 'bool' },
  inAppNotifications: { label: 'In-App Notifications', type: 'bool' },
  auditRetentionDays: { label: 'Audit Retention (days)', type: 'number' },
  projectDefaultVatPct: { label: 'Project Default VAT %', type: 'number' },
  projectExpenseCategories: { label: 'Project Expense Categories (comma-separated)', type: 'text' },
  projectUomOptions: { label: 'Project Units of Measure (comma-separated)', type: 'text' },
  projectBudgetWarnPct: { label: 'Project Budget Warning Threshold %', type: 'number' },
  projectApprovalThreshold: { label: 'Project Approval Threshold (0 = any amount)', type: 'number' },
};

function SettingsTab() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => {
    apiJson<{ ok: boolean; settings: Record<string, string> }>('/api/admin/settings')
      .then(d => setSettings(d.settings))
      .catch(e => setErr(e.message));
  }, []);
  useEffect(load, [load]);
  const set = (k: string, v: string) => setSettings(prev => ({ ...prev, [k]: v }));
  const save = () => {
    setSaving(true); setMsg('');
    apiJson<{ ok: boolean; settings: Record<string, string> }>('/api/admin/settings', { method: 'PUT', body: JSON.stringify(settings) })
      .then(d => { setSettings(d.settings); setMsg('Settings saved'); })
      .catch(e => setMsg(e.message))
      .finally(() => setSaving(false));
  };
  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">Global Settings</div>
        {msg && <span style={{ fontSize: 12, color: 'var(--text-mid)' }}>{msg}</span>}
      </div>
      {err && <div style={{ color: 'var(--red)', fontSize: 14, marginBottom: 10 }}>{err}</div>}
      <PageActionBar>
        <button className="btn-primary btn-sm" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save Settings'}</button>
      </PageActionBar>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
        {Object.entries(SETTING_FIELDS).map(([k, f]) => (
          <div key={k}>
            <label style={labelStyle}>{f.label}</label>
            {f.type === 'bool' ? (
              <Switch on={settings[k] === 'true'} label={f.label} onChange={() => set(k, settings[k] === 'true' ? 'false' : 'true')} />
            ) : f.type === 'select' ? (
              <select style={inputStyle} value={settings[k] || ''} onChange={e => set(k, e.target.value)}>
                {(f.options || []).map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <input type={f.type === 'number' ? 'number' : 'text'} style={inputStyle} value={settings[k] || ''} onChange={e => set(k, e.target.value)} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Audit                                                               */
/* ------------------------------------------------------------------ */
function AuditTab() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [module, setModule] = useState('');
  const [actor, setActor] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [offset, setOffset] = useState(0);
  const [err, setErr] = useState('');
  const limit = 50;

  const load = useCallback(() => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (module) p.set('module', module);
    if (actor) p.set('actor', actor);
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    p.set('limit', String(limit));
    p.set('offset', String(offset));
    apiJson<{ ok: boolean; rows: AuditRow[]; total: number }>('/api/admin/audit?' + p.toString())
      .then(d => { setRows(d.rows); setTotal(d.total); })
      .catch(e => setErr(e.message));
  }, [q, module, actor, from, to, offset]);
  useEffect(load, [load]);

  /* The audit register is searched and paginated server-side, so the bar's
     search feeds the query and the download exports the page on screen. */
  useFinanceReport(() => financeReport('Audit Log', rows, [
    ['When', (a: AuditRow) => new Date(a.date).toLocaleString()], ['Action', 'action'], ['Actor', 'actor'],
    ['Module', 'module'], ['Target', 'target'], ['Details', 'details'], ['IP', 'ip'],
  ]));

  const clearFilters = () => { setQ(''); setModule(''); setActor(''); setFrom(''); setTo(''); setOffset(0); };
  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">Audit Log ({total} events)</div>
      </div>
      {err && <div style={{ color: 'var(--red)', fontSize: 14, marginBottom: 10 }}>{err}</div>}
      <PageActionBar>
        <ActionSearch value={q} onChange={v => { setQ(v); setOffset(0); }} placeholder="Search audit" />
        <input className="form-input pa-filter" placeholder="Module" value={module} onChange={e => { setModule(e.target.value); setOffset(0); }} aria-label="Filter by module" />
        <input className="form-input pa-filter" placeholder="Actor" value={actor} onChange={e => { setActor(e.target.value); setOffset(0); }} aria-label="Filter by actor" />
        <input className="form-input pa-filter" type="date" value={from} onChange={e => { setFrom(e.target.value); setOffset(0); }} aria-label="From date" />
        <input className="form-input pa-filter" type="date" value={to} onChange={e => { setTo(e.target.value); setOffset(0); }} aria-label="To date" />
        {(q || module || actor || from || to) && (
          <button className="btn-sm btn-outline" onClick={clearFilters}>Clear</button>
        )}
      </PageActionBar>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
          <thead>
            <tr>
              <th style={thStyle}>When</th>
              <th style={thStyle}>Action</th>
              <th style={thStyle}>Actor</th>
              <th style={thStyle}>Module</th>
              <th style={thStyle}>Target</th>
              <th style={thStyle}>Details</th>
              <th style={thStyle}>IP</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(a => (
              <tr key={a.id}>
                <td style={tdStyle}>{new Date(a.date).toLocaleString()}</td>
                <td style={tdStyle}><span className="badge badge-blue">{a.action}</span></td>
                <td style={tdStyle}>{a.actor}</td>
                <td style={tdStyle}>{a.module}</td>
                <td style={tdStyle}>{a.target}</td>
                <td style={tdStyle}><span style={{ color: 'var(--text-mid)' }}>{a.details}</span></td>
                <td style={tdStyle}>{a.ip}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td style={tdStyle} colSpan={7}>No audit events match the current filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
        <button className="btn-sm btn-secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>← Prev</button>
        <span style={{ fontSize: 12, color: 'var(--text-mid)' }}>{offset + 1}–{Math.min(offset + limit, total)} of {total}</span>
        <button className="btn-sm btn-secondary" disabled={offset + limit >= total} onClick={() => setOffset(offset + limit)}>Next →</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */
export default function AdminPanel() {
  const { currentUser } = useERP();
  const [tab, setTab] = useState<Tab>('overview');
  const isAdmin = currentUser?.role === 'Super Admin';
  const tabs: { id: Tab; label: string; adminOnly?: boolean }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'modules', label: 'Modules', adminOnly: true },
    { id: 'users', label: 'Users & Roles', adminOnly: true },
    { id: 'settings', label: 'Settings', adminOnly: true },
    { id: 'audit', label: 'Audit' },
    { id: 'changes', label: 'Field changes' },
  ];
  const visible = tabs.filter(t => !t.adminOnly || isAdmin);
  return (
    <div>
      <ModuleHeader moduleId={'admin-panel' as ModuleId} title="Admin Panel" />
      <div style={{ display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' }}>
        {visible.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} className={tab === t.id ? 'btn-sm btn-primary' : 'btn-sm btn-ghost'}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'overview' && <OverviewTab />}
      {tab === 'modules' && isAdmin && <ModulesTab />}
      {tab === 'users' && isAdmin && <UsersRolesTab />}
      {tab === 'settings' && isAdmin && <SettingsTab />}
      {tab === 'audit' && <AuditTab />}
      {tab === 'changes' && (
        <div className="card">
          <div className="card-header"><div className="card-title">Field changes</div></div>
          <p style={{ fontSize: 13, margin: '0 0 12px', color: 'var(--text-mid)' }}>Every change to a record made by a signed-in person: the field, the value before and after, who made it and, when someone was covering, for whom.</p>
          <ChangeHistory showRecord filters />
        </div>
      )}
    </div>
  );
}