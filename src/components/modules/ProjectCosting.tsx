'use client';

import { useState, useMemo, useCallback, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';
import { ModuleTabs } from '@/components/ui/ModuleTabs';
import Modal from '@/components/ui/Modal';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import { apiJson } from '@/lib/api-client';
import type { Project, ProjectTask, ProjectCostLine, ProjectApprovalStatus, ProjectPaymentStatus } from '@/types';
import {
  computeCostLine, summarizeCosts, summarizeBudget, groupByCategory, groupBySupplier, groupByMonth,
  formatMoney, EXPENSE_CATEGORIES, UOM_OPTIONS, PAYMENT_STATUSES, APPROVAL_STATUSES, DEFAULT_VAT_PCT,
} from '@/lib/project-costing';

type Sub = 'overview' | 'tasks' | 'price' | 'budget' | 'documents' | 'approvals' | 'activity' | 'reports';

const today = () => new Date().toISOString().slice(0, 10);
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const approvalTone: Record<string, string> = {
  Draft: 'badge-gray', Submitted: 'badge-gold', Approved: 'badge-blue',
  Rejected: 'badge-red', Recorded: 'badge-green', Cancelled: 'badge-red',
};
const ApprovalBadge = ({ s }: { s: ProjectApprovalStatus }) => (
  <span className={`badge ${approvalTone[s] || 'badge-gray'}`}>{s}</span>
);

interface CostForm {
  description: string; category: string; qty: string; uom: string; unitPrice: string;
  discountPct: string; vatPct: string; supplier: string; poRef: string; invoiceRef: string;
  expenseDate: string; paymentStatus: ProjectPaymentStatus; notes: string;
}
const emptyCost = (category = EXPENSE_CATEGORIES[0], uom = UOM_OPTIONS[0], vat = DEFAULT_VAT_PCT): CostForm => ({
  description: '', category, qty: '1', uom, unitPrice: '',
  discountPct: '0', vatPct: String(vat), supplier: '', poRef: '', invoiceRef: '',
  expenseDate: today(), paymentStatus: 'Unpaid', notes: '',
});

const csvList = (v: string | undefined, fallback: string[]): string[] =>
  v && v.trim() ? v.split(',').map(s => s.trim()).filter(Boolean) : fallback;

export default function ProjectCosting() {
  const ctx = useERP();
  const { projects, projectTasks, projectCosts, projectApprovals, projectActivity, currentUser } = ctx;

  const userName = currentUser?.name || '';
  const isSuperAdmin = currentUser?.role === 'Super Admin';
  const isManager = currentUser?.role === 'Manager' || isSuperAdmin;
  const userDept = currentUser?.dept || '';
  const isFinance = userDept === 'Finance' || isSuperAdmin;
  const userRole: 'admin' | 'manager' | 'coordinator' | 'employee' = isSuperAdmin ? 'admin'
    : isManager ? 'manager' : userDept === 'Projects' ? 'coordinator' : 'employee';
  const canEnter = userRole !== 'employee';
  const canApprove = isManager;
  const canRecord = isFinance;

  const [cfg, setCfg] = useState({
    currency: 'AED', vatPct: DEFAULT_VAT_PCT, warnPct: 80, threshold: 0,
    categories: EXPENSE_CATEGORIES, uoms: UOM_OPTIONS,
  });
  useEffect(() => {
    apiJson<{ ok: boolean; settings: Record<string, string> }>('/api/settings/public')
      .then(d => {
        const s = d.settings || {};
        setCfg({
          currency: s.currency || 'AED',
          vatPct: Number(s.projectDefaultVatPct) || DEFAULT_VAT_PCT,
          warnPct: Number(s.projectBudgetWarnPct) || 80,
          threshold: Number(s.projectApprovalThreshold) || 0,
          categories: csvList(s.projectExpenseCategories, EXPENSE_CATEGORIES),
          uoms: csvList(s.projectUomOptions, UOM_OPTIONS),
        });
      })
      .catch(() => { /* keep defaults */ });
  }, []);

  const [projectId, setProjectId] = useState<string>('');
  const selected: Project | undefined = useMemo(
    () => projects.find(p => p.id === projectId) || projects[0],
    [projects, projectId],
  );
  const pid = selected?.id || '';
  const currency = selected?.currency || cfg.currency;

  const [tab, setTab] = useState<Sub>('overview');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [cf, setCf] = useState<CostForm>(() => emptyCost(cfg.categories[0], cfg.uoms[0], cfg.vatPct));
  const [files, setFiles] = useState<Attachment[]>([]);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const projCosts = useMemo(() => projectCosts.filter(c => c.projectId === pid), [projectCosts, pid]);
  const filtered = useMemo(() => projCosts.filter(c => {
    if (statusFilter && c.approvalStatus !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return c.description.toLowerCase().includes(q) || c.supplier.toLowerCase().includes(q)
        || c.category.toLowerCase().includes(q) || c.invoiceRef.toLowerCase().includes(q) || c.poRef.toLowerCase().includes(q);
    }
    return true;
  }), [projCosts, statusFilter, search]);

  const summary = useMemo(() => summarizeCosts(projCosts), [projCosts]);
  const budget = useMemo(() => summarizeBudget(selected || {}, projCosts), [selected, projCosts]);
  const projTasks = useMemo(() => projectTasks.filter(t => t.projectId === pid), [projectTasks, pid]);
  const projApprovals = useMemo(() => projectApprovals.filter(a => a.projectId === pid), [projectApprovals, pid]);
  const projActivity = useMemo(() => projectActivity.filter(a => a.projectId === pid), [projectActivity, pid]);

  const logActivity = useCallback((action: string, details = '') => {
    if (!pid) return;
    ctx.addActivity({ projectId: pid, user: userName, action, details, date: new Date().toISOString() });
  }, [ctx, pid, userName]);

  const preview = useMemo(() => computeCostLine({
    qty: Number(cf.qty) || 0, unitPrice: Number(cf.unitPrice) || 0,
    discountPct: Number(cf.discountPct) || 0, vatPct: Number(cf.vatPct) || 0,
  }), [cf]);

  const openAdd = () => { setCf(emptyCost(cfg.categories[0], cfg.uoms[0], cfg.vatPct)); setEditId(null); setFiles([]); setShowForm(true); };
  const openEdit = (c: ProjectCostLine) => {
    setCf({
      description: c.description, category: c.category, qty: String(c.qty), uom: c.uom,
      unitPrice: String(c.unitPrice), discountPct: String(c.discountPct), vatPct: String(c.vatPct),
      supplier: c.supplier, poRef: c.poRef || '', invoiceRef: c.invoiceRef || '', expenseDate: c.expenseDate || '',
      paymentStatus: c.paymentStatus, notes: c.notes || '',
    });
    setFiles(c.attachmentRef ? [{ name: c.attachmentRef, size: 0, type: '' }] : []);
    setEditId(c.id); setShowForm(true);
  };

  const saveCost = () => {
    if (!selected) return;
    const totals = computeCostLine({
      qty: Number(cf.qty) || 0, unitPrice: Number(cf.unitPrice) || 0,
      discountPct: Number(cf.discountPct) || 0, vatPct: Number(cf.vatPct) || 0,
    });
    const base = {
      projectId: pid, description: cf.description, category: cf.category,
      qty: Number(cf.qty) || 0, uom: cf.uom, unitPrice: Number(cf.unitPrice) || 0,
      discountPct: Number(cf.discountPct) || 0, vatPct: Number(cf.vatPct) || 0,
      supplier: cf.supplier, poRef: cf.poRef, invoiceRef: cf.invoiceRef,
      expenseDate: cf.expenseDate, paymentStatus: cf.paymentStatus, notes: cf.notes,
      attachmentRef: files[0]?.name || '', ...totals,
    };
    if (editId) {
      ctx.updateCost(editId, { ...base, updatedAt: new Date().toISOString() });
      logActivity('Cost line updated', `${cf.description} — ${formatMoney(totals.total, currency)}`);
    } else {
      const row = ctx.addCost({ ...base, approvalStatus: 'Draft', enteredBy: userName, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      logActivity('Cost line added', `${cf.description} — ${formatMoney(totals.total, currency)}`);
      void row;
    }
    setShowForm(false); setEditId(null); setCf(emptyCost(cfg.categories[0], cfg.uoms[0], cfg.vatPct)); setFiles([]);
  };

  const submitForm = (e: React.FormEvent) => { e.preventDefault(); saveCost(); };

  const duplicate = (c: ProjectCostLine) => {
    ctx.addCost({ ...c, id: undefined as unknown as string, description: `${c.description} (copy)`, approvalStatus: 'Draft', enteredBy: userName, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } as Omit<ProjectCostLine, 'id'>);
    logActivity('Cost line duplicated', c.description);
  };

  const transition = (c: ProjectCostLine, action: ProjectApprovalStatus, note = '') => {
    ctx.updateCost(c.id, { approvalStatus: action, updatedAt: new Date().toISOString() });
    ctx.addApproval({ projectId: c.projectId, refType: 'cost', refId: c.id, action, actor: userName, actorRole: currentUser?.role || '', reason: note, date: new Date().toISOString() });
    logActivity(`Cost ${action.toLowerCase()}`, `${c.description}${note ? ' — ' + note : ''}`);
  };
  const guardSelf = (c: ProjectCostLine) => c.enteredBy === userName;

  const exportCsv = (rows: ProjectCostLine[]) => {
    const head = ['Description', 'Category', 'Qty', 'UoM', 'Unit Price', 'Discount %', 'Taxable', 'VAT', 'Total', 'Supplier', 'PO', 'Invoice', 'Date', 'Payment', 'Status'];
    const body = rows.map(c => [c.description, c.category, c.qty, c.uom, c.unitPrice, c.discountPct, c.taxable, c.vatAmount, c.total, c.supplier, c.poRef, c.invoiceRef, c.expenseDate, c.paymentStatus, c.approvalStatus]);
    const csv = [head, ...body].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = `${pid || 'project'}-costs.csv`; a.click();
    URL.revokeObjectURL(url);
  };

   const exportExcel = async (rows: ProjectCostLine[]) => {
     try {
       const mod = await import('xlsx');
       const XLSX = (mod as any).default || mod;
       const data = rows.map(c => ({
         Description: c.description, Category: c.category, Qty: c.qty, UoM: c.uom,
         'Unit Price': c.unitPrice, 'Discount %': c.discountPct, Taxable: c.taxable,
         VAT: c.vatAmount, Total: c.total, Supplier: c.supplier, PO: c.poRef,
         Invoice: c.invoiceRef, Date: c.expenseDate, Payment: c.paymentStatus, Status: c.approvalStatus,
       }));
       const ws = XLSX.utils.json_to_sheet(data);
       const wb = XLSX.utils.book_new();
       XLSX.utils.book_append_sheet(wb, ws, 'Costs');
       XLSX.writeFile(wb, `${pid || 'project'}-costs.xlsx`);
     } catch (e) {
       console.error('[exportExcel] falling back to CSV:', e);
       exportCsv(rows);
     }
   };

   const exportPdf = async (rows: ProjectCostLine[]) => {
     try {
       const { jsPDF } = await import('jspdf');
       const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
       const pageWidth = doc.internal.pageSize.getWidth();
       const pageHeight = doc.internal.pageSize.getHeight();
       const margin = 10;
       const tableTop = 20;
       const rowHeight = 7;
       const fontSize = 10;
       doc.setFontSize(fontSize);
       
       // Define columns
       const columns = [
         { key: 'description', label: 'Description', width: 60 },
         { key: 'category', label: 'Category', width: 30 },
         { key: 'qty', label: 'Qty', width: 20 },
         { key: 'uom', label: 'UoM', width: 20 },
         { key: 'unitPrice', label: 'Unit Price', width: 30 },
         { key: 'discountPct', label: 'Discount %', width: 20 },
         { key: 'taxable', label: 'Taxable', width: 30 },
         { key: 'vatAmount', label: 'VAT', width: 20 },
         { key: 'total', label: 'Total', width: 30 },
         { key: 'supplier', label: 'Supplier', width: 40 },
         { key: 'poRef', label: 'PO', width: 30 },
         { key: 'invoiceRef', label: 'Invoice', width: 30 },
         { key: 'expenseDate', label: 'Date', width: 25 },
         { key: 'paymentStatus', label: 'Payment', width: 30 },
         { key: 'approvalStatus', label: 'Status', width: 25 },
       ];
       
       // Draw header
        doc.setFontSize(fontSize + 2);
        doc.setFont('Helvetica', 'bold');
       let x = margin;
       let y = tableTop;
       for (const col of columns) {
         doc.text(col.label, x, y);
         x += col.width;
       }
       y += rowHeight;
       
       // Draw rows
        doc.setFontSize(fontSize);
        doc.setFont('Helvetica', 'normal');
       for (const row of rows) {
         // Check if we need a new page
         if (y > pageHeight - margin) {
           doc.addPage();
           y = tableTop;
           // Redraw header on new page
            doc.setFontSize(fontSize + 2);
            doc.setFont('Helvetica', 'bold');
           x = margin;
           for (const col of columns) {
             doc.text(col.label, x, y);
             x += col.width;
           }
           y += rowHeight;
            doc.setFontSize(fontSize);
            doc.setFont('Helvetica', 'normal');
         }
         
         x = margin;
         for (const col of columns) {
           let value = '';
           switch (col.key) {
             case 'description': value = row.description; break;
             case 'category': value = row.category; break;
             case 'qty': value = String(row.qty); break;
             case 'uom': value = row.uom; break;
             case 'unitPrice': value = formatMoney(row.unitPrice, currency); break;
             case 'discountPct': value = `${row.discountPct}%`; break;
             case 'taxable': value = formatMoney(row.taxable, currency); break;
             case 'vatAmount': value = formatMoney(row.vatAmount, currency); break;
             case 'total': value = formatMoney(row.total, currency); break;
             case 'supplier': value = row.supplier; break;
             case 'poRef': value = row.poRef; break;
             case 'invoiceRef': value = row.invoiceRef; break;
             case 'expenseDate': value = row.expenseDate || ''; break;
             case 'paymentStatus': value = row.paymentStatus; break;
             case 'approvalStatus': value = row.approvalStatus; break;
             default: value = '';
           }
           doc.text(value, x, y);
           x += col.width;
         }
         y += rowHeight;
       }
       
       // Save the PDF
       doc.save(`${pid || 'project'}-report.pdf`);
     } catch (e) {
       console.error('[exportPdf] error:', e);
       // Fallback to CSV
       exportCsv(rows);
     }
   };
  if (!currentUser) return null;
  if (!projects.length) {
    return <div className="card" style={{ padding: 32, textAlign: 'center', color: 'var(--text-sub)' }}>No projects yet. Create a project to start entering prices.</div>;
  }

  const subs: { id: Sub; label: string; count?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'tasks', label: 'Tasks', count: projTasks.length },
    { id: 'price', label: 'Enter Price', count: projCosts.length },
    { id: 'budget', label: 'Budget' },
    { id: 'documents', label: 'Documents' },
    { id: 'approvals', label: 'Approvals', count: projApprovals.filter(a => a.action === 'Submitted').length },
    { id: 'activity', label: 'Activity' },
    { id: 'reports', label: 'Reports' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Project selector */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <select className="form-select" style={{ maxWidth: 420 }} value={pid} onChange={e => setProjectId(e.target.value)}>
          {projects.map(p => <option key={p.id} value={p.id}>{p.id} — {p.name}</option>)}
        </select>
        {selected && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: 'var(--text-sub)' }}>
            <span>{selected.dept}</span>
            <span>·</span>
            <span>PM: {selected.pm || '—'}</span>
            <span>·</span>
            <span>{selected.status}</span>
          </div>
        )}
      </div>

      <ModuleTabs tabs={subs} active={tab} onChange={id => setTab(id as Sub)} ariaLabel="Project detail sections" />

      {/* OVERVIEW */}
      {tab === 'overview' && selected && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12 }}>
            {[
              { l: 'Estimated Budget', v: formatMoney(budget.estimated, currency) },
              { l: 'Approved Budget', v: formatMoney(budget.approved, currency) },
              { l: 'Committed', v: formatMoney(budget.committed, currency) },
              { l: 'Actual Spend', v: formatMoney(budget.actual, currency), tone: budget.overBudget ? '#C53030' : undefined },
              { l: 'Remaining', v: formatMoney(budget.remaining, currency), tone: budget.remaining < 0 ? '#C53030' : '#2E6B4F' },
              { l: 'Utilization', v: `${budget.utilization}%` },
            ].map(k => (
              <div data-inner-kpi key={k.l} className="card" style={{ padding: 14 }}>
                <div data-metric-label style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--muted)', fontWeight: 700 }}>{k.l}</div>
                <div data-metric-value style={{ fontSize: 20, fontWeight: 800, color: k.tone || 'var(--text-main)', marginTop: 4 }}>{k.v}</div>
              </div>
            ))}
          </div>
          <div className="card" style={{ padding: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Description</div>
            <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 12 }}>{selected.desc || '—'}</div>
            {selected.objectives && <><div style={{ fontWeight: 700, marginBottom: 4 }}>Objectives</div><div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 12 }}>{selected.objectives}</div></>}
            {selected.deliverables && <><div style={{ fontWeight: 700, marginBottom: 4 }}>Deliverables</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{selected.deliverables}</div></>}
            <div style={{ display: 'flex', gap: 20, marginTop: 14, fontSize: 11, color: 'var(--text-sub)', flexWrap: 'wrap' }}>
              <span>Start: <strong>{selected.startDate || '—'}</strong></span>
              <span>End: <strong>{selected.endDate || '—'}</strong></span>
              <span>Currency: <strong>{currency}</strong></span>
              <span>Risk: <strong>{selected.riskLevel || '—'}</strong></span>
              <span>Tasks: <strong>{projTasks.filter(t => t.status === 'Completed').length}/{projTasks.length}</strong></span>
            </div>
          </div>
        </div>
      )}

      {/* TASKS */}
      {tab === 'tasks' && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
              {['Task', 'Assignee', 'Status', 'Priority', 'Due', 'Est Hrs', 'Actual Hrs', 'Progress'].map(h => (
                <th key={h} style={{ textAlign: 'left', padding: '10px 12px', fontSize: 10, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {projTasks.length === 0 && <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center', color: 'var(--text-sub)', fontSize: 12 }}>No tasks for this project.</td></tr>}
              {projTasks.map(t => (
                <tr key={t.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '8px 12px', fontSize: 12, fontWeight: 600 }}>{t.title || t.task}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12 }}>{t.assignee || '—'}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12 }}>{t.status}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12 }}>{t.priority}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12 }}>{t.dueDate || '—'}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12 }}>{t.estimatedHrs ?? '—'}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12 }}>{t.actualHrs ?? '—'}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12 }}>{t.progress ?? 0}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ENTER PRICE */}
      {tab === 'price' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input className="form-input" style={{ maxWidth: 260 }} placeholder="Search description, supplier, invoice..." value={search} onChange={e => setSearch(e.target.value)} />
            <select className="form-select" style={{ width: 'auto' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">All statuses</option>
              {APPROVAL_STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
             <button className="btn-sm" onClick={() => exportCsv(filtered)}>Export CSV</button>
             <button className="btn-sm" onClick={() => exportExcel(filtered)}>Export Excel</button>
             <button className="btn-sm" onClick={() => exportPdf(filtered)}>Export PDF</button>
            <div style={{ flex: 1 }} />
            {canEnter && <button className="btn-primary" onClick={openAdd}>+ Enter Price</button>}
          </div>

          <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 960 }}>
              <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
                {['Description', 'Category', 'Qty', 'Unit Price', 'Disc.', 'Taxable', 'VAT', 'Total', 'Supplier', 'Date', 'Status', 'Actions'].map(h => (
                  <th key={h} style={{ textAlign: h === 'Actions' ? 'right' : 'left', padding: '10px 10px', fontSize: 10, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {filtered.length === 0 && <tr><td colSpan={12} style={{ padding: 24, textAlign: 'center', color: 'var(--text-sub)', fontSize: 12 }}>No price lines yet.</td></tr>}
                {filtered.map(c => {
                  const editable = canEnter && (c.approvalStatus === 'Draft' || c.approvalStatus === 'Rejected');
                  return (
                    <tr key={c.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '8px 10px', fontSize: 12 }}>
                        <div style={{ fontWeight: 600 }}>{c.description}</div>
                        {c.invoiceRef && <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Inv: {c.invoiceRef}{c.poRef ? ` · PO: ${c.poRef}` : ''}</div>}
                      </td>
                      <td style={{ padding: '8px 10px', fontSize: 11 }}>{c.category}</td>
                      <td style={{ padding: '8px 10px', fontSize: 12 }}>{c.qty} {c.uom}</td>
                      <td style={{ padding: '8px 10px', fontSize: 12, textAlign: 'right' }}>{formatMoney(c.unitPrice, currency)}</td>
                      <td style={{ padding: '8px 10px', fontSize: 12, textAlign: 'right' }}>{c.discountPct}%</td>
                      <td style={{ padding: '8px 10px', fontSize: 12, textAlign: 'right' }}>{formatMoney(c.taxable, currency)}</td>
                      <td style={{ padding: '8px 10px', fontSize: 12, textAlign: 'right' }}>{formatMoney(c.vatAmount, currency)}</td>
                      <td style={{ padding: '8px 10px', fontSize: 12, textAlign: 'right', fontWeight: 700 }}>{formatMoney(c.total, currency)}</td>
                      <td style={{ padding: '8px 10px', fontSize: 11 }}>{c.supplier || '—'}</td>
                      <td style={{ padding: '8px 10px', fontSize: 11, whiteSpace: 'nowrap' }}>{c.expenseDate}</td>
                      <td style={{ padding: '8px 10px' }}><ApprovalBadge s={c.approvalStatus} /></td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {editable && <button className="btn-sm" onClick={() => openEdit(c)} title="Edit">Edit</button>}
                        {editable && <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => transition(c, 'Submitted')}>Submit</button>}
                        {c.approvalStatus === 'Submitted' && canApprove && !guardSelf(c) && (
                          <>
                            <button className="btn-sm" style={{ background: '#2E6B4F', color: '#fff' }} onClick={() => transition(c, 'Approved')}>Approve</button>
                            <button className="btn-sm" style={{ background: '#C53030', color: '#fff' }} onClick={() => { setRejectId(c.id); setReason(''); }}>Reject</button>
                          </>
                        )}
                        {c.approvalStatus === 'Approved' && canRecord && (
                          <button className="btn-sm" style={{ background: '#7A3B15', color: '#fff' }} onClick={() => transition(c, 'Recorded')}>Record</button>
                        )}
                        {canEnter && c.approvalStatus !== 'Recorded' && <button className="btn-sm" onClick={() => duplicate(c)} title="Duplicate">Copy</button>}
                        {canEnter && c.approvalStatus !== 'Recorded' && c.approvalStatus !== 'Cancelled' && (
                          <button className="btn-sm" style={{ background: '#C53030', color: '#fff' }} onClick={() => transition(c, 'Cancelled', 'Cancelled by user')} title="Cancel line">Cancel</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ borderTop: '2px solid var(--card-border)', fontWeight: 700, background: 'var(--input-bg)' }}>
                  <td style={{ padding: '10px 10px', fontSize: 12 }} colSpan={5}>Totals ({summary.count} lines)</td>
                  <td style={{ padding: '10px 10px', fontSize: 12, textAlign: 'right' }}>{formatMoney(summary.taxable, currency)}</td>
                  <td style={{ padding: '10px 10px', fontSize: 12, textAlign: 'right' }}>{formatMoney(summary.vat, currency)}</td>
                  <td style={{ padding: '10px 10px', fontSize: 12, textAlign: 'right' }}>{formatMoney(summary.total, currency)}</td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* BUDGET */}
      {tab === 'budget' && selected && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12 }}>
            {[
              { l: 'Estimated', v: formatMoney(budget.estimated, currency) },
              { l: 'Approved', v: formatMoney(budget.approved, currency) },
              { l: 'Committed', v: formatMoney(budget.committed, currency) },
              { l: 'Actual', v: formatMoney(budget.actual, currency) },
              { l: 'VAT', v: formatMoney(budget.vat, currency) },
              { l: 'Remaining', v: formatMoney(budget.remaining, currency), tone: budget.remaining < 0 ? '#C53030' : '#2E6B4F' },
              { l: 'Available', v: formatMoney(budget.available, currency) },
              { l: 'Utilization', v: `${budget.utilization}%` },
            ].map(k => (
              <div data-inner-kpi key={k.l} className="card" style={{ padding: 14 }}>
                <div data-metric-label style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--muted)', fontWeight: 700 }}>{k.l}</div>
                <div data-metric-value style={{ fontSize: 18, fontWeight: 800, color: k.tone || 'var(--text-main)', marginTop: 4 }}>{k.v}</div>
              </div>
            ))}
          </div>

          {budget.overBudget && (
            <div className="card" style={{ padding: 14, borderLeft: '4px solid #C53030', color: '#C53030', fontWeight: 700 }}>
              Over budget by {formatMoney(Math.abs(budget.variance), currency)} — actual spend exceeds the approved budget.
            </div>
          )}
          {!budget.overBudget && budget.approved > 0 && budget.utilization >= cfg.warnPct && (
            <div className="card" style={{ padding: 14, borderLeft: '4px solid #A85622', color: '#A85622', fontWeight: 600 }}>
              Budget warning: {budget.utilization}% of the approved budget has been spent (threshold {cfg.warnPct}%).
            </div>
          )}

          <div className="card" style={{ padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
              <span>Actual utilization</span><span style={{ fontWeight: 700 }}>{budget.utilization}%</span>
            </div>
            <div style={{ height: 10, background: 'var(--input-bg)', borderRadius: 6, overflow: 'hidden', marginBottom: 16 }}>
              <div style={{ height: '100%', width: `${Math.min(100, budget.utilization)}%`, background: budget.overBudget ? '#C53030' : '#005172', borderRadius: 6, transition: 'width .4s' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
              <span>Committed exposure</span><span style={{ fontWeight: 700 }}>{budget.approved > 0 ? Math.round(((budget.committed) / budget.approved) * 1000) / 10 : 0}%</span>
            </div>
            <div style={{ height: 10, background: 'var(--input-bg)', borderRadius: 6, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${budget.approved > 0 ? Math.min(100, (budget.committed / budget.approved) * 100) : 0}%`, background: '#A85622', borderRadius: 6 }} />
            </div>
          </div>

          <div className="card" style={{ padding: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Cost by category</div>
            {groupByCategory(projCosts).map(g => (
              <div key={g.key} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                <span>{g.key} <span style={{ color: 'var(--muted)' }}>({g.count})</span></span>
                <span style={{ fontWeight: 600 }}>{formatMoney(g.total, currency)}</span>
              </div>
            ))}
            {projCosts.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No cost lines yet.</div>}
          </div>
        </div>
      )}

      {/* DOCUMENTS */}
      {tab === 'documents' && (
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>Project documents</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {projCosts.filter(c => c.attachmentRef).map(c => (
              <div key={c.id} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                {c.attachmentRef} <span style={{ color: 'var(--muted)' }}>— {c.description}</span>
              </div>
            ))}
            {!projCosts.some(c => c.attachmentRef) && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No documents attached to cost lines.</div>}
          </div>
        </div>
      )}

      {/* APPROVALS */}
      {tab === 'approvals' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12 }}>
            <span>Pending: <strong style={{ color: '#A85622' }}>{projCosts.filter(c => c.approvalStatus === 'Submitted').length}</strong></span>
            <span>Approved: <strong style={{ color: '#005172' }}>{projCosts.filter(c => c.approvalStatus === 'Approved').length}</strong></span>
            <span>Recorded: <strong style={{ color: '#2E6B4F' }}>{projCosts.filter(c => c.approvalStatus === 'Recorded').length}</strong></span>
            <span>Rejected: <strong style={{ color: '#C53030' }}>{projCosts.filter(c => c.approvalStatus === 'Rejected').length}</strong></span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>
            Rules: employees submit · PM/Manager approves (no self-approval) · Finance records invoice/VAT/payment.
          </div>
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
                {['Date', 'Action', 'Actor', 'Role', 'Reference', 'Reason'].map(h => (
                  <th key={h} style={{ textAlign: 'left', padding: '10px 12px', fontSize: 10, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {projApprovals.length === 0 && <tr><td colSpan={6} style={{ padding: 24, textAlign: 'center', color: 'var(--text-sub)', fontSize: 12 }}>No approval history.</td></tr>}
                {projApprovals.map(a => (
                  <tr key={a.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '8px 12px', fontSize: 11, whiteSpace: 'nowrap' }}>{(a.date || '').slice(0, 16).replace('T', ' ')}</td>
                    <td style={{ padding: '8px 12px' }}><ApprovalBadge s={a.action as ProjectApprovalStatus} /></td>
                    <td style={{ padding: '8px 12px', fontSize: 12 }}>{a.actor}</td>
                    <td style={{ padding: '8px 12px', fontSize: 11 }}>{a.actorRole}</td>
                    <td style={{ padding: '8px 12px', fontSize: 11 }}>{a.refType} · {(a.refId || '').slice(0, 12)}</td>
                    <td style={{ padding: '8px 12px', fontSize: 11, color: 'var(--text-sub)' }}>{a.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ACTIVITY */}
      {tab === 'activity' && (
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>Activity trail</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {projActivity.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No activity recorded.</div>}
            {projActivity.map(a => (
              <div key={a.id} style={{ display: 'flex', gap: 10, fontSize: 12 }}>
                <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap', fontSize: 11 }}>{a.date.slice(0, 16).replace('T', ' ')}</span>
                <span><strong>{a.user}</strong> — {a.action}{a.details ? `: ${a.details}` : ''}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* REPORTS */}
      {tab === 'reports' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
           <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
             <button className="btn-sm" onClick={() => exportCsv(projCosts)}>Export all to CSV</button>
             <button className="btn-sm" onClick={() => exportExcel(projCosts)}>Export all to Excel</button>
             <button className="btn-sm" onClick={() => exportPdf(projCosts)}>Export all to PDF</button>
           </div>
          {[
            { title: 'Budget vs Actual', rows: groupByCategory(projCosts) },
            { title: 'Cost by supplier', rows: groupBySupplier(projCosts) },
            { title: 'Cost by month', rows: groupByMonth(projCosts) },
          ].map(block => (
            <div key={block.title} className="card" style={{ padding: 16 }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>{block.title}</div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr style={{ borderBottom: '1px solid var(--card-border)' }}>
                  <th style={{ textAlign: 'left', padding: '6px 0', fontSize: 10, color: 'var(--text-sub)', textTransform: 'uppercase' }}>Key</th>
                  <th style={{ textAlign: 'right', padding: '6px 0', fontSize: 10, color: 'var(--text-sub)', textTransform: 'uppercase' }}>Lines</th>
                  <th style={{ textAlign: 'right', padding: '6px 0', fontSize: 10, color: 'var(--text-sub)', textTransform: 'uppercase' }}>VAT</th>
                  <th style={{ textAlign: 'right', padding: '6px 0', fontSize: 10, color: 'var(--text-sub)', textTransform: 'uppercase' }}>Total</th>
                </tr></thead>
                <tbody>
                  {block.rows.length === 0 && <tr><td colSpan={4} style={{ padding: 12, fontSize: 12, color: 'var(--text-sub)' }}>No data.</td></tr>}
                  {block.rows.map(g => (
                    <tr key={g.key} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '6px 0', fontSize: 12 }}>{g.key}</td>
                      <td style={{ padding: '6px 0', fontSize: 12, textAlign: 'right' }}>{g.count}</td>
                      <td style={{ padding: '6px 0', fontSize: 12, textAlign: 'right' }}>{formatMoney(g.vat, currency)}</td>
                      <td style={{ padding: '6px 0', fontSize: 12, textAlign: 'right', fontWeight: 600 }}>{formatMoney(g.total, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {/* COST LINE MODAL */}
      <Modal open={showForm} onClose={() => setShowForm(false)} title={editId ? 'Edit price line' : 'Enter price'} size="lg"
        footer={<>
          <button className="btn-sm" onClick={() => setShowForm(false)}>Cancel</button>
          <button className="btn-primary" onClick={saveCost}>{editId ? 'Save changes' : 'Add price line'}</button>
        </>}>
        <form onSubmit={submitForm} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="form-label">Description</label>
            <input className="form-input" required value={cf.description} onChange={e => setCf({ ...cf, description: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Expense category</label>
            <select className="form-select" value={cf.category} onChange={e => setCf({ ...cf, category: e.target.value })}>
              {cfg.categories.map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label">Supplier</label>
            <input className="form-input" value={cf.supplier} onChange={e => setCf({ ...cf, supplier: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Quantity</label>
            <input className="form-input" type="number" min="0" step="any" value={cf.qty} onChange={e => setCf({ ...cf, qty: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Unit of measure</label>
            <select className="form-select" value={cf.uom} onChange={e => setCf({ ...cf, uom: e.target.value })}>
              {cfg.uoms.map(u => <option key={u}>{u}</option>)}
            </select>
          </div>
          <div>
            <label className="form-label">Unit price</label>
            <input className="form-input" type="number" min="0" step="any" value={cf.unitPrice} onChange={e => setCf({ ...cf, unitPrice: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Discount %</label>
            <input className="form-input" type="number" min="0" max="100" step="any" value={cf.discountPct} onChange={e => setCf({ ...cf, discountPct: e.target.value })} />
          </div>
          <div>
            <label className="form-label">VAT %</label>
            <input className="form-input" type="number" min="0" step="any" value={cf.vatPct} onChange={e => setCf({ ...cf, vatPct: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Expense date</label>
            <input className="form-input" type="date" value={cf.expenseDate} onChange={e => setCf({ ...cf, expenseDate: e.target.value })} />
          </div>
          <div>
            <label className="form-label">PO / Invoice ref</label>
            <input className="form-input" value={cf.poRef} placeholder="PO" onChange={e => setCf({ ...cf, poRef: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Invoice ref</label>
            <input className="form-input" value={cf.invoiceRef} onChange={e => setCf({ ...cf, invoiceRef: e.target.value })} />
          </div>
          <div>
            <label className="form-label">Payment status</label>
            <select className="form-select" value={cf.paymentStatus} onChange={e => setCf({ ...cf, paymentStatus: e.target.value as ProjectPaymentStatus })}>
              {PAYMENT_STATUSES.map(p => <option key={p}>{p}</option>)}
            </select>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label className="form-label">Notes</label>
            <input className="form-input" value={cf.notes} onChange={e => setCf({ ...cf, notes: e.target.value })} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <FileUpload files={files} setFiles={setFiles} />
          </div>
          <div style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, background: 'var(--input-bg)', padding: 12, borderRadius: 8 }}>
            {[
              { l: 'Subtotal', v: formatMoney(preview.subtotal, currency) },
              { l: 'Discount', v: formatMoney(preview.discountAmount, currency) },
              { l: 'VAT', v: formatMoney(preview.vatAmount, currency) },
              { l: 'Total', v: formatMoney(preview.total, currency) },
            ].map(x => (
              <div key={x.l}>
                <div style={{ fontSize: 10, color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 700 }}>{x.l}</div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{x.v}</div>
              </div>
            ))}
          </div>
          {cfg.threshold > 0 && preview.total >= cfg.threshold && (
            <div style={{ gridColumn: '1 / -1', fontSize: 11, color: '#A85622', fontWeight: 600 }}>
              Total {formatMoney(preview.total, currency)} meets the approval threshold ({formatMoney(cfg.threshold, currency)}) — manager approval required.
            </div>
          )}
        </form>
      </Modal>

      {/* REJECT MODAL */}
      <Modal open={!!rejectId} onClose={() => setRejectId(null)} title="Reject price line" size="sm"
        footer={<>
          <button className="btn-sm" onClick={() => setRejectId(null)}>Cancel</button>
          <button className="btn-sm" style={{ background: '#C53030', color: '#fff' }} disabled={!reason.trim()}
            onClick={() => {
              const c = projectCosts.find(x => x.id === rejectId);
              if (c) transition(c, 'Rejected', reason.trim());
              setRejectId(null); setReason('');
            }}>Confirm rejection</button>
        </>}>
        <label className="form-label">Reason (required)</label>
        <textarea className="form-input" rows={3} value={reason} onChange={e => setReason(e.target.value)} />
      </Modal>
    </div>
  );
}
