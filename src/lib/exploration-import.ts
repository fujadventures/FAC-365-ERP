import { EXPLORATION_LEGACY, type Old } from '@/data/exploration-legacy';
import { post } from '@/components/modules/projects/shared';

/** Sites and missions come first: finds, reports and media point at them. */
const ORDER = ['sites', 'missions', 'petroglyphs', 'reports', 'media', 'team', 'warnings', 'fines'];

/** The rows somebody typed on the old screens of this browser, without the untouched samples. */
export function oldRows(stored: string | null, samples: Old[]): Old[] {
  let rows: unknown;
  try { rows = JSON.parse(stored || '[]'); } catch { return []; }
  const known = new Map(samples.map(row => [row.id, JSON.stringify(row)]));
  return (Array.isArray(rows) ? rows : []).filter((row): row is Old => !!row && typeof row === 'object' && typeof row.id === 'string' && known.get(row.id) !== JSON.stringify(row));
}

/** Moves every old register of this browser into the ERP once. Nothing is deleted here; a register that fails is tried again next time. */
export async function bringOldExplorationRows(): Promise<number> {
  let count = 0;
  for (const name of ORDER) {
    const register = EXPLORATION_LEGACY.find(item => item.name === name);
    if (!register) continue;
    const flag = register.key + '__moved_to_db';
    try {
      const stored = localStorage.getItem(register.key);
      if (!stored || localStorage.getItem(flag)) continue;
      const rows = oldRows(stored, register.samples);
      if (rows.length) {
        const saved = await post('/api/exploration/import', { action: 'import', [name]: rows });
        if (saved.error) return count;
        count += Number(saved.data?.count) || 0;
      }
      localStorage.setItem(flag, new Date().toISOString());
    } catch { return count; }
  }
  return count;
}
