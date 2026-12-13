'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import type { FinanceBudget } from '@/types';

const formatCurrency = (n: number) => 'AED ' + n.toLocaleString('en-AE');
const today = () => new Date().toISOString().slice(0, 10);

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    Active: 'badge-green', Frozen: 'badge-blue', Closed: 'badge-gray',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 12 }}>{s}</span>;
};

export default function BudgetOverview({ dept }: { dept: string }) {
  const { deptBudgets, currentUser, syncDeptBudgets, addNotification } = useERP();
  const budget = deptBudgets.find(b => b.department === dept);
  const [showForm, setShowForm] = useState(false);
  const [editAmount, setEditAmount] = useState(0);
  const [editDesc, setEditDesc] = useState('');

  const isFinanceAdmin = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';

  const allocated = budget?.totalAllocated || 0;
  const used = budget?.usedAmount || 0;
  const remaining = budget?.remainingAmount || 0;
  const pending = budget?.pendingAmount || 0;
  const pct = allocated > 0 ? Math.min((used / allocated) * 100, 100) : 0;
  const topColor = !budget ? '#D1D5DB' : pct > 90 ? '#A32A22' : pct > 70 ? '#C46A35' : '#2E6B4F';

  const handleSave = () => {
    if (!editAmount || editAmount <= 0) return;
    const existing = deptBudgets.find(b => b.department === dept);
    let updated: FinanceBudget[];
    if (existing) {
      updated = deptBudgets.map(b => b.id === existing.id ? {
        ...b, totalAllocated: editAmount, remainingAmount: editAmount - b.usedAmount - b.pendingAmount,
        description: editDesc || b.description,
      } : b);
    } else {
      const newB: FinanceBudget = {
        id: `BGT-${Date.now()}`, department: dept, fiscalYear: new Date().getFullYear(), fiscalMonth: new Date().getMonth() + 1,
        totalAllocated: editAmount, usedAmount: 0, remainingAmount: editAmount, pendingAmount: 0,
        status: 'Active', description: editDesc, attachmentName: '', attachmentData: '',
        createdBy: currentUser?.name || '', createdAt: today(), approvedBy: '', approvedAt: '',
      };
      updated = [...deptBudgets, newB];
    }
    syncDeptBudgets(updated);
    try { localStorage.setItem('fin_budgets_v2', JSON.stringify(updated)); } catch {}
    addNotification({ user: currentUser?.username || '', message: `${dept} budget set to ${formatCurrency(editAmount)}`, read: false, date: today(), requestId: '', time: Date.now() });
    setShowForm(false);
  };

  const handleEdit = () => {
    setEditAmount(allocated || 0);
    setEditDesc(budget?.description || '');
    setShowForm(true);
  };

  return (
    <>
      <div style={{
        borderTop: `3px solid ${topColor}`,
        background: 'rgba(255,255,255,0.78)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        borderRadius: 14,
        padding: '14px 16px',
        border: '1px solid rgba(161,92,47,0.07)',
        boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',
        marginBottom: 16,
        opacity: budget ? 1 : 0.65,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--fac-text)' }}>{dept} Budget</div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            {budget ? statusBadge(budget.status) : <span className="badge badge-gray" style={{ fontSize: 12 }}>No Budget</span>}
            {isFinanceAdmin && (
              <button onClick={handleEdit} style={{
                background: 'rgba(0,81,114,0.08)', color: 'var(--fac-primary)', border: 'none',
                borderRadius: 6, padding: '4px 10px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
              }}>{budget ? 'Edit' : 'Create'}</button>
            )}
          </div>
        </div>

        {budget && (
          <>
            <div style={{ height: 10, background: 'rgba(161,92,47,0.1)', borderRadius: 6, overflow: 'hidden', marginBottom: 6, position: 'relative' }}>
              <div style={{ height: '100%', width: `${pct}%`, background: pct > 90 ? '#A32A22' : pct > 70 ? '#C46A35' : '#2E6B4F', borderRadius: 6, transition: 'width .3s' }} />
              {pending > 0 && <div style={{ position: 'absolute', top: 0, left: `${pct}%`, height: '100%', width: `${Math.min((pending / allocated) * 100, 100 - pct)}%`, background: '#FCD34D', opacity: 0.5, borderRadius: 6 }} />}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, fontSize: 12 }}>
              <span style={{ color: 'var(--fac-text-sub)' }}>Allocated</span>
              <span style={{ fontWeight: 600, textAlign: 'right', color: 'var(--fac-text)' }}>{formatCurrency(allocated)}</span>
              <span style={{ color: 'var(--fac-text-sub)' }}>Used</span>
              <span style={{ fontWeight: 600, textAlign: 'right', color: pct > 90 ? '#A32A22' : '#3C3625' }}>{formatCurrency(used)} ({pct.toFixed(0)}%)</span>
              <span style={{ color: 'var(--fac-text-sub)' }}>Remaining</span>
              <span style={{ fontWeight: 600, textAlign: 'right', color: remaining < 0 ? '#A32A22' : '#2E6B4F' }}>{formatCurrency(Math.max(0, remaining))}</span>
              {pending > 0 && <><span style={{ color: 'var(--fac-text-sub)' }}>Pending</span><span style={{ fontWeight: 600, textAlign: 'right', color: '#C46A35' }}>{formatCurrency(pending)}</span></>}
            </div>
            {budget.description && <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 4 }}>{budget.description}</div>}
            <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 4 }}>{budget.createdAt} · {budget.createdBy || '—'}{budget.approvedBy ? ` · ${budget.approvedBy}` : ''}</div>
          </>
        )}

        {!budget && (
          <div style={{ textAlign: 'center', padding: 14, fontSize: 12, color: 'var(--fac-text-sub)' }}>No budget allocated. Click Create to set one up.</div>
        )}
      </div>

      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="form-window" style={{ width: 440 }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title">{budget ? 'Edit Budget' : 'Create Budget'} — {dept}</div>
              <button className="form-close" onClick={() => setShowForm(false)}>✕</button>
            </div>
            <div className="form-body">
              <div className="form-group">
                <label className="form-label">Total Allocation (AED) *</label>
                <input className="form-input" type="number" min={0} step={1000} value={editAmount || ''} onChange={e => setEditAmount(Number(e.target.value))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-input" value={editDesc} onChange={e => setEditDesc(e.target.value)} rows={3} placeholder="Budget purpose and notes..." />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setShowForm(false)}>Cancel</button>
                <button type="button" className="btn-submit" onClick={handleSave} disabled={!editAmount || editAmount <= 0}>{budget ? 'Update' : 'Create'} Budget</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
