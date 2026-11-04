'use client';
import React, { useState } from 'react';
import * as Sh from '../training/shared';

export default function BudgetView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { budgets, expenses, courses } = datasets;
  const [bModal, setBModal] = useState(false);
  const [eModal, setEModal] = useState(false);
  const [bForm, setBForm] = useState<any>({ courseId: '', courseName: '', fiscalYear: 'FY 2026/27', planned: 0, committed: 0, actual: 0, notes: '' });
  const [eForm, setEForm] = useState<any>({ courseId: '', courseName: '', batchId: '', category: 'Other', description: '', amount: 0, date: Sh.today(), vendor: '' });

  const submitBudget = (e: React.FormEvent) => {
    e.preventDefault();
    const course = courses.rows.find(c => c.id === bForm.courseId);
    const payload = { ...bForm, id: Sh.uid(), courseName: course?.name || bForm.courseName, createdBy: 'Super Admin', createdDate: Sh.nowStr(), updatedDate: Sh.nowStr() };
    budgets.setRows(prev => [payload as any, ...prev]); budgets.pushRow(payload as any);
    setBModal(false);
  };
  const submitExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const course = courses.rows.find(c => c.id === eForm.courseId);
    const payload = { ...eForm, id: Sh.uid(), courseName: course?.name || eForm.courseName, approvedBy: 'Super Admin', createdBy: 'Super Admin', createdDate: Sh.nowStr() };
    expenses.setRows(prev => [payload as any, ...prev]); expenses.pushRow(payload as any);
    setEModal(false);
  };

  const totalPlanned = budgets.rows.reduce((s, b) => s + (b.planned || 0), 0);
  const totalActual = expenses.rows.reduce((s, e) => s + (e.amount || 0), 0);

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 18, flex: 1 }}>Budget & Expenses</h2>
        <button className="btn btn-outline" onClick={() => setBModal(true)}>+ Budget</button>
        <button className="btn btn-primary" onClick={() => setEModal(true)}>+ Expense</button>
      </Sh.Toolbar>
      <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
        <Sh.Kpi label="Planned" value={Sh.formatMoney(totalPlanned)} />
        <Sh.Kpi label="Actual Expenses" value={Sh.formatMoney(totalActual)} />
        <Sh.Kpi label="Variance" value={Sh.formatMoney(totalPlanned - totalActual)} />
      </div>
      <h3>Budgets</h3>
      <Sh.DataTable
        rows={budgets.rows}
        ariaLabel="Training budgets"
        searchPlaceholder="Search course, fiscal year…"
        exportName="training-budgets"
        emptyMessage="No budgets."
        stickyFirstColumn
        totals={{
          courseName: 'Total',
          planned: Sh.formatMoney(Sh.sum(budgets.rows, 'planned')),
          committed: Sh.formatMoney(Sh.sum(budgets.rows, 'committed')),
          actual: Sh.formatMoney(Sh.sum(budgets.rows, 'actual')),
        }}
        columns={[
          { key: 'courseName', label: 'Course' },
          { key: 'fiscalYear', label: 'FY', width: 120 },
          { key: 'planned', label: 'Planned', width: 130, align: 'right', numeric: true, render: value => Sh.formatMoney(Number(value) || 0) },
          { key: 'committed', label: 'Committed', width: 130, align: 'right', numeric: true, render: value => Sh.formatMoney(Number(value) || 0) },
          { key: 'actual', label: 'Actual', width: 130, align: 'right', numeric: true, render: value => Sh.formatMoney(Number(value) || 0) },
          { key: 'notes', label: 'Notes' },
        ]}
      />
      <h3 style={{ marginTop: 16 }}>Expenses</h3>
      <Sh.DataTable
        rows={expenses.rows}
        ariaLabel="Training expenses"
        searchPlaceholder="Search course, category, vendor…"
        exportName="training-expenses"
        emptyMessage="No expenses."
        stickyFirstColumn
        totals={{
          date: 'Total',
          amount: Sh.formatMoney(Sh.sum(expenses.rows, 'amount')),
        }}
        columns={[
          { key: 'date', label: 'Date', width: 120 },
          { key: 'courseName', label: 'Course' },
          { key: 'category', label: 'Category', width: 140 },
          { key: 'description', label: 'Description' },
          { key: 'vendor', label: 'Vendor', width: 160 },
          { key: 'amount', label: 'Amount', width: 130, align: 'right', numeric: true, render: value => Sh.formatMoney(Number(value) || 0) },
        ]}
      />

      {bModal && (
        <Sh.Modal title="New Budget" onClose={() => setBModal(false)} width={520}
          footer={<><button className="btn btn-outline" onClick={() => setBModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submitBudget as any}>Save</button></>}>
          <Sh.Field label="Course"><select className="form-select" value={bForm.courseId} onChange={e => { const c = courses.rows.find(x => x.id === e.target.value); setBForm({ ...bForm, courseId: e.target.value, courseName: c?.name || '' }); }}>{courses.rows.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Fiscal Year"><input className="form-input" value={bForm.fiscalYear} onChange={e => setBForm({ ...bForm, fiscalYear: e.target.value })} /></Sh.Field>
          <Sh.Field label="Planned"><input type="number" className="form-input" value={bForm.planned} onChange={e => setBForm({ ...bForm, planned: Number(e.target.value) })} /></Sh.Field>
          <Sh.Field label="Notes"><textarea className="form-textarea" value={bForm.notes} onChange={e => setBForm({ ...bForm, notes: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
      {eModal && (
        <Sh.Modal title="New Expense" onClose={() => setEModal(false)} width={520}
          footer={<><button className="btn btn-outline" onClick={() => setEModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submitExpense as any}>Save</button></>}>
          <Sh.Field label="Course"><select className="form-select" value={eForm.courseId} onChange={e => { const c = courses.rows.find(x => x.id === e.target.value); setEForm({ ...eForm, courseId: e.target.value, courseName: c?.name || '' }); }}>{courses.rows.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Category"><select className="form-select" value={eForm.category} onChange={e => setEForm({ ...eForm, category: e.target.value })}>{Sh.EXPENSE_CATEGORIES.map(x => <option key={x}>{x}</option>)}</select></Sh.Field>
          <Sh.Field label="Description"><input className="form-input" value={eForm.description} onChange={e => setEForm({ ...eForm, description: e.target.value })} /></Sh.Field>
          <Sh.Field label="Amount"><input type="number" className="form-input" value={eForm.amount} onChange={e => setEForm({ ...eForm, amount: Number(e.target.value) })} /></Sh.Field>
          <Sh.Field label="Date"><input type="date" className="form-input" value={eForm.date} onChange={e => setEForm({ ...eForm, date: e.target.value })} /></Sh.Field>
          <Sh.Field label="Vendor"><input className="form-input" value={eForm.vendor} onChange={e => setEForm({ ...eForm, vendor: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
    </div>
  );
}
