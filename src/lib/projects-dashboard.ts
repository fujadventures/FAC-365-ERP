/* Figures for the Projects dashboard (design-mockups/prototype/06-Projects.html), worked out from real records. */

export type Tone = 'ok' | 'at' | 'cr' | 'in' | 'nu';

export type DashProject = {
  id: string; name: string; status: string; startDate?: string; endDate?: string;
  completion?: number; progress?: number; riskLevel?: string;
  budget?: number; approvedBudget?: number; spent?: number;
};
export type DashTask = { id: string; projectId: string; task?: string; title?: string; status: string; dueDate?: string; assignee?: string };
export type DashMilestone = { id: string; projectId: string; name: string; dueDate: string; status: string; progress?: number };

const MS_DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (s: string) => Date.parse(s.slice(0, 10) + 'T00:00:00Z');
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const done = (status: string) => /^(completed|done|closed)$/i.test(status);
const closed = (status: string) => done(status) || /cancel/i.test(status);
const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));

export const projectProgress = (p: DashProject) => clamp(Math.round(Number(p.completion ?? p.progress) || 0));

/** Share of the planned duration already gone, or null when the dates are missing. */
export function elapsedPct(p: DashProject, today: string): number | null {
  if (!p.startDate || !p.endDate) return null;
  const s = day(p.startDate), e = day(p.endDate), t = day(today);
  if (!(e > s)) return null;
  return clamp(Math.round(((t - s) / (e - s)) * 100));
}

export function projectHealth(p: DashProject, today: string): { tone: Tone; label: string } {
  if (done(p.status)) return { tone: 'ok', label: 'Completed' };
  if (/delay|block/i.test(p.status)) return { tone: 'cr', label: 'Delayed' };
  if (/hold/i.test(p.status)) return { tone: 'nu', label: 'On hold' };
  if (/plan/i.test(p.status)) return { tone: 'in', label: 'Planning' };
  const pct = projectProgress(p);
  if (p.endDate && p.endDate.slice(0, 10) < today && pct < 100) return { tone: 'cr', label: 'Overdue' };
  const el = elapsedPct(p, today);
  if ((el !== null && el - pct > 15) || /high|critical/i.test(p.riskLevel || '')) return { tone: 'at', label: 'At risk' };
  return { tone: 'ok', label: 'On track' };
}

/** Six months: two before the current month, the current month and three after. */
export function timelineWindow(today: string) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) - 1;
  const first = Date.UTC(y, m - 2, 1), end = Date.UTC(y, m + 4, 1);
  const months = Array.from({ length: 6 }, (_, i) => MONTHS[new Date(Date.UTC(y, m - 2 + i, 1)).getUTCMonth()]);
  const pos = (t: number) => clamp(((t - first) / (end - first)) * 100);
  return { from: iso(first), to: iso(end - MS_DAY), months, todayPct: pos(day(today)), pos };
}

const TONE_ORDER: Record<Tone, number> = { cr: 0, at: 1, ok: 2, in: 3, nu: 4 };

export function projectTimeline(projects: readonly DashProject[], today: string, limit = 6) {
  const w = timelineWindow(today);
  return projects
    .filter(p => !closed(p.status) && p.startDate && p.endDate && p.startDate.slice(0, 10) <= w.to && p.endDate.slice(0, 10) >= w.from)
    .map(p => {
      const left = w.pos(day(p.startDate!)), right = w.pos(day(p.endDate!) + MS_DAY);
      return { id: p.id, name: p.name, left, width: Math.max(2, right - left), pct: projectProgress(p), ...projectHealth(p, today) };
    })
    .sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone] || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/** ISO week number of a yyyy-mm-dd date. */
export function isoWeek(date: string): number {
  const d = new Date(day(date));
  const dow = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dow);
  const y0 = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - y0) / MS_DAY + 1) / 7);
}

/** Tasks by the week they fall due (Monday to Sunday), the last `weeks` weeks up to this one.
 *  `done` is how many of those are now complete; `overdue` how many of a past week are still open. */
export function tasksByDueWeek(tasks: readonly DashTask[], today: string, weeks = 8) {
  const t = day(today);
  const monday = t - (((new Date(t).getUTCDay() + 6) % 7) * MS_DAY);
  return Array.from({ length: weeks }, (_, i) => {
    const from = iso(monday - (weeks - 1 - i) * 7 * MS_DAY), to = iso(day(from) + 6 * MS_DAY);
    const due = tasks.filter(k => k.dueDate && k.dueDate.slice(0, 10) >= from && k.dueDate.slice(0, 10) <= to);
    const finished = due.filter(k => done(k.status)).length;
    const open = due.filter(k => !closed(k.status) && k.dueDate!.slice(0, 10) < today).length;
    return { label: `W${isoWeek(from)}`, from, to, due: due.length, done: finished, overdue: open };
  });
}

export const overdueTasks = (tasks: readonly DashTask[], today: string) =>
  tasks.filter(k => k.dueDate && k.dueDate.slice(0, 10) < today && !closed(k.status));

const daysTo = (date: string, today: string) => Math.round((day(date) - day(today)) / MS_DAY);

/** Open milestones that are late or due within `days` days, soonest first. */
export function nextMilestones(milestones: readonly DashMilestone[], projects: readonly DashProject[], today: string, days = 21) {
  const names = new Map(projects.map(p => [p.id, p.name]));
  return milestones
    .filter(m => m.dueDate && !closed(m.status) && daysTo(m.dueDate, today) <= days && names.has(m.projectId))
    .map(m => ({ ...m, project: names.get(m.projectId)!, daysLeft: daysTo(m.dueDate, today) }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** Open tasks due from today to `days` days ahead, soonest first. */
export function taskDeadlines(tasks: readonly DashTask[], projects: readonly DashProject[], today: string, days = 14) {
  const names = new Map(projects.map(p => [p.id, p.name]));
  return tasks
    .filter(k => k.dueDate && !closed(k.status) && daysTo(k.dueDate, today) >= 0 && daysTo(k.dueDate, today) <= days)
    .map(k => ({ id: k.id, title: k.task || k.title || 'Task', project: names.get(k.projectId) || '', date: k.dueDate!.slice(0, 10), daysLeft: daysTo(k.dueDate!, today) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Spent against approved budget over the given projects; null when no project has a budget. */
export function portfolioBudget(projects: readonly DashProject[]) {
  const withBudget = projects.filter(p => (Number(p.approvedBudget) || Number(p.budget) || 0) > 0);
  if (!withBudget.length) return null;
  const approved = withBudget.reduce((n, p) => n + (Number(p.approvedBudget) || Number(p.budget) || 0), 0);
  const spent = projects.reduce((n, p) => n + (Number(p.spent) || 0), 0);
  const largest = [...projects].sort((a, b) => (Number(b.spent) || 0) - (Number(a.spent) || 0))[0];
  return { approved, spent, pct: Math.round((spent / approved) * 100), largest: largest && Number(largest.spent) > 0 ? largest.name : '' };
}

/** Average share of planned time gone, over open projects that have both dates. */
export function averageElapsed(projects: readonly DashProject[], today: string): number | null {
  const vals = projects.filter(p => !closed(p.status)).map(p => elapsedPct(p, today)).filter((v): v is number => v !== null);
  return vals.length ? Math.round(vals.reduce((n, v) => n + v, 0) / vals.length) : null;
}
