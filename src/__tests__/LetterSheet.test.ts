/** @vitest-environment jsdom */
import { describe, expect, it } from 'vitest';
import { bodyOf } from '@/lib/letter-sheet';

describe('the text on the letterhead', () => {
  it('shows one typed line without its entity codes', () => {
    const shown = document.createElement('div');
    shown.innerHTML = bodyOf({ body: 'Please find attached&nbsp;' });
    expect(shown.textContent?.trim()).toBe('Please find attached');
  });
  it('keeps plain text plain', () => {
    const shown = document.createElement('div');
    shown.innerHTML = bodyOf({ description: 'Sport & culture\n\nSecond part' });
    expect(shown.textContent).toBe('Sport & cultureSecond part');
  });
});
