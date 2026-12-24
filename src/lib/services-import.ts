import { SERVICES_LEGACY } from '@/data/services-legacy';
import { post } from '@/components/modules/projects/shared';
import { oldRows } from '@/lib/exploration-import';

/** Moves every old register of this browser into the ERP once. Nothing is deleted here; a register that fails is tried again next time. */
export async function bringOldServicesRows(): Promise<number> {
  let count = 0;
  for (const register of SERVICES_LEGACY) {
    const flag = register.key + '__moved_to_db';
    try {
      const stored = localStorage.getItem(register.key);
      if (!stored || localStorage.getItem(flag)) continue;
      const rows = oldRows(stored, register.samples);
      if (rows.length) {
        const saved = await post('/api/services/import', { action: 'import', [register.name]: rows });
        if (saved.error) return count;
        count += Number(saved.data?.count) || 0;
      }
      localStorage.setItem(flag, new Date().toISOString());
    } catch { return count; }
  }
  return count;
}
