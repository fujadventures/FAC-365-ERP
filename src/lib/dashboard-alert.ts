import type { Insight } from '@/lib/insights';

/** The one line the dashboard alert bar shows, plus the KPI queue its Review button opens. */
export function pickAlert(
  insights: Insight[],
  metrics: { id?: string; title: string; value: number | null }[],
): { text: string; queueTitle: string | null; metricId: string | null } | null {
  const facts = insights.filter(i => i.kind === 'fact');
  const hit =
    facts.find(i => i.severity === 'critical') ??
    facts.find(i => i.severity === 'warning' && /overdue/i.test(i.title));
  if (!hit) return null;
  const queue = metrics.find(m => /overdue/i.test(m.title) && (m.value ?? 0) > 0);
  return { text: `${hit.title} — ${hit.detail}`, queueTitle: queue ? queue.title : null, metricId: queue?.id ?? null };
}
