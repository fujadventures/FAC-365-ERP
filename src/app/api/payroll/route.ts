import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf, authenticate } from '@/lib/auth';
import { getAll, createOrUpdate, deleteById, bumpDataStamp } from '@/app/api/sync/store';
import {
  calculatePayrollRun, computeGrossSalary, computeNetSalary, payslipsToWPSRecords,
  generateWPSFile, releasePayslip, markPayslipPaid, formatMoney, round2,
} from '@/lib/payroll';
import type { PayrollRun, Payslip, SalaryStructure, Employee } from '@/types';

const PAYROLL_TABLES = ['payroll_runs', 'payslips', 'salary_structures'];

async function requireAuth(req: NextRequest, roles?: string[]) {
  const auth = await authenticateCsrf(req, roles);
  if (auth instanceof NextResponse) return auth;
  return null;
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action') || 'list';
  const table = searchParams.get('table');

  if (action === 'list' && table && PAYROLL_TABLES.includes(table)) {
    const data = await getAll(table);
    return NextResponse.json(data);
  }

  // WPS file generation for a payroll run
  if (action === 'wps-file') {
    const runId = searchParams.get('runId') || '';
    const employerName = searchParams.get('employerName') || 'ERP Company';
    const employerTRN = searchParams.get('employerTRN') || undefined;
    const fileReference = searchParams.get('fileReference') || `WPS-${Date.now()}`;
    const salaryMonth = searchParams.get('salaryMonth') || new Date().toISOString().slice(0, 7);

    const payslips = (await getAll('payslips')) as unknown as Payslip[];
    const runPayslips = payslips.filter(p => p.runId === runId);
    const records = payslipsToWPSRecords(runPayslips, salaryMonth);
    const content = generateWPSFile(records, { employerName, employerTRN, fileReference });
    return NextResponse.json({ content, fileName: `WPS-${fileReference}.txt`, recordCount: records.length });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}

export async function POST(req: NextRequest) {
  const err = await requireAuth(req, ['Super Admin', 'Manager', 'admin']);
  if (err) return err;
  try {
    const body = await req.json();
    const { action, table, data } = body;

    // Create salary structure
    if (action === 'create-salary-structure' && table === 'salary_structures' && data) {
      const s = data as unknown as SalaryStructure;
      if (!s.id) s.id = `SAL-${Date.now().toString(36).toUpperCase()}`;
      s.currency = s.currency || 'AED';
      s.effectiveFrom = s.effectiveFrom || new Date().toISOString().slice(0, 10);
      s.netSalary = computeNetSalary(computeGrossSalary(s), s.deductions || 0);
      const ok = await createOrUpdate(table, s as unknown as Record<string, unknown>);
      if (!ok) return NextResponse.json({ error: 'Failed to save salary structure' }, { status: 500 });
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id: s.id });
    }

    // Calculate a payroll run from employees + structures
    if (action === 'calculate-run' && table === 'payroll_runs' && data) {
      const run = data as unknown as PayrollRun;
      if (!run.id) run.id = `PRUN-${Date.now().toString(36).toUpperCase()}`;
      if (!run.runNo) run.runNo = run.id;

      const employees = (await getAll('employees')) as unknown as Employee[];
      const structures = (await getAll('salary_structures')) as unknown as SalaryStructure[];
      const structMap: Record<string, SalaryStructure> = {};
      for (const s of structures) structMap[s.empId] = s;

      const { run: updatedRun, payslips } = calculatePayrollRun({
        run,
        employees,
        structures: structMap,
        additionalDeductions: data.additionalDeductions,
        additionalAllowances: data.additionalAllowances,
      });

      // Save run
      await createOrUpdate(table, updatedRun as unknown as Record<string, unknown>);
      // Save payslips
      for (const p of payslips) {
        await createOrUpdate('payslips', p as unknown as Record<string, unknown>);
      }
      bumpDataStamp(table, 'payslips');
      return NextResponse.json({ success: true, run: updatedRun, payslipCount: payslips.length });
    }

    // Release payslips
    if (action === 'release-payslips' && data && Array.isArray(data.ids)) {
      const payslips = (await getAll('payslips')) as unknown as Payslip[];
      for (const id of data.ids) {
        const p = payslips.find(x => x.id === id);
        if (p) {
          const released = releasePayslip(p);
          await createOrUpdate('payslips', released as unknown as Record<string, unknown>);
        }
      }
      bumpDataStamp('payslips');
      return NextResponse.json({ success: true, released: data.ids.length });
    }

    // Mark payslips paid
    if (action === 'mark-paid' && data && Array.isArray(data.ids)) {
      const payslips = (await getAll('payslips')) as unknown as Payslip[];
      for (const id of data.ids) {
        const p = payslips.find(x => x.id === id);
        if (p) {
          const paid = markPayslipPaid(p, data.wpsRef);
          await createOrUpdate('payslips', paid as unknown as Record<string, unknown>);
        }
      }
      bumpDataStamp('payslips');
      return NextResponse.json({ success: true, paid: data.ids.length });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const err = await requireAuth(req, ['Super Admin']);
  if (err) return err;
  const { searchParams } = new URL(req.url);
  const table = searchParams.get('table');
  const id = searchParams.get('id');
  if (!table || !PAYROLL_TABLES.includes(table) || !id) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const result = await deleteById(table, id);
  bumpDataStamp(table);
  return NextResponse.json({ success: result });
}
