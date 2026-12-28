'use client';

import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { HRServiceRequest } from '@/types';
import { navigateTo } from '@/lib/erp-routes';

const TONE: Record<string, Tone> = { Pending: 'at', 'Manager Approved': 'in', 'HR Processing': 'in', Completed: 'ok', Rejected: 'cr', Cancelled: 'nu' };

function pick<T extends object>(row: T, keys: string[], fallback = ''): string {
  const r = row as Record<string, unknown>;
  for (const k of keys) { const v = r[k]; if (v !== undefined && v !== null && v !== '') return String(v); }
  return fallback;
}

type Row = HRServiceRequest & Record<string, unknown>;

export default function HrRequestsV2({ requests, onNew, onApproveManager, onHrProcess, onComplete, onReject, canManagerSign, isHRAdmin }: {
  requests: HRServiceRequest[];
  onNew: () => void;
  onApproveManager: (r: HRServiceRequest) => void;
  onHrProcess: (r: HRServiceRequest) => void;
  onComplete: (r: HRServiceRequest) => void;
  onReject: (r: HRServiceRequest) => void;
  canManagerSign: (empId: string) => boolean;
  isHRAdmin: boolean;
}) {
  const rows = useMemo(() => (requests || []) as Row[], [requests]);

  const config: PageConfig<Row> = {
    title: 'Requests & Letters',
    purpose: 'Service and document requests in one place.',
    crumb: 'Requests & Letters',
    home: { label: 'HR', href: '/hr' },
    icon: 'file',
    listTitle: 'Service Requests',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'id', label: 'Reference', kind: 'ref', value: r => pick(r, ['id']) },
      { key: 'empName', label: 'Employee', kind: 'person', value: r => pick(r, ['empName']) },
      { key: 'dept', label: 'Department', value: r => pick(r, ['dept']) },
      { key: 'type', label: 'Request Type', value: r => pick(r, ['type']) },
      { key: 'submittedDate', label: 'Submitted', kind: 'date', value: r => pick(r, ['submittedDate', 'date']) },
      { key: 'status', label: 'Status', kind: 'status', value: r => pick(r, ['status']) },
      { key: 'details', label: 'Details', value: r => pick(r, ['details', 'notes', 'reason'], '—') },
      { key: 'completedDate', label: 'Completed', kind: 'date', value: r => pick(r, ['completedDate'], '—') },
      { key: 'managerApproval', label: 'Manager Approval', value: r => { const m = (r as any).managerApproval; return m ? `${m.by || ''} ${m.date || ''}`.trim() : '—'; } },
      { key: 'hrApproval', label: 'HR Approval', value: r => { const m = (r as any).hrApproval; return m ? `${m.by || ''} ${m.date || ''}`.trim() : '—'; } },
    ],
    statusTone: TONE,
    kpis: rs => [
      { label: 'Total', value: String(rs.length), note: 'All requests', tone: 'ok' as Tone, icon: 'file' as const },
      { label: 'Pending', value: String(rs.filter(r => r.status === 'Pending').length), note: 'Waiting for action', tone: 'at' as Tone, icon: 'clock' as const },
      { label: 'Approved', value: String(rs.filter(r => r.status === 'Manager Approved' || r.status === 'HR Processing').length), note: 'In progress', tone: 'in' as Tone, icon: 'check' as const },
      { label: 'Rejected', value: String(rs.filter(r => r.status === 'Rejected').length), note: 'Rejected', tone: 'cr' as Tone, icon: 'x' as const },
      { label: 'Completed', value: String(rs.filter(r => r.status === 'Completed').length), note: 'Done', tone: 'ok' as Tone, icon: 'check' as const },
    ],
    tabs: [
      { label: 'Service Requests', match: () => true },
      { label: 'Document Requests', match: () => true },
      { label: 'Pending', match: r => r.status === 'Pending' },
      { label: 'Manager Approved', match: r => r.status === 'Manager Approved' },
      { label: 'HR Processing', match: r => r.status === 'HR Processing' },
      { label: 'Completed', match: r => r.status === 'Completed' },
      { label: 'Rejected', match: r => r.status === 'Rejected' },
      { label: 'My Requests', match: () => true },
      { label: 'All Requests', match: () => true },
    ],
    panels: rs => [
      <article key="svc" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/></svg></span><div><h3>Service Requests</h3><p>Live service requests</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>{rs.length} total</div></article>,
      <article key="doc" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg></span><div><h3>Document Requests</h3><p>Document requests (see Doc Requests page)</p></div></header><div style={{fontSize:13,color:'#6b6464'}}>Managed in Doc Requests</div></article>,
    ],
    flow: ['Pending', 'Manager Approved', 'HR Processing', 'Completed'],
    actions: [
      { label: 'Open the profile', tone: 'primary', show: r => r.type === 'Data Update' && isHRAdmin && !['Completed', 'Rejected'].includes(String(r.status)), run: r => navigateTo('/hr/employees?employee=' + encodeURIComponent(String(r.empId))) },
      { label: 'Approve (Manager)', tone: 'primary', show: r => r.status === 'Pending' && !!r.requiresManager && canManagerSign(String(r.empId || '')), run: r => onApproveManager(r) },
      { label: 'HR Process', tone: 'secondary', show: r => ((r.status === 'Pending' && !r.requiresManager) || r.status === 'Manager Approved') && isHRAdmin, run: r => onHrProcess(r) },
      { label: 'Complete', tone: 'primary', show: r => ((r.status === 'Pending' && !r.requiresManager) || r.status === 'Manager Approved' || r.status === 'HR Processing') && isHRAdmin, run: r => onComplete(r) },
      { label: 'Reject', tone: 'danger', show: r => r.status === 'Pending' && canManagerSign(String(r.empId || '')), run: r => onReject(r) },
    ],
    history: r => {
      const h: { title: string; meta: string }[] = [{ title: 'Request submitted', meta: pick(r, ['submittedDate']) }];
      const ma = (r as any).managerApproval; if (ma?.by) h.push({ title: 'Manager approved', meta: `${ma.by} · ${ma.date || ''}` });
      const hr = (r as any).hrApproval; if (hr?.by) h.push({ title: 'HR action', meta: `${hr.by} · ${hr.date || ''}` });
      if (r.status === 'Completed') h.push({ title: 'Completed', meta: pick(r, ['completedDate']) });
      if (r.status === 'Rejected') h.push({ title: 'Rejected', meta: '' });
      return h;
    },
    onCreate: onNew,
    createLabel: 'New Request',
    idOf: r => String(r.id),
    statusOf: r => String(r.status || 'Pending'),
    searchText: r => [r.id, r.empName, r.dept, r.type, r.status, r.details].filter(Boolean).join(' '),
  };

  return <ProtoV2 label="Requests & Letters"><PageV2 config={config} rows={rows} /></ProtoV2>;
}
