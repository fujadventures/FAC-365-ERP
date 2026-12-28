import type { EmpLeaveBalance } from '@/types';

/**
 * The leave policy HR administration records in erp_settings (leave*Days keys).
 *
 * These are the days a new entitlement starts from, never an employee's balance:
 * balances live in leave_balances and are granted per person. Kept free of server
 * imports so the screens and the API validate the numbers the same way.
 */
export type LeaveBucketKey = keyof EmpLeaveBalance;
export type LeavePolicy = Record<LeaveBucketKey, number>;

export const LEAVE_POLICY_KEYS: Record<LeaveBucketKey, string> = {
  annual: 'leaveAnnualDays',
  sick: 'leaveSickDays',
  emergency: 'leaveEmergencyDays',
  unpaid: 'leaveUnpaidDays',
};

export const LEAVE_BUCKET_LABELS: Record<LeaveBucketKey, string> = {
  annual: 'Annual Leave',
  sick: 'Sick Leave',
  emergency: 'Emergency Leave',
  unpaid: 'Unpaid Leave',
};

export const LEAVE_BUCKET_KEYS = Object.keys(LEAVE_POLICY_KEYS) as LeaveBucketKey[];

/** The policy the ERP shipped with, used until HR administration records another. */
export const DEFAULT_LEAVE_POLICY: LeavePolicy = { annual: 30, sick: 15, emergency: 6, unpaid: 30 };

/** A year cannot hold more days than this, so a typo cannot grant a decade. */
export const LEAVE_POLICY_MAX_DAYS = 366;

/** null when the value is not a day count the policy may hold. */
export function parsePolicyDays(value: unknown): number | null {
  if (typeof value === 'string' && !value.trim()) return null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= LEAVE_POLICY_MAX_DAYS ? n : null;
}

export function leavePolicyFromSettings(settings?: Record<string, string> | null): LeavePolicy {
  const out = {} as LeavePolicy;
  for (const k of LEAVE_BUCKET_KEYS) {
    out[k] = parsePolicyDays(settings?.[LEAVE_POLICY_KEYS[k]]) ?? DEFAULT_LEAVE_POLICY[k];
  }
  return out;
}

export function leavePolicyToSettings(policy: LeavePolicy): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of LEAVE_BUCKET_KEYS) out[LEAVE_POLICY_KEYS[k]] = String(policy[k]);
  return out;
}
/* ── Peak season ─────────────────────────────────────────────────────────── */

/** The approved leave rule: a request that touches these days needs the General Manager after HR. */
export const PEAK_SEASON = '15 Dec – 15 Jan';

/** True when any day from `from` to `to` (YYYY-MM-DD) falls between 15 December and 15 January. */
export function inPeakSeason(from: unknown, to: unknown): boolean {
  const start = String(from || '').slice(0, 10), end = String(to || '').slice(0, 10) || start;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return false;
  for (let year = Number(start.slice(0, 4)) - 1; year <= Number(end.slice(0, 4)); year++) {
    if (start <= `${year + 1}-01-15` && end >= `${year}-12-15`) return true;
  }
  return false;
}
type LeaveDates = { status?: unknown; from?: unknown; to?: unknown; startDate?: unknown; endDate?: unknown };
/** Older rows hold their days in startDate and endDate. */
export const isPeakLeave = (row: LeaveDates) => inPeakSeason(row.from || row.startDate, row.to || row.endDate);
/** HR has finished with it and only the General Manager's answer is missing. */
export const waitsForGm = (row: LeaveDates) => row.status === 'HR Reviewed' && isPeakLeave(row);
