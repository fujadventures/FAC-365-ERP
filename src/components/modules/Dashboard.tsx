'use client';

import { useERP } from '@/context/ERPContext';
import { DEPT_MAP, USERS, getManager } from '@/data/users';
import { DEPT_TO_MODULE, NAV_ITEMS } from '@/data/constants';
import type { ModuleId } from '@/types';

export default function Dashboard() {
  const { currentUser, requests, setActiveModule } = useERP();
  if (!currentUser) return null;

  const myReqs = requests.filter(r => r.submittedBy === currentUser.username);
  const assignedReqs = requests.filter(r => r.assignedOfficer === currentUser.username);
  const deptLabel = DEPT_MAP[currentUser.dept.toLowerCase()] || currentUser.dept;
  const deptReqs = requests.filter(r => {
    const label = DEPT_MAP[r.targetDept] || r.targetDept;
    return label.toLowerCase() === deptLabel.toLowerCase();
  });
  const isMgr = currentUser.role === 'Manager' || currentUser.role === 'Super Admin';
  const deptModule = DEPT_TO_MODULE[currentUser.dept] || '';
  const deptNav = NAV_ITEMS.find(n => n.id === deptModule);

  return (
    <div style={{ padding: 20 }}>
      {/* Welcome */}
      <div className="card" style={{ padding: 20, marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 700, color: '#fff' }}>{currentUser.avatar}</div>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-main)' }}>Welcome, {currentUser.name}</div>
            <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{currentUser.role} · {deptLabel}</div>
          </div>
        </div>
      </div>

      {/* Department module quick link */}
      {deptNav && deptModule !== 'admin' && (
        <div className="card" style={{ padding: 16, marginBottom: 16, cursor: 'pointer', borderLeft: `4px solid ${deptNav.color}` }}
          onClick={() => setActiveModule(deptNav.id as ModuleId)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 24 }}>{deptNav.icon}</span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-main)' }}>{deptNav.label}</div>
              <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>View department dashboard</div>
            </div>
            <span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>→</span>
          </div>
        </div>
      )}

      {/* Stats cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12, marginBottom: 16 }}>
        <div className="card" style={{ padding: 16, cursor: 'pointer' }} onClick={() => setActiveModule('requests')}>
          <div style={{ fontSize: 28, marginBottom: 4 }}>📋</div>
          <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-main)' }}>{myReqs.length}</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>My Requests</div>
        </div>
        <div className="card" style={{ padding: 16, cursor: 'pointer' }} onClick={() => setActiveModule('requests')}>
          <div style={{ fontSize: 28, marginBottom: 4 }}>📌</div>
          <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-main)' }}>{assignedReqs.length}</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Assigned to Me</div>
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontSize: 28, marginBottom: 4 }}>🏢</div>
          <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-main)' }}>{deptReqs.length}</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Department Requests</div>
        </div>
        {(isMgr || currentUser.role === 'Super Admin') && (
          <div className="card" style={{ padding: 16 }}>
            <div style={{ fontSize: 28, marginBottom: 4 }}>⏳</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-main)' }}>
              {requests.filter(r => {
                if (r.status !== 'Pending Department Approval') return false;
                const key = Object.keys(DEPT_MAP).find(k => DEPT_MAP[k].toLowerCase() === currentUser.dept.toLowerCase());
                return key === r.targetDept;
              }).length}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Pending Approval</div>
          </div>
        )}
      </div>

      {/* Recent requests */}
      <span className="section-label" style={{ marginBottom: 10, display: 'block' }}>Recent Requests</span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {[...myReqs, ...assignedReqs].slice(0, 5).map(req => (
          <div key={req.id} className="card" style={{ padding: '10px 14px', cursor: 'pointer' }} onClick={() => setActiveModule('requests')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-main)' }}>{req.title}</span>
                <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>{req.id} · {req.date}</div>
              </div>
              <span className={`badge ${statusBadgeClass(req.status)}`} style={{ fontSize: 10 }}>{req.status}</span>
            </div>
          </div>
        ))}
        {myReqs.length === 0 && assignedReqs.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', padding: 20 }}>No requests yet. Go to Requests module to create one.</div>
        )}
      </div>
    </div>
  );
}

function statusBadgeClass(s: string): string {
  const m: Record<string, string> = {
    'Pending Department Approval': 'badge-gold', Assigned: 'badge-blue',
    'In Progress': 'badge-burnt', 'Pending Final Approval': 'badge-gold',
    Completed: 'badge-green', Closed: 'badge-gray', Rejected: 'badge-red',
    'On Hold': 'badge-gray', 'Under Review': 'badge-purple', Reopened: 'badge-orange',
  };
  return m[s] || 'badge-gray';
}
