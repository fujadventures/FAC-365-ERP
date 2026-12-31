import { text } from '@/lib/asset-rules';

/*
 * Assets & Gear rules without the database (31 Dec 2026): the page checks a
 * delivery while it is typed, and the server checks it again with the same rules.
 */

export const MAX_BATCH = 500;
export const ACTIVITIES = ['Climbing', 'Water', 'Hiking', 'Camping', 'Vehicles and boats', 'Events', 'Office', 'Other'];

/** "S 30, M 45, L 25" → sizes and counts. A plain number is that many of one size. */
export function parseSizes(value: unknown): { sizes: { size: string; count: number }[]; error: string } {
  const words = text(value);
  if (!words) return { sizes: [], error: '' };
  if (/^\d+$/.test(words)) return { sizes: [{ size: '', count: Number(words) }], error: '' };
  const sizes: { size: string; count: number }[] = [];
  for (const part of words.split(/[,;\n]+/).map(item => item.trim()).filter(Boolean)) {
    const match = part.match(/^(.*?)[\s:×x-]*(\d+)$/i);
    if (!match || !match[1].trim()) return { sizes: [], error: `Write each size with its count, like "M 45". "${part}" has no count.` };
    sizes.push({ size: match[1].trim().slice(0, 40), count: Number(match[2]) });
  }
  return { sizes, error: '' };
}

/** The serial numbers after the first one: the last digits count up and keep their width. */
export function serialsFrom(first: string, count: number): string[] {
  if (!first) return Array.from({ length: count }, () => '');
  const match = first.match(/^(.*?)(\d+)([^\d]*)$/);
  if (!match) return Array.from({ length: count }, (_, i) => i ? `${first}-${i + 1}` : first);
  const [, head, digits, tail] = match;
  return Array.from({ length: count }, (_, i) => `${head}${String(Number(digits) + i).padStart(digits.length, '0')}${tail}`);
}
