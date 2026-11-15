import type { Database } from 'sql.js';
import { queryAll } from '@/lib/db';

/**
 * Event purchase policy, shared by the Event Finance screen and the
 * /api/finance/event-finance endpoint so a limit can never be bypassed by
 * calling the API directly - the same arrangement petty-cash already uses.
 *
 * The rule is the company's: a purchase above the LPO threshold must be
 * committed through an LPO, and a purchase must not be cut into advance-sized
 * pieces to dodge it.
 */

export const LPO_THRESHOLD_KEY = 'lpo_threshold';
export const DEFAULT_LPO_THRESHOLD = 1000;
/** Requests by the same person for the same event inside this window are read as one purchase. */
export const SPLIT_WINDOW_DAYS = 7;

export interface PurchaseLine {
  /**
   * AED as committed - the total the company owes, VAT included. The tax is
   * recorded alongside it for the paper trail, never added to it again.
   */
  amount: number;
  /** AED of VAT inside that total. */
  vat?: number;
  date?: string;
  requester?: string;
  category?: string;
  supplier?: string;
  status?: string;
}

const money = (value: unknown): number => Math.round((Number(value) || 0) * 100) / 100;
const aed = (value: number): string =>
  money(value).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The stored setting wins; anything unreadable falls back to the policy default. */
export function lpoThresholdAED(value: unknown): number {
  const digits = String(value ?? '').replace(/[^0-9.]/g, '');
  if (!digits) return DEFAULT_LPO_THRESHOLD;
  const parsed = Number(digits);
  return Number.isFinite(parsed) && parsed > 0 ? money(parsed) : DEFAULT_LPO_THRESHOLD;
}

export function readLpoThreshold(db: Database): number {
  const row = queryAll(db, 'event_settings').find(entry => String(entry.key) === LPO_THRESHOLD_KEY);
  return lpoThresholdAED(row?.value);
}

export const transactionTotal = (line: PurchaseLine): number => money(line.amount);

/** VAT is a part of the total, not an addition to it. */
export function vatWithin(total: number, vat: number): boolean {
  const tax = money(vat);
  return tax >= 0 && tax <= money(total);
}

/** A UAE tax registration number is fifteen digits; anything else is a typo. */
export const isSupplierTrn = (value: string): boolean => /^[0-9]{15}$/.test(String(value || '').replace(/\s/g, ''));

/** A supplier invoice may be dated today or earlier, never into the future. */
export function isPastOrToday(date: string, today: string): boolean {
  const value = String(date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return value <= String(today || '').slice(0, 10);
}

const CLOSED = ['Rejected', 'Cancelled', 'Returned'];

/** True when a purchase of this size must be committed as an LPO. */
export function requiresLpo(total: number, threshold: number): boolean {
  return money(total) > money(threshold);
}

const daysApart = (a?: string, b?: string): number => {
  const first = Date.parse(String(a || '').slice(0, 10));
  const second = Date.parse(String(b || '').slice(0, 10));
  if (Number.isNaN(first) || Number.isNaN(second)) return Number.POSITIVE_INFINITY;
  return Math.abs(first - second) / 86400000;
};

const samePurchase = (candidate: PurchaseLine, other: PurchaseLine): boolean => {
  const category = String(candidate.category || '').trim().toLowerCase();
  const supplier = String(candidate.supplier || '').trim().toLowerCase();
  if (supplier && String(other.supplier || '').trim().toLowerCase() === supplier) return true;
  if (category && String(other.category || '').trim().toLowerCase() === category) return true;
  return !supplier && !category;
};

/**
 * Split detection: the new request is under the threshold on its own, but it
 * joins other live requests by the same person for the same event inside the
 * window and the combined value is over it. Returns the combined total when
 * that is the case, otherwise zero - several small advances that never reach
 * the threshold between them are simply small advances.
 */
export function splitPurchaseTotal(candidate: PurchaseLine, history: PurchaseLine[], threshold: number, today = ''): number {
  if (candidate.requester === undefined) return 0;
  const peers = history.filter(other =>
    other !== candidate
    && !CLOSED.includes(String(other.status || ''))
    && String(other.requester || '') === String(candidate.requester || '')
    && daysApart(other.date, candidate.date || today) <= SPLIT_WINDOW_DAYS
    && samePurchase(candidate, other));
  if (!peers.length) return 0;
  const combined = money(peers.reduce((sum, other) => sum + transactionTotal(other), 0) + transactionTotal(candidate));
  return requiresLpo(combined, threshold) ? combined : 0;
}

export const thresholdMessage = (threshold: number): string =>
  `Purchases above AED ${aed(threshold)} must be committed through an LPO - use Request LPO.`;

export const splitMessage = (threshold: number, combined: number): string =>
  `This would split a purchase of AED ${aed(combined)} that is above the AED ${aed(threshold)} LPO threshold. Raise one LPO instead.`;
