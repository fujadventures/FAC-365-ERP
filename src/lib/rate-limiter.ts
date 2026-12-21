// Kept on globalThis: Next bundles each route separately, and a module-level
// map would give every route its own counters, so a limit meant to cover
// several endpoints would not.
const _global = globalThis as typeof globalThis & { __erpRateLimits?: Map<string, { count: number; resetAt: number }> };
const attempts = (_global.__erpRateLimits ??= new Map<string, { count: number; resetAt: number }>());

function purgeExpired(now: number) {
  if (attempts.size < 5000) return;
  for (const [key, entry] of attempts) {
    if (now > entry.resetAt) attempts.delete(key);
  }
}

export function checkRateLimit(key: string, maxAttempts = 5, windowMs = 60000): boolean {
  const now = Date.now();
  purgeExpired(now);
  const entry = attempts.get(key);
  if (!entry || now > entry.resetAt) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) return false;
  entry.count++;
  return true;
}

export function getRemainingAttempts(key: string, maxAttempts = 5): number {
  const entry = attempts.get(key);
  if (!entry || Date.now() > entry.resetAt) return maxAttempts;
  return Math.max(0, maxAttempts - entry.count);
}
