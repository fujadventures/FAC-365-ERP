'use client';

import { adminLetterCodec } from '@/lib/admin-datasets';
import { apiFetch } from '@/lib/api-client';
import type { AdvancedLetter } from '@/types';

/** One letter as the server has it, or null when this reader may not open it. */
export async function readLetter(id: string): Promise<AdvancedLetter | null> {
  const rows = await apiFetch('/api/data?table=admin_letters').then(r => (r.ok ? r.json() : [])) as Record<string, unknown>[];
  const row = Array.isArray(rows) ? rows.find(item => String(item.id) === id) : undefined;
  return row ? adminLetterCodec.fromRow(row) : null;
}

/** Saves one letter. Returns what the server kept, or its reason for refusing. */
export async function saveLetter(letter: AdvancedLetter): Promise<{ letter: AdvancedLetter } | { error: string }> {
  try {
    const answer = await apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'admin_letters', data: [adminLetterCodec.toRow(letter)] }) }).then(r => r.json()) as { savedRows?: Record<string, unknown>[]; error?: string };
    return answer.savedRows?.[0] ? { letter: adminLetterCodec.fromRow(answer.savedRows[0]) } : { error: answer.error || 'The change was not saved. Try again.' };
  } catch { return { error: 'Could not reach the server. Nothing was changed.' }; }
}
