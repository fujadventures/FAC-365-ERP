'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { EmpLeaveBalance, Employee, HRCalendarEvent, LeaveRequest } from '@/types';
import { addDaysISO, todayISO } from '@/lib/attendance';
import { LEAVE_BUCKET_KEYS, LEAVE_BUCKET_LABELS, isPeakLeave, PEAK_SEASON, waitsForGm, type LeaveBucketKey, type LeavePolicy } from '@/lib/leave-policy';
import { Bars, dayText, MonthView, Panel } from '../projects/shared';
import TabTable from './TabTable';

const TONE: Record<string, Tone> = { Pending: 'at', 'Manager Approved': 'in', 'HR Reviewed': 'in', Approved: 'ok', Rejected: 'cr', Cancelled: 'nu' };
/** The approved clash rule: this many people of one team may be away on the same day. */
const TEAM_LIMIT = 2;
const live = (r: LeaveRequest) => r.status !== 'Rejected' && String(r.status) !== 'Cancelled';
/** The entitlement a request draws from; the server counts every other type as unpaid. */
const bucketOf = (type: string): LeaveBucketKey => LEAVE_BUCKET_KEYS.find(k => LEAVE_BUCKET_LABELS[k] === type) ?? 'unpaid';
const left = (b: EmpLeaveBalance, k: LeaveBucketKey) => b[k].total - b[k].used - b[k].pending;

const daysOf = (r: LeaveRequest): string[] => {
  const out: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(r.to || '')) return out;
  for (let d = r.from; d <= r.to && out.length < 366; d = addDaysISO(d, 1)) out.push(d);
  return out;
};

/** "3 from Exploration away 24 Dec – 26 Dec (limit 2)", or OK. */
export function clashCheck(r: LeaveRequest, all: LeaveRequest[]): string {
  if (!live(r)) return '—';
  if (!r.dept) return 'OK';
  const team = all.filter(x => x.empId !== r.empId && x.dept === r.dept && live(x) && x.from <= r.to && x.to >= r.from);
  if (team.length < TEAM_LIMIT) return 'OK';
  const over = daysOf(r).map(d => ({ d, n: 1 + new Set(team.filter(x => x.from <= d && x.to >= d).map(x => x.empId)).size })).filter(x => x.n > TEAM_LIMIT);
  if (!over.length) return 'OK';
  const first = over[0].d, last = over[over.length - 1].d;
  return `${Math.max(...over.map(x => x.n))} from ${r.dept} away ${dayText(first)}${last === first ? '' : ` – ${dayText(last)}`} (limit ${TEAM_LIMIT})`;
}

const LAW: [string, string][] = [
  ['Annual', '30 days a year after 1 year (2 days a month before).'],
  ['Sick', '90 days a year: 15 full pay, 30 half pay, 45 unpaid. Note needed after 2 days.'],
  ['Maternity / parental', '60 days maternity (45 full, 15 half pay). 5 days parental leave.'],
  ['Hajj · bereavement · study', 'Hajj 30 days once, unpaid. Bereavement 3–5 days. Study 10 days.'],
];

export default function HrLeaveV2({ requests, balances, employees = [], events = [], policy = null, isHRAdmin, ownEmpIds = [], canManagerSign, canGmSign = () => false, onApprove, onHrReview, onGmApprove, onReject, onNew, onSetBalance, onReconcile }: {
  requests: LeaveRequest[]; balances: Record<string, EmpLeaveBalance>;
  /** The people this user may see balances for. */
  employees?: Employee[]; events?: HRCalendarEvent[]; policy?: LeavePolicy | null;
  isHRAdmin: boolean; ownEmpIds?: string[]; canManagerSign: (id: string) => boolean;
  /** Whether this user gives the General Manager's answer on this employee's leave. */
  canGmSign?: (id: string) => boolean; onGmApprove?: (r: LeaveRequest) => void;
  onApprove: (r: LeaveRequest) => void; onHrReview: (r: LeaveRequest) => void; onReject: (r: LeaveRequest) => void; onNew: () => void;
  onSetBalance?: (empId: string) => void; onReconcile?: () => void;
}) {
  const rows = useMemo(() => requests || [], [requests]);
  const clashes = useMemo(() => new Map(rows.map(r => [r.id, clashCheck(r, rows)])), [rows]);
  const isClash = (r: LeaveRequest) => /limit/.test(clashes.get(r.id) || '');
  const today = todayISO();
  const year = Number(today.slice(0, 4));
  /* The server refuses an approval by the person the request belongs to. */
  const own = (r: LeaveRequest) => ownEmpIds.map(String).includes(String(r.empId));
  const staff = useMemo(() => employees.filter(e => e.status !== 'Inactive').sort((a, b) => a.name.localeCompare(b.name)), [employees]);
  const recorded = staff.filter(e => balances?.[e.id]).length;
  const away = rows.filter(r => r.status === 'Approved' && r.from <= today && r.to >= today);
  const next = rows.filter(r => live(r) && r.from > today && r.from <= addDaysISO(today, 30));

  const balanceTab = () => (
    <>
      <p className="rnote in"><span>Entitlements for {year} are recorded for {recorded} of {staff.length} employees. Available leaves out days taken and days waiting for approval.</span></p>
      <TabTable title="Leave Balances" sub={`Leave entitlement ${year}, in days`} file={`leave-balances-${year}`} rows={staff}
        empty="No employee you may see is on record."
        tools={onReconcile ? <button type="button" className="btn btn-secondary btn-xs" onClick={onReconcile}>Review Leave Reconciliation</button> : null}
        columns={[
          { label: 'Department', value: e => e.dept || '—' },
          ...LEAVE_BUCKET_KEYS.map(k => ({ label: `${LEAVE_BUCKET_LABELS[k]} Available`, num: true, value: (e: Employee) => (balances?.[e.id] ? left(balances[e.id], k) : 'Not recorded') })),
          ...LEAVE_BUCKET_KEYS.flatMap(k => (['total', 'used', 'pending'] as const).map(part => ({
            label: `${LEAVE_BUCKET_LABELS[k]} ${part === 'total' ? 'Entitlement' : part === 'used' ? 'Used' : 'Pending'}`, num: true,
            value: (e: Employee) => balances?.[e.id]?.[k][part] ?? '—',
          }))),
        ]}
        actions={onSetBalance ? [{ label: 'Set entitlement', show: e => !ownEmpIds.map(String).includes(String(e.id)), run: e => onSetBalance(e.id) }] : undefined} />
    </>
  );

  const calendarTab = (open: (r: LeaveRequest) => void) => (
    <>
      <p className="rnote in"><span>Every leave request that was not rejected, with the events of the HR calendar. Amber waits for the manager, blue for HR, green is approved. Click a request to open it.</span></p>
      <MonthView items={[
        ...rows.filter(live).flatMap(r => daysOf(r).map(d => ({ id: `${r.id}:${d}`, date: d, title: `${r.type} · ${r.empName}`, tone: TONE[r.status] ?? ('nu' as Tone), open: () => open(r) }))),
        /* A "Leave" event would repeat the request itself. */
        ...events.filter(e => e.type !== 'Leave').map(e => ({ id: e.id, date: String(e.date).slice(0, 10), title: e.title, tone: 'nu' as Tone })),
      ]} />
    </>
  );

  const rulesTab = () => (
    <div className="rgrid" style={{ '--c': 2 } as React.CSSProperties}>
      <Panel title="Leave rules used by the system" sub="What the ERP counts and checks" icon="shield">
        <ul className="ls">
          {LEAVE_BUCKET_KEYS.map(k => <li key={k}><span className="pill in">{LEAVE_BUCKET_LABELS[k]}</span><span>{policy ? `${policy[k]} days a year for a new entitlement` : 'The leave policy could not be read'}</span></li>)}
          <li><span className="pill nu">Balance</span><span>A request reserves its days at once. It is refused when the entitlement is missing or too small.</span></li>
          <li><span className="pill nu">Approval</span><span>The manager approves first, then HR. Nobody approves their own request.</span></li>
          <li><span className="pill nu">Peak season</span><span>Leave of any type with a day in {PEAK_SEASON} also needs the General Manager, after HR.</span></li>
          <li><span className="pill nu">Clash</span><span>More than {TEAM_LIMIT} people of one team away on a day shows a warning. It does not stop the request.</span></li>
        </ul>
      </Panel>
      <Panel title="UAE Leave Rules" sub="Check these with your PRO before going live. For reference: not calculated by the system" icon="book">
        <ul className="ls">{LAW.map(([name, text]) => <li key={name}><span className="pill nu">{name}</span><span>{text}</span></li>)}</ul>
      </Panel>
    </div>
  );

  const config: PageConfig<LeaveRequest> = {
    title: 'Leave Management',
    purpose: 'Leave requests, balances and the team calendar',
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
      /* The balance on record is this year's; a request for another year draws from that year's own entitlement. */
      { key: 'balanceAfter', label: 'Balance After', value: r => { const b = balances?.[r.empId]; return b && Number(String(r.from).slice(0, 4)) === year ? String(left(b, bucketOf(r.type))) : '—'; } },
      { key: 'clash', label: 'Clash Check', value: r => clashes.get(r.id) || 'OK' },
      { key: 'status', label: 'Status', kind: 'status' },
      { key: 'dept', label: 'Department' },
      { key: 'id', label: 'Reference', kind: 'ref', value: r => String(r.id) },
      { key: 'reason', label: 'Reason', value: r => String(r.reason || '—') },
      { key: 'manager', label: 'Manager Approval', value: r => (r.managerApproval ? `${r.managerApproval.by} · ${r.managerApproval.date}` : r.status === 'Pending' ? 'Pending' : '—') },
      { key: 'hr', label: 'HR Review', value: r => (r.hrReview ? `${r.hrReview.by} · ${r.hrReview.date}` : live(r) && r.status !== 'Approved' ? 'Pending' : '—') },
      { key: 'gm', label: 'GM Approval', value: r => (r.gmApproval ? `${r.gmApproval.by} · ${r.gmApproval.date}` : live(r) && r.status !== 'Approved' && isPeakLeave(r) ? 'Pending' : '—') },
    ],
    filters: [
      { key: 'type', label: 'Leave Type', value: r => r.type || '' },
      { key: 'status', label: 'Status', value: r => r.status || '' },
      { key: 'dept', label: 'Department', value: r => r.dept || '' },
    ],
    dateOf: r => r.from,
    statusTone: TONE,
    kpis: rs => [
      { label: 'Requests', value: String(rs.length), note: 'Total requests', tone: 'ok', icon: 'cal' },
      { label: 'Pending', value: String(rs.filter(r => r.status === 'Pending').length), note: 'Waiting for the manager', tone: 'at', icon: 'clock' },
      { label: 'Manager Approved', value: String(rs.filter(r => r.status === 'Manager Approved' || r.status === 'HR Reviewed').length), note: rs.some(waitsForGm) ? `${rs.filter(waitsForGm).length} waiting for the GM` : 'Waiting for HR', tone: 'in', icon: 'check' },
      { label: 'Approved', value: String(rs.filter(r => r.status === 'Approved').length), note: 'Approved', tone: 'ok', icon: 'check' },
      { label: 'Rejected', value: String(rs.filter(r => r.status === 'Rejected').length), note: 'Rejected', tone: 'cr', icon: 'alert' },
      { label: 'Clash Alerts', value: String(rs.filter(isClash).length), note: `More than ${TEAM_LIMIT} of a team away`, tone: 'cr', icon: 'alert' },
    ],
    noAllTab: true,
    firstTab: 'Leave Requests',
    tabs: [
      { label: 'Leave Requests', match: () => true },
      { label: 'Leave Balances', render: balanceTab },
      { label: 'Team Calendar', render: calendarTab },
      { label: 'UAE Leave Rules', render: rulesTab },
    ],
    panels: rs => [
      <Panel key="req" title="Leave Requests" sub="By leave type" icon="cal" empty={!rs.length && 'No leave requests yet.'}>
        <Bars items={[...new Set(rs.map(r => r.type))].map(type => ({ label: type, n: rs.filter(r => r.type === type).length })).sort((a, b) => b.n - a.n).map(x => ({ label: x.label, share: x.n / rs.length, text: String(x.n) }))} />
      </Panel>,
      <Panel key="bal" title="Leave Balances" sub={`Entitlements ${year}`} icon="receipt" empty={!staff.length && 'No employee to show.'}>
        <Bars items={[{ label: 'Recorded', share: recorded / (staff.length || 1), text: `${recorded} of ${staff.length}` }, { label: 'Not recorded', share: 1 - recorded / (staff.length || 1), text: String(staff.length - recorded), tone: 'at' }]} />
      </Panel>,
      <Panel key="cal" title="HR Calendar" sub="Team leave calendar" icon="cal">
        <Bars items={[{ label: 'On leave today', share: away.length / (staff.length || away.length || 1), text: String(away.length) }, { label: 'Starts in 30 days', share: next.length / (staff.length || next.length || 1), text: String(next.length), tone: 'in' }]} />
      </Panel>,
      <Panel key="rules" title="Leave rules used by the system" sub="Days a year for a new entitlement" icon="shield" empty={!policy && 'The leave policy could not be read.'}>
        {policy ? <Bars items={LEAVE_BUCKET_KEYS.map(k => ({ label: LEAVE_BUCKET_LABELS[k], share: policy[k] / Math.max(1, ...LEAVE_BUCKET_KEYS.map(x => policy[x])), text: String(policy[k]), tone: 'in' as Tone }))} /> : null}
      </Panel>,
    ],
    flow: r => (r.status === 'HR Reviewed' || isPeakLeave(r) ? ['Pending', 'Manager Approved', 'HR Reviewed', 'Approved'] : ['Pending', 'Manager Approved', 'Approved']),
    actions: [
      { label: 'Approve', tone: 'primary', show: r => r.status === 'Pending' && !own(r) && canManagerSign(r.empId), run: r => onApprove(r) },
      { label: 'HR Review', tone: 'primary', show: r => (r.status === 'Manager Approved' || r.status === 'HR Reviewed') && !waitsForGm(r) && !own(r) && isHRAdmin, run: r => onHrReview(r) },
      { label: 'GM Approve', tone: 'primary', show: r => !!onGmApprove && waitsForGm(r) && !own(r) && canGmSign(r.empId), run: r => onGmApprove?.(r) },
      { label: 'Reject', tone: 'danger', show: r => !own(r) && (r.status === 'Pending' ? canManagerSign(r.empId) : (r.status === 'Manager Approved' || r.status === 'HR Reviewed') && isHRAdmin), run: r => onReject(r) },
    ],
    history: r => {
      const h = [{ title: 'Request submitted', meta: `${r.submittedBy || ''} · ${r.submittedDate || ''}`.trim() }];
      if (r.managerApproval) h.push({ title: 'Manager approved', meta: `${r.managerApproval.by} · ${r.managerApproval.date}` });
      if (r.hrReview) h.push({ title: 'HR reviewed', meta: `${r.hrReview.by} · ${r.hrReview.date}` });
      if (r.gmApproval && r.status === 'Approved') h.push({ title: 'General Manager approved', meta: `${r.gmApproval.by} · ${r.gmApproval.date}` });
      if (r.status === 'Rejected') h.push({ title: 'Rejected', meta: '' });
      return h;
    },
    onCreate: onNew,
    createLabel: 'New Leave',
    idOf: r => String(r.id),
    statusOf: r => String(r.status || 'Pending'),
    searchText: r => [r.empName, r.dept, r.type, r.status, r.reason, r.id].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Leave Management"><PageV2 config={config} rows={rows} /></ProtoV2>;
}
