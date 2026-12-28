import { describe, expect, it } from 'vitest';
import { eventReadiness, type ReadinessParts } from '@/lib/event-readiness';

/* An invented event on 25 June 2031. */
const EVENT = { id: 'EV', status: 'Planning', approvalStatus: 'Approved', startDate: '2031-06-25', endDate: '2031-06-25', eventManager: 'eva', venue: 'Hall' };
const NONE: ReadinessParts = { tasks: [], milestones: [], permits: [], risks: [], bookings: [], weather: [] };
const mine = (row: object) => ({ eventId: 'EV', ...row });
const FULL: ReadinessParts = {
  tasks: [mine({ status: 'Completed', assignee: 'eva' })], milestones: [mine({ title: 'Poster', status: 'Completed', dueDate: '2031-06-10' })], permits: [mine({ permitType: 'Police', approvalStatus: 'Approved' })],
  risks: [mine({ likelihood: 'High', impact: 'High', status: 'Controlled', preventiveControls: 'Two guides' })], bookings: [mine({ status: 'Approved', startDate: '2031-06-25', endDate: '2031-06-25' })], weather: [mine({ at: '2031-06-24T08:00:00Z', decision: 'Go' })],
  money: { budget: 20000, allocated: true, released: true },
};
const state = (parts: Partial<ReadinessParts>, event = {}) => Object.fromEntries(eventReadiness({ ...EVENT, ...event }, { ...FULL, ...parts }).parts.map(part => [part.id, part.done]));

describe('how ready an event is', () => {
  it('is 100% when all six parts are finished', () => {
    expect(eventReadiness(EVENT, FULL)).toMatchObject({ share: 100, open: 0 });
    expect(eventReadiness(EVENT, FULL).parts.map(part => part.id)).toEqual(['approval', 'budget', 'venue', 'permits', 'safety', 'team']);
  });
  it('looks at the records of this event only', () => {
    const other = (row: object) => ({ ...row, eventId: 'XX' });
    expect(state({ bookings: FULL.bookings.map(other) }).venue).toBe(false);
    expect(state({ permits: [...FULL.permits, other({ approvalStatus: 'Pending' })], tasks: [...FULL.tasks, other({ status: 'To do' })] })).toMatchObject({ permits: true, team: true });
  });
  it('names each part that is open', () => {
    expect(state({}, { approvalStatus: 'Pending Review' }).approval).toBe(false);
    expect(state({ money: { budget: 20000, allocated: true, released: false } }).budget).toBe(false);
    expect(state({ bookings: [mine({ status: 'Pending', startDate: '2031-06-25' })] }).venue).toBe(false);
    expect(state({ bookings: [mine({ status: 'Cancelled', startDate: '2031-06-25' })] }).venue).toBe(false);
    expect(state({ permits: [...FULL.permits, mine({ approvalStatus: 'Pending' })] }).permits).toBe(false);
    expect(state({ weather: [] }).safety).toBe(false);
    expect(state({ weather: [...FULL.weather, mine({ at: '2031-06-25T05:00:00Z', decision: 'No-go' })] }).safety).toBe(false);
    expect(state({ risks: [mine({ likelihood: 'High', impact: 'High', status: 'Open' })] }).safety).toBe(false);
    expect(state({ tasks: [mine({ status: 'To do', dueDate: '2031-06-20' })] }).team).toBe(false);
    expect(state({}, { eventManager: '' }).team).toBe(false);
  });
  it('does not wait for what belongs after the event, for cancelled records or for a budget nobody asked for', () => {
    expect(state({ tasks: [...FULL.tasks, mine({ status: 'To do', dueDate: '2031-06-30' }), mine({ status: 'Cancelled', dueDate: '2031-06-20' })], milestones: [mine({ status: 'Pending', dueDate: '2031-07-02' })] }).team).toBe(true);
    expect(state({ permits: [], money: { budget: 0, allocated: false, released: false } })).toMatchObject({ permits: true, budget: true });
    expect(state({ tasks: [], milestones: [] }).team).toBe(false);
  });
  it('gives the whole percentage and what to show for each part', () => {
    const now = eventReadiness(EVENT, { ...FULL, weather: [], tasks: [mine({ title: 'Tents', status: 'To do', assignee: 'ali' }), mine({ title: 'Food', status: 'To do', assignee: 'mona' })], permits: [mine({ permitType: 'Police', approvalStatus: 'Pending', responsibleEmployee: 'ali' })] });
    expect(now).toMatchObject({ share: 50, open: 3 });
    expect(now.parts.find(part => part.id === 'team')).toMatchObject({ count: 2, who: ['ali', 'mona'] });
    expect(now.parts.find(part => part.id === 'permits')).toMatchObject({ count: 1, who: ['ali'], items: ['Police'] });
    expect(eventReadiness({ ...EVENT, approvalStatus: '', eventManager: '' }, NONE).share).toBeLessThan(40);
  });
});
