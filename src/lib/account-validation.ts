import type { AccountType, AccountUsage, ChartOfAccount } from '@/types';

export const ACCOUNT_TYPES: AccountType[] = ['Asset', 'Liability', 'Equity', 'Revenue', 'Expense'];
export const ACCOUNT_USAGES: AccountUsage[] = ['Posting', 'Group'];

export interface AccountCandidate {
  id?: string;
  code?: string;
  name?: string;
  type?: string;
  parentId?: string | null;
  usageType?: string;
}

const text = (value: unknown) => String(value ?? '').trim();

export function accountHasChildren(accounts: ChartOfAccount[], id: string): boolean {
  return accounts.some(account => String(account.parentId || '') === id);
}

/** A posting account must be active, marked Posting and free of child accounts. */
export function isPostableAccount(account: ChartOfAccount, accounts: ChartOfAccount[]): boolean {
  return Number(account.isActive ?? 1) !== 0
    && (account.usageType || 'Posting') !== 'Group'
    && !accountHasChildren(accounts, account.id);
}

/** Walk up the parent chain to keep the hierarchy acyclic. */
export function createsCircularParent(accounts: ChartOfAccount[], id: string, parentId: string): boolean {
  const byId = new Map(accounts.map(account => [account.id, account]));
  const seen = new Set<string>();
  let cursor: string | undefined = parentId;
  while (cursor) {
    if (cursor === id) return true;
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    cursor = text(byId.get(cursor)?.parentId) || undefined;
  }
  return false;
}

/**
 * Shared validation for ledger account create/update. Kept pure so the API and
 * the tests exercise exactly the same rules.
 */
export function validateAccountCandidate(
  candidate: AccountCandidate,
  accounts: ChartOfAccount[],
): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const id = text(candidate.id);
  const code = text(candidate.code);
  const name = text(candidate.name);
  const type = text(candidate.type);
  const parentId = text(candidate.parentId);
  const usage = (text(candidate.usageType) || 'Posting') as AccountUsage;

  if (!code) errors.push('Account code is required.');
  if (!name) errors.push('Account name is required.');
  if (!ACCOUNT_TYPES.includes(type as AccountType)) errors.push('Choose a valid account type.');
  if (!ACCOUNT_USAGES.includes(usage)) errors.push('Account usage must be Posting or Group.');

  if (code) {
    const duplicate = accounts.find(account =>
      account.code.trim().toLowerCase() === code.toLowerCase() && account.id !== id);
    if (duplicate) errors.push(`Account code ${code} is already used by “${duplicate.name}”.`);
  }

  if (parentId) {
    const parent = accounts.find(account => account.id === parentId);
    if (!parent) {
      errors.push('The selected parent account no longer exists.');
    } else if (id && parentId === id) {
      errors.push('An account cannot be its own parent.');
    } else if (parent.type !== type) {
      errors.push('A sub-account must use the same type as its parent.');
    } else if ((parent.usageType || 'Posting') !== 'Group') {
      errors.push('The parent account must be a Group account.');
    } else if (id && createsCircularParent(accounts, id, parentId)) {
      errors.push('That parent would create a circular account hierarchy.');
    }
  }

  if (id && usage === 'Posting' && accountHasChildren(accounts, id)) {
    errors.push('This account has sub-accounts, so it must remain a Group account.');
  }

  if (id && type) {
    const childOfAnotherType = accounts.find(account =>
      String(account.parentId || '') === id && account.type !== type);
    if (childOfAnotherType) {
      errors.push('This account has sub-accounts of a different type. Move or update them before changing its type.');
    }
  }

  return { ok: errors.length === 0, errors };
}
