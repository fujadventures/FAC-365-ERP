import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import path from 'node:path';
import { upsert } from '@/lib/db';
import { suggestJobCode } from '@/lib/job-suggest';
import {
  canReview, directReports, scoreNotices, usernameOf, isQuarter, quarterOf, recentQuarters, reviewScore, scorecardOf, scorecardView,
  setScoreTarget, submitScore,
} from '@/lib/kpi-scorecard';
import { kpiCode, normalizeKpiText } from '@/lib/strategy-kpi-rules';
import jobDescriptions from '@/data/job-descriptions.json';

/* Personal KPI scorecard: targets by the manager, actuals by the employee, review by the manager. */

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let db: Database;
const card016 = jobDescriptions.documents.find(doc => doc.code === 'CFA-HR-JD-016')!;

beforeAll(async () => {
  SQL = await initSqlJs({ locateFile: (file: string) => path.join(process.cwd(), 'node_modules/sql.js/dist', file) });
});

beforeEach(() => {
  db = new SQL.Database();
  db.run(`CREATE TABLE employees (id TEXT PRIMARY KEY, name TEXT, email TEXT, dept TEXT, role TEXT, jobCode TEXT);`);
  db.run(`CREATE TABLE strategy_kpis (id TEXT PRIMARY KEY, code TEXT, name TEXT, targetValue REAL, direction TEXT);`);
  db.run(`CREATE TABLE employee_kpi_scores (
    id TEXT PRIMARY KEY, empId TEXT, jobCode TEXT, kpiIndex INTEGER, kpiText TEXT, period TEXT,
    target REAL, direction TEXT, actual REAL, note TEXT, status TEXT,
    enteredBy TEXT, enteredAt TEXT, reviewedBy TEXT, reviewedAt TEXT, reviewNote TEXT);`);
  db.run(`CREATE TABLE erp_users (id TEXT PRIMARY KEY, username TEXT, name TEXT, email TEXT);`);
  upsert(db, 'erp_users', { id: 'U1', username: 'asma', name: 'Asma', email: 'ASMA@fac.ae' });
  upsert(db, 'erp_users', { id: 'U2', username: 'h.alkendi', name: 'Halima', email: '' });
  upsert(db, 'employees', { id: 'E1', name: 'Asma', email: 'asma@fac.ae', dept: 'Finance', role: 'Assets Specialist', jobCode: 'CFA-HR-JD-016' });
  upsert(db, 'employees', { id: 'M1', name: 'Halima', email: 'halima@fac.ae', dept: 'Finance', role: 'Unit Head', jobCode: 'CFA-HR-JD-013' });
  upsert(db, 'employees', { id: 'X1', name: 'Other', email: 'other@fac.ae', dept: 'IT', role: 'Employee', jobCode: 'CFA-HR-JD-022' });
});

const asma = { username: 'asma', name: 'Asma', email: 'asma@fac.ae', role: 'Employee', dept: 'Finance' };
const halima = { username: 'halima', name: 'Halima', email: 'halima@fac.ae', role: 'Manager', dept: 'Finance' };
const other = { username: 'other', name: 'Other', email: 'other@fac.ae', role: 'Employee', dept: 'IT' };
const hr = { username: 'hr', name: 'HR Lead', email: 'hr@fac.ae', role: 'Manager', dept: 'HR' };
const P = '2026-Q4';

describe('quarters', () => {
  it('names the quarter of a date and lists the recent ones', () => {
    expect(quarterOf(new Date(2026, 11, 20))).toBe('2026-Q4');
    expect(quarterOf(new Date(2027, 0, 1))).toBe('2027-Q1');
    expect(recentQuarters(new Date(2027, 1, 1))).toEqual(['2027-Q1', '2026-Q4', '2026-Q3', '2026-Q2']);
    expect(isQuarter('2026-Q4')).toBe(true);
    expect(isQuarter('2026-12')).toBe(false);
  });
});

describe('suggesting a job card from the English title', () => {
  it('maps the titles on the current employee records', () => {
    expect(suggestJobCode('Director of Fujairah Adventures Center')).toBe('CFA-HR-JD-001');
    expect(suggestJobCode('Quality and Institutional Excellence')).toBe('CFA-HR-JD-005');
    expect(suggestJobCode('Human Resources Unit Head')).toBe('CFA-HR-JD-018');
    expect(suggestJobCode('Senior Marketing and Events Executive')).toBe('CFA-HR-JD-007');
    expect(suggestJobCode('Marketing and Events Office Director')).toBe('CFA-HR-JD-006');
    expect(suggestJobCode('Financial & Administrative Resources Unit')).toBe('CFA-HR-JD-013');
    expect(suggestJobCode('Assets Specialist')).toBe('CFA-HR-JD-016');
    expect(suggestJobCode('Senior Graphic Designer Executive')).toBe('CFA-HR-JD-009');
    expect(suggestJobCode('Events and Activities Coordinator')).toBe('CFA-HR-JD-008');
    expect(suggestJobCode('Photographer')).toBe('CFA-HR-JD-010');
    expect(suggestJobCode('Senior Permits Executive')).toBe('CFA-HR-JD-037');
    expect(suggestJobCode('Administrative Inspector')).toBe('CFA-HR-JD-035');
    expect(suggestJobCode('Inspector')).toBe('CFA-HR-JD-035');
    expect(suggestJobCode('Explorer')).toBe('CFA-HR-JD-027');
    expect(suggestJobCode('Senior Projects Executive / Exploration Office Manager')).toBe('CFA-HR-JD-029');
    expect(suggestJobCode('Senior IT Executive')).toBe('CFA-HR-JD-020');
    expect(suggestJobCode('Development Unit Head')).toBe('CFA-HR-JD-038');
  });

  it('suggests nothing when no rule fits', () => {
    expect(suggestJobCode('')).toBe('');
    expect(suggestJobCode('Performance Office')).toBe('');
  });
});

describe('who reviews whom', () => {
  it('finds direct reports from the card the role reports to', () => {
    const rows = [
      { id: 'E1', jobCode: 'CFA-HR-JD-016' }, { id: 'M1', jobCode: 'CFA-HR-JD-013' }, { id: 'X1', jobCode: 'CFA-HR-JD-022' },
    ];
    expect(directReports(rows, rows[1]).map(row => row.id)).toEqual(['E1']);
    expect(directReports(rows, rows[0])).toEqual([]);
  });

  it('lets the manager and HR review, but not a colleague or the employee', () => {
    const e1 = { id: 'E1', jobCode: 'CFA-HR-JD-016' };
    expect(canReview(db, halima, e1)).toBe(true);
    expect(canReview(db, hr, e1)).toBe(true);
    expect(canReview(db, other, e1)).toBe(false);
    expect(canReview(db, asma, e1)).toBe(false);
  });
});

describe('a quarter on the scorecard', () => {
  it('lists every KPI of the card, open and without a target', () => {
    const card = scorecardOf(db, { id: 'E1', name: 'Asma', jobCode: 'CFA-HR-JD-016' }, P);
    expect(card.lines).toHaveLength(card016.kpis.length);
    expect(card.lines[0]).toMatchObject({ status: 'open', target: null, actual: null, targetSource: 'none' });
    expect(card.summary.score).toBeNull();
  });

  it('runs target → submit → approve and scores the quarter', () => {
    expect(() => setScoreTarget(db, { empId: 'E1', period: P, index: 0, target: 95 }, other)).toThrow(/Only the manager/);
    setScoreTarget(db, { empId: 'E1', period: P, index: 0, target: 95 }, halima);
    submitScore(db, { period: P, index: 0, actual: 90, note: 'Asset register Q4' }, asma);
    expect(() => submitScore(db, { period: P, index: 0, actual: 91 }, asma)).toThrow(/already submitted/);
    expect(() => reviewScore(db, { empId: 'E1', period: P, index: 0, decision: 'approve' }, asma)).toThrow(/Only the manager/);
    reviewScore(db, { empId: 'E1', period: P, index: 0, decision: 'approve' }, halima);

    const card = scorecardOf(db, { id: 'E1', name: 'Asma', jobCode: 'CFA-HR-JD-016' }, P);
    expect(card.lines[0]).toMatchObject({ status: 'approved', target: 95, actual: 90, achievement: 95, rag: 'at' });
    expect(card.summary).toMatchObject({ approved: 1, score: 95, rag: 'at' });
    expect(() => setScoreTarget(db, { empId: 'E1', period: P, index: 0, target: 80 }, halima)).toThrow(/already approved/);
  });

  it('needs a note to return, and the employee can then resubmit', () => {
    setScoreTarget(db, { empId: 'E1', period: P, index: 1, target: 100 }, halima);
    submitScore(db, { period: P, index: 1, actual: 70 }, asma);
    expect(() => reviewScore(db, { empId: 'E1', period: P, index: 1, decision: 'return' }, halima)).toThrow(/Say what to correct/);
    reviewScore(db, { empId: 'E1', period: P, index: 1, decision: 'return', note: 'Attach the count sheet' }, halima);
    const returned = scorecardOf(db, { id: 'E1', jobCode: 'CFA-HR-JD-016' }, P).lines[1];
    expect(returned).toMatchObject({ status: 'returned', reviewNote: 'Attach the count sheet' });
    submitScore(db, { period: P, index: 1, actual: 100, note: 'count sheet attached' }, asma);
    expect(scorecardOf(db, { id: 'E1', jobCode: 'CFA-HR-JD-016' }, P).lines[1].status).toBe('submitted');
  });

  it('will not approve without a target, but uses a Strategy catalogue target', () => {
    submitScore(db, { period: P, index: 2, actual: 80 }, asma);
    expect(() => reviewScore(db, { empId: 'E1', period: P, index: 2, decision: 'approve' }, halima)).toThrow(/Set a target/);
    upsert(db, 'strategy_kpis', { id: 'K', code: kpiCode(normalizeKpiText(card016.kpis[2])), name: card016.kpis[2], targetValue: 80, direction: 'higher' });
    expect(scorecardOf(db, { id: 'E1', jobCode: 'CFA-HR-JD-016' }, P).lines[2]).toMatchObject({ target: 80, targetSource: 'catalogue' });
    reviewScore(db, { empId: 'E1', period: P, index: 2, decision: 'approve' }, halima);
    expect(scorecardOf(db, { id: 'E1', jobCode: 'CFA-HR-JD-016' }, P).lines[2]).toMatchObject({ status: 'approved', achievement: 100, rag: 'ok' });
  });

  it('rejects bad input', () => {
    expect(() => setScoreTarget(db, { empId: 'E1', period: '2026-12', index: 0, target: 9 }, halima)).toThrow(/quarter/);
    expect(() => setScoreTarget(db, { empId: 'E1', period: P, index: 99, target: 9 }, halima)).toThrow(/not found/);
    expect(() => setScoreTarget(db, { empId: 'E1', period: P, index: 0, target: 0 }, halima)).toThrow(/above zero/);
    expect(() => submitScore(db, { period: P, index: 0, actual: -1 }, asma)).toThrow(/zero or more/);
    expect(() => submitScore(db, { period: P, index: 0, actual: 5 }, { name: 'Nobody' })).toThrow(/employee directory/);
  });
});

describe('the scorecard view', () => {
  it('gives the manager their team and HR everyone with a card', () => {
    expect(scorecardView(db, halima, P).team.map(card => card.employee.id)).toEqual(['E1']);
    expect(scorecardView(db, asma, P).team).toEqual([]);
    expect(scorecardView(db, hr, P).team.map(card => card.employee.id).sort()).toEqual(['E1', 'M1', 'X1']);
    expect(scorecardView(db, asma, P).mine?.card?.code).toBe('CFA-HR-JD-016');
  });
});

describe('notifications', () => {
  it('finds the login of an employee by email, then by name', () => {
    const users = [{ username: 'asma', email: 'ASMA@fac.ae', name: 'x' }, { username: 'hk', email: '', name: 'Halima' }];
    expect(usernameOf(users, { email: 'asma@fac.ae', name: 'Asma' })).toBe('asma');
    expect(usernameOf(users, { email: 'none@fac.ae', name: 'Halima' })).toBe('hk');
    expect(usernameOf(users, { email: '', name: 'Nobody' })).toBe('');
    expect(usernameOf(users, null)).toBe('');
  });

  it('tells the manager about a submission and the employee about the decision', () => {
    setScoreTarget(db, { empId: 'E1', period: P, index: 0, target: 95 }, halima);
    const submitted = submitScore(db, { period: P, index: 0, actual: 90 }, asma);
    const toManager = scoreNotices(db, submitted, asma);
    expect(toManager).toHaveLength(1);
    expect(toManager[0]).toMatchObject({ user: 'h.alkendi', module: 'my-job' });
    expect(toManager[0].message).toMatch(/Asma submitted a KPI actual for 2026-Q4 \(90\)/);

    const returned = reviewScore(db, { empId: 'E1', period: P, index: 0, decision: 'return', note: 'Attach the register' }, halima);
    const toEmployee = scoreNotices(db, returned, halima);
    expect(toEmployee).toHaveLength(1);
    expect(toEmployee[0].user).toBe('asma');
    expect(toEmployee[0].message).toMatch(/was returned by Halima.*Note: Attach the register/);
    expect(toEmployee[0].dedupeKey).not.toBe(toManager[0].dedupeKey);
  });

  it('sends nothing for a target, or to the person who acted', () => {
    const target = setScoreTarget(db, { empId: 'E1', period: P, index: 1, target: 90 }, halima);
    expect(scoreNotices(db, target, halima)).toEqual([]);
    submitScore(db, { period: P, index: 1, actual: 90 }, asma);
    const approved = reviewScore(db, { empId: 'E1', period: P, index: 1, decision: 'approve' }, hr);
    expect(scoreNotices(db, approved, asma)).toEqual([]);
  });
});
