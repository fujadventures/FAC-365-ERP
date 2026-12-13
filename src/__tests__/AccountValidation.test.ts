import { describe, expect, it } from 'vitest';
import type { ChartOfAccount } from '@/types';
import {
  accountHasChildren,
  createsCircularParent,
  isPostableAccount,
  validateAccountCandidate,
} from '@/lib/account-validation';

const account = (overrides: Partial<ChartOfAccount> & Pick<ChartOfAccount, 'id' | 'code' | 'name' | 'type'>): ChartOfAccount => ({
  parentId: '',
  usageType: 'Posting',
  openingBalance: 0,
  isActive: true,
  ...overrides,
});

const base: ChartOfAccount[] = [
  account({ id: 'assets', code: '1000', name: 'Assets', type: 'Asset', usageType: 'Group' }),
  account({ id: 'cash', code: '1010', name: 'Cash', type: 'Asset', parentId: 'assets' }),
  account({ id: 'expenses', code: '5000', name: 'Expenses', type: 'Expense', usageType: 'Group' }),
];

describe('ledger account validation', () => {
  it('accepts a valid posting account', () => {
    const result = validateAccountCandidate({ code: '1020', name: 'Bank', type: 'Asset', usageType: 'Posting' }, base);
    expect(result.ok).toBe(true);
  });

  it('rejects a duplicate account code (case-insensitive)', () => {
    const result = validateAccountCandidate({ code: ' 1010 ', name: 'Duplicate', type: 'Asset' }, base);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/already used/i);
  });

  it('allows the account to keep its own code when editing', () => {
    const result = validateAccountCandidate({ id: 'cash', code: '1010', name: 'Cash', type: 'Asset' }, base);
    expect(result.ok).toBe(true);
  });

  it('requires code, name and a valid type', () => {
    const result = validateAccountCandidate({ code: '', name: '', type: 'Unknown' }, base);
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('requires a Group parent', () => {
    const result = validateAccountCandidate({ code: '1021', name: 'Sub', type: 'Asset', parentId: 'cash' }, base);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/Group account/i);
  });

  it('rejects a parent of a different account type', () => {
    const result = validateAccountCandidate({ code: '1021', name: 'Sub', type: 'Expense', parentId: 'assets' }, base);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/same type/i);
  });

  it('rejects circular parent relationships', () => {
    const chain = [
      account({ id: 'g1', code: '2000', name: 'Group 1', type: 'Asset', usageType: 'Group' }),
      account({ id: 'g2', code: '2100', name: 'Group 2', type: 'Asset', usageType: 'Group', parentId: 'g1' }),
      account({ id: 'g3', code: '2200', name: 'Group 3', type: 'Asset', usageType: 'Group', parentId: 'g2' }),
    ];
    expect(createsCircularParent(chain, 'g1', 'g3')).toBe(true);
    const result = validateAccountCandidate({ id: 'g1', code: '2000', name: 'Group 1', type: 'Asset', usageType: 'Group', parentId: 'g3' }, chain);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/circular/i);
  });

  it('an account with sub-accounts must remain a Group', () => {
    const result = validateAccountCandidate({ id: 'assets', code: '1000', name: 'Assets', type: 'Asset', usageType: 'Posting' }, base);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/sub-accounts/i);
  });

  it('rejects changing the type of an account that has sub-accounts', () => {
    const result = validateAccountCandidate({ id: 'assets', code: '1000', name: 'Assets', type: 'Expense', usageType: 'Group' }, base);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toMatch(/different type/i);
  });

  it('detects children and posting eligibility', () => {
    expect(accountHasChildren(base, 'assets')).toBe(true);
    expect(accountHasChildren(base, 'cash')).toBe(false);
    expect(isPostableAccount(base[1], base)).toBe(true);
    expect(isPostableAccount(base[0], base)).toBe(false);
    expect(isPostableAccount(account({ id: 'x', code: '9000', name: 'X', type: 'Asset', isActive: false }), [])).toBe(false);
  });
});
