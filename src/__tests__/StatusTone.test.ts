import { describe, expect, it } from 'vitest';
import { statusTone } from '@/lib/status-tone';

describe('statusTone', () => {
  it('maps status words to a tone, case-insensitively', () => {
    expect(statusTone('Approved')).toBe('ok');
    expect(statusTone('Pending')).toBe('warn');
    expect(statusTone('Rejected')).toBe('bad');
    expect(statusTone('In Progress')).toBe('info');
    expect(statusTone('Archived')).toBe('neutral');
    expect(statusTone('  on hold ')).toBe('warn');
    expect(statusTone('PAID')).toBe('ok');
  });
});
