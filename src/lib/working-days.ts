/*
 * UAE working week (Monday to Friday) for due dates on project tasks.
 * Saturday and Sunday are off; `holidays` are extra days off (YYYY-MM-DD).
 */

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function isWorkingDay(date: string, holidays: string[] = []): boolean {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  const wd = d.getUTCDay();
  return wd !== 0 && wd !== 6 && !holidays.includes(date.slice(0, 10));
}

/** `n` working days after `date` (n = 0 moves a day off forward to the next working day). */
export function addWorkingDays(date: string, n: number, holidays: string[] = []): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(d.getTime())) return date;
  let left = Math.max(0, Math.round(n));
  while (!isWorkingDay(iso(d), holidays)) d.setUTCDate(d.getUTCDate() + 1);
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (isWorkingDay(iso(d), holidays)) left--;
  }
  return iso(d);
}
