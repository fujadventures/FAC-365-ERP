import { describe, expect, it } from 'vitest';
import { deptJobs, inUnit, unitWork, type JobSource } from '@/lib/dept-dash/work';

const TODAY = '2026-12-27'; // a Sunday; the week started on Monday 21 December
const PEOPLE = [
  { username: 'noor', name: 'Noor Test', dept: 'IT', role: 'Employee' }, { username: 'omar', name: 'Omar Test', dept: 'IT', role: 'Employee' },
  { username: 'head', name: 'Head Test', dept: 'IT', role: 'Manager' }, { username: 'mona', name: 'Mona Test', dept: 'Services', role: 'Employee' }, { username: 'asma', name: 'Asma Test', dept: 'Assets', role: 'Employee' },
];
const noor = PEOPLE[0], head = PEOPLE[2];
const source = (tables: Record<string, Record<string, unknown>[]> = {}, more: Partial<JobSource> = {}): JobSource => ({ today: TODAY, now: `${TODAY}T08:00:00Z`, me: noor, people: PEOPLE, rows: table => tables[table] || [], records: () => [], requests: [], tasks: [], updates: [], government: [], feedback: [], ...more });
const tickets = [
  { id: 'T1', title: 'Wi-Fi down', status: 'In Progress', priority: 'High', assignee: 'Noor Test', resolutionDue: '2026-12-25 10:00', createdDate: '2026-12-24' },
  { id: 'T2', title: 'Printer', status: 'Assigned', assignee: 'noor', resolutionDue: '2026-12-27 14:00', createdDate: '2026-12-26' },
  { id: 'T3', title: 'New screen', status: 'Assigned', assignee: 'Omar Test', resolutionDue: '2026-12-26 08:00', createdDate: '2026-12-22' },
  { id: 'T4', title: 'Laptop for a joiner', status: 'New', assignee: '', category: 'Hardware', resolutionDue: '2026-12-26 08:00', createdDate: '2026-12-26' },
  { id: 'T5', title: 'Mail', status: 'Pending User', assignee: 'Noor Test', resolutionDue: '2026-12-20 08:00', createdDate: '2026-12-19' },
  { id: 'T6', title: 'Old', status: 'Closed', assignee: 'Noor Test', resolvedDate: '2026-12-22' }, { id: 'T7', title: 'Older', status: 'Resolved', assignee: 'noor', resolvedDate: '2026-12-18' },
  { id: 'T8', title: 'Not wanted', status: 'Cancelled', assignee: 'Noor Test', resolvedDate: '2026-12-22' },
];
const work = (dept: string, from: JobSource, manages = false) => unitWork(dept, deptJobs(dept, from), from, manages);
const keys = (list: { key: string }[]) => list.map(job => job.key);

describe('one officer', () => {
  it('sees the late job first, then the one for today', () => {
    const { mine } = work('it', source({ tickets }));
    expect(keys(mine.jobs)).toEqual(['ticket:T1', 'ticket:T2']);
    expect(mine).toMatchObject({ late: 1, today: 1 });
    expect(mine.jobs[0]).toMatchObject({ days: -2, late: true, state: 'doing', go: '/it/tickets?open=T1' });
  });
  it('keeps a job that waits for somebody else apart, and never calls it late', () => {
    const { mine } = work('it', source({ tickets }));
    expect(mine.waiting).toHaveLength(1);
    expect(mine.waiting[0]).toMatchObject({ key: 'ticket:T5', late: false, withWho: { en: 'With the user' } });
  });
  it('counts what was finished this week and the week before, without cancelled work', () => {
    expect(work('it', source({ tickets })).mine).toMatchObject({ doneWeek: 1, doneLast: 1 });
  });
  it('can take a job that has no owner, through the module that owns it', () => {
    const { free } = work('it', source({ tickets }));
    expect(keys(free)).toEqual(['ticket:T4']);
    expect(free[0].act).toEqual({ kind: 'take', url: '/api/it', method: 'PATCH', body: { kind: 'ticket', id: 'T4', expected: 'New', action: 'Update ticket', fields: { assignee: 'Noor Test', status: 'Assigned' } } });
  });
  it('gets nothing about the work of the others', () => {
    const got = work('it', source({ tickets }));
    expect(got.unit).toBeUndefined();
    expect(JSON.stringify(got)).not.toMatch(/Omar|New screen/);
  });
});

describe('the manager', () => {
  const { unit } = work('it', source({ tickets }, { me: head }), true);
  it('sees everything late in the unit, the oldest first, and who has it', () => {
    expect(unit!.jobs.filter(job => job.late).map(job => [job.key, job.owner])).toEqual([['ticket:T1', 'Noor Test'], ['ticket:T3', 'Omar Test'], ['ticket:T4', '']]);
    expect(unit).toMatchObject({ late: 3, unassigned: 1 });
  });
  it('sees the open work of each person, also of somebody without any', () => {
    expect(unit!.people).toEqual([{ name: 'Noor Test', open: 3, late: 1 }, { name: 'Omar Test', open: 1, late: 1 }, { name: 'Head Test', open: 0, late: 0 }]);
  });
});

describe('the work of each department', () => {
  const mineOf = (dept: string, tables: Record<string, Record<string, unknown>[]>, more: Partial<JobSource> = {}) => work(dept, source(tables, more)).mine.jobs.map(job => [job.key, job.due, job.go]);
  it('reads the person from the register of the department', () => {
    expect(mineOf('assets', { work_orders: [{ id: 'W1', title: 'Fix pump', status: 'Assigned', assignedTo: 'Noor Test', dueDate: '2026-12-30' }], asset_inspections: [{ id: 'I1', assetName: 'Rope', status: 'Scheduled', inspector: 'Noor Test', date: '2026-12-29' }] }))
      .toEqual([['inspection:I1', '2026-12-29', '/assets/inspections?open=I1'], ['work:W1', '2026-12-30', '/assets/work-orders?open=W1']]);
    expect(mineOf('projects', { projects: [{ id: 'P1', name: 'Trail' }], project_tasks: [{ id: 'K1', projectId: 'P1', title: 'Signs', status: 'In Progress', assigneeUsername: 'noor', dueDate: '2026-12-28' }, { id: 'K2', projectId: 'gone', title: 'Lost', assigneeUsername: 'noor' }] })).toEqual([['task:K1', '2026-12-28', '/projects/tasks?open=K1']]);
    expect(mineOf('events', { events: [{ id: 'E1', title: 'Run' }], event_tasks: [{ id: 'S1', eventId: 'E1', title: 'Water', status: 'Not Started', assignee: 'Noor Test', dueDate: '2026-12-28' }] })).toEqual([['task:S1', '2026-12-28', '/events/workspace']]);
    expect(mineOf('destination', { inspections: [{ id: 'N1', destName: 'Wadi', inspectionType: 'Weekly', status: 'Scheduled', inspector: 'Noor Test', inspectionDate: '2026-12-28' }] })).toEqual([['inspection:N1', '2026-12-28', '/destination/inspections?open=N1']]);
    expect(mineOf('marketing', { marketing_requests: [{ id: 'M1', title: 'Poster', status: 'In Progress', assignedTo: 'Noor Test', requiredDate: '2026-12-28' }] })).toEqual([['request:M1', '2026-12-28', '/marketing/requests?open=M1']]);
    expect(mineOf('administration', { admin_action_items: [{ id: 'A1', meetingId: 'MT', description: 'Send plan', status: 'Open', assignee: 'Noor Test', dueDate: '2026-12-28' }] })).toEqual([['action:A1', '2026-12-28', '/administration/meetings?open=MT']]);
    expect(mineOf('services', {}, { government: [{ id: 'G1', subject: 'Reply', assignedTo: 'Noor Test', status: 'In progress', due: '2026-12-28' }] })).toEqual([['government:G1', '2026-12-28', '/services/government?open=G1']]);
    expect(mineOf('exploration', { exploration_missions: [{ id: 'X1', title: 'Cave', status: 'Approved', teamLead: 'Noor Test', startDate: '2026-12-28' }] })).toEqual([['mission:X1', '2026-12-28', '/exploration/missions?open=X1']]);
    expect(mineOf('training', { training_batches: [{ id: 'B1', courseName: 'Rope', status: 'Open', trainerName: 'Noor Test', startDate: '2026-12-28', endDate: '2026-12-29' }] })).toEqual([['session:B1', '2026-12-29', '/training/batches?open=B1']]);
  });
  it('counts a request to the department in every department', () => {
    const requests = [{ id: 'RQ-1', title: 'Badge', targetDept: 'hr', status: 'Assigned', assignedTo: 'noor', dueDate: '2026-12-28', serviceId: 's' }, { id: 'RQ-2', title: 'Letter', targetDept: 'Human Resources', status: 'Approved', serviceId: 's' }, { id: 'RQ-3', title: 'Waiting', targetDept: 'hr', status: 'Submitted', serviceId: 's' }];
    const got = work('hr', source({}, { requests }));
    expect(keys(got.mine.jobs)).toEqual(['request:RQ-1']);
    expect(got.free.map(job => [job.key, job.act?.body])).toEqual([['request:RQ-2', { action: 'assign', id: 'RQ-2', person: 'noor' }]]);
  });
  it('shows HR papers without a named person as open work that nobody can take by a button', () => {
    const { free } = work('hr', source({ hr_service_requests: [{ id: 'H1', type: 'NOC', empName: 'Mona Test', status: 'Pending', submittedDate: '2026-12-26' }] }));
    expect(free).toHaveLength(1);
    expect(free[0].act).toBeUndefined();
  });
  it('gives a manager the tasks they gave, never a private to-do', () => {
    const task = { status: 'In Progress', dueDate: '2026-12-28', priority: 'High', assignedTo: 'noor', completedAt: '' };
    const got = work('it', source({}, { me: head, tasks: [{ ...task, id: 'a', title: 'Given', assignedBy: 'head' }, { ...task, id: 'b', title: 'Private', assignedBy: 'noor' }, { ...task, id: 'c', title: 'Elsewhere', assignedTo: 'mona', assignedBy: 'head' }] as never }), true);
    expect(got.unit!.jobs.map(job => job.title)).toEqual(['Given']);
  });
  it('reminds the person who keeps equipment too long or owes a figure', () => {
    const late = work('assets', source({ asset_requests: [{ id: 'Q1', tripName: 'Camp', empName: 'Mona Test', status: 'Issued', returnDate: '2026-12-25' }] })).mine.waiting;
    expect(late[0]).toMatchObject({ late: true, act: { kind: 'remind', url: '/api/assets/command/requests', body: { action: 'remind', id: 'Q1' } } });
    const figures = work('strategy', source({}, { updates: [{ id: 'k:2026-11', name: 'Visitors', owner: 'Mona Test', due: '2026-12-20', status: 'Late', auto: false, kind: 'KPI reading' }, { id: 'j:2027-01', name: 'Later', owner: 'Mona Test', due: '2027-02-05', status: 'Due', auto: false, kind: 'KPI reading' }] })).mine.waiting;
    expect(figures.map(job => job.act?.body)).toEqual([{ action: 'remind', id: 'k:2026-11' }]);
  });
});

it('knows who belongs to a unit: Finance reads the Assets figures but does not do its work', () => {
  expect([inUnit('Assets', 'assets'), inUnit('Finance', 'assets'), inUnit('Rangers', 'destination'), inUnit('Designers', 'marketing'), inUnit('IT', 'services')]).toEqual([true, false, true, true, false]);
});
