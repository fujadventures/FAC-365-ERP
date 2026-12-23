'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';

type Row = any;
const TONE: Record<string, Tone> = { Pending: 'at', Approved: 'ok', Completed: 'ok', Rejected: 'cr', 'HR Processing': 'in', 'Manager Approved': 'in', Submitted: 'at', Draft: 'nu' };

export default function HrMyHrV2({ requests, payslips, leaveBalance, employee, onRequestLeave, onSalaryCertificate, onProfile }: { requests: any[]; payslips: any[]; leaveBalance: any; employee: any; onRequestLeave?: () => void; onSalaryCertificate?: () => void; onProfile?: () => void }) {
  const rows = useMemo(() => (requests || []).map((r: any) => ({
    ...r,
    reference: r.reqNo || r.id || '—',
    type: r.type || '—',
    detail: r.subject || r.details || r.description || '—',
    submitted: r.submittedDate || r.date || '',
    status: r.status || 'Pending',
  })), [requests]);

  const annualLeft = leaveBalance ? Math.max(0, Number(leaveBalance.annual?.total || 0) - Number(leaveBalance.annual?.used || 0) - Number(leaveBalance.annual?.pending || 0)) : '—';
  const sickLeft = leaveBalance ? Math.max(0, Number(leaveBalance.sick?.total || 0) - Number(leaveBalance.sick?.used || 0) - Number(leaveBalance.sick?.pending || 0)) : '—';
  const nextPay = (payslips || [])[0]?.paymentDate || (payslips || [])[0]?.date || '—';
  const openReqs = (requests || []).filter((r: any) => !['Completed','Closed','Rejected'].includes(r.status)).length;

  const config: PageConfig<Row> = {
    title: 'My HR',
    purpose: 'My requests, payslips and leave balance.',
    crumb: 'My HR',
    home: { label: 'HR', href: '/hr' },
    icon: 'user',
    listTitle: 'My Requests',
    listSub: 'Click a row to open it',
    extraButtons: [
      ...(onProfile ? [{ label: 'My profile', icon: 'user' as const, run: onProfile }] : []),
      { label: 'Salary certificate', icon: 'file', run: () => onSalaryCertificate?.() },
      { label: 'Request leave', icon: 'cal', run: () => onRequestLeave?.() },
    ],
    columns: [
      { key: 'reference', label: 'Reference', kind: 'ref', value: r => String(r.reference || r.reqNo || r.id || '—') },
      { key: 'type', label: 'Type', value: r => String(r.type || '—') },
      { key: 'detail', label: 'Detail', value: r => String(r.detail || r.subject || r.details || '—') },
      { key: 'submitted', label: 'Submitted', kind: 'date', value: r => String(r.submitted || r.submittedDate || '') },
      { key: 'status', label: 'Status', kind: 'status', value: r => String(r.status || 'Pending') },
    ],
    statusTone: TONE,
    kpis: () => [
      { label: 'Annual Leave Left', value: String(annualLeft), note: 'Days available', tone: 'ok' as const, icon: 'cal' as const },
      { label: 'Sick Leave Left', value: String(sickLeft), note: 'Days available', tone: 'in' as const, icon: 'clock' as const },
      { label: 'Next Payday', value: String(nextPay), note: 'Upcoming pay', tone: 'ok' as const, icon: 'wallet' as const },
      { label: 'Open Requests', value: String(openReqs), note: 'In progress', tone: 'at' as const, icon: 'file' as const },
      { label: 'Emirates ID', value: String(employee?.emiratesId || '—'), note: 'Your ID', tone: 'nu' as const, icon: 'file' as const },
    ],
    tabs: [
      { label: 'My Requests', match: () => true },
      { label: 'Payslips', match: () => false },
      { label: 'Leave Balance', match: () => false },
    ],
    panels: () => [
      <article key="req" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/></svg></span><div><h3>My Requests</h3><p>Your requests</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{(requests||[]).length} request(s)</div></article>,
      <article key="pay" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg></span><div><h3>My Payslips</h3><p>Recent payslips</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{(payslips||[]).length} payslip(s)</div></article>,
      <article key="bal" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg></span><div><h3>My leave balance — 2026</h3><p>Leave balance</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>Annual: {String(annualLeft)} · Sick: {String(sickLeft)}</div></article>,
    ],
    idOf: r => String(r.id || r.reqNo || Math.random()),
    statusOf: r => String(r.status || 'Pending'),
    searchText: r => [r.reference,r.type,r.detail,r.status].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="My HR"><PageV2 config={config} rows={rows} /></ProtoV2>;
}
