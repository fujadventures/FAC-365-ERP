import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById, upsert } from '@/lib/db';
import { nowIso, str } from '@/lib/finance-store';
import { achievementPct, kpiCode, normalizeKpiText, ragOf, type RagTone } from '@/lib/strategy-kpi-rules';
import { canLinkJob, cardOf, employeeForUser, type JobUser } from '@/lib/my-job';
import { canManageStrategy } from '@/lib/strategy-kpis';
import jobDescriptions from '@/data/job-descriptions.json';
import type { JobDocument } from '@/lib/job-description-tree';

/*
 * Personal KPI scorecard.
 *
 * Each employee is measured on the KPIs of their own job card, per quarter.
 * The manager (the seat the card reports to) or HR / Strategy sets the
 * target; the employee records the actual with a note; the manager approves
 * or returns it. One row per employee, card KPI and quarter.
 */

export type Row = Record<string, unknown>;
const documents = jobDescriptions.documents as unknown as JobDocument[];
const TABLE = 'employee_kpi_scores';

export const SCORE_STATUSES = ['open', 'submitted', 'approved', 'returned'] as const;
export type ScoreStatus = (typeof SCORE_STATUSES)[number];

/** '2026-Q4' for a date. */
export function quarterOf(date: Date = new Date()): string {
  return `${date.getFullYear()}-Q${Math.floor(date.getMonth() / 3) + 1}`;
}

export const isQuarter = (period: string) => /^\d{4}-Q[1-4]$/.test(String(period));

/** The current quarter and the three before it, newest first. */
export function recentQuarters(date: Date = new Date(), count = 4): string[] {
  const out: string[] = [];
  let year = date.getFullYear();
  let q = Math.floor(date.getMonth() / 3) + 1;
  for (let i = 0; i < count; i += 1) {
    out.push(`${year}-Q${q}`);
    q -= 1;
    if (q === 0) { q = 4; year -= 1; }
  }
  return out;
}

export const scoreId = (empId: string, period: string, index: number) => `EKS-${empId}-${period}-${index}`;

export interface ScoreLine {
  id: string;
  index: number;
  text: string;
  target: number | null;
  targetSource: 'set' | 'catalogue' | 'none';
  direction: 'higher' | 'lower';
  actual: number | null;
  note: string;
  status: ScoreStatus;
  achievement: number | null;
  rag: RagTone;
  enteredBy: string;
  enteredAt: string;
  reviewedBy: string;
  reviewedAt: string;
  reviewNote: string;
}

export interface Scorecard {
  employee: { id: string; name: string; dept: string; role: string; jobCode: string };
  card: { code: string; title: string; unit: string; reportsTo: string } | null;
  period: string;
  lines: ScoreLine[];
  summary: { kpis: number; withTarget: number; submitted: number; approved: number; returned: number; score: number | null; rag: RagTone };
}

const num = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Catalogue targets by KPI code, so a target the Strategy office set is the default. */
function catalogueTargets(db: SqlJsDatabase): Map<string, { target: number; direction: 'higher' | 'lower' }> {
  const map = new Map<string, { target: number; direction: 'higher' | 'lower' }>();
  for (const kpi of queryAll(db, 'strategy_kpis')) {
    const target = Number(kpi.targetValue);
    if (str(kpi.code) && Number.isFinite(target) && target > 0) {
      map.set(str(kpi.code), { target, direction: str(kpi.direction) === 'lower' ? 'lower' : 'higher' });
    }
  }
  return map;
}

export function scorecardOf(db: SqlJsDatabase, employee: Row, period: string, catalogue = catalogueTargets(db)): Scorecard {
  const card = cardOf(employee, documents);
  const empId = str(employee.id);
  const rows = new Map(queryAll(db, TABLE)
    .filter(row => str(row.empId) === empId && str(row.period) === period && (!card || str(row.jobCode) === card.code))
    .map(row => [Number(row.kpiIndex), row]));

  const lines: ScoreLine[] = (card?.kpis ?? []).map((text, index) => {
    const row = rows.get(index);
    const fromCatalogue = catalogue.get(kpiCode(normalizeKpiText(text)));
    const setTarget = num(row?.target);
    const target = setTarget !== null && setTarget > 0 ? setTarget : fromCatalogue?.target ?? null;
    const direction = (str(row?.direction) || fromCatalogue?.direction || 'higher') === 'lower' ? 'lower' : 'higher';
    const actual = num(row?.actual);
    const status = (SCORE_STATUSES as readonly string[]).includes(str(row?.status)) ? str(row?.status) as ScoreStatus : 'open';
    const achievement = target && actual !== null ? achievementPct(actual, target, direction) : null;
    return {
      id: scoreId(empId, period, index),
      index,
      text,
      target,
      targetSource: setTarget !== null && setTarget > 0 ? 'set' : fromCatalogue ? 'catalogue' : 'none',
      direction,
      actual,
      note: str(row?.note),
      status,
      achievement,
      rag: status === 'approved' ? ragOf(achievement) : 'nu',
      enteredBy: str(row?.enteredBy),
      enteredAt: str(row?.enteredAt),
      reviewedBy: str(row?.reviewedBy),
      reviewedAt: str(row?.reviewedAt),
      reviewNote: str(row?.reviewNote),
    };
  });

  const approved = lines.filter(line => line.status === 'approved' && line.achievement !== null);
  const score = approved.length
    ? Math.round(approved.reduce((sum, line) => sum + Math.min(line.achievement as number, 120), 0) / approved.length)
    : null;
  return {
    employee: { id: empId, name: str(employee.name), dept: str(employee.dept), role: str(employee.role), jobCode: str(employee.jobCode) },
    card: card ? { code: card.code, title: card.title, unit: card.unit, reportsTo: card.reportsTo } : null,
    period,
    lines,
    summary: {
      kpis: lines.length,
      withTarget: lines.filter(line => line.target !== null).length,
      submitted: lines.filter(line => line.status === 'submitted').length,
      approved: lines.filter(line => line.status === 'approved').length,
      returned: lines.filter(line => line.status === 'returned').length,
      score,
      rag: ragOf(score),
    },
  };
}

/** HR, administrators and the Strategy office see and review every scorecard. */
export const isOverseer = (user: JobUser) => canLinkJob(user) || canManageStrategy({ ...user, username: user.username || '' });

/** The employees whose card reports to this employee's card. */
export function directReports(employees: Row[], manager: Row | null): Row[] {
  const managerCard = cardOf(manager, documents);
  if (!managerCard) return [];
  return employees.filter(employee => {
    if (str(employee.id) === str(manager?.id)) return false;
    const card = cardOf(employee, documents);
    return !!card && card.reportsTo === managerCard.title;
  });
}

/** Can this user set targets for and review this employee's scorecard? */
export function canReview(db: SqlJsDatabase, user: JobUser, employee: Row): boolean {
  if (isOverseer(user)) return true;
  const me = employeeForUser(queryAll(db, 'employees'), user);
  if (!me || str(me.id) === str(employee.id)) return false;
  return directReports(queryAll(db, 'employees'), me).some(row => str(row.id) === str(employee.id));
}

function lineContext(db: SqlJsDatabase, empId: string, period: string, index: number) {
  if (!isQuarter(period)) throw new Error('Use a quarter such as 2026-Q4.');
  const employee = queryById(db, 'employees', empId);
  if (!employee) throw new Error('Employee not found.');
  const card = cardOf(employee, documents);
  if (!card) throw new Error('This employee has no job card yet.');
  if (!Number.isInteger(index) || index < 0 || index >= card.kpis.length) throw new Error('KPI not found on the job card.');
  const id = scoreId(empId, period, index);
  const existing = queryById(db, TABLE, id);
  const base: Row = existing ?? {
    id, empId, jobCode: card.code, kpiIndex: index, kpiText: card.kpis[index], period,
    target: null, direction: '', actual: null, note: '', status: 'open',
    enteredBy: '', enteredAt: '', reviewedBy: '', reviewedAt: '', reviewNote: '',
  };
  return { employee, card, base };
}

/** The manager, HR or Strategy sets the quarter's target for one KPI. */
export function setScoreTarget(
  db: SqlJsDatabase,
  input: { empId: string; period: string; index: number; target: number; direction?: string },
  user: JobUser,
): Row {
  const { employee, base } = lineContext(db, input.empId, input.period, Number(input.index));
  if (!canReview(db, user, employee)) throw new Error('Only the manager, HR or Strategy can set targets.');
  if (str(base.status) === 'approved') throw new Error('This KPI is already approved for the quarter.');
  const target = Number(input.target);
  if (!Number.isFinite(target) || target <= 0) throw new Error('A target must be a number above zero.');
  const next: Row = { ...base, target, direction: input.direction === 'lower' ? 'lower' : 'higher' };
  if (!upsert(db, TABLE, next)) throw new Error('Target save failed.');
  return next;
}

/** The employee records the quarter's actual for one of their KPIs. */
export function submitScore(
  db: SqlJsDatabase,
  input: { period: string; index: number; actual: number; note?: string },
  user: JobUser,
): Row {
  const me = employeeForUser(queryAll(db, 'employees'), user);
  if (!me) throw new Error('Your account is not in the employee directory.');
  const { base } = lineContext(db, str(me.id), input.period, Number(input.index));
  if (['submitted', 'approved'].includes(str(base.status))) throw new Error('This KPI is already submitted for the quarter.');
  const actual = Number(input.actual);
  if (!Number.isFinite(actual) || actual < 0) throw new Error('Enter an actual of zero or more.');
  const next: Row = {
    ...base,
    actual,
    note: String(input.note || '').slice(0, 1000),
    status: 'submitted',
    enteredBy: user.username || user.name || '',
    enteredAt: nowIso(),
  };
  if (!upsert(db, TABLE, next)) throw new Error('Save failed.');
  return next;
}

/** The manager, HR or Strategy approves or returns a submitted actual. */
export function reviewScore(
  db: SqlJsDatabase,
  input: { empId: string; period: string; index: number; decision: string; note?: string },
  user: JobUser,
): Row {
  const { employee, base } = lineContext(db, input.empId, input.period, Number(input.index));
  if (!canReview(db, user, employee)) throw new Error('Only the manager, HR or Strategy can review.');
  if (str(base.status) !== 'submitted') throw new Error('Nothing is waiting for review on this KPI.');
  const decision = input.decision === 'approve' ? 'approved' : input.decision === 'return' ? 'returned' : '';
  if (!decision) throw new Error('Choose approve or return.');
  if (decision === 'approved' && !(Number(base.target) > 0)) {
    const catalogue = catalogueTargets(db).get(kpiCode(normalizeKpiText(str(base.kpiText))));
    if (!catalogue) throw new Error('Set a target before approving.');
    base.target = catalogue.target;
    base.direction = base.direction || catalogue.direction;
  }
  if (decision === 'returned' && !String(input.note || '').trim()) throw new Error('Say what to correct when returning.');
  const next: Row = {
    ...base,
    status: decision,
    reviewedBy: user.username || user.name || '',
    reviewedAt: nowIso(),
    reviewNote: String(input.note || '').slice(0, 1000),
  };
  if (!upsert(db, TABLE, next)) throw new Error('Save failed.');
  return next;
}

export interface ScorecardView {
  period: string;
  periods: string[];
  mine: Scorecard | null;
  team: Scorecard[];
  overseer: boolean;
}

/** My scorecard plus the scorecards I review (direct reports, or everyone for HR / Strategy). */
export function scorecardView(db: SqlJsDatabase, user: JobUser, period: string): ScorecardView {
  const employees = queryAll(db, 'employees');
  const me = employeeForUser(employees, user);
  const catalogue = catalogueTargets(db);
  const overseer = isOverseer(user);
  const reviewable = overseer
    ? employees.filter(employee => str(employee.id) !== str(me?.id) && cardOf(employee, documents))
    : directReports(employees, me);
  return {
    period,
    periods: recentQuarters(),
    mine: me ? scorecardOf(db, me, period, catalogue) : null,
    team: reviewable
      .map(employee => scorecardOf(db, employee, period, catalogue))
      .sort((a, b) => b.summary.submitted - a.summary.submitted || a.employee.name.localeCompare(b.employee.name)),
    overseer,
  };
}

/* ── Notifications ─────────────────────────────────────────────────────── */

export interface ScoreNotice { user: string; message: string; dedupeKey: string; module: 'my-job' }

const norm = (value: unknown) => str(value).trim().toLowerCase();

/** The login (username) of an employee record: by email, then by name. */
export function usernameOf(users: Row[], employee: Row | null): string {
  if (!employee) return '';
  const email = norm(employee.email);
  const name = norm(employee.name);
  const hit = users.find(user => email && norm(user.email) === email)
    ?? users.find(user => name && norm(user.name) === name);
  return hit ? str(hit.username) : '';
}

/**
 * Who hears about a scorecard change: a submission goes to the employee's
 * manager (the seat their card reports to); a decision goes to the employee.
 */
export function scoreNotices(db: SqlJsDatabase, row: Row, actor: JobUser): ScoreNotice[] {
  const employees = queryAll(db, 'employees');
  const users = queryAll(db, 'erp_users');
  const employee = employees.find(entry => str(entry.id) === str(row.empId)) ?? null;
  const kpi = str(row.kpiText).slice(0, 90).replace(/[.。\s]+$/, '');
  const period = str(row.period);
  const status = str(row.status);
  const stamp = `${str(row.id)}-${status}-${str(row.enteredAt)}-${str(row.reviewedAt)}`;
  const self = norm(actor.username);
  if (status === 'submitted') {
    const card = cardOf(employee, documents);
    const managers = card ? employees.filter(entry => cardOf(entry, documents)?.title === card.reportsTo) : [];
    return managers
      .map(manager => usernameOf(users, manager))
      .filter(user => user && norm(user) !== self)
      .map(user => ({
        user,
        module: 'my-job' as const,
        dedupeKey: `kpi-${stamp}-${user}`,
        message: `${str(employee?.name) || 'An employee'} submitted a KPI actual for ${period} (${str(row.actual)}): ${kpi}. Open My Job & KPIs to review.`,
      }));
  }
  if (status === 'approved' || status === 'returned') {
    const user = usernameOf(users, employee);
    if (!user || norm(user) === self) return [];
    const verb = status === 'approved' ? 'approved' : 'returned';
    const note = str(row.reviewNote) ? ` Note: ${str(row.reviewNote).slice(0, 200)}` : '';
    return [{
      user,
      module: 'my-job',
      dedupeKey: `kpi-${stamp}-${user}`,
      message: `Your KPI for ${period} was ${verb} by ${actor.name || actor.username || 'your manager'}: ${kpi}.${note}`,
    }];
  }
  return [];
}
