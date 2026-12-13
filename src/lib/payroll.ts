import type {
  PayrollRun,
  Payslip,
  SalaryStructure,
  WPSRecord,
  Employee,
} from '@/types';

const toCents = (n: number): number => Math.round(Number(n) * 100);
const fromCents = (c: number): number => Math.round(c) / 100;
export const round2 = (n: number): number => fromCents(toCents(n));

export const DEFAULT_CURRENCY = 'AED';
export const WPS_FILE_VERSION = 'SIF-001';

/* ═════════════════════════════════════════════════════════════════════════════════
   SALARY CALCULATION
══════════════════════════════════════════════════════════════════════════════════ */

/** Compute gross salary from a salary structure. */
export function computeGrossSalary(s: SalaryStructure): number {
  return round2(
    (s.basic || 0) + (s.housing || 0) + (s.transport || 0) + (s.otherAllowances || 0)
  );
}

/** Compute net salary: gross - deductions. */
export function computeNetSalary(gross: number, deductions: number): number {
  return round2(Math.max(0, gross - deductions));
}

/* ═════════════════════════════════════════════════════════════════════════════════
   PAYROLL RUN
══════════════════════════════════════════════════════════════════════════════════ */

export interface PayrollCalculationInput {
  run: PayrollRun;
  employees: Employee[];
  structures: Record<string, SalaryStructure>;
  additionalDeductions?: Record<string, number>; // empId -> extra deduction
  additionalAllowances?: Record<string, number>; // empId -> extra allowance
}

export function calculatePayrollRun(input: PayrollCalculationInput): {
  run: PayrollRun;
  payslips: Payslip[];
} {
  const { run, employees, structures, additionalDeductions = {}, additionalAllowances = {} } = input;
  const payslips: Payslip[] = [];
  let totalGross = 0;
  let totalDeductions = 0;
  let totalNet = 0;

  for (const emp of employees) {
    if (emp.status !== 'Active') continue;
    const s = structures[emp.id];
    if (!s) continue;

    const gross = round2(computeGrossSalary(s) + (additionalAllowances[emp.id] || 0));
    const deductions = round2((s.deductions || 0) + (additionalDeductions[emp.id] || 0));
    const net = computeNetSalary(gross, deductions);

    const payslip: Payslip = {
      id: `PSL-${run.id}-${emp.id}`,
      runId: run.id,
      empId: emp.id,
      empName: emp.name,
      periodStart: run.periodStart,
      periodEnd: run.periodEnd,
      basic: s.basic || 0,
      housing: s.housing || 0,
      transport: s.transport || 0,
      otherAllowances: round2((s.otherAllowances || 0)+(additionalAllowances[emp.id]||0)),
      grossSalary: gross,
      totalDeductions: deductions,
      netSalary: net,
      currency: s.currency || DEFAULT_CURRENCY,
      paymentMethod: 'Bank Transfer',
      status: 'Draft',
    };
    payslips.push(payslip);
    totalGross += gross;
    totalDeductions += deductions;
    totalNet += net;
  }

  const updatedRun: PayrollRun = {
    ...run,
    status: 'Calculated',
    totalGross: round2(totalGross),
    totalDeductions: round2(totalDeductions),
    totalNet: round2(totalNet),
    employeeCount: payslips.length,
  };

  return { run: updatedRun, payslips };
}

/* ═════════════════════════════════════════════════════════════════════════════════
   WPS (WAGES PROTECTION SYSTEM) - UAE CENTRAL BANK SIF FILE
═══════════════════════════════════════════════════════════════════════════════════ */

/** Convert payslips to WPS records for SIF file submission. */
export function payslipsToWPSRecords(payslips: Payslip[], salaryMonth: string): WPSRecord[] {
  return payslips
    .filter(p => p.status !== 'Paid')
    .map(p => ({
      empId: p.empId,
      empName: p.empName,
      ibanOrAccount: p.bankAccount || '',
      amount: p.netSalary,
      currency: p.currency || DEFAULT_CURRENCY,
      salaryMonth,
    }));
}

/** Generate UAE WPS SIF file content (fixed-width-ish, pipe-delimited). */
export function generateWPSFile(
  records: WPSRecord[],
  { employerName, employerTRN, fileReference }: { employerName: string; employerTRN?: string; fileReference: string },
): string {
  const lines: string[] = [];
  lines.push(`HDR|${WPS_FILE_VERSION}|${fileReference}|${new Date().toISOString()}|${employerName}|${employerTRN || ''}`);
  for (const r of records) {
    lines.push(`EMP|${r.empId}|${r.empName}|${r.ibanOrAccount}|${r.amount.toFixed(2)}|${r.currency}|${r.salaryMonth}`);
  }
  lines.push(`TRL|${records.length}|${records.reduce((s, r) => s + r.amount, 0).toFixed(2)}`);
  return lines.join('\n');
}

/* ═════════════════════════════════════════════════════════════════════════════════
   PAYSLIP OPERATIONS
══════════════════════════════════════════════════════════════════════════════════ */

export function releasePayslip(payslip: Payslip): Payslip {
  return { ...payslip, status: 'Released' };
}

export function markPayslipPaid(payslip: Payslip, wpsRef?: string): Payslip {
  return { ...payslip, status: 'Paid', wageProtectionSystemRef: wpsRef };
}

export function formatMoney(n: number, currency = DEFAULT_CURRENCY): string {
  const v = round2(n);
  return `${currency} ${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
