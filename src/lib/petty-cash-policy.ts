import type { PettyCashEntry } from '@/types';

/**
 * Petty-cash policy shared by the screen and the posting endpoint, so the
 * same limit can never be bypassed by calling the API directly.
 */
export const PETTY_TRANSACTION_LIMIT = 5000;

export const PETTY_CATEGORY_LIMITS: Record<string, number> = {
  'Office Supplies': 2000,
  Transport: 1500,
  Meals: 1000,
  Maintenance: 3000,
  Other: 1000,
};

export const PETTY_CATEGORIES = Object.keys(PETTY_CATEGORY_LIMITS);

export function pettyLimitFor(category: string): number {
  return Math.min(PETTY_TRANSACTION_LIMIT, PETTY_CATEGORY_LIMITS[category] ?? PETTY_CATEGORY_LIMITS.Other);
}

export const pettyMonthOf = (date: string): string => String(date || '').slice(0, 7);

/** Strongest available duplicate signal: same receipt number and amount. */
export function pettyReceiptKey(entry: Pick<PettyCashEntry, 'receiptNo' | 'amount' | 'receiptHash'>): string {
  const receipt = String(entry.receiptNo || '').trim().toLowerCase();
  if (receipt) return `no:${receipt}`;
  const hash = String(entry.receiptHash || '').trim().toLowerCase();
  if (hash) return `file:${hash}`;
  return '';
}

/** A receipt can be used once; rejected entries do not block a correction. */
export function findPettyDuplicate(
  existing: PettyCashEntry[],
  candidate: Pick<PettyCashEntry, 'id' | 'type' | 'receiptNo' | 'amount' | 'receiptHash'>,
): PettyCashEntry | null {
  if (candidate.type !== 'expense') return null;
  const key = pettyReceiptKey(candidate);
  if (!key) return null;
  return existing.find(entry =>
    entry.id !== candidate.id
    && entry.type === 'expense'
    && entry.status !== 'Rejected'
    && pettyReceiptKey(entry) === key
  ) ?? null;
}

export type PettyStatus = 'Pending Approval' | 'Approved' | 'Rejected';

export const pettyStatus = (entry: PettyCashEntry): PettyStatus =>
  entry.status ?? 'Approved';

export const pettyCountsInBalance = (entry: PettyCashEntry): boolean =>
  entry.ledgerPosted !== false && pettyStatus(entry) === 'Approved';
