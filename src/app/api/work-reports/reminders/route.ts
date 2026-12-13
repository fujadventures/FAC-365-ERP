/**
 * My Work Reports - deadline reminders (Administration).
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getAllReports, getWrConfig } from '@/lib/work-report-store';
import { isWorkReportAdmin, periodFor, isOverdueFor, missingSubmissions, periodDeadline } from '@/lib/work-reports';
import { EMPLOYEES } from '@/data/employees';
import type { WorkReportPeriodType } from '@/types/work-reports';

export interface WorkReportReminder {
  key: string;
  kind: 'deadline-approaching' | 'overdue';
  periodType: WorkReportPeriodType;
  periodKey: string;
  empId: string;
  empName: string;
  dept: string;
  deadline: string;
  message: string;
}

const PERIOD_TYPES: WorkReportPeriodType[] = ['weekly', 'monthly', 'quarterly', 'yearly'];

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const user = { username: auth.user.username, name: auth.user.name, role: auth.user.role, dept: auth.user.dept };
  if (!isWorkReportAdmin(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const cfg = await getWrConfig();
  const reports = await getAllReports();
  const now = new Date();

  const openPeriods = Object.fromEntries(PERIOD_TYPES.map(pt => [pt, periodFor(pt, now, cfg.timezone)])) as Record<WorkReportPeriodType, { periodKey: string; periodStart: string; periodEnd: string; periodLabel: string }>;
  const open: Record<WorkReportPeriodType, { periodKey: string }> = Object.fromEntries(PERIOD_TYPES.map(pt => [pt, { periodKey: openPeriods[pt].periodKey }])) as Record<WorkReportPeriodType, { periodKey: string }>;

  const reminders: WorkReportReminder[] = [];

  if (cfg.remindersEnabled) {
    const missing = missingSubmissions(reports, EMPLOYEES, open);
    for (const m of missing) {
      const start = openPeriods[m.periodType].periodStart;
      const overdue = isOverdueFor(m.periodType, start, cfg, now);
      if (!overdue) continue;
      reminders.push({
        key: `WR-REM-${m.empId}-${m.periodType}-${m.periodKey}-overdue`,
        kind: 'overdue',
        periodType: m.periodType,
        periodKey: m.periodKey,
        empId: m.empId,
        empName: m.empName,
        dept: m.dept,
        deadline: periodDeadline(m.periodType, start, cfg),
        message: `${m.empName} has not submitted their ${m.periodType} report for ${m.periodKey}.`,
      });
    }

    const deadlineDaysAhead = cfg.remindDaysBefore ?? 2;
    const submittedIdsPerType = Object.fromEntries(PERIOD_TYPES.map(pt => [pt, new Set()])) as Record<WorkReportPeriodType, Set<string>>;
    PERIOD_TYPES.forEach(pt => {
      reports.filter(r => r.periodType === pt && r.periodKey === open[pt].periodKey && r.status !== 'Draft')
        .forEach(r => submittedIdsPerType[pt].add(r.empId));
    });
    const activeEmps = EMPLOYEES.filter(e => !e.status || e.status === 'Active');
    for (const pt of PERIOD_TYPES) {
      const start = openPeriods[pt].periodStart;
      const dlIso = periodDeadline(pt, start, cfg);
      const msLeft = new Date(dlIso).getTime() - now.getTime();
      if (msLeft > 0 && msLeft <= deadlineDaysAhead * 86400000) {
        for (const e of activeEmps) {
          const empId = (e as any).id || (e as any).username;
          if (submittedIdsPerType[pt].has(empId)) continue;
          const draft = reports.find(r => r.empId === empId && r.periodType === pt && r.periodKey === open[pt].periodKey && r.status === 'Draft');
          reminders.push({
            key: `WR-REM-${empId}-${pt}-${open[pt].periodKey}-approaching`,
            kind: 'deadline-approaching',
            periodType: pt,
            periodKey: open[pt].periodKey,
            empId,
            empName: e.name,
            dept: e.dept,
            deadline: dlIso,
            message: draft
              ? `${e.name} has a ${pt} report draft for ${open[pt].periodKey} - the deadline is approaching.`
              : `${e.name} has not started their ${pt} report for ${open[pt].periodKey} - the deadline is approaching.`,
          });
        }
      }
    }
  }

  return NextResponse.json({ reminders, openWeekly: openPeriods.weekly, openMonthly: openPeriods.monthly, openQuarterly: openPeriods.quarterly, openYearly: openPeriods.yearly, openPeriods });
}
