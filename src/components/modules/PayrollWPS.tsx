'use client';

import { useState, useEffect } from 'react';
import { computeGrossSalary, computeNetSalary, formatMoney } from '@/lib/payroll';
import type { SalaryStructure, Employee, PayrollRun } from '@/types';
import ModuleHeader from '@/components/ui/ModuleHeader';

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) }, ...init });
  if (!res.ok) throw new Error(`API ${res.status}`);
  return res.json();
}

export default function PayrollWPS() {
  const [tab, setTab] = useState<'struct' | 'run'>('struct');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [structures, setStructures] = useState<SalaryStructure[]>([]);
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [newStruct, setNewStruct] = useState<Partial<SalaryStructure>>({ currency: 'AED' });
  const [newRun, setNewRun] = useState<Partial<PayrollRun>>({ frequency: 'Monthly' });
  const [msg, setMsg] = useState('');

  useEffect(() => { load(); }, []);

  async function load() {
    try {
      const [emps, structs, runList] = await Promise.all([
        api('/api/data?action=list&table=employees'),
        api('/api/payroll?action=list&table=salary_structures'),
        api('/api/payroll?action=list&table=payroll_runs'),
      ]);
      setEmployees(emps || []);
      setStructures(structs || []);
      setRuns(runList || []);
    } catch { setMsg('Failed to load payroll data'); }
  }

  async function saveStruct() {
    try {
      await api('/api/payroll', { method: 'POST', body: JSON.stringify({ action: 'create-salary-structure', table: 'salary_structures', data: newStruct }) });
      setMsg('Salary structure saved');
      setNewStruct({ currency: 'AED' });
      load();
    } catch { setMsg('Failed to save salary structure'); }
  }

  async function calculateRun() {
    try {
      await api('/api/payroll', { method: 'POST', body: JSON.stringify({ action: 'calculate-run', table: 'payroll_runs', data: newRun }) });
      setMsg('Payroll run calculated');
      setNewRun({ frequency: 'Monthly' });
      load();
    } catch { setMsg('Failed to calculate payroll run'); }
  }

  return (
    <div className="p-4">
      <ModuleHeader moduleId="payroll" />
      <div className="flex gap-2 mb-4">
        <button onClick={() => setTab('struct')} className={`px-4 py-2 rounded border ${tab === 'struct' ? 'bg-blue-600 text-white' : 'bg-gray-100'}`}>Salary Structures</button>
        <button onClick={() => setTab('run')} className={`px-4 py-2 rounded border ${tab === 'run' ? 'bg-blue-600 text-white' : 'bg-gray-100'}`}>Payroll Runs</button>
      </div>
      {msg && <div className="mb-3 text-sm text-green-700">{msg}</div>}

      {tab === 'struct' && (
        <>
          <h3 className="font-semibold mb-2">Salary Structures</h3>
          <div className="grid grid-cols-3 gap-2 mb-4">
            <input className="border p-2 rounded" placeholder="Employee ID" value={newStruct.empId || ''} onChange={e => setNewStruct({ ...newStruct, empId: e.target.value })} />
            <input className="border p-2 rounded" type="number" placeholder="Basic" value={newStruct.basic || ''} onChange={e => setNewStruct({ ...newStruct, basic: Number(e.target.value) || 0 })} />
            <input className="border p-2 rounded" type="number" placeholder="Housing" value={newStruct.housing || ''} onChange={e => setNewStruct({ ...newStruct, housing: Number(e.target.value) || 0 })} />
            <input className="border p-2 rounded" type="number" placeholder="Transport" value={newStruct.transport || ''} onChange={e => setNewStruct({ ...newStruct, transport: Number(e.target.value) || 0 })} />
            <input className="border p-2 rounded" type="number" placeholder="Other Allowances" value={newStruct.otherAllowances || ''} onChange={e => setNewStruct({ ...newStruct, otherAllowances: Number(e.target.value) || 0 })} />
            <input className="border p-2 rounded" type="number" placeholder="Deductions" value={newStruct.deductions || ''} onChange={e => setNewStruct({ ...newStruct, deductions: Number(e.target.value) || 0 })} />
            <button className="bg-green-600 text-white px-4 py-2 rounded" onClick={saveStruct}>Save</button>
          </div>
          <table className="w-full border-collapse border border-gray-300">
            <thead><tr className="bg-gray-200"><th className="border p-2">Emp ID</th><th className="border p-2">Basic</th><th className="border p-2">Housing</th><th className="border p-2">Transport</th><th className="border p-2">Deductions</th><th className="border p-2">Net Salary</th></tr></thead>
            <tbody>
              {structures.map(s => {
                const gross = computeGrossSalary(s);
                const net = computeNetSalary(gross, s.deductions || 0);
                return (
                  <tr key={s.id}><td className="border p-2">{s.empId}</td><td className="border p-2">{s.basic.toLocaleString()}</td><td className="border p-2">{s.housing.toLocaleString()}</td><td className="border p-2">{s.transport.toLocaleString()}</td><td className="border p-2">{s.deductions.toLocaleString()}</td><td className="border p-2 font-semibold">{net.toLocaleString()}</td></tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      {tab === 'run' && (
        <>
          <h3 className="font-semibold mb-2">Calculate Payroll Run</h3>
          <div className="gap-2 mb-4">
            <input className="border p-2 rounded" placeholder="Period start" value={newRun.periodStart || ''} onChange={e => setNewRun({ ...newRun, periodStart: e.target.value })} />
            <input className="border p-2 rounded" placeholder="Period end" value={newRun.periodEnd || ''} onChange={e => setNewRun({ ...newRun, periodEnd: e.target.value })} />
            <input className="border p-2 rounded" placeholder="Pay date" value={newRun.payDate || ''} onChange={e => setNewRun({ ...newRun, payDate: e.target.value })} />
            <select className="border p-2 rounded" value={newRun.frequency} onChange={e => setNewRun({ ...newRun, frequency: e.target.value as 'Monthly' | 'Weekly' | 'BiWeekly' })}>
              <option value="Monthly">Monthly</option>
              <option value="Weekly">Weekly</option>
              <option value="BiWeekly">Bi-Weekly</option>
            </select>
            <button className="bg-blue-600 text-white px-4 py-2 rounded" onClick={calculateRun}>Calculate Run</button>
          </div>
          <h4 className="font-semibold mb-2">Employees ({employees.length})</h4>
          <table className="w-full border-collapse border border-gray-300 mb-6">
            <thead><tr className="bg-gray-200"><th className="border p-2">ID</th><th className="border p-2">Name</th><th className="border p-2">Dept</th><th className="border p-2">Role</th><th className="border p-2">Status</th></tr></thead>
            <tbody>
              {employees.map(e => (
                <tr key={e.id}><td className="border p-2">{e.id}</td><td className="border p-2">{e.name}</td><td className="border p-2">{e.dept}</td><td className="border p-2">{e.role}</td><td className="border p-2">{e.status}</td></tr>
              ))}
            </tbody>
          </table>

          <h4 className="font-semibold mb-2">Payroll Runs</h4>
          <table className="w-full border-collapse border border-gray-300">
            <thead><tr className="bg-gray-200"><th className="border p-2">Run No</th><th className="border p-2">Period</th><th className="border p-2">Status</th><th className="border p-2">Gross</th><th className="border p-2">Deductions</th><th className="border p-2">Net</th><th className="border p-2">Employees</th></tr></thead>
            <tbody>
              {runs.map(r => (
                <tr key={r.id}><td className="border p-2">{r.runNo}</td><td className="border p-2">{r.periodStart} → {r.periodEnd}</td><td className="border p-2">{r.status}</td><td className="border p-2">{r.totalGross.toLocaleString()}</td><td className="border p-2">{r.totalDeductions.toLocaleString()}</td><td className="border p-2">{r.totalNet.toLocaleString()}</td><td className="border p-2">{r.employeeCount}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
