'use client';
import React, { useState } from 'react';
import { PageSummary, type SummaryItem, count, sum, n0, inMonth, inYear, isPast, withinDays, aedShort } from '@/components/ui/PageSummary';
import * as Sh from '../training/shared';

export default function FinanceView({ datasets }: { datasets: Sh.TrainingDatasets; setTab: (v: Sh.View) => void }) {
  const { invoices, payments, enrollments, students, courses } = datasets;
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState<any>({ studentId: '', studentName: '', courseId: '', courseName: '', enrollmentId: '', amount: 0, discount: 0, tax: 0, issueDate: Sh.today(), dueDate: Sh.today(), notes: '' });
  const [payModal, setPayModal] = useState<Sh.TrainingInvoice | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState('Cash');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const student = students.rows.find(s => s.id === form.studentId);
    const course = courses.rows.find(c => c.id === form.courseId);
    const total = (form.amount || 0) - (form.discount || 0) + (form.tax || 0);
    const payload: Sh.TrainingInvoice = { id: Sh.uid(), invoiceNo: Sh.nextRef(invoices.rows, 'invoiceNo', 'INV-'), studentId: form.studentId, studentName: student?.name || '', courseId: form.courseId, courseName: course?.name || '', enrollmentId: form.enrollmentId, amount: total, paid: 0, outstanding: total, status: 'Unpaid', issueDate: form.issueDate, dueDate: form.dueDate, discount: form.discount, tax: form.tax, lineItems: JSON.stringify([{ desc: course?.name, amount: form.amount }]), notes: form.notes, createdBy: 'Super Admin', createdDate: Sh.nowStr(), updatedDate: Sh.nowStr() };
    invoices.setRows(prev => [payload, ...prev]); invoices.pushRow(payload);
    setModal(false);
  };

  const recordPayment = () => {
    if (!payModal) return;
    const payment: Sh.TrainingPayment = { id: Sh.uid(), invoiceId: payModal.id, amount: payAmount, method: payMethod, date: Sh.today(), reference: '', status: 'Completed', createdBy: 'Super Admin', createdDate: Sh.nowStr() };
    payments.setRows(prev => [payment, ...prev]); payments.pushRow(payment);
    const newPaid = (payModal.paid || 0) + payAmount;
    const newOutstanding = Math.max(0, (payModal.amount || 0) - newPaid);
    invoices.mutateField(payModal.id, { paid: newPaid, outstanding: newOutstanding, status: newOutstanding <= 0 ? 'Paid' : 'Partial', updatedDate: Sh.nowStr() });
    setPayModal(null); setPayAmount(0);
  };

  const totalRevenue = invoices.rows.reduce((s, i) => s + (i.paid || 0), 0);
  const outstanding = invoices.rows.reduce((s, i) => s + (i.outstanding || 0), 0);

  return (
    <div>
      <Sh.Toolbar>
        <h2 style={{ margin: 0, fontSize: 20, flex: 1 }}>Finance & Invoices</h2>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span>Collected: <strong>{Sh.formatMoney(totalRevenue)}</strong></span>
          <span>Outstanding: <strong>{Sh.formatMoney(outstanding)}</strong></span>
          <button className="btn btn-primary" onClick={() => setModal(true)}>+ New Invoice</button>
        </div>
      </Sh.Toolbar>
      <PageSummary label="Finance summary" items={(() => { const i = datasets.invoices.rows; const overdue = i.filter((x: any) => n0(x.outstanding) > 0 && isPast(x.dueDate)); return [
  { label: 'Invoiced', value: aedShort(sum(i, (x: any) => n0(x.amount))), caption: `${i.length} invoices` },
  { label: 'Collected', value: aedShort(sum(i, (x: any) => n0(x.paid))), caption: 'Paid so far' },
  { label: 'Outstanding', value: aedShort(sum(i, (x: any) => n0(x.outstanding))), caption: `${count(i, (x: any) => n0(x.outstanding) > 0)} invoices open` },
  { label: 'Overdue', value: aedShort(sum(overdue, (x: any) => n0(x.outstanding))), caption: `${overdue.length} past the due date`, tone: overdue.length ? 'crit' : 'ok' },
] as SummaryItem[]; })()} />
      <Sh.DataTable
        rows={invoices.rows}
        ariaLabel="Training invoices"
        searchPlaceholder="Search invoice, student, course, status…"
        exportName="training-invoices"
        emptyMessage="No invoices."
        stickyFirstColumn
        totals={{
          invoiceNo: 'Total',
          amount: Sh.formatMoney(Sh.sum(invoices.rows, 'amount')),
          paid: Sh.formatMoney(Sh.sum(invoices.rows, 'paid')),
          outstanding: Sh.formatMoney(Sh.sum(invoices.rows, 'outstanding')),
        }}
        columns={[
          { key: 'invoiceNo', label: 'Invoice', width: 120 },
          { key: 'studentName', label: 'Student' },
          { key: 'courseName', label: 'Course' },
          { key: 'amount', label: 'Amount', width: 130, align: 'right', numeric: true, render: value => Sh.formatMoney(Number(value) || 0) },
          { key: 'paid', label: 'Paid', width: 130, align: 'right', numeric: true, render: value => Sh.formatMoney(Number(value) || 0) },
          { key: 'outstanding', label: 'Outstanding', width: 130, align: 'right', numeric: true, render: value => Sh.formatMoney(Number(value) || 0) },
          { key: 'status', label: 'Status', width: 110, render: (_, i) => <span style={{ color: Sh.statusColor(String(i.status)) }}>{String(i.status)}</span> },
          { key: 'dueDate', label: 'Due', width: 120 },
          {
            key: 'actions', label: 'Actions', width: 100, sortable: false,
            render: (_, i) => i.outstanding > 0
              ? <button className="btn btn-outline btn-sm" onClick={() => { setPayModal(i as Sh.TrainingInvoice); setPayAmount(Number(i.outstanding)); }}>Pay</button>
              : null,
          },
        ]}
      />
      {modal && (
        <Sh.Modal title="New Invoice" onClose={() => setModal(false)} width={520}
          footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={submit as any}>Save</button></>}>
          <Sh.Field label="Student"><select className="form-select" value={form.studentId} onChange={e => { const s = students.rows.find(x => x.id === e.target.value); setForm({ ...form, studentId: e.target.value, studentName: s?.name || '' }); }}>{students.rows.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Course"><select className="form-select" value={form.courseId} onChange={e => { const c = courses.rows.find(x => x.id === e.target.value); setForm({ ...form, courseId: e.target.value, courseName: c?.name || '' }); }}>{courses.rows.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Sh.Field>
          <Sh.Field label="Enrollment"><select className="form-select" value={form.enrollmentId} onChange={e => setForm({ ...form, enrollmentId: e.target.value })}>{enrollments.rows.map(e => <option key={e.id} value={e.id}>{e.id}</option>)}</select></Sh.Field>
          <Sh.Field label="Amount"><input type="number" className="form-input" value={form.amount} onChange={e => setForm({ ...form, amount: Number(e.target.value) })} /></Sh.Field>
          <Sh.Field label="Discount"><input type="number" className="form-input" value={form.discount} onChange={e => setForm({ ...form, discount: Number(e.target.value) })} /></Sh.Field>
          <Sh.Field label="Tax"><input type="number" className="form-input" value={form.tax} onChange={e => setForm({ ...form, tax: Number(e.target.value) })} /></Sh.Field>
          <Sh.Field label="Issue Date"><input type="date" className="form-input" value={form.issueDate} onChange={e => setForm({ ...form, issueDate: e.target.value })} /></Sh.Field>
          <Sh.Field label="Due Date"><input type="date" className="form-input" value={form.dueDate} onChange={e => setForm({ ...form, dueDate: e.target.value })} /></Sh.Field>
          <Sh.Field label="Notes"><textarea className="form-textarea" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></Sh.Field>
        </Sh.Modal>
      )}
      {payModal && (
        <Sh.Modal title={`Record Payment — ${payModal.invoiceNo}`} onClose={() => setPayModal(null)} width={420}
          footer={<><button className="btn btn-outline" onClick={() => setPayModal(null)}>Cancel</button><button className="btn btn-primary" onClick={recordPayment}>Record</button></>}>
          <Sh.Field label="Amount"><input type="number" className="form-input" value={payAmount} onChange={e => setPayAmount(Number(e.target.value))} /></Sh.Field>
          <Sh.Field label="Method"><select className="form-select" value={payMethod} onChange={e => setPayMethod(e.target.value)}><option>Cash</option><option>Card</option><option>Bank Transfer</option><option>Online</option></select></Sh.Field>
        </Sh.Modal>
      )}
    </div>
  );
}
