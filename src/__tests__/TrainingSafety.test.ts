import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database } from 'sql.js';

vi.hoisted(() => {
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-safety-'));
});
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));

import { getDb } from '@/lib/db';
import { saveRow } from '@/lib/marketing-server';
import { departmentCover, roleRules } from '@/lib/training-rules';
import { safetyGaps } from '@/lib/training-safety';

/* Every person here is invented, in the year 2031. */
const today = '2031-06-16';
let db: Database;
const put = (table: string, id: string, row: object) => saveRow(db, table, id, row as Record<string, unknown>);
const cert = (id: string, who: string, duty: string, until: string) => put('training_certificates', id, { studentId: who, studentName: who, courseId: duty, courseName: duty, duty, issueDate: '2029-01-01', expiryDate: until, status: 'Valid' });
const shift = (id: string, who: string, date: string, status = 'Planned') => put('destination_assignments', id, { destId: 'D', destName: 'Wadi', rangerId: who, rangerName: who, scheduledDate: date, startTime: '07:00', endTime: '15:00', status });
const gaps = () => safetyGaps(db, today).map(({ empId, duty, state, until, work, date }) => [empId, duty, state, until, work, date]);

beforeEach(async () => {
  db = await getDb();
  for (const table of ['employees', 'training_certificates', 'training_courses', 'training_enrollments', 'training_records', 'destination_assignments', 'destination_rangers', 'exploration_missions', 'exploration_team', 'asset_requests', 'assets']) db.run(`DELETE FROM ${table}`);
  for (const [id, dept] of [['RR', 'Rangers'], ['LL', 'Exploration'], ['DD', 'Services']]) db.run('INSERT INTO employees (id, name, dept, role, status) VALUES (?,?,?,?,?)', [id, `Person ${id}`, dept, 'Staff', 'Active']);
  for (const duty of ['First aid', 'Rope access', 'Driving']) put('training_courses', duty, { name: duty, duty, status: 'Published' });
});

describe('safety work without a certificate', () => {
  it('finds a ranger whose first aid ended, will end before the shift, or was never there', () => {
    shift('S1', 'RR', '2031-06-30');
    expect(gaps()).toEqual([['RR', 'First aid', 'Missing', '', 'shift', '2031-06-30']]);
    cert('C', 'RR', 'First aid', '2031-06-12');
    expect(gaps()).toEqual([['RR', 'First aid', 'Ended', '2031-06-12', 'shift', '2031-06-30']]);
    cert('C', 'RR', 'First aid', '2031-06-20');
    expect(gaps()).toEqual([['RR', 'First aid', 'Ends before', '2031-06-20', 'shift', '2031-06-30']]);
    cert('C', 'RR', 'First aid', '2031-06-30');
    expect(gaps()).toEqual([]);
  });
  it('looks 14 days ahead, at work that is still to be done, and tells each person and duty once', () => {
    shift('S1', 'RR', '2031-07-01'); shift('S2', 'RR', '2031-06-15'); shift('S3', 'RR', '2031-06-18', 'Cancelled');
    expect(gaps()).toEqual([]);
    shift('S4', 'RR', '2031-06-25'); shift('S5', 'RR', '2031-06-20');
    expect(gaps()).toEqual([['RR', 'First aid', 'Missing', '', 'shift', '2031-06-20']]);
  });
  it('counts the date on the ranger card until Training has a certificate', () => {
    shift('S1', 'RR', '2031-06-20');
    put('destination_rangers', 'CARD', { empId: 'RR', certificationExpiry: '2031-12-31' });
    expect(gaps()).toEqual([]);
  });
  it('looks at the mission leader and at the rope certificate for the whole mission', () => {
    put('exploration_team', 'LL', { name: 'Person LL', role: 'Leader', active: 1, firstAid: 'None', ropeLevel: 'Rope access L1', ropeUntil: '2031-06-21' });
    put('exploration_missions', 'M', { title: 'Cave', status: 'Approved', leaderId: 'LL', memberIds: [], startDate: '2031-06-20', endDate: '2031-06-22' });
    expect(gaps()).toEqual([['LL', 'First aid', 'Missing', '', 'mission', '2031-06-20'], ['LL', 'Rope access', 'Ends before', '2031-06-21', 'mission', '2031-06-20']]);
    put('exploration_missions', 'M', { status: 'Cancelled' });
    expect(gaps()).toEqual([]);
  });
  it('looks at who asked for a vehicle, only while Training has a driving course', () => {
    put('assets', 'V', { name: 'Patrol 1', category: 'Vehicles' }); put('assets', 'T', { name: 'Tent', category: 'Camping' });
    put('asset_requests', 'Q1', { empId: 'DD', empName: 'Person DD', assetId: 'T', status: 'Approved', requiredDate: '2031-06-18', returnDate: '2031-06-19' });
    expect(gaps()).toEqual([]);
    put('asset_requests', 'Q2', { empId: 'DD', empName: 'Person DD', assetId: 'V', status: 'Approved', requiredDate: '2031-06-18', returnDate: '2031-06-19' });
    expect(gaps()).toEqual([['DD', 'Driving', 'Missing', '', 'vehicle', '2031-06-18']]);
    db.run("DELETE FROM training_courses WHERE id = 'Driving'");
    expect(gaps()).toEqual([]);
  });
  it('names the course to book, and says when the person is already on it', () => {
    shift('S1', 'RR', '2031-06-20');
    expect(safetyGaps(db, today)[0]).toMatchObject({ name: 'Person RR', courseId: 'First aid', booked: '' });
    put('training_enrollments', 'E', { studentId: 'RR', courseId: 'First aid', status: 'Waitlisted' });
    expect(safetyGaps(db, today)[0]).toMatchObject({ booked: 'Waitlisted' });
  });
});

describe('mandatory training by department', () => {
  const staff = [{ id: 'A', dept: 'Rangers', role: 'Ranger' }, { id: 'B', dept: 'Rangers', role: 'Ranger' }, { id: 'C', dept: 'Services', role: 'Clerk' }, { id: 'D', dept: 'Finance', role: 'Clerk' }];
  const courses = [{ id: 'X', name: 'X', status: 'Published' }, { id: 'Y', name: 'Y', status: 'Published' }];
  const has = (studentId: string, courseId: string) => ({ studentId, courseId, status: 'Valid', issueDate: '2031-01-01', expiryDate: '2032-01-01' });
  it('counts the people who have everything their role needs, and leaves out those who need nothing', () => {
    const rules = roleRules([{ id: '1', role: 'Ranger', courseId: 'X' }, { id: '2', role: 'Rangers', courseId: 'Y' }], courses);
    const rows = departmentCover(rules, [...staff, { id: 'E', dept: '', role: 'Ranger' }], {}, { certificates: [has('A', 'X'), has('A', 'Y'), has('B', 'X'), has('E', 'X')], enrollments: [] }, today);
    expect(rows).toEqual([{ dept: 'No department', done: 1, all: 1 }, { dept: 'Rangers', done: 1, all: 2 }]);
  });
});
