import { post } from '@/components/modules/projects/shared';
import { DEPT_KPI_FRAMEWORK, SEED_KPI_EVIDENCE } from '@/data/strategy-legacy';
import { OPS_FRAMEWORK_SEED } from '@/data/ops_framework';

/*
 * The old Strategy screens kept several lists only in the browser. This moves
 * what somebody typed there into the ERP once. The untouched starting lists are
 * left out, and nothing is deleted from the browser.
 */

type Old = Record<string, unknown>;
export interface OldLine { register: string; title: string; details: string; files?: string }
const SAMPLES: Record<string, Record<string, unknown>> = {
  sp_maturity: { 'Process Management': 72, 'Technology & Infrastructure': 58, 'People & Culture': 80, 'Data & Analytics': 45, 'Governance & Compliance': 68, 'Innovation Capability': 55 },
  sp_checklist: { 'Strategic Goals aligned with Vision & Mission': 'Compliant', 'KPIs measured and reported quarterly': 'Compliant', 'Risk register updated within last 30 days': 'Attention Needed', 'Process documentation current': 'Compliant', 'Evidence attachments present for all completed goals': 'In Progress' },
};
const VISION = { vision: 'To be a global destination for sustainable adventure tourism.', mission: 'Empower the community through adventure sports with safe, specialized infrastructure.' };
const word = (value: unknown): string => Array.isArray(value) ? value.map(word).filter(Boolean).join(', ') : value && typeof value === 'object' ? Object.values(value).map(word).filter(Boolean).join(' · ') : value === null || value === undefined ? '' : String(value).slice(0, 2000);
const details = (row: Old, skip: string[]) => Object.entries(row).filter(([key, value]) => !['id', ...skip].includes(key) && word(value)).map(([key, value]) => `${key}: ${word(value)}`).join('\n');
const rowsIn = (value: unknown) => (Array.isArray(value) ? value : []).filter((row): row is Old => !!row && typeof row === 'object');

/** Turns one stored list into plain lines, without what the program itself had put there. */
export function oldLines(key: string, stored: string | null): OldLine[] {
  let value: unknown;
  try { value = JSON.parse(stored || 'null'); } catch { return []; }
  if (!value) return [];
  if (key === 'sp_vision') { const old = value as Old; return old.vision === VISION.vision && old.mission === VISION.mission ? [] : [{ register: 'Vision and mission', title: word(old.vision) || 'Vision', details: details(old, ['vision']) }]; }
  if (key === 'sp_maturity' || key === 'sp_checklist') return rowsIn(value).filter(row => SAMPLES[key][word(row.area || row.item)] !== (row.score ?? row.status)).map(row => ({ register: key === 'sp_maturity' ? 'Maturity scores' : 'Compliance checklist', title: word(row.area || row.item), details: word(row.score ?? row.status) }));
  if (key === 'sp_planner_tasks' || key === 'sp_planner_meetings') return rowsIn(value).map(row => ({ register: 'My planner', title: word(row.title) || 'Untitled', details: details(row, ['title']) }));
  if (key === 'sp_ops_framework') { const known = new Set(OPS_FRAMEWORK_SEED.map(row => JSON.stringify([row.unit, row.sub, row.kpi, row.target, row.achieved]))); return rowsIn(value).filter(row => !known.has(JSON.stringify([row.unit, row.sub, row.kpi, row.target, row.achieved]))).map(row => ({ register: 'Operations framework', title: word(row.kpi), details: details(row, ['kpi']) })); }
  if (key === 'sp_dept_framework') {
    const lines = (depts: unknown) => rowsIn(depts).flatMap(dept => rowsIn(dept.divisions).flatMap(part => ['operations', 'goals', 'strategic'].flatMap(kind => rowsIn(part[kind]).map(row => ({ register: 'Department framework', title: word(row.indicator), details: `${word(dept.name)} · ${word(part.name)}\n${details(row, ['indicator'])}` })))));
    const known = new Set(lines(DEPT_KPI_FRAMEWORK.depts).map(line => line.title + line.details));
    return lines(value).filter(line => !known.has(line.title + line.details));
  }
  if (key === 'sp_kpi_evidence') {
    const known = new Set(Object.values(SEED_KPI_EVIDENCE).flat().map(row => `${row.name}|${row.achievement}|${row.evidence}`));
    return Object.entries(value as Record<string, unknown>).flatMap(([month, list]) => rowsIn(list).filter(row => (row.evidence || Number(row.achievement) || row.note) && !known.has(`${row.name}|${row.achievement}|${row.evidence}`)).map(row => ({ register: 'KPI evidence', title: `${month} · ${word(row.name)}`, details: details(row, ['name', 'sheet']) })));
  }
  if (key === 'sp_attach') return Object.entries(value as Record<string, unknown>).flatMap(([place, list]) => rowsIn(list).map(file => ({ register: 'Attached files', title: word(file.name) || 'File', details: `${place} · ${word(file.date)}`, files: JSON.stringify([{ name: file.name, data: file.data }]) })));
  return rowsIn(value).map(row => ({ register: ({ sp_goals: 'Goals', sp_inits: 'Initiatives', sp_kpis: 'KPIs', sp_risks: 'Risks', sp_processes: 'Processes', sp_improvements: 'Improvements', sp_innovations: 'Ideas', sp_operations: 'Operating plans', strat_calendar: 'Calendar' } as Record<string, string>)[key] || key, title: word(row.title || row.name || row.activity) || 'Untitled', details: details(row, ['title', 'name']) }));
}
const KEYS = ['sp_vision', 'sp_goals', 'sp_inits', 'sp_kpis', 'sp_risks', 'sp_processes', 'sp_improvements', 'sp_innovations', 'sp_operations', 'sp_maturity', 'sp_checklist', 'sp_planner_tasks', 'sp_planner_meetings', 'sp_ops_framework', 'sp_dept_framework', 'sp_kpi_evidence', 'sp_attach', 'strat_calendar'];

/** Runs when a Strategy officer opens the department. A list that fails is tried again next time. */
export async function bringOldStrategyRows(): Promise<number> {
  let count = 0;
  for (const key of KEYS) {
    const flag = key + '__moved_to_db';
    try {
      const stored = localStorage.getItem(key);
      if (!stored || localStorage.getItem(flag)) continue;
      const rows = oldLines(key, stored);
      // Files travel one at a time, so a large one cannot hold back the rest.
      for (const part of key === 'sp_attach' ? rows.map(row => [row]) : rows.length ? [rows] : []) {
        const saved = await post('/api/strategy/import', { action: 'import', rows: part });
        if (saved.error) return count;
        count += Number(saved.data?.count) || 0;
      }
      localStorage.setItem(flag, new Date().toISOString());
    } catch { return count; }
  }
  return count;
}
