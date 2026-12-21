import { describe, it, expect } from 'vitest';
import { priorityFromMatrix, pickTechnician, suggestArticles, shiftStamp, kbState } from '@/lib/it-service-desk';

describe('IT service desk rules', () => {
  it('priority matrix: impact × urgency', () => {
    expect(priorityFromMatrix('Individual', 'Low')).toBe('Low');
    expect(priorityFromMatrix('Department', 'High')).toBe('High');
    expect(priorityFromMatrix('Enterprise', 'Medium')).toBe('Critical');
    expect(priorityFromMatrix('Unknown', 'High')).toBe('Medium');
    expect(priorityFromMatrix('Visitors', 'High')).toBe('Critical');
    expect(priorityFromMatrix('One person', 'Medium')).toBe('Low');
  });

  it('auto-assign picks the least loaded technician, never the shared queue', () => {
    const tickets = [
      { assignee: 'Ravi', status: 'In Progress' }, { assignee: 'Ravi', status: 'Assigned' },
      { assignee: 'Noura', status: 'In Progress' }, { assignee: 'Noura', status: 'Closed' },
    ];
    expect(pickTechnician(['IT Support', 'Ravi', 'Noura', 'Arun'], tickets)).toBe('Arun');
    expect(pickTechnician(['Ravi', 'Noura'], tickets)).toBe('Noura');
    expect(pickTechnician(['IT Support'], tickets)).toBe('');
  });

  it('suggests published articles that match the title words', () => {
    const arts = [
      { title: 'Reset your email password', body: 'Outlook', status: 'Published' },
      { title: 'Printer jam in HR office', body: 'tray', status: 'Published' },
      { title: 'Email draft', body: 'password', status: 'Draft' },
    ];
    expect(suggestArticles('Cannot open email, password expired', arts).map(a => a.title)).toEqual(['Reset your email password']);
    expect(suggestArticles('', arts)).toEqual([]);
    /* The store writes Approved, not Published. */
    expect(suggestArticles('email password', [{ title: 'Email password reset', status: 'Approved' }]).length).toBe(1);
  });

  it('reads knowledge states the way the pages show them', () => {
    expect(kbState({ status: 'Approved' }, '2026-12-21')).toBe('Published');
    expect(kbState({ status: 'Draft' }, '2026-12-21')).toBe('Draft');
    expect(kbState({ status: 'In review' }, '2026-12-21')).toBe('In review');
    expect(kbState({ status: 'Approved', reviewDate: '2026-01-01' }, '2026-12-21')).toBe('Out of date');
  });

  it('shifts SLA due stamps and keeps their format', () => {
    expect(shiftStamp('2026-12-21 10:00', 2 * 3600000)).toBe('2026-12-21 12:00');
    expect(shiftStamp('2026-12-21', 86400000)).toBe('2026-12-22');
    expect(shiftStamp('', 5)).toBe('');
  });
});
