'use client';

import HRRegister from './hr/HRRegister';
import PayrollBanks from './hr/PayrollBanks';
import PayrollRunAction from './PayrollRunAction';
import {useERP} from '@/context/ERPContext';
import {canProcessPurchase} from '@/lib/finance-purchase-posting';
import {isHrAdmin} from '@/lib/hr-roles';
import { useState, useEffect } from 'react';
import { computeGrossSalary, computeNetSalary, formatMoney } from '@/lib/payroll';
import type { SalaryStructure, Employee, PayrollRun } from '@/types';
import ModuleHeader from '@/components/ui/ModuleHeader';
import ModuleSubNav from '@/components/ui/ModuleSubNav';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { filterByQuery } from '@/lib/search-filter';

import { apiJson } from '@/lib/api-client';

/**
 * Payroll mutations are CSRF-guarded on the server, so they must travel on the
 * shared authenticated fetch — a bare fetch reached them without the bearer
 * token and the X-CSRF-Token header and was rejected before the action ran.
 */
function api<T>(path: string, init?: RequestInit): Promise<T> { return apiJson<T>(path, init); }

export default function PayrollWPS({embedded=false}:{embedded?:boolean}) {
  const {currentUser}=useERP();
  const [runAction,setRunAction]=useState<{runId:string;action:'approve-run'|'pay-run'}|null>(null);
  const [busy,setBusy]=useState(false);
  const [tab, setTab] = useState<'struct' | 'run'>('struct');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [structures, setStructures] = useState<SalaryStructure[]>([]);
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [newStruct, setNewStruct] = useState<Partial<SalaryStructure>>({ currency: 'AED' });
  const [newRun, setNewRun] = useState<Partial<PayrollRun>>({ frequency: 'Monthly' });
  const [prorationPolicy,setProrationPolicy]=useState(''),[unpaidLeaveBasis,setUnpaidLeaveBasis]=useState(''),[reviewedOvertime,setReviewedOvertime]=useState<Record<string,{hours:number;rate:number}>>({});
  const [adjustmentReason,setAdjustmentReason]=useState('');
  const [adjustments,setAdjustments]=useState<Record<string,{deduction:number;allowance:number}>>({});
  const [msg, setMsg] = useState('');
  const [query, setQuery] = useState('');

  /* One action line per tab, with an explicit register per tab: the Runs tab
     stacks two tables, so a table scrape would export the wrong one. */
  const shownStructures = filterByQuery(structures, query);
  const shownEmployees = filterByQuery(employees, query);
  const shownRuns = filterByQuery(runs, query);
  useFinanceReport(() => financeReport('Salary Structures', shownStructures, [
    ['Emp ID', 'empId'], ['Basic', 'basic'], ['Housing', 'housing'], ['Transport', 'transport'],
    ['Deductions', 'deductions'],
    ['Net Salary', (s: SalaryStructure) => computeNetSalary(computeGrossSalary(s), s.deductions || 0)],
  ]), tab === 'struct');
  useFinanceReport(() => financeReport('Payroll Runs', shownRuns, [
    ['Run No', 'runNo'], ['Period', (r: PayrollRun) => `${r.periodStart} → ${r.periodEnd}`], ['Status', 'status'],
    ['Gross', 'totalGross'], ['Deductions', 'totalDeductions'], ['Net', 'totalNet'], ['Employees', 'employeeCount'],
  ]), tab === 'run');

  useEffect(() => { setEmployees([]);setStructures([]);setRuns([]);void load(); }, [currentUser?.username,currentUser?.dept,currentUser?.role]);

  async function load() {
    try {
      const [emps, structs, runList] = await Promise.all([
        api<Employee[]>('/api/data?action=list&table=employees'),
        api<SalaryStructure[]>('/api/payroll?action=list&table=salary_structures'),
        api<PayrollRun[]>('/api/payroll?action=list&table=payroll_runs'),
      ]);
      if(!Array.isArray(emps)||!Array.isArray(structs)||!Array.isArray(runList))throw new Error('Payroll data could not be read. Refresh or check access.');
      setEmployees(emps);
      setStructures(structs || []);
      setRuns(runList || []);
    } catch (e) {setEmployees([]);setStructures([]);setRuns([]);setMsg(e instanceof Error ? e.message : 'Failed to load payroll data'); }
  }

  async function saveStruct() {
    try {
      await api('/api/payroll', { method: 'POST', body: JSON.stringify({ action: 'create-salary-structure', table: 'salary_structures', data: newStruct }) });
      setMsg('Salary structure saved');
      setNewStruct({ currency: 'AED' });
      load();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Failed to save salary structure'); }
  }

  async function calculateRun() {
    try {
      await api('/api/payroll', { method: 'POST', body: JSON.stringify({ action: 'calculate-run', table: 'payroll_runs', data: {...newRun,adjustmentReason,prorationPolicy,unpaidLeaveBasis,reviewedOvertime,additionalDeductions:Object.fromEntries(Object.entries(adjustments).map(([id,a])=>[id,a.deduction])),additionalAllowances:Object.fromEntries(Object.entries(adjustments).map(([id,a])=>[id,a.allowance]))} }) });
      setMsg('Payroll run calculated');
      setNewRun({ frequency: 'Monthly' });
      load();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Failed to calculate payroll run'); }
  }

  return (
    <div className="p-4">
      <details className="panel" style={{marginBottom:16}}><summary>Employee bank details & WPS readiness</summary><PayrollBanks employees={employees}/></details>
      {runAction&&<PayrollRunAction {...runAction} onClose={()=>setRunAction(null)} onSaved={()=>{void load()}}/>}
      {!embedded&&<ModuleHeader moduleId="payroll" />}
      <ModuleSubNav label="Payroll screens" tabs={[{id:'struct',label:'Salary Structures'},{id:'run',label:'Payroll Runs'}]} active={tab} onSelect={id=>setTab(id as 'struct'|'run')}/>
      <PageActionBar>
        {tab === 'struct' && (
          <>
            <ActionSearch value={query} onChange={setQuery} placeholder="Search employee ID, salary…" />
            <button className="btn-primary btn-sm" disabled={busy} onClick={async()=>{setBusy(true);try{await saveStruct()}finally{setBusy(false)}}}>Save Salary Structure</button>
          </>
        )}
        {tab === 'run' && (
          <>
            <ActionSearch value={query} onChange={setQuery} placeholder="Search run, period, employee…" />
            <input className="form-input pa-filter" placeholder="Period start" value={newRun.periodStart || ''} onChange={e => setNewRun({ ...newRun, periodStart: e.target.value })} aria-label="Period start" />
            <input className="form-input pa-filter" placeholder="Period end" value={newRun.periodEnd || ''} onChange={e => setNewRun({ ...newRun, periodEnd: e.target.value })} aria-label="Period end" />
            <input className="form-input pa-filter" placeholder="Pay date" value={newRun.payDate || ''} onChange={e => setNewRun({ ...newRun, payDate: e.target.value })} aria-label="Pay date" />
            <select className="form-select pa-filter" value={newRun.frequency} onChange={e => setNewRun({ ...newRun, frequency: e.target.value as 'Monthly' | 'Weekly' | 'BiWeekly' })} aria-label="Run frequency">
              <option value="Monthly">Monthly</option>
              <option value="Weekly">Weekly</option>
              <option value="BiWeekly">Bi-Weekly</option>
            </select>
            <button className="btn-primary btn-sm" disabled={busy} onClick={async()=>{setBusy(true);try{await calculateRun()}finally{setBusy(false)}}}>Calculate Run</button>
          </>
        )}
      </PageActionBar>
      {msg && <div className="mb-3 text-sm text-green-700">{msg}</div>}

      {tab === 'struct' && (
        <>
          <h3 className="font-semibold mb-2">Salary Structures</h3>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:12,marginBottom:16}}>
            <input className="border p-2 rounded" placeholder="Employee ID" value={newStruct.empId || ''} onChange={e => setNewStruct({ ...newStruct, empId: e.target.value })} />
            <input className="border p-2 rounded" type="number" placeholder="Basic" value={newStruct.basic || ''} onChange={e => setNewStruct({ ...newStruct, basic: Number(e.target.value) || 0 })} />
            <input className="border p-2 rounded" type="number" placeholder="Housing" value={newStruct.housing || ''} onChange={e => setNewStruct({ ...newStruct, housing: Number(e.target.value) || 0 })} />
            <input className="border p-2 rounded" type="number" placeholder="Transport" value={newStruct.transport || ''} onChange={e => setNewStruct({ ...newStruct, transport: Number(e.target.value) || 0 })} />
            <input className="border p-2 rounded" type="number" placeholder="Other Allowances" value={newStruct.otherAllowances || ''} onChange={e => setNewStruct({ ...newStruct, otherAllowances: Number(e.target.value) || 0 })} />
            <input className="border p-2 rounded" type="number" placeholder="Deductions" value={newStruct.deductions || ''} onChange={e => setNewStruct({ ...newStruct, deductions: Number(e.target.value) || 0 })} />
          </div>
          <label className="form-group">Effective from<input className="form-input" type="date" value={newStruct.effectiveFrom||''} onChange={e=>setNewStruct({...newStruct,effectiveFrom:e.target.value})}/></label>
          <HRRegister<SalaryStructure> title="Salary Structures" rows={shownStructures} columns={[
 {key:'empId',label:'Employee ID'},{key:'employeeName',label:'Employee',value:r=>employees.find(e=>e.id===r.empId)?.name||r.empId},{key:'basic',label:'Basic',numeric:true},{key:'housing',label:'Housing',numeric:true},{key:'transport',label:'Transport',numeric:true},{key:'otherAllowances',label:'Other Allowances',numeric:true},{key:'deductions',label:'Deductions',numeric:true},{key:'netSalary',label:'Net Salary',value:r=>computeNetSalary(computeGrossSalary(r),r.deductions||0),numeric:true},{key:'effectiveFrom',label:'Effective From'},{key:'effectiveTo',label:'Effective To',hidden:true},{key:'currency',label:'Currency'},{key:'notes',label:'Notes',hidden:true},]}/>

        </>
      )}

      {tab === 'run' && (
        <>
          <h3 className="font-semibold mb-2">Calculate Payroll Run</h3>
          <h4 className="font-semibold mb-2">Employees ({shownEmployees.length})</h4>
          <HRRegister<Employee> title="Payroll Employees" rows={shownEmployees} columns={[{key:'id',label:'Employee ID'},{key:'name',label:'Employee'},{key:'dept',label:'Department'},{key:'role',label:'Job Title'},{key:'status',label:'Status'},{key:'join',label:'Joining Date'},{key:'email',label:'Email',hidden:true}]}/>


          <details className="panel"><summary>Reviewed payroll calculations and adjustments</summary><p className="fin-sub">Select only your approved organisation policy. Calendar-day proration divides monthly amounts by the actual days in the payroll month. Approved unpaid leave is calculated once; additional deductions must exclude that calculated amount. Overtime uses explicitly reviewed hours and your approved hourly rate.</p>
          <div className="form-row"><label>Proration policy<select className="form-select" value={prorationPolicy} onChange={e=>setProrationPolicy(e.target.value)}><option value="">Not configured — full month only</option><option value="ActualCalendarDays">Approved: actual calendar days</option></select></label><label>Approved unpaid-leave deduction basis<select className="form-select" value={unpaidLeaveBasis} onChange={e=>setUnpaidLeaveBasis(e.target.value)}><option value="">Not configured</option><option value="Basic">Basic salary</option><option value="Gross">Gross salary</option></select></label></div>
          <label>Policy / adjustment reason and approval reference<textarea className="form-input" value={adjustmentReason} onChange={e=>setAdjustmentReason(e.target.value)}/></label>
          <table className="data-table"><thead><tr><th>Employee</th><th>Other deduction AED</th><th>Other allowance AED</th><th>Reviewed overtime hours</th><th>Approved overtime hourly rate AED</th></tr></thead><tbody>{employees.filter(e=>e.status==='Active').map(e=><tr key={e.id}><td>{e.name}</td>{(['deduction','allowance'] as const).map(key=><td key={key}><input aria-label={e.name+' '+key} type="number" min="0" step="0.01" className="form-input" value={adjustments[e.id]?.[key]||0} onChange={v=>setAdjustments({...adjustments,[e.id]:{deduction:adjustments[e.id]?.deduction||0,allowance:adjustments[e.id]?.allowance||0,[key]:Number(v.target.value)}})}/></td>)}{(['hours','rate'] as const).map(key=><td key={key}><input aria-label={e.name+' overtime '+key} type="number" min="0" step="0.01" className="form-input" value={reviewedOvertime[e.id]?.[key]||0} onChange={v=>setReviewedOvertime({...reviewedOvertime,[e.id]:{hours:reviewedOvertime[e.id]?.hours||0,rate:reviewedOvertime[e.id]?.rate||0,[key]:Number(v.target.value)}})}/></td>)}</tr>)}</tbody></table></details>
          <h4 className="font-semibold mb-2">Payroll Runs</h4>
          <HRRegister<PayrollRun> title="Payroll Runs" rows={shownRuns} columns={[{key:'runNo',label:'Run No'},{key:'periodStart',label:'Period Start'},{key:'periodEnd',label:'Period End'},{key:'payDate',label:'Pay Date'},{key:'status',label:'Status'},{key:'totalGross',label:'Gross AED',numeric:true},{key:'totalDeductions',label:'Deductions AED',numeric:true},{key:'totalNet',label:'Net AED',numeric:true},{key:'employeeCount',label:'Employees',numeric:true},{key:'createdBy',label:'Created By',hidden:true},{key:'approvedBy',label:'Approved By',hidden:true},{key:'actions',label:'Actions',sortable:false,render:(_,r)=><div style={{display:'flex',gap:6,flexWrap:'wrap'}}> {r.status==='Calculated'&&canProcessPurchase(currentUser)&&<button className="btn-sm btn-outline" onClick={()=>setRunAction({runId:r.id,action:'approve-run'})}>Approve & Post</button>}
 {r.status==='Calculated'&&isHrAdmin(currentUser)&&<button disabled={busy} className="btn-sm btn-outline" onClick={async()=>{setBusy(true);try{await api('/api/payroll',{method:'POST',body:JSON.stringify({action:'release-run',data:{runId:r.id}})});setMsg('Payslips released');await load();window.dispatchEvent(new Event('hr-records-changed'));}catch(e){setMsg(e instanceof Error?e.message:'Release failed.')}finally{setBusy(false)}}}>Release Payslips</button>}
 {r.status==='Released'&&canProcessPurchase(currentUser)&&<button className="btn-sm btn-outline" onClick={()=>setRunAction({runId:r.id,action:'pay-run'})}>Record Payment</button>}
</div>}]}/>

        </>
      )}
    </div>
  );
}
