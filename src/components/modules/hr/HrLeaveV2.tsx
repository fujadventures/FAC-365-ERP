'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { LeaveRequest } from '@/types';

const TONE: Record<string, Tone> = { Pending: 'at', 'Manager Approved': 'in', Approved: 'ok', Rejected: 'cr', Cancelled: 'nu' };

function clashCheck(r: LeaveRequest, all: LeaveRequest[]) {
  const others = all.filter(x => x.id !== r.id && x.dept === r.dept && x.status !== 'Rejected');
  const overlap = others.some(x => !(String(r.to) < String(x.from) || String(r.from) > String(x.to)));
  return overlap ? 'Clash' : 'Clear';
}

export default function HrLeaveV2({ requests, balances, isHRAdmin, canManagerSign, onApprove, onHrReview, onReject, onNew }: {
  requests: LeaveRequest[]; balances: Record<string, any>; isHRAdmin: boolean; canManagerSign: (id: string) => boolean;
  onApprove: (r: LeaveRequest) => void; onHrReview: (r: LeaveRequest) => void; onReject: (r: LeaveRequest) => void; onNew: () => void;
}) {
  const rows = useMemo(() => requests || [], [requests]);
  const config: PageConfig<LeaveRequest> = {
    title: 'Leave Management',
    purpose: 'Leave requests, balances and calendar.',
    note: 'Clash rule: at most 2 people from the same team away on the same day. Peak season 15 Dec – 15 Jan needs GM approval.',
    crumb: 'Leave',
    home: { label: 'HR', href: '/hr' },
    icon: 'cal',
    listTitle: 'Leave Requests',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'empName', label: 'Employee', kind: 'person' },
      { key: 'type', label: 'Leave Type' },
      { key: 'from', label: 'From', kind: 'date' },
      { key: 'to', label: 'To', kind: 'date' },
      { key: 'days', label: 'Days', kind: 'num', value: r => String(r.days ?? '') },
      { key: 'balanceAfter', label: 'Balance After', value: r => { const b = balances?.[r.empId]; if (!b) return '—'; const bucket = (k:string)=>{const x=b[k]; return x?Math.max(0,Number(x.total||0)-Number(x.used||0)-Number(x.pending||0)):null;}; const k = /annual/i.test(r.type)?'annual':/sick/i.test(r.type)?'sick':/matern/i.test(r.type)?'maternity':/unpaid/i.test(r.type)?'unpaid':'annual'; const v=bucket(k); return v===null?'—':String(v); } },
      { key: 'clash', label: 'Clash Check', value: r => clashCheck(r, rows) },
      { key: 'status', label: 'Status', kind: 'status' },
      { key: 'dept', label: 'Department' },
      { key: 'id', label: 'Reference', kind: 'ref', value: r => String(r.id) },
      { key: 'reason', label: 'Reason', value: r => String(r.reason || '—') },
      { key: 'manager', label: 'Manager Approval', value: r => r.managerApproval ? `${r.managerApproval.by} · ${r.managerApproval.date}` : 'Pending' },
      { key: 'hr', label: 'HR Review', value: r => r.hrReview ? `${r.hrReview.by} · ${r.hrReview.date}` : 'Pending' },
    ],
    statusTone: TONE,
    kpis: rs => [
      { label: 'Requests', value: String(rs.length), note: 'Total requests', tone: 'ok' as const, icon: 'cal' as const },
      { label: 'Pending', value: String(rs.filter(r=>r.status==='Pending').length), note: 'Waiting approval', tone: 'at' as const, icon: 'clock' as const },
      { label: 'Manager Approved', value: String(rs.filter(r=>r.status==='Manager Approved').length), note: 'Awaiting HR review', tone: 'in' as const, icon: 'check' as const },
      { label: 'Approved', value: String(rs.filter(r=>r.status==='Approved').length), note: 'Approved', tone: 'ok' as const, icon: 'check' as const },
      { label: 'Rejected', value: String(rs.filter(r=>r.status==='Rejected').length), note: 'Rejected', tone: 'cr' as const, icon: 'alert' as const },
      { label: 'Clash Alerts', value: String(rs.filter(r => clashCheck(r, rs) === 'Clash').length), note: 'Same-team overlap', tone: 'cr' as const, icon: 'alert' as const },
    ],
    tabs: [
      { label: 'Leave Requests', match: () => true },
      { label: 'Leave Balances', match: () => false },
      { label: 'Team Calendar', match: () => false },
      { label: 'UAE Leave Rules', match: () => false },
    ],
    panels: rs => [
      <article key="req" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg></span><div><h3>Leave Requests</h3><p>All requests</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.length} request(s)</div></article>,
      <article key="bal" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/></svg></span><div><h3>Leave Balances</h3><p>Entitlements</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{Object.keys(balances||{}).length} employee(s) with balances</div></article>,
      <article key="cal" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg></span><div><h3>HR Calendar</h3><p>Team leave calendar</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>See calendar view</div></article>,
      <article key="rules" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8"/></svg></span><div><h3>Leave rules used by the system</h3><p>UAE rules</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>Configured in HR settings</div></article>,
    ],
    flow: ['Pending', 'Manager Approved', 'Approved'],
    actions: [
      { label: 'Approve', tone: 'primary', show: r => r.status === 'Pending' && canManagerSign(r.empId), run: r => onApprove(r) },
      { label: 'HR Review', tone: 'primary', show: r => r.status === 'Manager Approved' && isHRAdmin, run: r => onHrReview(r) },
      { label: 'Reject', tone: 'danger', show: r => r.status === 'Pending' && canManagerSign(r.empId), run: r => onReject(r) },
    ],
    history: r => {
      const h = [{ title: 'Request submitted', meta: `${r.submittedBy || ''} · ${r.submittedDate || ''}`.trim() }];
      if (r.managerApproval) h.push({ title: 'Manager approved', meta: `${r.managerApproval.by} · ${r.managerApproval.date}` });
      if (r.hrReview) h.push({ title: 'HR reviewed', meta: `${r.hrReview.by} · ${r.hrReview.date}` });
      if (r.status === 'Rejected') h.push({ title: 'Rejected', meta: '' });
      return h;
    },
    onCreate: onNew,
    createLabel: 'New Leave',
    idOf: r => String(r.id),
    statusOf: r => String(r.status || 'Pending'),
    searchText: r => [r.empName,r.dept,r.type,r.status,r.reason,r.id].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Leave Management"><PageV2 config={config} rows={rows} /></ProtoV2>;
}
