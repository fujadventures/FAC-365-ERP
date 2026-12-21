/* Task checklist lines: OK, Not OK, N/A or not answered yet (''). */

export const CHECK_RESULTS = ['', 'OK', 'Not OK', 'N/A'] as const;
export interface CheckLine { id: string; taskId: string; item: string; result: string; weight?: number; sort?: number; templateId?: string }

/**
 * % complete from the checklist: OK and N/A lines count as done, weighted.
 * null when there is no checklist (the task keeps its own progress).
 */
export function checklistProgress(lines: CheckLine[]): number | null {
  if (!lines.length) return null;
  const w = (l: CheckLine) => Math.max(1, Number(l.weight) || 1);
  const total = lines.reduce((s, l) => s + w(l), 0);
  const done = lines.filter(l => l.result === 'OK' || l.result === 'N/A').reduce((s, l) => s + w(l), 0);
  return Math.round((done / total) * 100);
}

export const hasFailedLine = (lines: CheckLine[]) => lines.some(l => l.result === 'Not OK');
