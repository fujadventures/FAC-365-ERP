'use client';

/** True when any printable scalar field of the row contains the query. Used by
   the page action bar search so one box can cover a whole register. */
export function matchesQuery(row: unknown, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const record = row as Record<string, unknown>;
  if (!record || typeof record !== 'object') return false;
  return Object.values(record).some(value => {
    if (typeof value === 'string') return value.toLowerCase().includes(needle);
    if (typeof value === 'number' || typeof value === 'boolean') return String(value).toLowerCase().includes(needle);
    return false;
  });
}

export const filterByQuery = <T,>(rows: readonly T[], query: string): T[] =>
  rows.filter(row => matchesQuery(row, query));
