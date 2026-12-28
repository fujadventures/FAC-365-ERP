import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';

vi.hoisted(() => {
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-meetings-'));
});
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));

import { getDb } from '@/lib/db';
import { dayView, nextMeeting, startsIn, weekOf, type Meeting } from '@/lib/dept-dash/meetings';
import { centreMeetings } from '@/lib/workspace-calendar';

const today = '2026-12-28', at = (time: string, date = today) => Date.parse(`${date}T${time}:00+04:00`);
const meet = (id: string, start: string, end: string, more: Partial<Meeting> = {}): Meeting => ({ id, title: id, date: today, start, end, assumed: false, place: '', people: [], agenda: '', mine: false, held: false, go: '', ...more });

describe('the meetings card', () => {
  it('names the running meeting, then the next one, and never one that was held', () => {
    const list = [meet('late', '15:00', '16:00'), meet('first', '09:00', '10:00'), meet('done', '11:00', '12:00', { held: true }), meet('open', '', '', { date: '2026-12-30' })];
    const said = (time: string) => { const next = nextMeeting(list, at(time)); return next && [next.meeting.id, startsIn(next, at(time)).en]; };
    expect(said('07:40')).toEqual(['first', 'in 1 h 20 min']);
    expect(said('09:00')).toEqual(['first', 'Running now']);
    expect(said('10:00')).toEqual(['late', 'in 5 h']);
    expect(said('16:00')).toEqual(['open', 'Wednesday']);
    expect(nextMeeting(list, at('08:00', '2026-12-31'))).toBeNull();
  });
  it('draws true lengths, keeps meetings apart and counts what does not fit', () => {
    const view = dayView([meet('a', '09:00', '10:00'), meet('b', '09:30', '10:30'), meet('c', '11:00', '12:00'), meet('x', '', '')], today, at('09:40'));
    expect(view.placed.map(x => [x.meeting.id, x.lane])).toEqual([['a', 0], ['b', 1], ['c', 0]]);
    expect(view.placed[0]).toMatchObject({ bar: 11.1, width: 11.1 });
    expect(view.untimed.map(m => m.id)).toEqual(['x']);
    expect(view.now).toBeCloseTo(18.5, 1);
    expect(dayView(Array.from({ length: 5 }, (_, i) => meet(`m${i}`, '10:00', '11:00')), today, at('09:00'))).toMatchObject({ lanes: 3, more: 2 });
    // An evening meeting makes the day longer; its words stay inside the card.
    const late = dayView([meet('e', '20:30', '22:00')], today, at('23:30'));
    expect(late.placed[0].bar + late.placed[0].width).toBeLessThanOrEqual(100);
    expect(late.placed[0].text).toBe(78);
    expect(late.now).toBeNull();
    expect(dayView([meet('a', '09:00', '10:00')], today, at('09:00', '2026-12-29')).now).toBeNull();
  });
  it('counts the week by day', () => {
    const week = weekOf([meet('a', '', '', { mine: true }), meet('b', '', ''), meet('c', '', '', { date: '2027-01-03' })], today);
    expect(week.map(d => [d.mine, d.other])).toEqual([[1, 1], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 1]]);
  });
});

describe('read from the register of Administration', () => {
  let db: Database;
  beforeAll(async () => {
    db = await getDb();
    db.run('DELETE FROM admin_meetings'); db.run('DELETE FROM admin_action_items'); // the test's own copy
    const add = (id: string, date: string, time: string, status: string, organizer: string, more = {}) => db.run('INSERT INTO admin_meetings (id, title, date, time, location, organizer, status, data) VALUES (?,?,?,?,?,?,?,?)', [id, id, date, time, 'Main office', organizer, status, JSON.stringify(more)]);
    add('M1', today, '11:00', 'Scheduled', 'Noor', { participants: ['Gina Top', 'Sam'], endTime: '12:30' });
    add('M2', today, '09:00', 'Confirmed', 'Sam');
    add('M3', today, '10:00', 'Cancelled', 'Gina Top');
    add('M4', '2027-01-04', '10:00', 'Scheduled', 'Gina Top');
    add('M5', '2026-12-20', '10:00', 'Completed', 'Sam');
    add('M6', '2026-12-20', '10:00', 'Closed', 'Sam');
    add('M7', '2026-10-01', '10:00', 'Completed', 'Sam');
    for (const [id, due, status] of [['A1', '2026-12-20', 'Open'], ['A2', '2026-12-20', 'Completed'], ['A3', '2026-12-29', 'Open']]) db.run('INSERT INTO admin_action_items (id, meetingId, description, dueDate, status) VALUES (?,?,?,?,?)', [id, 'M5', id, due, status]);
  });
  it('takes the next seven days without cancelled ones, and what is left after the others', () => {
    const data = centreMeetings(db, { username: 'gina', name: 'Gina Top' }, today);
    expect(data.list.map(m => [m.id, m.mine, m.start, m.end, m.assumed]).sort()).toEqual([['M1', true, '11:00', '12:30', false], ['M2', false, '09:00', '10:00', true]]);
    expect(data.list.find(m => m.id === 'M1')).toMatchObject({ people: ['Noor', 'Gina Top', 'Sam'], go: '/administration/meetings?open=M1' });
    expect([data.lateActions, data.noMinutes]).toEqual([1, 1]);
  });
});
