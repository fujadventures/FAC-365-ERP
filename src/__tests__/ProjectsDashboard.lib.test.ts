import { describe, expect, it } from 'vitest';
import {
  averageElapsed, isoWeek, nextMilestones, portfolioBudget, projectHealth, projectTimeline, taskDeadlines, tasksByDueWeek, timelineWindow,
} from '@/lib/projects-dashboard';

const TODAY = '2026-12-12';
const p = (over: Record<string, unknown>) => ({ id: 'P1', name: 'Trail', status: 'In Progress', startDate: '2026-10-01', endDate: '2027-03-31', completion: 50, ...over });

describe('projects dashboard figures', () => {
  it('builds a six-month window from two months back', () => {
    const w = timelineWindow(TODAY);
    expect(w.months).toEqual(['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar']);
    expect(w.from).toBe('2026-10-01');
    expect(w.to).toBe('2027-03-31');
    expect(w.todayPct).toBeGreaterThan(35);
    expect(w.todayPct).toBeLessThan(40);
  });

  it('reads project health from status, dates and progress', () => {
    expect(projectHealth(p({ status: 'Delayed' }), TODAY)).toEqual({ tone: 'cr', label: 'Delayed' });
    expect(projectHealth(p({ status: 'Planning' }), TODAY).label).toBe('Planning');
    expect(projectHealth(p({ endDate: '2026-12-01', startDate: '2026-06-01' }), TODAY).label).toBe('Overdue');
    expect(projectHealth(p({ completion: 5 }), TODAY).label).toBe('At risk');
    expect(projectHealth(p({ completion: 40 }), TODAY).label).toBe('On track');
  });

  it('puts troubled projects first and leaves out closed ones', () => {
    const rows = projectTimeline([p({ id: 'a', name: 'A' }), p({ id: 'b', name: 'B', status: 'Delayed' }), p({ id: 'c', name: 'C', status: 'Completed' })], TODAY);
    expect(rows.map(r => r.id)).toEqual(['b', 'a']);
    expect(rows[1].left).toBe(0);
    expect(Math.round(rows[1].width)).toBe(100);
  });

  it('counts tasks by the week they fall due', () => {
    expect(isoWeek('2026-12-12')).toBe(50);
    const weeks = tasksByDueWeek([
      { id: '1', projectId: 'P1', status: 'Completed', dueDate: '2026-12-08' },
      { id: '2', projectId: 'P1', status: 'In Progress', dueDate: '2026-12-09' },
      { id: '3', projectId: 'P1', status: 'In Progress', dueDate: '2026-12-13' },
    ], TODAY, 2);
    expect(weeks.map(w => w.label)).toEqual(['W49', 'W50']);
    expect(weeks[1]).toMatchObject({ due: 3, done: 1, overdue: 1 });
  });

  it('lists milestones and deadlines soonest first', () => {
    const projects = [p({})];
    const ms = nextMilestones([
      { id: 'm2', projectId: 'P1', name: 'Later', dueDate: '2026-12-30', status: 'Pending' },
      { id: 'm1', projectId: 'P1', name: 'Late', dueDate: '2026-12-01', status: 'In Progress' },
      { id: 'm3', projectId: 'P1', name: 'Done', dueDate: '2026-12-14', status: 'Completed' },
      { id: 'm4', projectId: 'P1', name: 'Far', dueDate: '2027-02-01', status: 'Pending' },
    ], projects, TODAY);
    expect(ms.map(m => m.id)).toEqual(['m1', 'm2']);
    const dl = taskDeadlines([
      { id: 't1', projectId: 'P1', task: 'B', status: 'Assigned', dueDate: '2026-12-20' },
      { id: 't2', projectId: 'P1', task: 'A', status: 'Assigned', dueDate: '2026-12-12' },
      { id: 't3', projectId: 'P1', task: 'Old', status: 'Assigned', dueDate: '2026-12-01' },
    ], projects, TODAY);
    expect(dl.map(d => [d.title, d.daysLeft, d.project])).toEqual([['A', 0, 'Trail'], ['B', 8, 'Trail']]);
  });

  it('sums the portfolio budget and leaves it empty when none is set', () => {
    expect(portfolioBudget([p({ budget: 0 })])).toBeNull();
    expect(portfolioBudget([p({ budget: 1000, approvedBudget: 2000, spent: 500 }), p({ id: 'P2', name: 'Car park', budget: 1000, spent: 700 })]))
      .toEqual({ approved: 3000, spent: 1200, pct: 40, largest: 'Car park' });
  });

  it('averages time elapsed over open projects with dates', () => {
    expect(averageElapsed([p({ startDate: '', endDate: '' })], TODAY)).toBeNull();
    expect(averageElapsed([p({ startDate: '2026-12-02', endDate: '2026-12-22' })], TODAY)).toBe(50);
  });
});
