'use client';

import { useMemo, useState } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';


interface Col { key: string; label: string }
interface ReportDef {
  key: string; label: string; desc: string; icon: string; color: string;
  cols: Col[]; rows: () => { [k: string]: unknown }[]; empty: string;
}

const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));

export default function ReportsPanel() {
  const state = useERP();
  const [open, setOpen] = useState<ReportDef | null>(null);
  const [query, setQuery] = useState('');

  const reports: ReportDef[] = useMemo(() => [
    {
      key: 'employees', label: 'Employees & HR', desc: 'Workforce by department, role and status', icon: 'M10 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM2 17c0-3 2.5-5 5-5s5 2 5 5', color: '#005172',
      cols: [{ key: 'name', label: 'Name' }, { key: 'dept', label: 'Department' }, { key: 'role', label: 'Role' }, { key: 'status', label: 'Status' }, { key: 'employeeId', label: 'Emp ID' }],
      rows: () => (state.employees || []).map((r: any) => ({ name: r.name, dept: r.dept, role: r.role, status: r.status, employeeId: r.employeeId })),
      empty: 'No employee records yet',
    },
    {
      key: 'assets', label: 'Assets & Inventory', desc: 'Equipment by status, category and department', icon: 'M3 7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v1h1a2 2 0 0 1 2 2v5h-5M2 12h8', color: '#2E6B4F',
      cols: [{ key: 'name', label: 'Asset' }, { key: 'cat', label: 'Category' }, { key: 'dept', label: 'Department' }, { key: 'status', label: 'Status' }, { key: 'value', label: 'Value (AED)' }, { key: 'location', label: 'Location' }],
      rows: () => (state.assets || []).map((r: any) => ({ name: r.name, cat: r.cat, dept: r.dept, status: r.status, value: r.value, location: r.location })),
      empty: 'No asset records yet',
    },
    {
      key: 'projects', label: 'Projects & Tasks', desc: 'Delivery by status, priority and lead', icon: 'M3 4h14l2 4H5zM3 12h14l2 4H5zM4 8v4M18 8v4', color: '#0A3E56',
      cols: [{ key: 'name', label: 'Project' }, { key: 'dept', label: 'Department' }, { key: 'lead', label: 'Lead' }, { key: 'status', label: 'Status' }, { key: 'progress', label: 'Progress %' }, { key: 'budget', label: 'Budget' }],
      rows: () => (state.projects || []).map((r: any) => ({ name: r.name, dept: r.dept, lead: r.lead, status: r.status, progress: r.progress, budget: r.budget })),
      empty: 'No project records yet',
    },
    {
      key: 'finance', label: 'Finance & LPOs', desc: 'Budgets vs spend and purchase orders', icon: 'M3 7l3-3 3 3-3 3zm5 4l3-3 3 3-3 3zM3 14l3-3 3 3-3 3z', color: '#A85622',
      cols: [{ key: 'ref', label: 'Reference' }, { key: 'dept', label: 'Department' }, { key: 'status', label: 'Status' }, { key: 'amount', label: 'Amount (AED)' }],
      rows: () => {
        const rows: { ref: string; dept: string; status: string; amount: unknown }[] =
          (state.lpoData || []).map((l: any) => ({ ref: `LPO ${l.lpoNo || l.id}`, dept: l.dept, status: l.status, amount: l.amount }));
        (state.budgetData || []).forEach((b: any) => rows.push({ ref: `Budget ${b.id}`, dept: b.dept, status: `${b.allocated ?? ''}/${b.spent ?? ''}`, amount: b.remaining }));
        return rows;
      },
      empty: 'No finance records yet',
    },
    {
      key: 'requests', label: 'Requests & Approvals', desc: 'Service requests by department and status', icon: 'M4 5h16v3H4zM4 11h16M4 15h10v4H4z', color: '#C9A124',
      cols: [{ key: 'id', label: 'ID' }, { key: 'title', label: 'Title' }, { key: 'dept', label: 'Department' }, { key: 'status', label: 'Status' }, { key: 'date', label: 'Date' }],
      rows: () => (state.requests || []).map((r: any) => ({ id: r.id, title: r.title || r.type, dept: r.submittedDept || r.dept, status: r.status, date: r.date || r.submittedDate })),
      empty: 'No requests yet',
    },
    {
      key: 'training', label: 'Training & Courses', desc: 'Programs by status and enrolment', icon: 'M12 6v6l4 2M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', color: '#006B97',
      cols: [{ key: 'title', label: 'Course' }, { key: 'provider', label: 'Provider' }, { key: 'dept', label: 'Department' }, { key: 'status', label: 'Status' }, { key: 'enrolled', label: 'Enrolled' }],
      rows: () => (state.courses || []).map((c: any) => ({ title: c.title, provider: c.provider, dept: c.dept, status: c.status, enrolled: c.enrolled })),
      empty: 'No courses yet',
    },
    {
      key: 'permits', label: 'Permits & Licences', desc: 'Permits by type and expiry', icon: 'M6 3h8l4 4v14H6zM14 3v4h4M8 11h8M8 15h8M8 7h2', color: '#C98A1B',
      cols: [{ key: 'permitNo', label: 'Permit No' }, { key: 'type', label: 'Type' }, { key: 'company', label: 'Company' }, { key: 'status', label: 'Status' }, { key: 'expiryDate', label: 'Expiry' }],
      rows: () => (state.permits || []).map((r: any) => ({ permitNo: r.permitNo, type: r.type, company: r.company, status: r.status, expiryDate: r.expiryDate })),
      empty: 'No permits yet',
    },
    {
      key: 'marketing', label: 'Marketing & Campaigns', desc: 'Campaigns, posts and engagement', icon: 'M3 9l6-5 4 3 4-5 1 2-5 6-4-3-6 5zM3 17h18M6 21l3-5M18 21l-3-5', color: '#C46A35',
      cols: [{ key: 'name', label: 'Campaign' }, { key: 'status', label: 'Status' }, { key: 'budget', label: 'Budget' }, { key: 'spent', label: 'Spent' }, { key: 'startDate', label: 'Start' }],
      rows: () => (state.campaigns || []).map((c: any) => ({ name: c.name, status: c.status, budget: c.budget, spent: c.spent, startDate: c.startDate })),
      empty: 'No campaigns yet',
    },
  ], [state]);

  /* The hub's own action line: search narrows the cards and the pair on the
     same line writes out the register of what this hub can report on. */
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? reports.filter(r => `${r.label} ${r.desc}`.toLowerCase().includes(q)) : reports;
  }, [reports, query]);
  useFinanceReport(() => financeReport('Reports', shown, [
    ['Report', (r: ReportDef) => r.label],
    ['Records', (r: ReportDef) => r.rows().length],
    ['Covers', (r: ReportDef) => r.desc],
  ]));

  const exportCsv = (rep: ReportDef) => {
    const rows = rep.rows();
    if (!rows.length) return;
    const esc = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [rep.cols.map(c => c.label).join(',')];
    for (const r of rows) lines.push(rep.cols.map(c => esc(r[c.key])).join(','));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${rep.key}-report.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };

  const print = (rep: ReportDef) => {
    const w = window.open('', '_blank');
    if (!w) return;
    const rows = rep.rows();
    w.document.write(`<html><head><title>${rep.label} — Report</title><style>body{font-family:sans-serif;padding:24px}h2{margin:0 0 4px}p{color:#666;margin:0 0 16px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:7px 9px;border-bottom:1px solid #ddd}th{background:#f3f4f6}</style></head><body>`);
    w.document.write(`<h2>${rep.label}</h2><p>${rep.desc} · generated ${new Date().toLocaleString()}</p>`);
    if (rows.length) {
      w.document.write('<table><thead><tr>' + rep.cols.map(c => `<th>${c.label}</th>`).join('') + '</tr></thead><tbody>');
      for (const r of rows) w.document.write('<tr>' + rep.cols.map(c => `<td>${show(r[c.key])}</td>`).join('') + '</tr>');
      w.document.write('</tbody></table>');
    } else {
      w.document.write(`<p>${rep.empty}</p>`);
    }
    w.document.write('</body></html>');
    w.document.close();
    w.print();
  };

  return (
    <div>
      <ModuleHeader moduleId="reports" />

      <PageActionBar title="Reports" count={shown.length}>
        <ActionSearch value={query} onChange={setQuery} placeholder="Search reports…" />
        {query && <button type="button" className="btn-sm btn-outline" onClick={() => setQuery('')}>Clear</button>}
      </PageActionBar>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))', gap: 12 }}>
        {shown.map(rep => {
          const count = rep.rows().length;
          return (
            <div key={rep.key} className="card" style={{ padding: 16, cursor: 'pointer', borderLeft: `4px solid ${rep.color}`, transition: 'transform .12s ease' }}
              onClick={() => setOpen(rep)}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                <svg viewBox="0 0 20 20" fill="none" stroke={rep.color} strokeWidth="1.5" width="22" height="22"><path d={rep.icon} /></svg>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5, color: '#0B2B3B' }}>{rep.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 1 }}>{count} rows · open report</div>
                </div>
              </div>
              <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 10 }}>{rep.desc}</div>
            </div>
          );
        })}
      </div>

      {open && (
        <div className="modal-overlay" onClick={() => setOpen(null)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 860, maxWidth: '92vw', display: 'flex', flexDirection: 'column', maxHeight: '82vh' }}>
            <div className="form-head" style={{ alignItems: 'center' }}>
              <div>
                <div className="form-title">{open.label} — {open.rows().length} records</div>
                <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>{open.desc}</div>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button className="btn btn-sm" onClick={() => exportCsv(open)}>Export CSV</button>
                <button className="btn btn-sm" onClick={() => print(open)}>Print</button>
                <button className="form-close" onClick={() => setOpen(null)}>✕</button>
              </div>
            </div>
            <div className="form-body" style={{ overflow: 'auto', padding: '14px 18px' }}>
              <div className="table-wrap" style={{ maxHeight: '58vh', overflow: 'auto' }}>
                <table className="table">
                  <thead><tr>{open.cols.map(c => <th key={c.key}>{c.label}</th>)}</tr></thead>
                  <tbody>
                    {open.rows().map((r, i) => (
                      <tr key={i}>{open.cols.map(c => <td key={c.key} style={{ fontSize: 12 }}>{show(r[c.key])}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
                {!open.rows().length && <div style={{ padding: 26, textAlign: 'center', color: 'var(--fac-text-mute)', fontSize: 13 }}>{open.empty}</div>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}