'use client';
import { useERP } from '@/context/ERPContext';
import { getDeptHead } from '@/data/users';

export interface ApprovalInfo {
  deptHead: { status: 'Pending' | 'Approved' | 'Rejected' | 'Not Required'; by?: string; date?: string };
  gm: { status: 'Pending' | 'Approved' | 'Rejected' | 'Not Required'; by?: string; date?: string };
}

const st = (s: string) => {
  if (s === 'Approved') return { bg: '#2E6B4F15', fg: '#2E6B4F', icon: '✓' };
  if (s === 'Rejected') return { bg: '#C5303015', fg: '#C53030', icon: '✕' };
  if (s === 'Not Required') return { bg: '#6B728015', fg: '#6B7280', icon: '–' };
  return { bg: '#C2A96B15', fg: '#C2A96B', icon: '⏳' };
};

export function ApprovalChainWidget({ approval, targetDept }: { approval: ApprovalInfo; targetDept: string }) {
  const steps = [
    { label: 'Department Head', dept: targetDept, ...approval.deptHead },
    { label: 'General Manager', dept: 'Management', ...approval.gm },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 0' }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', marginBottom: 4 }}>Approval Chain</div>
      {steps.map((s, i) => {
        const c = st(s.status as string);
        return (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 22, height: 22, borderRadius: 20, background: c.bg, color: c.fg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{c.icon}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12, fontWeight: 600 }}>{s.label}</div>
              <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                {(s as any).status === 'Approved' || (s as any).status === 'Rejected'
                  ? `${(s as any).status} by ${(s as any).by || '—'} on ${(s as any).date || '—'}`
                  : (s as any).status === 'Not Required' ? 'Not required'
                  : 'Awaiting approval'}
              </div>
            </div>
            <span className={`badge ${c.fg === '#2E6B4F' ? 'badge-green' : c.fg === '#C53030' ? 'badge-red' : c.fg === '#6B7280' ? 'badge-gray' : 'badge-gold'}`} style={{ fontSize: 12, flexShrink: 0 }}>{s.status as string}</span>
          </div>
        );
      })}
      {approval.deptHead.status === 'Approved' && approval.gm.status === 'Approved' && (
        <div style={{ marginTop: 4, fontSize: 12, color: '#2E6B4F', fontWeight: 600 }}>✓ Fully approved</div>
      )}
    </div>
  );
}

export function useApproval() {
  const { currentUser } = useERP();
  if (!currentUser) return { isDeptHead: false, isGM: false, getDeptHeadFor: () => undefined, getGM: () => undefined };

  const isGM = currentUser.role === 'Super Admin' || currentUser.role === 'General Manager';
  const isDeptHead = currentUser.role === 'Manager' || currentUser.role === 'Super Admin';

  return {
    isDeptHead,
    isGM,
    getDeptHeadFor: (deptId: string) => getDeptHead(deptId),
    getGM: () => ({ isGM }),
  };
}
