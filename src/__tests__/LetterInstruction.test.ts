import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { AdvancedLetter } from '@/types';

const act = vi.fn(async () => ({ message: 'ok' })), setLetters = vi.fn();
vi.mock('@/components/modules/administration/desk/useOffice', () => ({ useOffice: () => ({ act, today: '2026-12-29', names: [], handleOf: (n: string) => n, nameOf: (n: string) => n, labelOf: (n: string) => n }) }));
vi.mock('@/components/modules/administration/desk/shared', () => ({ useAdmin: () => ({ letters: [], setLetters, currentUser: { username: 'gm', name: 'GM', role: 'Manager', dept: 'Management' }, isAdmin: false, covering: [] }), uid: () => 'x', nowText: () => '2026-12-29 09:00', checkAddress: () => '', go: vi.fn(), openLetter: vi.fn() }));

import { useLetterWork } from '@/components/modules/administration/desk/letterWork';

it('an instruction followed as a directive needs a date before anything is saved', async () => {
  const { instruct } = renderHook(() => useLetterWork()).result.current;
  const letter = { id: 'L1', letterNo: 'IN-1', subject: 'Road closure', direction: 'Incoming' } as AdvancedLetter;
  const say = { kind: 'Study and reply', assign: 'ian', follow: 'Yes' };
  expect(await instruct(letter, say)).toHaveProperty('error');
  expect(await instruct({ ...letter, dueDate: '2026-12-01' }, say)).toHaveProperty('error');
  expect(setLetters).not.toHaveBeenCalled();
  expect(act).not.toHaveBeenCalled();
  await instruct({ ...letter, dueDate: '2027-01-05' }, say);
  expect(setLetters).toHaveBeenCalledTimes(1);
  expect(act).toHaveBeenCalledWith('directive.add', expect.objectContaining({ owner: 'ian', due: '2027-01-05' }), expect.any(String));
});
