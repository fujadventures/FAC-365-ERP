/**
 * Human-readable request numbers.
 *
 * Registers used to key rows on `PR-<uuid>` / `PR-<epoch>`, which wrapped over
 * several lines in the Request column. New rows get a proper, canonical ERP
 * reference such as `FAC-REQ-2026-00001`; the counter is shared by Finance and
 * Procurement so the two stores never issue the same reference.
 */
const SEQ_PREFIX = 'fac_seq_';
const DEFAULT_PREFIX = 'FAC-REQ';

const dubaiYear = () => new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Dubai' }).format();

export function nextFacRequestNo(existing: { id?: string }[] = [], prefix = DEFAULT_PREFIX): string {
  const year = dubaiYear();
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const canonical = new RegExp('^' + escaped + '-' + year + '-(\\d+)$');
  const legacy = new RegExp('^' + escaped + '-(\\d+)$');
  let max = 0;
  for (const row of existing) {
    const value = String(row?.id ?? '');
    const match = canonical.exec(value) || legacy.exec(value);
    if (match) max = Math.max(max, Number(match[1]));
  }
  const key = SEQ_PREFIX + prefix + '-' + year;
  let seq = 0;
  try { seq = Number(localStorage.getItem(key) || 0) || 0; } catch { /* SSR / private mode */ }
  const next = Math.max(seq, max) + 1;
  try { localStorage.setItem(key, String(next)); } catch { /* ignore quota */ }
  return `${prefix}-${year}-${String(next).padStart(5, '0')}`;
}

/** Legacy ids (UUID / epoch) stay stored as-is; the register shows a short
     label so one row can never grow taller than the rest. */
export function shortRequestRef(id: string): string {
  const value = String(id || '');
  if (value.length <= 14 || /^FAC-[A-Z-]+-\d{4}-\d{5,}$/.test(value)) return value;
  const facMatch = /^FAC-[A-Z]+-\d+$/.exec(value);
  if (facMatch) return value;
  return value.slice(0, 11) + '…';
}
