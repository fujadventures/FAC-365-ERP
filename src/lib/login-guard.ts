/**
 * Account-level protection for the three endpoints that check a password
 * (/api/auth/login, /api/auth/token, /api/auth/check-creds).
 *
 * - One shared attempt budget per account across all three, so they cannot be
 *   used side by side to triple the guessing rate.
 * - A growing lockout after repeated failures: 5 failures in a row lock the
 *   account for 1 minute, and each further failure doubles that, up to 15
 *   minutes. A successful sign-in clears it.
 *
 * Unknown usernames are treated the same as real ones, so the answer never
 * tells a caller whether an account exists. The state is in memory and shared
 * by every route bundle in the process.
 */
import { checkRateLimit } from './rate-limiter';

export const PASSWORD_ATTEMPTS_PER_MINUTE = 10;
const FREE_FAILURES = 5;
const BASE_LOCK_MS = 60 * 1000;
const MAX_LOCK_MS = 15 * 60 * 1000;
/** Failures older than this no longer count toward a lockout. */
const FAILURE_MEMORY_MS = 60 * 60 * 1000;

interface Entry { failures: number; lockedUntil: number; lastFailure: number }

const _global = globalThis as typeof globalThis & { __erpLoginGuard?: Map<string, Entry> };
const failures: Map<string, Entry> = (_global.__erpLoginGuard ??= new Map());

const keyOf = (username: string) => String(username || '').trim().toLowerCase();

function purge(now: number) {
  if (failures.size < 5000) return;
  for (const [key, entry] of failures) {
    if (now - entry.lastFailure > FAILURE_MEMORY_MS && now > entry.lockedUntil) failures.delete(key);
  }
}

/** Shared per-account attempt budget. Returns false when the budget is spent. */
export function takePasswordAttempt(username: string): boolean {
  return checkRateLimit(`password:user:${keyOf(username)}`, PASSWORD_ATTEMPTS_PER_MINUTE, 60000);
}

/** Milliseconds until the account may try again, or 0 when it is not locked. */
export function lockoutRemaining(username: string, now = Date.now()): number {
  const entry = failures.get(keyOf(username));
  if (!entry) return 0;
  return Math.max(0, entry.lockedUntil - now);
}

/** Count a wrong password or MFA code against the account. */
export function recordPasswordFailure(username: string, now = Date.now()): void {
  purge(now);
  const key = keyOf(username);
  const prior = failures.get(key);
  const entry: Entry = prior && now - prior.lastFailure <= FAILURE_MEMORY_MS
    ? prior
    : { failures: 0, lockedUntil: 0, lastFailure: now };
  entry.failures += 1;
  entry.lastFailure = now;
  if (entry.failures >= FREE_FAILURES) {
    const lockMs = Math.min(MAX_LOCK_MS, BASE_LOCK_MS * 2 ** (entry.failures - FREE_FAILURES));
    entry.lockedUntil = now + lockMs;
  }
  failures.set(key, entry);
}

/** A full sign-in succeeded: forget earlier failures. */
export function clearPasswordFailures(username: string): void {
  failures.delete(keyOf(username));
}

/** The 429 answer for a locked or over-budget account. */
export function lockedMessage(username: string): string {
  const minutes = Math.max(1, Math.ceil(lockoutRemaining(username) / 60000));
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}
