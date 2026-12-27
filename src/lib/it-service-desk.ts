/*
 * IT service desk rules used by the Tickets, Problems and Knowledge pages
 * (Dec 2026). Kept pure so the browser and the tests use the same logic.
 */

export const IT_URGENCY = ['Low', 'Medium', 'High'] as const;

/**
 * Priority matrix (ITIL style): impact × urgency.
 * Impact values are the existing IT_IMPACT list: Individual, Department,
 * Multiple Departments, Enterprise.
 */
const MATRIX: Record<string, Record<string, string>> = {
  Individual: { Low: 'Low', Medium: 'Low', High: 'Medium' },
  Department: { Low: 'Low', Medium: 'Medium', High: 'High' },
  'Multiple Departments': { Low: 'Medium', Medium: 'High', High: 'Critical' },
  Enterprise: { Low: 'High', Medium: 'Critical', High: 'Critical' },
};

/** The ticket form uses the design's plain words for impact. */
const IMPACT_ALIAS: Record<string, string> = {
  'One person': 'Individual', 'A team': 'Department', 'Whole site': 'Multiple Departments', Visitors: 'Enterprise',
};

export function priorityFromMatrix(impact: string, urgency: string): string {
  return MATRIX[IMPACT_ALIAS[impact] ?? impact]?.[urgency] ?? 'Medium';
}

const OPEN = new Set(['New', 'Assigned', 'In Progress', 'Pending User', 'Pending Vendor', 'Pending Change']);

/**
 * Auto-assign by load: the technician with the fewest open tickets.
 * Ties go to the one who got a ticket least recently (round-robin).
 * The shared "IT Support" queue name is never picked.
 */
export function pickTechnician(
  technicians: string[],
  tickets: { assignee?: string; status?: string; createdDate?: string; updatedDate?: string }[],
): string {
  const people = technicians.filter(t => t && t !== 'IT Support');
  if (!people.length) return '';
  const load = new Map(people.map(p => [p, 0]));
  const last = new Map(people.map(p => [p, '']));
  for (const t of tickets) {
    const who = t.assignee || '';
    if (!load.has(who)) continue;
    if (OPEN.has(String(t.status))) load.set(who, (load.get(who) ?? 0) + 1);
    const when = String(t.updatedDate || t.createdDate || '');
    if (when > (last.get(who) ?? '')) last.set(who, when);
  }
  return [...people].sort((a, b) =>
    (load.get(a)! - load.get(b)!) || (last.get(a)!.localeCompare(last.get(b)!)) || a.localeCompare(b))[0];
}

/**
 * Knowledge article state as the pages show it. The store keeps Approved and
 * Draft (KnowledgePanel); Approved reads as Published.
 * A published article past its review date is Out of date.
 */
export function kbState(a: { status?: string; reviewDate?: string }, today = new Date().toISOString().slice(0, 10)): string {
  const s = String(a.status || '');
  if (s === 'Retired' || s === 'Archived') return 'Retired';
  if (s === 'Draft') return 'Draft';
  if (s === 'In review' || s === 'Review') return 'In review';
  if (s === 'Out of date' || (a.reviewDate && a.reviewDate < today)) return 'Out of date';
  return 'Published';
}

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'for', 'is', 'my', 'not', 'it', 'with', 'at', 'from', 'can', 'cannot', 'cant', 'i', 'we', 'no']);
const words = (s: string) => (s.toLowerCase().match(/[a-z0-9\u0600-\u06ff]{3,}/g) ?? []).filter(w => !STOP.has(w));

/** Published help articles that share the most words with what the user typed. */
export function suggestArticles<A extends { title?: string; body?: string; tags?: string; category?: string; status?: string }>(
  text: string, articles: A[], limit = 3,
): A[] {
  const want = new Set(words(text));
  if (want.size === 0) return [];
  return articles
    .filter(a => kbState(a) === 'Published')
    .map(a => {
      const title = new Set(words(a.title || ''));
      const rest = new Set(words(`${a.body || ''} ${a.tags || ''} ${a.category || ''}`));
      let score = 0;
      for (const w of want) score += title.has(w) ? 3 : rest.has(w) ? 1 : 0;
      return { a, score };
    })
    .filter(x => x.score >= 3)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map(x => x.a);
}

/** Moves a "YYYY-MM-DD HH:mm" (or ISO) stamp later by `ms`, keeping the same format. */
export function shiftStamp(stamp: string, ms: number): string {
  if (!stamp) return stamp;
  const d = new Date(stamp.includes('T') ? stamp : stamp.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return stamp;
  const n = new Date(d.getTime() + ms);
  if (stamp.includes('T')) return n.toISOString();
  const p = (x: number) => String(x).padStart(2, '0');
  const date = `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`;
  return stamp.length <= 10 ? date : `${date} ${p(n.getHours())}:${p(n.getMinutes())}`;
}

/** IT stamps are UTC: ISO with Z, or "YYYY-MM-DD HH:mm" written by nowStr() and slaDueDate(). Milliseconds, or NaN without a stamp. */
export function stampMs(stamp?: string): number {
  if (!stamp) return NaN;
  if (stamp.includes('T')) return new Date(stamp).getTime();
  return new Date(`${stamp.length <= 10 ? `${stamp}T00:00` : stamp.replace(' ', 'T')}Z`).getTime();
}

export const PAUSED_STATUSES = ['Pending User', 'Pending Vendor', 'Pending Change'];
