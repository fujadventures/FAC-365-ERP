'use client';
import { useMemo } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { MonthlyPayroll } from '@/types';

type Row = MonthlyPayroll;
/** Lines that came from a payroll run carry its reference; they are changed there, not here. */
const fromRun = (r: Row) => String(r.id).startsWith('WPS:');
const TONE: Record<string, Tone> = { Paid: 'ok', Processed: 'in', Draft: 'nu' };

export default function HrPayrollV2({ rows, previous, monthLabel, deptOf, onNew, onRuns, onPrepare, onSlip }: {
  rows: MonthlyPayroll[]; /** The month before, to find changed pay. */ previous: MonthlyPayroll[]; monthLabel: string; deptOf: (row: MonthlyPayroll) => string; onNew?: () => void;
  onRuns?: () => void; onPrepare?: (row: MonthlyPayroll) => unknown; onSlip: (row: MonthlyPayroll) => void;
}) {
  const data = useMemo(() => rows || [], [rows]);
  const total = data.reduce((s, r) => s + Number(r.netPay || 0), 0);
  /** Lines that cannot be paid as they are: no basic pay, nothing to pay, or the same person twice. */
  const problems = data.filter(r => !(Number(r.basic) > 0) || !(Number(r.netPay) > 0) || data.some(o => o !== r && !!r.empId && o.empId === r.empId));
  const lastNet = new Map(previous.map(p => [p.empId, Number(p.netPay || 0)]));
  const changed = data.filter(r => lastNet.has(r.empId) && lastNet.get(r.empId) !== Number(r.netPay || 0));
  const config: PageConfig<Row> = {
    title: 'Payroll & WPS',
    purpose: 'Monthly pay, checks before the run, the WPS file and end-of-service',
    crumb: 'Payroll & WPS',
    home: { label: 'HR', href: '/hr' },
    icon: 'wallet',
    listTitle: 'Monthly Payroll',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'empName', label: 'Employee', kind: 'person', value: r => r.empName || '—' },
      { key: 'dept', label: 'Department', value: r => deptOf(r) || '—' },
      { key: 'basic', label: 'Basic', kind: 'money', value: r => String(Number(r.basic || 0)) },
      { key: 'allowances', label: 'Allowances', kind: 'money', value: r => String(Number(r.allowances || 0)) },
      { key: 'overtime', label: 'Overtime', kind: 'money', value: r => String(Number(r.overtime || 0)) },
      { key: 'bonus', label: 'Bonus', kind: 'money', value: r => String(Number(r.bonus || 0)) },
      { key: 'deductions', label: 'Deductions', kind: 'money', value: r => String(Number(r.deductions || 0)) },
      { key: 'netPay', label: 'Net Pay', kind: 'money', value: r => String(Number(r.netPay || 0)) },
      { key: 'status', label: 'Status', kind: 'status', value: r => r.status || 'Draft' },
      { key: 'paymentDate', label: 'Payment Date', kind: 'date', value: r => r.paymentDate || '' },
    ],
    statusTone: TONE,
    kpis: () => [
      { label: `${monthLabel} Total`, value: `AED ${Math.round(total).toLocaleString('en-US')}`, note: 'Net payroll', tone: 'ok' as const, icon: 'wallet' as const },
      { label: 'Problems', value: String(problems.length), note: problems.length ? 'Fix before paying' : 'None found', tone: problems.length ? 'cr' as const : 'ok' as const, icon: 'alert' as const },
      { label: 'Changes to Check', value: String(changed.length), note: 'Pay differs from last month', tone: 'at' as const, icon: 'clock' as const },
      { label: 'Gratuity Owed', value: '—', note: 'Not calculated', tone: 'nu' as const, icon: 'wallet' as const },
      { label: 'Total Payroll', value: `AED ${Math.round(total).toLocaleString('en-US')}`, note: 'This period', tone: 'in' as const, icon: 'wallet' as const },
      { label: 'Employees', value: String(data.length), note: 'In payroll', tone: 'ok' as const, icon: 'user' as const },
      { label: 'Total Bonus', value: `AED ${Math.round(data.reduce((s,r)=>s+Number(r.bonus||0),0)).toLocaleString('en-US')}`, note: 'Bonuses', tone: 'ok' as const, icon: 'wallet' as const },
      { label: 'Paid', value: String(data.filter(r=>r.status==='Paid').length), note: 'Paid', tone: 'ok' as const, icon: 'check' as const },
    ],
    tabs: [
      { label: 'Before the Run', match: () => true },
      { label: 'Payroll', match: () => true },
      { label: 'WPS', match: () => false },
      { label: 'Pension (GPSSA)', match: () => false },
      { label: 'End of Service', match: () => false },
      { label: 'Payroll Runs', match: () => false },
      { label: 'Salary Structures', match: () => false },
      { label: 'Employee bank details & WPS readiness', match: () => false },
    ],
    panels: () => [
      <article key="check" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 11l2 2 4-5"/><circle cx="12" cy="12" r="9"/></svg></span><div><h3>{monthLabel} – checklist before you approve</h3><p>Pre-run checks</p></div></header><div style={{fontSize:13,color:'var(--mute)'}}>{problems.length ? problems.map(r => <div key={r.id}>{r.empName}: check basic pay, net pay and double lines</div>) : 'No problems found'}</div></article>,
      <article key="pay" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2" y="5" width="20" height="14" rx="2"/></svg></span><div><h3>Monthly Payroll</h3><p>Payroll records</p></div></header><div style={{fontSize:13,color:'var(--mute)'}}>{data.length} record(s)</div></article>,
      <article key="runs" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 12h18"/></svg></span><div><h3>Payroll Runs</h3><p>Runs</p></div></header><div style={{fontSize:13,color:'var(--mute)'}}>Not tracked</div></article>,
      <article key="sal" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 6h16M4 12h16M4 18h10"/></svg></span><div><h3>Salary Structures</h3><p>Structures</p></div></header><div style={{fontSize:13,color:'var(--mute)'}}>Not tracked</div></article>,
      <article key="emp" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="8" cy="7" r="3"/><path d="M2 17c0-3 2.5-5 6-5s6 2 6 5"/></svg></span><div><h3>Payroll Employees</h3><p>Employees in run</p></div></header><div style={{fontSize:13,color:'var(--mute)'}}>{data.length} employee(s)</div></article>,
      <article key="pen" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 2v20"/></svg></span><div><h3>{monthLabel} pension contributions</h3><p>GPSSA</p></div></header><div style={{fontSize:13,color:'var(--mute)'}}>Not tracked</div></article>,
      <article key="eos" className="pn"><header className="ph"><span className="pic"><svg className="i" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/></svg></span><div><h3>End-of-service settlements</h3><p>EOS</p></div></header><div style={{fontSize:13,color:'var(--mute)'}}>Not tracked</div></article>,
    ],
    // The payment date is empty until the money is paid; the payroll month is always there.
    dateOf: r => `${r.year}-${String(r.month).padStart(2, '0')}-01`,
    extraButtons: onRuns ? [{ label: 'Download SIF file', icon: 'download', disabledReason: "The bank's SIF format is not set up in the ERP yet." }, { label: `Run ${monthLabel} payroll`, icon: 'plus', run: onRuns }] : [],
    actions: [
      { label: 'Prepare payroll run', tone: 'primary', show: r => !!onPrepare && r.status === 'Draft' && !fromRun(r), run: r => onPrepare?.(r) },
      { label: 'Open payroll run', tone: 'primary', show: r => !!onRuns && fromRun(r), run: () => onRuns?.() },
      { label: 'Salary slip', tone: 'secondary', run: r => onSlip(r) },
    ],
    onCreate: onNew,
    createLabel: 'Add Payroll',
    idOf: r => String(r.id),
    statusOf: r => r.status || 'Draft',
    searchText: r => [r.empName, deptOf(r), r.status].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Payroll & WPS"><PageV2 config={config} rows={data} /></ProtoV2>;
}
