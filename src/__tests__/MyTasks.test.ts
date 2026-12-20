import { describe, it, expect } from 'vitest';
import {
  actorOf, canAssignTo, canDecideExtension, canDeleteTask, canEditTask, canRequestExtension,
  canSeeNote, canSeeTask, displayStatus, emptyExtension, missingDailyReportReminder, nextDueDate,
  taskCounters, taskReminders, todayInDubai, validateTaskInput,
  type TaskActor,
} from '@/lib/my-tasks';
import type { MyTask, StickyNote } from '@/types/my-tasks';

const employee: TaskActor = { username: 'ali', name: 'Ali', role: 'Employee', dept: 'HR' };
const manager: TaskActor = { username: 'mgr', name: 'Manager', role: 'Manager', dept: 'HR' };
const otherManager: TaskActor = { username: 'mgr2', name: 'Other', role: 'Manager', dept: 'Finance' };
const admin: TaskActor = { username: 'root', name: 'Root', role: 'Super Admin', dept: 'Management' };

function task(over: Partial<MyTask> = {}): MyTask {
  return {
    id: 'T-1', title: 'Write the report', description: '', status: 'In Progress', priority: 'Medium',
    assignedTo: 'ali', assignedToName: 'Ali', assignedBy: 'mgr', assignedByName: 'Manager',
    dept: 'HR', startDate: '2026-12-01', dueDate: '2026-12-20', progress: 20, parentId: '',
    subtasks: [], comments: [], attachments: [], extension: emptyExtension(), recurrence: 'None',
    createdBy: 'mgr', createdByName: 'Manager', createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z', completedAt: '', auditTrail: [],
    ...over,
  };
}

const note = (over: Partial<StickyNote> = {}): StickyNote => ({
  id: 'N-1', owner: 'ali', ownerName: 'Ali', text: 'Call the supplier', colour: 'Sand', pinned: false,
  sharedWith: [], createdAt: '', updatedAt: '', ...over,
});

describe('task status rules', () => {
  it('shows an open task past its due date as Overdue', () => {
    expect(displayStatus(task({ dueDate: '2026-12-10' }), '2026-12-14')).toBe('Overdue');
  });

  it('keeps a completed task completed even when the date passed', () => {
    expect(displayStatus(task({ status: 'Completed', dueDate: '2026-12-10' }), '2026-12-14')).toBe('Completed');
  });

  it('does not call a task overdue on the due day', () => {
    expect(displayStatus(task({ dueDate: '2026-12-14' }), '2026-12-14')).toBe('In Progress');
  });

  it('counts the KPI figures from real rows', () => {
    const rows = [
      task({ id: 'a', status: 'Completed' }),
      task({ id: 'b', status: 'In Progress' }),
      task({ id: 'c', status: 'Not Started', dueDate: '2026-12-10' }),
      task({ id: 'd', status: 'Not Started', dueDate: '2026-12-14' }),
      task({ id: 'e', status: 'Cancelled' }),
    ];
    const c = taskCounters(rows, '2026-12-14');
    expect(c.total).toBe(4);
    expect(c.completed).toBe(1);
    expect(c.inProgress).toBe(1);
    expect(c.dueToday).toBe(1);
    expect(c.overdue).toBe(1);
  });
});

describe('task permissions', () => {
  it('an employee sees their own task', () => {
    expect(canSeeTask(task(), employee)).toBe(true);
  });

  it('an employee does not see another department task', () => {
    expect(canSeeTask(task({ assignedTo: 'x', assignedBy: 'y', createdBy: 'y', dept: 'Finance' }), employee)).toBe(false);
  });

  it('a manager sees their department and nothing else', () => {
    const financeTask = task({ assignedTo: 'bo', assignedBy: 'fin', createdBy: 'fin', dept: 'Finance' });
    expect(canSeeTask(task(), manager)).toBe(true);
    expect(canSeeTask(financeTask, manager)).toBe(false);
    expect(canSeeTask(financeTask, otherManager)).toBe(true);
  });

  it('an administrator sees every task', () => {
    expect(canSeeTask(task({ dept: 'Finance' }), admin)).toBe(true);
  });

  it('only the giver or an administrator deletes a task', () => {
    expect(canDeleteTask(task(), employee)).toBe(false);
    expect(canDeleteTask(task(), manager)).toBe(true);
    expect(canDeleteTask(task(), admin)).toBe(true);
  });

  it('gives tasks inside the team only', () => {
    expect(canAssignTo(employee, 'ali', 'HR')).toBe(true);
    expect(canAssignTo(employee, 'bob', 'HR')).toBe(false);
    expect(canAssignTo(manager, 'bob', 'HR')).toBe(true);
    expect(canAssignTo(manager, 'bob', 'Finance')).toBe(false);
    expect(canAssignTo(admin, 'bob', 'Finance')).toBe(true);
  });

  it('allows an extension request by the assignee only', () => {
    expect(canRequestExtension(task(), employee)).toBe(true);
    expect(canRequestExtension(task(), manager)).toBe(false);
  });

  it('lets the department manager decide an extension, not the assignee', () => {
    expect(canDecideExtension(task(), manager)).toBe(true);
    expect(canDecideExtension(task(), otherManager)).toBe(false);
    expect(canDecideExtension(task({ assignedTo: 'mgr' }), manager)).toBe(false);
    expect(canDecideExtension(task(), admin)).toBe(true);
  });

  it('edits a team task as a manager but not another team', () => {
    expect(canEditTask(task(), manager)).toBe(true);
    expect(canEditTask(task({ assignedTo: 'bo', assignedBy: 'fin', createdBy: 'fin', dept: 'Finance' }), manager)).toBe(false);
  });
});

describe('sticky note privacy', () => {
  it('keeps a note private to the owner', () => {
    expect(canSeeNote(note(), employee)).toBe(true);
    expect(canSeeNote(note(), manager)).toBe(false);
  });

  it('shows a shared note to the person it was shared with', () => {
    expect(canSeeNote(note({ sharedWith: ['mgr'] }), manager)).toBe(true);
  });

  it('lets an administrator see a note for support only', () => {
    expect(canSeeNote(note(), admin)).toBe(true);
  });
});

describe('task input checks', () => {
  it('needs a name', () => {
    expect(validateTaskInput({ title: '  ' })).toContain('Task name is required');
  });

  it('rejects a due date before the start date', () => {
    expect(validateTaskInput({ title: 'A', startDate: '2026-12-10', dueDate: '2026-12-01' }))
      .toContain('The due date is before the start date');
  });

  it('rejects progress outside 0 to 100', () => {
    expect(validateTaskInput({ title: 'A', progress: 140 }).length).toBe(1);
  });

  it('accepts a good task', () => {
    expect(validateTaskInput({ title: 'A', startDate: '2026-12-01', dueDate: '2026-12-10', progress: 50 })).toEqual([]);
  });
});

describe('repeat rule', () => {
  it('moves a daily task by one day', () => {
    expect(nextDueDate('2026-12-14', 'Daily')).toBe('2026-12-15');
  });

  it('moves a weekly task by seven days', () => {
    expect(nextDueDate('2026-12-14', 'Weekly')).toBe('2026-12-21');
  });

  it('moves a monthly task by one month', () => {
    expect(nextDueDate('2026-12-14', 'Monthly')).toBe('2027-01-14');
  });

  it('returns nothing when the task does not repeat', () => {
    expect(nextDueDate('2026-12-14', 'None')).toBe('');
  });
});

describe('reminders', () => {
  it('makes one overdue reminder and one due-soon reminder', () => {
    const rows = [
      task({ id: 'a', dueDate: '2026-12-10' }),
      task({ id: 'b', dueDate: '2026-12-15' }),
      task({ id: 'c', dueDate: '2026-12-30' }),
      task({ id: 'd', status: 'Completed', dueDate: '2026-12-10' }),
    ];
    const out = taskReminders(rows, 'ali', '2026-12-14');
    expect(out.map(r => r.kind)).toEqual(['task-overdue', 'task-due']);
    expect(new Set(out.map(r => r.key)).size).toBe(2);
  });

  it('gives the same key on the same day, so a reminder cannot repeat', () => {
    const rows = [task({ id: 'a', dueDate: '2026-12-10' })];
    const first = taskReminders(rows, 'ali', '2026-12-14')[0].key;
    const second = taskReminders(rows, 'ali', '2026-12-14')[0].key;
    expect(first).toBe(second);
  });

  it('does not remind another person about my tasks', () => {
    expect(taskReminders([task({ dueDate: '2026-12-10' })], 'mgr', '2026-12-14')).toEqual([]);
  });

  it('asks for the daily report only when it is missing', () => {
    expect(missingDailyReportReminder(false, 'ali', '2026-12-14')?.kind).toBe('report-missing');
    expect(missingDailyReportReminder(true, 'ali', '2026-12-14')).toBeNull();
  });

  it('uses the Dubai date, not the server date', () => {
    expect(todayInDubai(new Date('2026-12-13T21:00:00Z'))).toBe('2026-12-14');
  });
});

describe('actor helper', () => {
  it('keeps only the fields the rules need', () => {
    expect(actorOf({ username: 'ali', name: 'Ali', role: 'Employee', dept: 'HR' } as never))
      .toEqual({ username: 'ali', name: 'Ali', role: 'Employee', dept: 'HR' });
  });
});
