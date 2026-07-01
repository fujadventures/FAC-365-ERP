'use client';
import { useERP } from '@/context/ERPContext';

export default function DeptEmployees({ dept, onSelect }: { dept: string; onSelect?: (name: string) => void }) {
  const { employees } = useERP();
  const filtered = employees.filter(e => e.dept.toLowerCase() === dept.toLowerCase());
  if (filtered.length === 0) return null;

  return (
    <div className="card">
      <div className="card-title"> Department Employees ({dept})</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {filtered.map(e => (
          <div key={e.id}
            onClick={() => onSelect?.(e.name)}
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', borderRadius: 6, cursor: onSelect ? 'pointer' : 'default', background: 'var(--row-hover)', fontSize: 11, borderLeft: `3px solid ${e.color || '#005172'}` }}>
            <div style={{ width: 26, height: 26, borderRadius: '50%', background: `${e.color}22`, color: e.color || '#005172', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700 }}>{e.name.charAt(0)}</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{e.name}</div>
              <div style={{ color: 'var(--text-sub)', fontSize: 10 }}>{e.role} · {e.status}</div>
            </div>
            {e.email && <div style={{ color: 'var(--muted)', fontSize: 9, display: 'none' }}>{e.email}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}
