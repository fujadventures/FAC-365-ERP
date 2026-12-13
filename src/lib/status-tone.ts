export type StatusTone = 'ok' | 'warn' | 'bad' | 'info' | 'neutral';

const TONES: Record<Exclude<StatusTone, 'neutral'>, readonly string[]> = {
  ok: ['approved', 'paid', 'posted', 'done', 'completed', 'active', 'closed', 'resolved'],
  warn: ['pending', 'waiting', 'in review', 'submitted', 'draft', 'on hold', 'returned'],
  bad: ['rejected', 'overdue', 'cancelled', 'failed', 'expired'],
  info: ['open', 'in progress', 'new', 'scheduled'],
};

/** Colour family for a status word. Matching is case-insensitive on the whole value. */
export function statusTone(text: string): StatusTone {
  const key = String(text).trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  for (const tone of Object.keys(TONES) as Array<keyof typeof TONES>) {
    if (TONES[tone].includes(key)) return tone;
  }
  return 'neutral';
}
