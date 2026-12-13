import { describe, it, expect } from 'vitest';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';
import {
  attendanceHeatmap, headcountByMonth, workforceByDepartment, leaveTakenByType,
  onLeaveToday, upcomingDeadlines, teamOnDuty,
} from '@/lib/hr-dashboard';

const TODAY = '2026-12-11'; // Friday
const att = (empId: string, date: string, status: AttendanceRecord['status']) => ({ id: empId + date, empId, date, status } as unknown as AttendanceRecord);
const emp = (o: Partial<Employee>) => ({ id: 'E1', name: 'Ali Hassan', dept: 'Ops', status: 'Active', join: '2025-01-15', ...o } as Employee);
const leave = (o: Partial<LeaveRequest>) => ({ id: 'L1', empId: 'E1', empName: 'Ali Hassan', dept: 'Ops', type: 'Annual Leave', from: '2026-12-10', to: '2026-12-12', days: 3, status: 'Approved', ...o } as LeaveRequest);

describe('attendanceHeatmap', () => {
  it('is empty-safe', () => {
    const r = attendanceHeatmap([], TODAY);
    expect(r.hasData).toBe(false);
    expect(r.weeks).toHaveLength(6);
    expect(r.weeks.every(w => w.days.length === 5)).toBe(true);
  });
  it('uses Sun-Thu, null for days without records, and the Dubai date', () => {
    const r = attendanceHeatmap([att('E1', '2026-12-10', 'Present'), att('E2', '2026-12-10', 'Absent'), att('E2', '2026-12-10', 'Absent')], TODAY);
    const last = r.weeks[5];
    expect(last.days.map(d => d.date)).toEqual(['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']);
    expect(last.label).toBe('W50');
    expect(last.days[0].pct).toBeNull();
    expect(last.days[4].pct).toBe(50); // duplicate E2 collapsed
    expect(r.hasData).toBe(true);
  });
  it('a record dated today (Friday) is outside Sun-Thu; days after today are null', () => {
    const r = attendanceHeatmap([att('E1', '2026-12-11', 'Present')], TODAY);
    expect(r.hasData).toBe(false);
    const r2 = attendanceHeatmap([att('E1', '2026-12-09', 'Late'), att('E1', '2026-12-10', 'Half Day')], '2026-12-09');
    expect(r2.weeks[5].days[3].pct).toBe(100);
    expect(r2.weeks[5].days[4].pct).toBeNull();
  });
});

describe('headcountByMonth', () => {
  it('empty', () => {
    const r = headcountByMonth([], TODAY);
    expect(r).toHaveLength(12);
    expect(r.every(m => m.count === 0)).toBe(true);
  });
  it('counts active employees joined by month end, oldest first', () => {
    const r = headcountByMonth([emp({ join: '2026-11-30' }), emp({ id: 'E2', join: '2026-12-05' }), emp({ id: 'E3', join: '2026-01-01', status: 'Terminated' }), emp({ id: 'E4', join: '' })], TODAY);
    expect(r[0].month).toBe('2026-01');
    expect(r[11].month).toBe('2026-12');
    expect(r[10]).toEqual({ month: '2026-11', count: 1 });
    expect(r[11].count).toBe(2);
    expect(r[0].count).toBe(0);
  });
});

describe('workforceByDepartment', () => {
  it('empty', () => expect(workforceByDepartment([])).toEqual([]));
  it('active only, sorted, remainder as Other', () => {
    const es = ['A', 'A', 'A', 'B', 'B', 'C', 'D'].map((dept, i) => emp({ id: 'x' + i, dept }));
    es.push(emp({ id: 'gone', dept: 'A', status: 'Terminated' }));
    expect(workforceByDepartment(es, 2)).toEqual([{ label: 'A', count: 3 }, { label: 'B', count: 2 }, { label: 'Other', count: 2 }]);
    expect(workforceByDepartment(es)).toHaveLength(4);
  });
});

describe('leaveTakenByType', () => {
  it('empty', () => expect(leaveTakenByType([], TODAY)).toEqual([]));
  it('approved, this year, summed, sorted; unapproved excluded', () => {
    const r = leaveTakenByType([
      leave({ days: 2 }), leave({ id: 'b', days: 3 }),
      leave({ id: 'c', type: 'Sick Leave', days: 4 }),
      leave({ id: 'd', status: 'Pending', days: 9 }),
      leave({ id: 'e', from: '2025-12-30', to: '2026-01-02', days: 8 }),
    ], TODAY);
    expect(r).toEqual([{ type: 'Annual Leave', days: 5 }, { type: 'Sick Leave', days: 4 }]);
  });
});

describe('onLeaveToday', () => {
  it('empty', () => expect(onLeaveToday([], TODAY)).toEqual([]));
  it('approved and covering today; day before is not', () => {
    const r = onLeaveToday([leave({}), leave({ id: 'x', from: '2026-12-01', to: '2026-12-10' }), leave({ id: 'y', status: 'Pending' })], TODAY);
    expect(r.map(l => l.id)).toEqual(['L1']);
  });
});

describe('upcomingDeadlines', () => {
  it('empty', () => expect(upcomingDeadlines({ employees: [], leaves: [], documents: [] }, TODAY)).toEqual([]));
  it('collects probation, leave and visa within 14 days, sorted, excludes 15 days away', () => {
    const r = upcomingDeadlines({
      employees: [emp({ probationEnd: '2026-12-20' }), emp({ id: 'E2', name: 'Far Away', probationEnd: '2026-12-26' }), emp({ id: 'E3', name: 'Gone', status: 'Terminated', probationEnd: '2026-12-12' })],
      leaves: [leave({ id: 'f', from: '2026-12-13', to: '2026-12-15' }), leave({ id: 'p', from: '2026-12-14', status: 'Pending' }), leave({ id: 'past', from: '2026-12-10' })],
      documents: [{ type: 'Residence Visa', expiryDate: '2026-12-25', empId: 'E1' }, { type: 'Passport', expiryDate: '2026-12-12' }, { type: 'Visa', expiryDate: '2026-12-26', empName: 'X' }],
    }, TODAY);
    expect(r.map(d => [d.date, d.kind, d.daysLeft])).toEqual([['2026-12-13', 'leave', 2], ['2026-12-20', 'probation', 9], ['2026-12-25', 'visa', 14]]);
    expect(r[2].who).toBe('Ali Hassan');
  });
});

describe('teamOnDuty', () => {
  it('empty', () => expect(teamOnDuty([], [], [], TODAY)).toEqual([]));
  it('groups people, omits empty groups, ignores yesterday, 3-word name gives 2 initials', () => {
    const es = [emp({ id: 'E1', name: 'Mohammed Ali Hassan' }), emp({ id: 'E2', name: 'Sara' }), emp({ id: 'E3', name: 'Omar Khan' }), emp({ id: 'E4', name: 'Lina Z' })];
    const r = teamOnDuty(
      [att('E1', TODAY, 'Present'), att('E2', TODAY, 'Late'), att('E3', '2026-12-10', 'Present'), att('E4', TODAY, 'Absent')],
      [leave({ empId: 'E3', empName: 'Omar Khan' })], es, TODAY);
    expect(r.map(g => g.key)).toEqual(['present', 'late', 'onLeave', 'absent']);
    expect(r[0].label).toBe('In office');
    expect(r[0].people).toEqual([{ id: 'E1', name: 'Mohammed Ali Hassan', initials: 'MA' }]);
    expect(r[1].people[0].initials).toBe('S');
    expect(r[2].people[0].id).toBe('E3');
  });
  it('half day group', () => {
    const r = teamOnDuty([att('E1', TODAY, 'Half Day')], [], [emp({})], TODAY);
    expect(r).toEqual([{ key: 'halfDay', label: 'Half day', people: [{ id: 'E1', name: 'Ali Hassan', initials: 'AH' }] }]);
  });
});
