'use client';

import { useERP } from '@/context/ERPContext';
import { DashboardMetric } from "@/components/ui/DashboardPrimitives";


const fmt = (n: number) => 'AED ' + n.toLocaleString('en-AE');

export default function BudgetSummaryCard({ dept }: { dept: string }) {
  const { deptBudgets, setActiveModule } = useERP();
  const budget = deptBudgets.find(b => b.department === dept);
  const alloc = budget?.totalAllocated || 0;
  const used = budget?.usedAmount || 0;
  const remain = budget?.remainingAmount || 0;
  const pct = alloc > 0 ? Math.min((used / alloc) * 100, 100) : 0;
  const barColor = pct > 90 ? '#A32A22' : pct > 75 ? '#C46A35' : '#2E6B4F';
  const badge = alloc === 0 ? 'No Budget' : pct > 90 ? 'Critical' : pct > 75 ? 'Warning' : 'Healthy';
  const badgeCl = alloc === 0 ? 'badge-gray' : pct > 90 ? 'badge-red' : pct > 75 ? 'badge-blue' : 'badge-green';

  if (alloc === 0) {
    return (
      <DashboardMetric className="kpi-card" style={{ cursor: 'pointer', borderTop: `3px solid #D1D5DB` }} onClick={() => setActiveModule('finance' as any)}>
        <div className="kpi-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#9CA3AF" strokeWidth="2">
              <rect x="3" y="7" width="18" height="13" rx="2" /><path d="M3 12h18" />
            </svg>
            <span data-metric-label className="kpi-label" style={{ fontWeight: 700, color: 'var(--fac-text)' }}>Department Budget</span>
          </div>
          <span className={`badge ${badgeCl}`} style={{ fontSize: 12 }}>{badge}</span>
        </div>
        <div data-metric-value className="kpi-value" style={{ fontSize: 18, color: 'var(--fac-text-mute)' }}>{fmt(0)}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 2, color: 'var(--fac-text-sub)' }}>
          <span>{fmt(0)} used</span>
          <span>{fmt(0)} left</span>
        </div>
        <div style={{ height: 6, background: '#f0ede7', borderRadius: 6, overflow: 'hidden', marginTop: 4 }}>
          <div style={{ height: '100%', width: '0%', background: 'var(--fac-line)', borderRadius: 6 }} />
        </div>
        <div className="kpi-trend" style={{ fontSize: 12, marginTop: 4, color: 'var(--fac-text-mute)', display: 'flex', justifyContent: 'space-between' }}>
          <span>0% Utilized</span>
          <span style={{ color: '#aaa' }}>No budget set</span>
        </div>
      </DashboardMetric>
    );
  }

  return (
    <DashboardMetric className="kpi-card" style={{ cursor: 'pointer', borderTop: `3px solid ${barColor}` }} onClick={() => setActiveModule('finance' as any)}>
      <div className="kpi-top">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={barColor} strokeWidth="2">
            <rect x="3" y="7" width="18" height="13" rx="2" /><path d="M3 12h18" />
          </svg>
          <span data-metric-label className="kpi-label" style={{ fontWeight: 700, color: 'var(--fac-text)' }}>Department Budget</span>
        </div>
        <span className={`badge ${badgeCl}`} style={{ fontSize: 12 }}>{badge}</span>
      </div>
      <div data-metric-value className="kpi-value" style={{ fontSize: 18 }}>{fmt(alloc)}</div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 2, color: 'var(--fac-text-sub)' }}>
        <span>{fmt(used)} used</span>
        <span>{fmt(Math.max(0, remain))} left</span>
      </div>
      <div style={{ height: 6, background: '#f0ede7', borderRadius: 6, overflow: 'hidden', marginTop: 4 }}>
        <div style={{ height: '100%', width: `${pct}%`, background: barColor, borderRadius: 6, transition: 'width .4s' }} />
      </div>
      <div className="kpi-trend" style={{ fontSize: 12, marginTop: 4, color: barColor, display: 'flex', justifyContent: 'space-between' }}>
        <span>{pct.toFixed(0)}% Utilized</span>
        {budget?.fiscalYear && <span style={{ color: '#aaa' }}>FY {budget.fiscalYear}</span>}
      </div>
    </DashboardMetric>
  );
}
