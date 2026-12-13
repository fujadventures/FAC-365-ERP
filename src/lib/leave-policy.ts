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