'use client';
import { useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';

type Row = any;
const TONE: Record<string, Tone> = { Draft: 'nu', Submitted: 'at', Approved: 'ok', Rejected: 'cr', 'Pending Approval': 'at' };

export default function HrBudgetV2() {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => { fetch('/api/budgets').then(r=>r.ok?r.json():[]).then(d=>{ const arr = Array.isArray(d)?d:(d?.budgets||d?.rows||[]); setRows(arr.filter((b:any)=>!b.department || b.department==='HR' || b.department==='Human Resources')); }).catch(()=>{}); }, []);

  const config: PageConfig<Row> = {
    title: 'Enterprise Budget',
    purpose: 'Department budget requests and approvals.',
    crumb: 'Budget',
    home: { label: 'HR', href: '/hr' },
    icon: 'wallet',
    listTitle: 'Budget Register',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'id', label: 'Budget ID', kind: 'ref', value: r => String(r.budgetId || r.id || '—') },
      { key: 'title', label: 'Title', value: r => String(r.title || r.name || '—') },
      { key: 'year', label: 'Year', value: r => String(r.year || r.fiscalYear || '—') },
      { key: 'period', label: 'Period', value: r => String(r.period || r.quarter || '—') },
      { key: 'type', label: 'Type', value: r => String(r.type || r.budgetType || '—') },
      { key: 'items', label: 'Items', kind: 'num', value: r => String(Array.isArray(r.items) ? r.items.length : (r.itemCount ?? '—')) },
      { key: 'total', label: 'Total (AED)', kind: 'money', value: r => String(Number(r.total || r.totalAmount || r.amount || 0)) },
      { key: 'status', label: 'Status', kind: 'status', value: r => String(r.status || 'Draft') },
      { key: 'currency', label: 'Currency', value: r => String(r.currency || 'AED') },
      { key: 'costCenter', label: 'Cost Center', value: r => String(r.costCenter || r.costCentre || '—') },
      { key: 'employee', label: 'Employee', value: r => String(r.employee || r.requestedBy || r.createdBy || '—') },
      { key: 'manager', label: 'Manager', value: r => String(r.manager || r.approver || '—') },
    ],
    statusTone: TONE,
    kpis: rs => [
      { label: 'Total Budgets', value: String(rs.length), note: 'All budgets', tone: 'ok' as const, icon: 'wallet' as const },
      { label: 'Grand Total', value: `AED ${Math.round(rs.reduce((s,r)=>s+Number(r.total||r.totalAmount||r.amount||0),0)).toLocaleString('en-US')}`, note: 'Total amount', tone: 'in' as const, icon: 'wallet' as const },
      { label: 'Approved', value: String(rs.filter(r=>r.status==='Approved').length), note: 'Approved', tone: 'ok' as const, icon: 'check' as const },
      { label: 'Pending Approval', value: String(rs.filter(r=>String(r.status).includes('Submit')||String(r.status).includes('Pending')).length), note: 'Waiting', tone: 'at' as const, icon: 'clock' as const },
    ],
    panels: rs => [<article key="reg" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/></svg></span><div><h3>Budget Register</h3><p>HR budgets</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.length} budget(s)</div></article>],
    flow: ['Draft', 'Submitted', 'Approved'],
    idOf: r => String(r.id || r.budgetId || Math.random()),
    statusOf: r => String(r.status || 'Draft'),
    searchText: r => [r.budgetId,r.id,r.title,r.name,r.status].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Enterprise Budget"><PageV2 config={config} rows={rows} /></ProtoV2>;
}
