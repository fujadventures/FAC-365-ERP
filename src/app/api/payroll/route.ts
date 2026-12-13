import {payrollBanks,savePayrollBank} from '@/lib/hr-payroll-banks';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf, authenticate } from '@/lib/auth';
import { getAll, createOrUpdate, deleteById, bumpDataStamp } from '@/app/api/sync/store';
import { getDb, saveDb } from '@/lib/db';
import { calculateControlledPayroll, payrollRunAction, ensurePayrollControl, adoptManualPayroll } from '@/lib/hr-payroll-store';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import { writeAudit } from '@/lib/audit-store';
import {
  calculatePayrollRun, computeGrossSalary, computeNetSalary, payslipsToWPSRecords,
  generateWPSFile, releasePayslip, markPayslipPaid, formatMoney, round2,
} from '@/lib/payroll';
import { resolveHrScope } from '@/lib/hr-access';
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
  const scope = await resolveHrScope({ ...auth.user, username: auth.username });

  if(action==='bank-profiles'){if(!scope.isPayrollStaff)return NextResponse.json({error:'Payroll access required.'},{status:403});return NextResponse.json(payrollBanks(await getDb()),{headers:{'Cache-Control':'private, no-store'}});}
  if (action === 'list' && table && PAYROLL_TABLES.includes(table)) {
    const data = await getAll(table) as unknown as Record<string, unknown>[];
    // A payslip is the employee's own document; everything else — structures,
    // runs, other people's slips — belongs to payroll administration.
    if (table === 'payslips' && !scope.isPayrollStaff) {
      const own = new Set(scope.ownEmpIds.map(String));
      return NextResponse.json(data.filter(r => own.has(String(r.empId ?? '')) && ['Released','Paid'].includes(String(r.status))));
    }
    if (!scope.isPayrollStaff) return NextResponse.json({ error: 'Payroll access is required.', restricted: true }, { status: 403 });
    return NextResponse.json(data);
  }

  // WPS file generation for a payroll run
  if (action === 'wps-file') {
    if (!scope.isPayrollStaff) return NextResponse.json({ error: 'Payroll access is required.', restricted: true }, { status: 403 });
    const runId = searchParams.get('runId') || '';
    const employerName = searchParams.get('employerName') || 'ERP Company';
    const employerTRN = searchParams.get('employerTRN') || undefined;
    const fileReference = searchParams.get('fileReference') || `WPS-${Date.now()}`;
    const salaryMonth = searchParams.get('salaryMonth') || new Date().toISOString().slice(0, 7);

    const payslips = (await getAll('payslips')) as unknown as Payslip[];
    const runPayslips = payslips.filter(p => p.runId === runId);
    if(!runPayslips.length||runPayslips.some(p=>p.status!=='Released'))return NextResponse.json({error:'Only a released, unpaid payroll run can be exported.'},{status:409});
    if(runPayslips.some(p=>!p.bankAccount?.trim()))return NextResponse.json({error:'Employee bank details are missing. Record and verify them before preparing a bank file.'},{status:409});
    // This legacy format remains an internal preview until a bank-specific SIF adapter is configured.
    return NextResponse.json({error:'Bank-specific WPS export is not configured. Do not submit the legacy preview as a bank file.'},{status:409});

  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  // Job titles in this ERP are descriptive, so "Manager" proved nothing about
  // payroll authority; the department directory does.
  const scope = await resolveHrScope({ ...auth.user, username: auth.username });
  if (!scope.isPayrollStaff) {
    return NextResponse.json({ error: 'Only HR administration or Finance payroll staff can change payroll.', restricted: true }, { status: 403 });
  }
  try {
    const body = await req.json();
    const { action, table, data } = body;
    /* Money actions are attributable. Amounts themselves are never written to
       the trail — only the record, the stage and how many rows were touched. */
    const audit = (name: string, target: string, details: string) =>
      writeAudit({ action: `payroll.${name}`, actor: auth.username, module: 'Payroll', target, details });
    if ((action === 'create-salary-structure' || action === 'release-payslips' || action === 'mark-paid') && !scope.isHrAdmin) {
      return NextResponse.json({ error: 'HR administration owns salary structures and payslip release.', restricted: true }, { status: 403 });
    }

    if(action==='save-bank-profile'&&data){try{const result=savePayrollBank(await getDb(),data,auth.username);saveDb();await audit('bank-profile.update',String(data.empId),'Reviewed employee payment instructions; existing released payslips unchanged');return NextResponse.json(result)}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Bank save failed.'},{status:409})}}

    // Create salary structure
    if (action === 'create-salary-structure' && table === 'salary_structures' && data) {
      const s = data as unknown as SalaryStructure;
      if (!s.id) s.id = `SAL-${Date.now().toString(36).toUpperCase()}`;
      if(!s.empId || !(await getAll('employees')).some(e=>e.id===s.empId))return NextResponse.json({error:'Select an existing employee.'},{status:400});
      for(const key of ['basic','housing','transport','otherAllowances','deductions'] as const){s[key]=Number(s[key]||0);if(!Number.isFinite(s[key])||s[key]<0)return NextResponse.json({error:'Salary components must be nonnegative amounts.'},{status:400});}
      s.currency = s.currency || 'AED';
      s.effectiveFrom = s.effectiveFrom || new Date().toISOString().slice(0, 10);
      s.netSalary = computeNetSalary(computeGrossSalary(s), s.deductions || 0);
      const ok = await createOrUpdate(table, s as unknown as Record<string, unknown>);
      if (!ok) return NextResponse.json({ error: 'Failed to save salary structure' }, { status: 500 });
      bumpDataStamp(table);
      await audit('structure.save', `${table}:${s.id}`, `salary structure recorded for ${s.empId}`);
      return NextResponse.json({ success: true, id: s.id });
    }

    // Calculate a payroll run from employees + structures
    if (action === 'calculate-run' && table === 'payroll_runs' && data) {
      const db=await getDb(); ensurePayrollControl(db);
      let result;
      db.run('BEGIN');
      try {result=calculateControlledPayroll(db,data,auth.username);db.run('COMMIT');saveDb();}
      catch(error){db.run('ROLLBACK');console.error('payroll.calculate',error);const msg=error instanceof Error?error.message:'';return NextResponse.json({error:msg&&msg.length<200&&!/(SQL|sqlite|stack|\\bdb\\b|exception)/i.test(msg)?msg:'Payroll calculation failed.'},{status:409});}
      bumpDataStamp('payroll_runs','payslips','payroll');
      await audit('run.calculate','payroll_runs:'+result.run.id,result.payslips.length+' payslips calculated');
      return NextResponse.json({success:true,run:result.run,payslipCount:result.payslips.length});
    }
    if(action==='prepare-manual'&&data){
      if(!scope.isHrAdmin)return NextResponse.json({error:'HR administration prepares manual payroll.'},{status:403});
      const db=await getDb();ensurePayrollControl(db);db.run('BEGIN');try{const runId=adoptManualPayroll(db,String(data.id),auth.username);db.run('COMMIT');saveDb();bumpDataStamp('payroll','payroll_runs','payslips');await audit('manual.prepare','payroll:'+data.id,'Linked manual record to '+runId);return NextResponse.json({success:true,runId});}catch(e){db.run('ROLLBACK');console.error('payroll.manual-prepare',e);const msg=e instanceof Error?e.message:'';return NextResponse.json({error:msg&&msg.length<200&&!/(SQL|sqlite|stack|\\bdb\\b|exception)/i.test(msg)?msg:'Manual payroll preparation failed.'},{status:409});}
    }
    if(['approve-run','release-run','pay-run'].includes(action)&&data){
      if(action!=='release-run'&&!canProcessPurchase(auth.user))return NextResponse.json({error:'Finance manager approval is required for ledger posting.'},{status:403});
      if(action==='release-run'&&!scope.isHrAdmin)return NextResponse.json({error:'HR administration releases payslips.'},{status:403});
      const db=await getDb();ensurePayrollControl(db);db.run('BEGIN');
      try {const result=payrollRunAction(db,action,data,auth.username);db.run('COMMIT');saveDb();bumpDataStamp('payroll_runs','payslips','payroll','journal_entries');await audit(action,'payroll_runs:'+data.runId,'Controlled payroll stage completed');return NextResponse.json(result);}
      catch(error){db.run('ROLLBACK');console.error('payroll.action',error);const msg=error instanceof Error?error.message:'';return NextResponse.json({error:msg&&msg.length<200&&!/(SQL|sqlite|stack|\\bdb\\b|exception)/i.test(msg)?msg:'Payroll action failed.'},{status:409});}
    }
    if(['release-payslips','mark-paid'].includes(action))return NextResponse.json({error:'Use the approved payroll run controls to release or record payment.'},{status:409});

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
  if(table!=='salary_structures')return NextResponse.json({error:'Retain payroll runs and payslips for audit. Use a controlled correction.'},{status:409});
  const result = await deleteById(table, id);
  bumpDataStamp(table);
  return NextResponse.json({ success: result });
}
