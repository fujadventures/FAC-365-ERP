import { describe, expect, it } from 'vitest';
import type { MyTask } from '@/types/my-tasks';
import {
  alertMuted, alertSource, approvedHours, calendarStage, clock, freeMinutes, hourAfter, isSafetyAlert, canMute, clashIds, fromMyTask, isClash, journeyState, sortWork, teamAway, weekStart, workCounts, workStage,
  type CalendarItem, type JourneyStep, type WorkItem,
} from '@/lib/workspace-rules';

const today = '2026-12-25'; // a Friday
const item = (id: string, extra: Partial<WorkItem> = {}): WorkItem => ({ id, title: id, from: 'HR', ref: id, due: '', priority: 'Medium', state: 'To do', doneOn: '', url: '/hr', own: false, ...extra });
const entry = (id: string, extra: Partial<CalendarItem> = {}): CalendarItem => ({ id, kind: 'Meeting', title: id, from: today, to: today, start: '', end: '', ...extra });
const step = (id: string, extra: Partial<JourneyStep> = {}): JourneyStep => ({ id, title: id, url: '/hr', required: true, due: '', doneOn: '', ...extra });
const task = (extra: Partial<MyTask>) => ({ id: 'T-1', title: 'Call', status: 'Not Started', priority: 'High', assignedTo: 'a', assignedBy: 'a', assignedByName: 'Ann', createdBy: 'a', dept: 'HR', dueDate: '2026-12-26', completedAt: '', ...extra }) as MyTask;

describe('My Tasks', () => {
  it('reads a saved task, and only a self-written one is my own', () => {
    expect(fromMyTask(task({}), 'a')).toMatchObject({ state: 'To do', own: true, from: 'My own', due: '2026-12-26' });
    expect(fromMyTask(task({ assignedBy: 'b', createdBy: 'b', assignedByName: 'Ben' }), 'a')).toMatchObject({ own: false, from: 'Ben' });
    expect(fromMyTask(task({ status: 'Completed', completedAt: '2026-12-24T21:00:00Z' }), 'a')).toMatchObject({ state: 'Done', doneOn: '2026-12-25' });
    expect(fromMyTask(task({ status: 'Cancelled' }), 'a')).toBeNull();
  });
  it('works out late and due today, but not for work that waits for somebody else', () => {
    expect(workStage(item('x', { due: '2026-12-24' }), today)).toBe('Overdue');
    expect(workStage(item('x', { due: today, state: 'In progress' }), today)).toBe('Due today');
    expect(workStage(item('x', { due: '2026-12-24', state: 'Waiting' }), today)).toBe('Waiting');
    expect(workStage(item('x', { due: '2026-12-24', state: 'Done' }), today)).toBe('Done');
    expect(workStage(item('x'), today)).toBe('To do');
  });
  it('puts the earliest day first, then no day, then finished work', () => {
    const list = [item('done', { state: 'Done', doneOn: today, due: '2026-01-01' }), item('none'), item('late', { due: '2026-12-20' }), item('soon', { due: '2026-12-27' })];
    expect(sortWork(list).map(row => row.id)).toEqual(['late', 'soon', 'none', 'done']);
    expect(list[0].id).toBe('done');
  });
  it('counts the six cards', () => {
    expect(weekStart(today)).toBe('2026-12-21');
    expect(weekStart('2026-12-27')).toBe('2026-12-21');
    expect(workCounts([
      item('1', { due: '2026-12-20', approval: true }), item('2', { due: today, own: true }), item('3', { state: 'Waiting' }),
      item('4', { state: 'Done', doneOn: '2026-12-21' }), item('5', { state: 'Done', doneOn: '2026-12-20', own: true, approval: true }),
    ], today)).toEqual({ open: 3, dueToday: 1, overdue: 1, approvals: 1, doneThisWeek: 1, own: 1 });
  });
});

describe('My Calendar', () => {
  it('finds times that cross, not times that touch', () => {
    const a = entry('a', { start: '09:00', end: '10:00' });
    expect(isClash(a, entry('b', { start: '09:30', end: '11:00' }))).toBe(true);
    expect(isClash(a, entry('b', { start: '10:00', end: '11:00' }))).toBe(false);
    expect(isClash(a, entry('b', { start: '09:30', end: '11:00', from: '2026-12-26', to: '2026-12-26' }))).toBe(false);
    expect(isClash(a, entry('b'))).toBe(false);
  });
  it('marks anything during my approved leave', () => {
    const leave = entry('leave', { from: '2026-12-24', to: '2026-12-28', leave: true });
    const found = clashIds([leave, entry('meet', { start: '09:00', end: '10:00' }), entry('later', { from: '2026-12-30', to: '2026-12-30' })]);
    expect([...found].sort()).toEqual(['leave', 'meet']);
    expect(calendarStage(entry('meet'), found, today)).toBe('Clash');
    expect(calendarStage(entry('later', { from: '2026-12-30', to: '2026-12-30' }), found, today)).toBe('Upcoming');
    expect(calendarStage(entry('meet', { from: '2026-12-01', to: '2026-12-01' }), found, today)).toBe('Past');
  });
  it('shows who is away without the kind of leave or the reason', () => {
    const row = (username: string, status = 'Approved') => ({ username, name: username.toUpperCase(), from: today, to: today, status, type: 'Sick Leave', reason: 'private' });
    expect(teamAway([row('b'), row('me'), row('c', 'Pending')], 'me', '2026-12-21', '2026-12-27')).toEqual([{ name: 'B', from: today, to: today }]);
  });
});

describe('My Journeys, alerts and hours', () => {
  it('follows the steps, and only an optional step can be skipped', () => {
    expect(journeyState([], today).status).toBe('Not started');
    expect(journeyState([step('1'), step('2')], today)).toMatchObject({ status: 'Not started', done: 0, next: { id: '1' } });
    expect(journeyState([step('1'), step('2', { doneOn: today })], today)).toMatchObject({ status: 'In progress', done: 1, next: { id: '1' } });
    expect(journeyState([step('1'), step('2', { due: '2026-12-20' })], today)).toMatchObject({ status: 'Overdue step', overdue: 1, next: { id: '2' } });
    expect(journeyState([step('1', { doneOn: today }), step('2', { required: false, skipped: true })], today)).toMatchObject({ status: 'Done', next: null });
    expect(journeyState([step('1', { skipped: true })], today).status).not.toBe('Done');
  });
  it('never lets a safety notice be muted', () => {
    expect(canMute('Safety')).toBe(false);
    expect(canMute('Alert')).toBe(true);
  });
  it('counts approved hours of the person only, and says nothing when there are none', () => {
    const sheet = (person: string, status: string, hours = 8) => ({ person, status, hours, weekStart: '2026-12-21' });
    expect(approvedHours([sheet('a', 'Approved'), sheet('a', 'Submitted'), sheet('b', 'Approved')], 'a', '2026-12-01', '2026-12-31')).toBe(8);
    expect(approvedHours([sheet('b', 'Approved')], 'a', '2026-12-01', '2026-12-31')).toBeNull();
  });
});

describe('My Calendar and Announcements & Alerts', () => {
  it('reads the times people type', () => {
    expect(['9:30', '14:00', '2 pm', '2:15 PM', '12:10 am', '25:00', 'noon'].map(clock)).toEqual(['09:30', '14:00', '', '14:15', '00:10', '', '']);
    expect([hourAfter('09:30'), hourAfter('23:30'), hourAfter('')]).toEqual(['10:30', '23:59', '']);
  });
  it('counts working minutes that are free, and an overlap once', () => {
    const item = (more: object) => ({ id: 'a', kind: 'Meeting', title: '', from: '2026-12-28', to: '2026-12-28', start: '', end: '', ...more });
    const days = [{ date: '2026-12-28', start: '08:00', end: '16:00' }, { date: '2026-12-29', start: '08:00', end: '16:00' }];
    const whole = (row: { kind: string }) => row.kind === 'Training';
    expect(freeMinutes(days, [], whole)).toBe(960);
    expect(freeMinutes(days, [item({ start: '09:00', end: '11:00' }), item({ start: '10:00', end: '12:00' }), item({ start: '07:00', end: '08:30' }), item({})], whole)).toBe(960 - 180 - 30);
    expect(freeMinutes(days, [item({ kind: 'Training' })], whole)).toBe(480);
  });
  it('knows where an alert came from, and never mutes safety', () => {
    expect([{ type: 'services' }, { type: 'work-order' }, { message: '[Overdue] Paint' }, { message: 'Anna submitted a work report', requestId: 'W1' }, { message: 'x', requestId: 'R1' }, {}].map(alertSource)).toEqual(['Services', 'Assets', 'My Tasks', 'Work report', 'Requests', 'ERP']);
    expect(['Your route is closed today', 'Team needs you', 'Flood warning: Wadi A', 'Corrective action for you'].map(title => isSafetyAlert({ title }))).toEqual([true, true, true, false]);
    // Words that somebody typed do not make an alert a safety notice.
    expect(isSafetyAlert({ title: 'Permit approved', message: 'Safety Tours LLC' } as object)).toBe(false);
    expect(alertMuted({ type: 'exploration', title: 'Debrief is due' }, ['Exploration'])).toBe(true);
    expect(alertMuted({ type: 'exploration', title: 'Team needs you' }, ['Exploration'])).toBe(false);
  });
});
