import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import path from 'node:path';
import { upsert } from '@/lib/db';
import { canLinkJob, cardOf, employeeForUser, linkEmployee, managerOf, myJobFor } from '@/lib/my-job';

/* "My job": matching a signed-in user to their employee record and job card. */

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let db: Database;

beforeAll(async () => {
  SQL = await initSqlJs({ locateFile: (file: string) => path.join(process.cwd(), 'node_modules/sql.js/dist', file) });
});

beforeEach(() => {
  db = new SQL.Database();
  db.run(`CREATE TABLE employees (id TEXT PRIMARY KEY, name TEXT, email TEXT, dept TEXT, role TEXT, jobCode TEXT);`);
  db.run(`CREATE TABLE strategy_kpis (id TEXT PRIMARY KEY, name TEXT, owner TEXT, targetValue REAL, currentValue REAL, achievementPct REAL, rag TEXT);`);
  upsert(db, 'employees', { id: 'E1', name: 'Omar Saeed', email: 'omar@adventures.fujairah.ae', dept: 'Assets', role: 'Employee', jobCode: 'CFA-HR-JD-016' });
  upsert(db, 'employees', { id: 'E2', name: 'Priya Nair', email: 'priya@adventures.fujairah.ae', dept: 'HR', role: 'Manager', jobCode: '' });
});

const hr = { username: 'hr.user', name: 'HR Manager', role: 'Manager', dept: 'HR' };
const employee = { username: 'omar', name: 'Omar Saeed', role: 'Employee', dept: 'Assets' };

describe('matching a user to their employee record', () => {
  it('prefers the email, then the name, then the username prefix', () => {
    const rows = [{ id: 'A', name: 'Someone', email: 'omar@adventures.fujairah.ae' }, { id: 'B', name: 'Omar Saeed', email: '' }];
    expect(employeeForUser(rows, { name: 'Omar Saeed', email: 'omar@adventures.fujairah.ae' })?.id).toBe('A');
    expect(employeeForUser(rows, { name: 'Omar Saeed' })?.id).toBe('B');
    expect(employeeForUser([{ id: 'C', email: 'omar@adventures.fujairah.ae' }], { username: 'omar' })?.id).toBe('C');
    expect(employeeForUser(rows, { name: 'Nobody' })).toBeNull();
  });

  it('resolves the card and the manager of the card', () => {
    const card = cardOf({ jobCode: 'CFA-HR-JD-016' });
    expect(card?.title).toBe('أخصائي أصول');
    expect(cardOf({ jobCode: 'CFA-HR-JD-999' })).toBeNull();
    expect(cardOf(null)).toBeNull();
    expect(managerOf(card)?.title).toBe('مسؤول شعبة الموارد المالية والإدارية');
    expect(managerOf(null)).toBeNull();
  });
});

describe('my job page data', () => {
  it('returns the employee, card, manager and only that card KPIs', () => {
    upsert(db, 'strategy_kpis', { id: 'K1', name: 'Asset register accuracy', owner: 'أخصائي أصول', targetValue: 100, currentValue: 90, achievementPct: 90, rag: 'at' });
    upsert(db, 'strategy_kpis', { id: 'K2', name: 'Other KPI', owner: 'مصور', targetValue: 10, currentValue: 10, achievementPct: 100, rag: 'ok' });
    const result = myJobFor(db, employee);
    expect(result.employee?.id).toBe('E1');
    expect(result.card?.code).toBe('CFA-HR-JD-016');
    expect(result.manager?.title).toBe('مسؤول شعبة الموارد المالية والإدارية');
    expect(result.kpis.map(kpi => kpi.id)).toEqual(['K1']);
  });

  it('still returns the employee when no card is linked', () => {
    const result = myJobFor(db, { name: 'Priya Nair' });
    expect(result.employee?.id).toBe('E2');
    expect(result.card).toBeNull();
    expect(result.kpis).toEqual([]);
  });
});

describe('linking', () => {
  it('HR links an employee to a card and can clear it', () => {
    const linked = linkEmployee(db, 'E2', 'CFA-HR-JD-018', hr);
    expect(linked.jobCode).toBe('CFA-HR-JD-018');
    expect(linkEmployee(db, 'E2', '', hr).jobCode).toBe('');
  });
  it('rejects an unknown card or employee', () => {
    expect(() => linkEmployee(db, 'E2', 'CFA-HR-JD-999', hr)).toThrow(/Job card not found/);
    expect(() => linkEmployee(db, 'NOPE', 'CFA-HR-JD-018', hr)).toThrow(/Employee not found/);
  });
  it('only HR or the organisation administrators link cards', () => {
    expect(() => linkEmployee(db, 'E2', 'CFA-HR-JD-018', employee)).toThrow(/Only HR/);
    expect(canLinkJob(hr)).toBe(true);
    expect(canLinkJob({ role: 'Super Admin', dept: 'Management' })).toBe(true);
    expect(canLinkJob(employee)).toBe(false);
    expect(canLinkJob(null)).toBe(false);
  });
});
