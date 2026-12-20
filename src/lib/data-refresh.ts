/**
 * One real "Refresh" for every page (16 Dec 2026). Pulls every shared table
 * again through ERPContext and runs the page's own loader when it has one.
 * Resolves when the data is back (or after 15 s at most).
 */
export function refreshData(pageLoader?: () => unknown): Promise<number> {
  if (typeof window === 'undefined') return Promise.resolve(Date.now());
  return new Promise(resolve => {
    let done = false;
    const finish = () => { if (done) return; done = true; window.removeEventListener('fac:refreshed', finish); resolve(Date.now()); };
    window.addEventListener('fac:refreshed', finish);
    const own = (async () => { try { await pageLoader?.(); } catch { /* the page shows its own error */ } })();
    window.dispatchEvent(new Event('fac:refresh'));
    void own;
    setTimeout(finish, 15000);
  });
}

export const PERIODS = [
  { id: 'all', en: 'All time', ar: 'كل الفترات' },
  { id: 'month', en: 'This month', ar: 'هذا الشهر' },
  { id: 'last-month', en: 'Last month', ar: 'الشهر الماضي' },
  { id: 'quarter', en: 'This quarter', ar: 'هذا الربع' },
  { id: 'year', en: 'This year', ar: 'هذه السنة' },
] as const;
export type PeriodId = typeof PERIODS[number]['id'];

/** True when an ISO-like date (`2026-12-11…`) falls in the period and fiscal year. */
export function inPeriod(value: string | undefined | null, period: PeriodId, year: string, now = new Date()): boolean {
  if (period === 'all' && year === 'all') return true;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''));
  if (!m) return period === 'all' && year === 'all';
  const y = Number(m[1]), mo = Number(m[2]) - 1;
  if (year !== 'all' && String(y) !== year) return false;
  const ny = now.getFullYear(), nm = now.getMonth();
  switch (period) {
    case 'all': return true;
    case 'month': return y === ny && mo === nm;
    case 'last-month': { const ly = nm === 0 ? ny - 1 : ny; const lm = nm === 0 ? 11 : nm - 1; return y === ly && mo === lm; }
    case 'quarter': return y === ny && Math.floor(mo / 3) === Math.floor(nm / 3);
    case 'year': return y === ny;
  }
}

/** Years present in the data, newest first. */
export function yearsOf(values: (string | undefined | null)[]): string[] {
  const set = new Set<string>();
  for (const v of values) { const m = /^(\d{4})-/.exec(String(v ?? '')); if (m) set.add(m[1]); }
  return [...set].sort().reverse();
}
