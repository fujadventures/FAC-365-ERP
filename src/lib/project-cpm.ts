import type { ProjectTask } from '@/types';

/* ───────────────────── Critical Path Method (CPM) ─────────────────────
 * Forward/backward pass over ProjectTask.dependencies (FS/SS/FF/SF).
 * Durations come from the task's own schedule (dueDate − startDate, days);
 * tasks without dates fall back to estimatedHrs (≤1 day per 8h).
 * Results are per-day offsets from the earliest task start.
 * Cycles and missing dependencies are tolerated: tasks in a cycle get
 * flagged (hasCycle) instead of hanging the computation.
 * =====================================================================*/

export interface CpmTask {
  id: string;
  duration: number;   // days (≥1)
  es: number;         // early start (day offset)
  ef: number;         // early finish = es + duration
  ls: number;         // late start
  lf: number;         // late finish
  slack: number;      // ls − es  (0 = critical)
  critical: boolean;
}

export interface CpmResult {
  tasks: CpmTask[];               // topological order where possible
  byId: Map<string, CpmTask>;
  projectFinish: number;
  criticalIds: string[];
  /** The single longest chain of critical tasks through dependencies. */
  pathIds: string[];
  /** True when task dependencies form a cycle (computation still completes). */
  hasCycle: boolean;
}

function durationDays(t: Partial<ProjectTask>): number {
  const sd = t.startDate ? new Date(t.startDate).getTime() : NaN;
  const dd = t.dueDate ? new Date(t.dueDate).getTime() : NaN;
  if (Number.isFinite(sd) && Number.isFinite(dd)) {
    const d = Math.round((dd - sd) / 86400000);
    if (d >= 1) return d;
  }
  const hrs = Number(t.estimatedHrs) || 0;
  return Math.max(1, Math.ceil(hrs / 8));
}

type Edge = { from: string; to: string; type: 'FS' | 'SS' | 'FF' | 'SF' };

export function computeCpm(tasks: Partial<ProjectTask>[], deps?: Edge[]): CpmResult {
  const list = tasks as Array<{ id?: string; dependencies?: unknown; startDate?: string; dueDate?: string; estimatedHrs?: number }>;
  const usable = list.filter((t) => t.id);
  const idOf = (t: { id?: string }) => String(t.id);
  const known = new Set(usable.map(idOf));

  const edges: Edge[] = deps
    ? deps.filter((e) => known.has(e.from) && known.has(e.to))
    : usable.flatMap((t) =>
        (Array.isArray(t.dependencies) ? t.dependencies : [])
          .map((d) => {
            const dep = d as { taskId?: string | { id?: string }; type?: string };
            const fromId = typeof dep.taskId === 'object' && dep.taskId ? String(dep.taskId.id) : String(dep.taskId ?? '');
            const type = String(dep.type || 'FS').toUpperCase() as Edge['type'];
            return fromId && known.has(fromId) ? { from: fromId, to: idOf(t), type } : null;
          })
          .filter((e): e is Edge => e !== null),
      );

  // Topological sort (Kahn). Nodes remaining after the loop are part of a cycle.
  const indegree = new Map<string, number>();
  const succ = new Map<string, string[]>();
  for (const id of known) indegree.set(id, 0);
  for (const e of edges) {
    succ.set(e.from, [...(succ.get(e.from) || []), e.to]);
    indegree.set(e.to, (indegree.get(e.to) || 0) + 1);
  }
  const queue = [...known].filter((id) => (indegree.get(id) || 0) === 0);
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift() as string;
    order.push(id);
    for (const s of succ.get(id) || []) {
      const deg = (indegree.get(s) || 0) - 1;
      indegree.set(s, deg);
      if (deg === 0) queue.push(s);
    }
  }
  const cyclic = [...known].filter((id) => !order.includes(id));
  // Verify no duplicate ids in usable list
  const byTopo = order;
  // unknown ids referenced by deps.nav are ignored

  const tasksById = new Map(usable.map((t) => [idOf(t), t]));

  // Forward pass (relaxation so it also works with cycles / non-topo edges)
  const es = new Map<string, number>();
  const dur = new Map<string, number>();
  for (const id of known) {
    dur.set(id, durationDays(tasksById.get(id) as Partial<ProjectTask>));
    es.set(id, 0);
  }
  for (let round = 0; round < (known.size || 1) + 2; round++) {
    let changed = false;
    for (const e of edges) {
      const cur = es.get(e.to) as number;
      const dTo = dur.get(e.to) as number;
      const dFrom = dur.get(e.from) as number;
      const efFrom = (es.get(e.from) as number) + dFrom;
      const esFrom = es.get(e.from) as number;
      // earliest start implied by this dependency
      const implied = e.type === 'FS' ? efFrom
        : e.type === 'SS' ? esFrom
        : e.type === 'FF' ? efFrom - dTo
        : esFrom - dTo; // SF
      if (implied > cur) { es.set(e.to, implied); changed = true; }
    }
    if (!changed) break;
  }

  const ef = new Map<string, number>([...known].map((id) => [id, (es.get(id) as number) + (dur.get(id) as number)]));
  const projectFinish = Math.max(0, ...[...ef.values()]);

  // Backward pass: start from tasks with no FS/SS successors (sink per edge type)
  const hasSucc = new Map<string, boolean>([...known].map((id) => [id, false]));
  for (const e of edges) hasSucc.set(e.from, true);
  const lf = new Map<string, number>([...known].map((id) => [id, hasSucc.get(id) ? Infinity : projectFinish]));

  for (let round = 0; round < (known.size || 1) + 2; round++) {
    let changed = false;
    for (const e of edges) {
      const dTo = dur.get(e.to) as number;
      const succLs = (lf.get(e.to) as number) - dTo;
      const succEf = (lf.get(e.to) as number);
      const succEs = lf.get(e.to) as number - dTo;
      const dFrom = dur.get(e.from) as number;
      // latest finish allowed on the predecessor for this edge
      const bound = e.type === 'FS' ? succLs
        : e.type === 'SS' ? succLs + dFrom   // pred.ls <= succ.ls ⇒ pred.lf <= succ.ls + pred.d
        : e.type === 'FF' ? succEf          // pred.ef <= succ.lf
        : succEs;                            // SF: pred.ef <= succ.es
      if (isFinite(lf.get(e.from) as number)) {
        if (bound < (lf.get(e.from) as number)) { lf.set(e.from, bound); changed = true; }
      } else {
        lf.set(e.from, bound); changed = true;
      }
    }
    if (!changed) break;
  }

  const result: CpmTask[] = [];
  const byId = new Map<string, CpmTask>();
  for (const id of byTopo) {
    const t = tasksById.get(id) as Partial<ProjectTask>;
    const d = dur.get(id) as number;
    const e = es.get(id) as number;
    const l = lf.get(id) as number;
    const task: CpmTask = {
      id,
      duration: d,
      es: e,
      ef: e + d,
      ls: l - d,
      lf: l,
      slack: l - d - e,
      critical: false,
    };
    result.push(task);
    byId.set(id, task);
  }

  // Critical = zero slack. Tasks stuck in a cycle (Infinity lf) are critical too
  // (they push the project finish).
  for (const t of result) {
    t.critical = !isFinite(t.lf) || t.slack <= 0;
    t.slack = isFinite(t.slack) ? t.slack : 0;
    t.lf = isFinite(t.lf) ? t.lf : t.ef;
    t.ls = t.lf - t.duration;
    if (t.critical) t.slack = Math.max(0, t.slack);
  }

  // Longest critical chain: walk each critical task back through its critical
  // FS/SS predecessor and keep the deepest path.
  const predsOf = new Map<string, Edge[]>([...known].map((id) => [id, []]));
  for (const e of edges) predsOf.set(e.to, [...(predsOf.get(e.to) || []), e]);
  const pathIds: string[] = [];
  const criticalSet = new Set(result.filter((t) => t.critical).map((t) => t.id));
  for (const id of criticalSet) {
    const path: string[] = [id];
    let cur = id;
    while (true) {
      const preds = (predsOf.get(cur) || []).filter(
        (e) => criticalSet.has(e.from) && (e.type === 'FS' || e.type === 'SS'),
      ).sort((a, b) => (ef.get(a.from) as number) - (ef.get(b.from) as number));
      const next = preds[preds.length - 1];
      if (!next || path.includes(next.from)) break;
      path.unshift(next.from);
      cur = next.from;
    }
    if (path.length > pathIds.length) pathIds.splice(0, pathIds.length, ...path);
  }

  return {
    tasks: result,
    byId,
    projectFinish,
    criticalIds: result.filter((t) => t.critical).map((t) => t.id),
    pathIds,
    hasCycle: cyclic.length > 0,
  };
}
