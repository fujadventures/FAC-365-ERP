'use client';

import { useERP } from '@/context/ERPContext';

const fmt = (n: number) => 'AED ' + n.toLocaleString('en-AE');

export default function BudgetSummaryCard({ dept }: { dept: string }) {
  const { deptBudgets, setActiveModule } = useERP();
  const budget = deptBudgets.find(b => b.department === dept);
  const alloc = budget?.totalAllocated || 0;
  const used = budget?.usedAmount || 0;
  const remain = budget?.remainingAmount || 0;
  const pct = alloc > 0 ? Math.min((used / alloc) * 100, 100) : 0;
  const barColor = pct > 90 ? '#B83030' : pct > 75 ? '#EA580C' : '#1A6B4A';
  const badge = alloc === 0 ? 'No Budget' : pct > 90 ? 'Critical' : pct > 75 ? 'Warning' : 'Healthy';
  const badgeCl = alloc === 0 ? 'badge-gray' : pct > 90 ? 'badge-red' : pct > 75 ? 'badge-blue' : 'badge-green';

  if (alloc === 0) return null;

  return (
    <div className="kpi-card" style={{ cursor: 'pointer', borderTop: `3px solid ${barColor}` }} onClick={() => setActiveModule('finance' as any)}>
      <div className="kpi-top">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={barColor} strokeWidth="2">
            <rect x="3" y="7" width="18" height="13" rx="2" /><path d="M3 12h18" />
          </svg>
          <span className="kpi-label" style={{ fontWeight: 700, color: '#3C3625' }}>Department Budget</span>
        </div>
        <span className={`badge ${badgeCl}`} style={{ fontSize: 9 }}>{badge}</span>
      </div>
      <div className="kpi-value" style={{ fontSize: 18 }}>{fmt(alloc)}</div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, marginTop: 2, color: '#8A8670' }}>
        <span>{fmt(used)} used</span>
        <span>{fmt(Math.max(0, remain))} left</span>
      </div>
      <div style={{ height: 6, background: '#f0ede7', borderRadius: 4, overflow: 'hidden', marginTop: 4 }}>
        <div style={{ height: '100%', width: `${pct}%`, background: barColor, borderRadius: 4, transition: 'width .4s' }} />
      </div>
      <div className="kpi-trend" style={{ fontSize: 10, marginTop: 4, color: barColor, display: 'flex', justifyContent: 'space-between' }}>
        <span>{pct.toFixed(0)}% Utilized</span>
        {budget?.fiscalYear && <span style={{ color: '#aaa' }}>FY {budget.fiscalYear}</span>}
      </div>
    </div>
  );
}
