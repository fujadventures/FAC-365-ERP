'use client';

import { useMemo } from 'react';
import PageV2 from '@/components/proto-v2/PageV2';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import type { PageConfig, RowAction, Tone } from '@/components/proto-v2/types';
import { openOutOfOffice } from '@/lib/approval-ui';
import { navigateTo } from '@/lib/erp-routes';
import { isPeakLeave, waitsForGm } from '@/lib/leave-policy';
import type { HRDocRequest, HRServiceRequest, LeaveRequest } from '@/types';
import { dayText, daysBetween, plural, todayIso } from '../projects/shared';
import { clashCheck } from './HrLeaveV2';

const TONE: Record<string, Tone> = {
  Pending: 'at', Submitted: 'at', 'Manager Approved': 'in', 'HR Reviewed': 'in', 'HR Review': 'in', 'Manager Approval': 'in', 'HR Processing': 'in', 'In Progress': 'in',
  Approved: 'ok', Completed: 'ok', Rejected: 'cr', Closed: 'nu', Draft: 'nu', Cancelled: 'nu',
};
const SETTLED = ['Approved', 'Completed', 'Rejected', 'Closed', 'Draft', 'Cancelled', 'In Progress'];

interface Common { key: string; id: string; ref: string; empId: string; empName: string; dept: string; what: string; details: string; check: string; submitted: string; since: string; status: string }
type Row = Common & ({ kind: 'Leave'; from: LeaveRequest } | { kind: 'Service'; from: HRServiceRequest } | { kind: 'Document'; from: HRDocRequest });
type Stamp = { by: string; date: string } | null | undefined;

const last = (submitted: string, ...stamps: Stamp[]) => [...stamps].reverse().find(s => s?.date)?.date || submitted || '';
/** "11–12 Jan 2027": what both dates share is said once. */
const span = (from: string, to: string) => (from === to ? dayText(from) : from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8, 10))}–${dayText(to)}` : `${dayText(from, from.slice(0, 4) !== to.slice(0, 4))} – ${dayText(to)}`);
const signed = (title: string, s: Stamp) => (s?.by ? [{ title, meta: `${s.by} · ${dayText(s.date)}` }] : []);

export interface HrApprovalsProps {
  leave?: LeaveRequest[]; service?: HRServiceRequest[]; docs?: HRDocRequest[];
  /** HR administration, for service and document requests. */
  isHRAdmin: boolean;
  /** HR administration, or somebody who covers for it: the HR step of leave. */
  canReviewLeave: boolean;
  canManagerSign: (empId: string) => boolean;
  canGmSign: (empId: string) => boolean;
  /** The employee records and the username of the reader: nobody decides their own request. */
  own: string[];
  /** The people this user covers for today. */
  coveringFor?: string[];
  onLeaveApprove: (r: LeaveRequest) => void; onLeaveHr: (r: LeaveRequest) => void; onLeaveGm: (r: LeaveRequest) => void; onLeaveReject: (r: LeaveRequest, reason: string) => void;
  onSvcManager: (r: HRServiceRequest) => void; onSvcHr: (r: HRServiceRequest) => void; onSvcComplete: (r: HRServiceRequest) => void; onSvcReject: (r: HRServiceRequest, reason: string) => void;
  onDocReview: (r: HRDocRequest) => void; onDocReject: (r: HRDocRequest, reason: string) => void;
}

export default function HrApprovalsV2(p: HrApprovalsProps) {
  const today = todayIso();
  const { leave = [], service = [], docs = [] } = p;
  const rows = useMemo<Row[]>(() => [
    ...leave.map((r): Row => ({
      kind: 'Leave', from: r, key: `leave:${r.id}`, id: r.id, ref: r.id, empId: String(r.empId), empName: r.empName, dept: r.dept, status: r.status, submitted: r.submittedDate,
      what: `${r.type} · ${span(r.from, r.to)} · ${plural(Number(r.days) || 0, 'day')}`,
      details: r.reason || '', check: clashCheck(r, leave), since: last(r.submittedDate, r.managerApproval, r.hrReview, r.gmApproval),
    })),
    ...service.map((r): Row => ({
      kind: 'Service', from: r, key: `service:${r.id}`, id: r.id, ref: r.id, empId: String(r.empId || ''), empName: r.empName, dept: r.dept, status: r.status, submitted: r.submittedDate,
      what: r.type, details: r.details || '', check: 'OK', since: last(r.submittedDate, r.managerApproval, r.hrApproval),
    })),
    ...docs.map((r): Row => ({
      kind: 'Document', from: r, key: `document:${r.id}`, id: r.id, ref: r.reqNo || r.id, empId: String(r.empId || ''), empName: r.empName, dept: r.dept, status: r.status, submitted: r.submittedDate,
      what: [r.type, r.subject].filter(Boolean).join(' · '), details: r.description || '',
      check: !SETTLED.includes(r.status) && /^\d{4}-\d{2}-\d{2}/.test(r.requiredDate || '') && r.requiredDate < today ? `Was needed by ${dayText(r.requiredDate)}` : 'OK',
      since: last(r.submittedDate, r.managerApproval, r.hrReview),
    })),
  ], [leave, service, docs, today]);

  const own = (r: Row) => p.own.map(String).includes(r.empId);
  /** The one step this user may give on the row now, or null. The server checks every one of them again. */
  const step = (r: Row): { label: string; run: () => void } | null => {
    if (own(r)) return null;
    if (r.kind === 'Leave') {
      const l = r.from;
      if (l.status === 'Pending') return p.canManagerSign(r.empId) ? { label: 'Approve', run: () => p.onLeaveApprove(l) } : null;
      if (waitsForGm(l)) return p.canGmSign(r.empId) ? { label: 'GM Approve', run: () => p.onLeaveGm(l) } : null;
      return ['Manager Approved', 'HR Reviewed'].includes(l.status) && p.canReviewLeave ? { label: 'HR Approve', run: () => p.onLeaveHr(l) } : null;
    }
    if (r.kind === 'Service') {
      const s = r.from;
      if (s.status === 'Pending' && s.requiresManager) return p.canManagerSign(r.empId) ? { label: 'Approve', run: () => p.onSvcManager(s) } : null;
      return ['Pending', 'Manager Approved'].includes(s.status) && p.isHRAdmin && s.type !== 'Data Update' ? { label: 'HR Process', run: () => p.onSvcHr(s) } : null;
    }
    const d = r.from;
    return ['Submitted', 'HR Review', 'Manager Approval'].includes(d.status) && p.isHRAdmin ? { label: d.status === 'Submitted' ? 'Move to HR Review' : 'Approve', run: () => p.onDocReview(d) } : null;
  };
  /** HR finishes a service request; a changed record is approved on the profile itself. */
  const finish = (r: Row) => !own(r) && r.kind === 'Service' && p.isHRAdmin && (['Manager Approved', 'HR Processing'].includes(r.status) || (r.status === 'Pending' && !r.from.requiresManager));
  const mine = (r: Row) => !!step(r) || finish(r);
  const mayReject = (r: Row) => mine(r) && !(r.kind === 'Service' && r.from.type === 'Data Update');
  /** Steps that say yes. Starting or finishing HR's own work is not an approval. */
  const clear = rows.filter(r => { const s = step(r); return !!s && /approve/i.test(s.label) && r.check === 'OK'; });
  const waiting = rows.filter(mine).length;

  const labels = ['Approve', 'GM Approve', 'HR Approve', 'HR Process', 'Move to HR Review'];
  const actions: RowAction<Row>[] = [
    ...labels.map((label): RowAction<Row> => ({ label, tone: 'primary', show: r => step(r)?.label === label, run: r => step(r)?.run() })),
    { label: 'Open the profile', tone: 'primary', show: r => finish(r) && r.kind === 'Service' && r.from.type === 'Data Update', run: r => navigateTo('/hr/employees?employee=' + encodeURIComponent(r.empId)) },
    { label: 'Complete', tone: 'secondary', show: r => finish(r) && r.kind === 'Service' && r.from.type !== 'Data Update', run: r => { if (r.kind === 'Service') p.onSvcComplete(r.from); } },
    {
      label: 'Reject', tone: 'danger', show: mayReject,
      ask: { title: 'Reject this request', submit: 'Reject', note: 'The reason is kept with the request.', fields: [{ name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true }] },
      run: (r, values) => {
        const reason = String(values?.reason || '').trim();
        if (r.kind === 'Leave') p.onLeaveReject(r.from, reason); else if (r.kind === 'Service') p.onSvcReject(r.from, reason); else p.onDocReject(r.from, reason);
      },
    },
  ];

  const config: PageConfig<Row> = {
    title: 'HR Approvals',
    purpose: 'Everything waiting on you: leave, service requests, letters and exits',
    crumb: 'HR Approvals',
    home: { label: 'Human Resources', href: '/hr' },
    icon: 'check',
    listTitle: 'Waiting on me',
    listSub: waiting ? `${plural(waiting, 'request')} for you to decide` : 'Nothing waits for you',
    emptyText: 'No requests here.',
    notes: p.coveringFor?.length ? [{ text: `You are covering for ${p.coveringFor.join(', ')}. The approvals waiting on them now come to you.`, tone: 'in' }] : [],
    columns: [
      { key: 'ref', label: 'Reference' },
      { key: 'kind', label: 'Type' },
      { key: 'empName', label: 'Employee', kind: 'person' },
      { key: 'what', label: 'What' },
      { key: 'check', label: 'Check' },
      { key: 'waiting', label: 'Waiting', value: r => { if (SETTLED.includes(r.status) || !/^\d{4}-\d{2}-\d{2}/.test(r.since)) return '—'; const days = daysBetween(r.since.slice(0, 10), today); return days > 0 ? plural(days, 'day') : 'Today'; } },
      { key: 'status', label: 'Status', kind: 'status' },
    ],
    more: r => [['Department', r.dept || '—'], ['Submitted', dayText(r.submitted)], [r.kind === 'Leave' ? 'Reason' : 'Details', r.details || '—']],
    filters: [
      { key: 'kind', label: 'Type', value: r => r.kind },
      { key: 'status', label: 'Status', value: r => r.status },
      { key: 'dept', label: 'Department', value: r => r.dept || '' },
    ],
    dateOf: r => r.submitted,
    statusTone: TONE,
    /* The approved page shows no key figures. */
    kpis: () => [],
    noAllTab: true,
    firstTab: 'All Waiting',
    tabs: [
      { label: 'All Waiting', match: mine },
      { label: 'Leave', match: r => r.kind === 'Leave' },
      { label: 'Service Requests', match: r => r.kind === 'Service' },
      { label: 'Document Requests', match: r => r.kind === 'Document' },
    ],
    extraButtons: [
      { label: 'Out of office', icon: 'users', run: () => openOutOfOffice() },
      {
        label: 'Approve all without warnings', icon: 'check', disabledReason: clear.length ? undefined : 'Nothing without a warning waits for your approval.',
        form: {
          title: 'Approve all without warnings', submit: `Approve ${clear.length}`, sections: [],
          hint: () => <><p className="rnote in"><span>{`${plural(clear.length, 'request')} will go to the next step. Requests with a warning in the Check column stay for you to open.`}</span></p>
            <ul className="ls">{clear.map(r => <li key={r.key}><span className="pill nu">{r.ref}</span><span>{r.empName} · {r.what}</span></li>)}</ul></>,
          onSubmit: () => { clear.forEach(r => step(r)?.run()); return { message: `${plural(clear.length, 'request')} approved` }; },
        },
      },
    ],
    flow: r => (r.kind === 'Leave' ? (r.status === 'HR Reviewed' || isPeakLeave(r.from) ? ['Pending', 'Manager Approved', 'HR Reviewed', 'Approved'] : ['Pending', 'Manager Approved', 'Approved'])
      : r.kind === 'Service' ? (r.from.requiresManager ? ['Pending', 'Manager Approved', 'HR Processing', 'Completed'] : ['Pending', 'HR Processing', 'Completed'])
        : ['Submitted', 'HR Review', 'Approved', 'In Progress', 'Completed']),
    actions,
    history: r => [
      { title: 'Request submitted', meta: [r.from.submittedBy, dayText(r.submitted)].filter(Boolean).join(' · ') },
      ...signed('Manager', r.from.managerApproval),
      ...(r.kind === 'Service' ? (r.status === 'Rejected' && r.from.managerApproval?.by === r.from.hrApproval?.by ? [] : signed('HR', r.from.hrApproval)) : signed('HR', r.from.hrReview)),
      ...(r.kind === 'Leave' ? signed('General Manager', r.from.gmApproval) : []),
      ...(r.status === 'Rejected' ? [{ title: 'Rejected', meta: r.kind === 'Document' ? r.from.rejectionReason || '' : '' }] : []),
    ],
    detailRef: r => r.ref,
    detailTitle: r => r.empName,
    idOf: r => r.key,
    statusOf: r => String(r.status || 'Pending'),
    searchText: r => [r.ref, r.empName, r.dept, r.kind, r.what, r.status, r.details].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="HR Approvals"><PageV2 config={config} rows={rows} /></ProtoV2>;
}
