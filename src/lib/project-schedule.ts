import type { ProjectTask } from '@/types';

export interface ScheduledTask extends ProjectTask {
  earlyStart: string;
  earlyFinish: string;
  lateStart: string;
  lateFinish: string;
  slack: number;
  isCritical: boolean;
}

function addDays(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function diffDays(a: string, b: string): number {
  const ms = new Date(a + 'T00:00:00').getTime() - new Date(b + 'T00:00:00').getTime();
  return Math.round(ms / 86400000);
}

function maxDate(dates: string[]): string {
  return dates.reduce((a, b) => (a > b ? a : b), dates[0] || '');
}

function minDate(dates: string[]): string {
  return dates.reduce((a, b) => (a < b ? a : b), dates[0] || '');
}

export function scheduleTasks(tasks: ProjectTask[]): ScheduledTask[] {
  if (!tasks.length) return [];
  const byId = new Map(tasks.map(t => [t.id, t]));
  const dur = (t: ProjectTask) => Math.max(1, Math.ceil((t.estimatedHrs || 8) / 8));
  const startOf = (t: ProjectTask) => t.startDate || t.dueDate || today();

  const es = new Map<string, string>();
  const ef = new Map<string, string>();
  const visited = new Set<string>();

  function forward(id: string): void {
    if (visited.has(id)) return;
    visited.add(id);
    const t = byId.get(id);
    if (!t) return;
    const preds = (t.dependencies || [])
      .map(d => byId.get(d.taskId))
      .filter(Boolean) as ProjectTask[];
    for (const p of preds) forward(p.id);

    let esDate = startOf(t);
    for (const p of preds) {
      const pEf = ef.get(p.id) || p.dueDate || today();
      const pEs = es.get(p.id) || p.dueDate || today();
      const type = t.dependencies?.find(d => d.taskId === p.id)?.type || 'FS';
      if (type === 'FS') esDate = maxDate([esDate, addDays(pEf, 1)]);
      else if (type === 'SS') esDate = maxDate([esDate, pEs]);
    }
    es.set(id, esDate);
    ef.set(id, addDays(esDate, dur(t) - 1));
  }

  for (const t of tasks) forward(t.id);

  const projectEnd = maxDate([...ef.values()]);
  const ls = new Map<string, string>();
  const lf = new Map<string, string>();
  const visitedBack = new Set<string>();

  function backward(id: string): void {
    if (visitedBack.has(id)) return;
    visitedBack.add(id);
    const t = byId.get(id);
    if (!t) return;
    const succs = tasks.filter(x => (x.dependencies || []).some(d => d.taskId === id));
    for (const s of succs) backward(s.id);

    if (succs.length === 0) {
      lf.set(id, t.dueDate || projectEnd);
    } else {
      let lfDate = projectEnd;
      for (const s of succs) {
        const sLs = ls.get(s.id) || s.startDate || today();
        const sLf = lf.get(s.id) || s.dueDate || projectEnd;
        const type = s.dependencies?.find(d => d.taskId === id)?.type || 'FS';
        if (type === 'FS') lfDate = minDate([lfDate, addDays(sLs, -1)]);
        else if (type === 'FF') lfDate = minDate([lfDate, sLf]);
      }
      lf.set(id, lfDate);
    }
    ls.set(id, addDays(lf.get(id)!, -(dur(t) - 1)));
  }

  for (const t of tasks) backward(t.id);

  return tasks.map(t => {
    const esD = es.get(t.id) || startOf(t);
    const efD = ef.get(t.id) || t.dueDate || today();
    const lsD = ls.get(t.id) || esD;
    const lfD = lf.get(t.id) || efD;
    const slack = diffDays(lsD, esD);
    return { ...t, earlyStart: esD, earlyFinish: efD, lateStart: lsD, lateFinish: lfD, slack, isCritical: slack === 0 };
  });
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
