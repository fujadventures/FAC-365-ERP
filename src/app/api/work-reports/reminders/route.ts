/**
 * My Work Reports — deadline reminders (Administration).
 *
 * GET /api/work-reports/reminders
 *   Computes deadline/overdue reminder payloads for the currently open
 *   weekly and monthly periods. The client turns these into in-app
 *   notifications + emails, deduplicated by the deterministic reminder key.
 *
 * Scope: Administration (dept) or Super Admin only.
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getAllReports, getWrConfig } from '@/lib/work-report-store';
import { isWorkReportAdmin, periodFor, isOverdueFor, missingSubmissions, periodDeadline } from '@/lib/work-reports';
import { EMPLOYEES } from '@/data/employees';
import type { WorkReportPeriodType } from '@/types/work-reports';

export interface WorkReportReminder {
  /** Deterministic key — the client uses it to avoid duplicate notifications. */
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

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const user = { username: auth.user.username, name: auth.user.name, role: auth.user.role, dept: auth.user.dept };
  if (!isWorkReportAdmin(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const cfg = await getWrConfig();
  const reports = await getAllReports();
  const now = new Date();

  const openWeekly = periodFor('weekly', now, cfg.timezone);
  const openMonthly = periodFor('monthly', now, cfg.timezone);
  const open: Record<WorkReportPeriodType, { periodKey: string }> = {
    weekly: { periodKey: openWeekly.periodKey },
    monthly: { periodKey: openMonthly.periodKey },
  };

  const reminders: WorkReportReminder[] = [];

  if (cfg.remindersEnabled) {
    // Missing submissions (overdue only counts once the deadline passed).
    const missing = missingSubmissions(reports, EMPLOYEES, open);
    for (const m of missing) {
      const overdue = isOverdueFor(m.periodType, m.periodType === 'weekly' ? openWeekly.periodStart : openMonthly.periodStart, cfg, now);
      if (!overdue) continue;
      const deadline = '—';
      reminders.push({
        key: `WR-REM-${m.empId}-${m.periodType}-${m.periodKey}-overdue`,
        kind: 'overdue',
        periodType: m.periodType,
        periodKey: m.periodKey,
        empId: m.empId,
        empName: m.empName,
        dept: m.dept,
        deadline,
        message: `${m.empName} has not submitted their ${m.periodType} report for ${m.periodKey}.`,
      });
    }

    // Deadline approaching for employees with a Draft or nothing (not yet submitted).
    const deadlineDaysAhead = cfg.remindDaysBefore ?? 2;
    const submittedIdsPerType: Record<WorkReportPeriodType, Set<string>> = { weekly: new Set(), monthly: new Set() };
    (['weekly', 'monthly'] as WorkReportPeriodType[]).forEach(pt => {
      reports.filter(r => r.periodType === pt && r.periodKey === open[pt].periodKey && r.status !== 'Draft')
        .forEach(r => submittedIdsPerType[pt].add(r.empId));
    });
    const activeEmps = EMPLOYEES.filter(e => !e.status || e.status === 'Active');
    for (const pt of ['weekly', 'monthly'] as WorkReportPeriodType[]) {
      const start = pt === 'weekly' ? openWeekly.periodStart : openMonthly.periodStart;
      const dlIso = periodDeadline(pt, start, cfg);
      const msLeft = new Date(dlIso).getTime() - now.getTime();
      if (msLeft > 0 && msLeft <= deadlineDaysAhead * 86400000) {
        for (const e of activeEmps) {
          if (submittedIdsPerType[pt].has(e.id)) continue;
          const draft = reports.find(r => r.empId === e.id && r.periodType === pt && r.periodKey === open[pt].periodKey && r.status === 'Draft');
          reminders.push({
            key: `WR-REM-${e.id}-${pt}-${open[pt].periodKey}-approaching`,
            kind: 'deadline-approaching',
            periodType: pt,
            periodKey: open[pt].periodKey,
            empId: e.id,
            empName: e.name,
            dept: e.dept,
            deadline: dlIso,
            message: draft
              ? `${e.name} has a ${pt} report draft for ${open[pt].periodKey} — the deadline is approaching.`
              : `${e.name} has not started their ${pt} report for ${open[pt].periodKey} — the deadline is approaching.`,
          });
        }
      }
    }
  }

  return NextResponse.json({ reminders, openWeekly, openMonthly });
}
