import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { queryAll, queryById } from '@/lib/db';
import {
  canRun, clean, dateField, isActor, isManager, logActivity, nextRecordRef, nextTableRef, openProject, projectCommand,
  projectRead, putRow, refuse, saveWorkspaceRecord, visibleProjects, workspaceRecords, type Row,
} from '@/lib/project-records';

/*
 * Weekly timesheets and bookings (06-Projects--resources.html).
 * One entry = one person, one task, one week starting Monday. Approved hours are
 * added to the task once. A booking reserves hours a week on a project; it lives
 * in project_workspace_records (kind 'booking').
 */

const WEEK_LIMIT = 80;
const EDITABLE = ['Draft', 'Rejected'];
const BOOKING = 'booking';
const labelOf = (task: Row | null) => String(task?.task || task?.title || task?.name || 'task');

function hoursField(value: unknown) {
  const hours = Number(value);
  if (!Number.isFinite(hours) || hours <= 0 || hours > WEEK_LIMIT) refuse(`Enter hours above 0 and up to ${WEEK_LIMIT} for the week.`);
  return Math.round(hours * 100) / 100;
}

export async function GET(req: NextRequest) {
  return projectRead(req, (db, reader) => {
    const visible = visibleProjects(db);
    const pmOf = new Map(queryAll(db, 'projects').map(row => [String(row.id), row.pm]));
    const mayRead = (row: Row) => isManager(reader.user) || isActor(reader, row.person) || isActor(reader, pmOf.get(String(row.projectId)));
    return {
      timesheets: queryAll(db, 'project_timesheets')
        .filter(row => !row.isDeleted && visible.has(String(row.projectId)) && mayRead(row))
        .sort((a, b) => String(b.weekStart || '').localeCompare(String(a.weekStart || ''))),
      bookings: workspaceRecords(db, BOOKING).filter(record => visible.has(record.projectId))
        .map(record => ({ ...record.data, id: record.recordId, projectId: record.projectId })),
    };
  });
}

export async function POST(req: NextRequest) {
  return projectCommand(req, 'projects-timesheets', cmd => {
    const { db, body, action, username, now } = cmd;
    const id = clean(body.id, 140);

    if (action === 'book' || action === 'rebook' || action === 'unbook') {
      const stamps = ['project_workspace_records', 'project_activity'];
      const prior = action === 'book' ? null : workspaceRecords(db, BOOKING).find(record => record.recordId === id) || refuse('Booking not found.', 404);
      const project = openProject(db, prior?.projectId ?? body.projectId);
      if (!canRun(cmd, project)) refuse('Only the project manager can book people.', 403);
      if (prior?.key && action === 'unbook') {
        db.run('DELETE FROM project_workspace_records WHERE id = ?', [prior.key]);
        logActivity(cmd, project.id, 'Booking removed', String(prior.data.person));
        return { target: id, details: String(prior.data.person), stamps };
      }
      const person = clean(body.person, 180) || String(prior?.data.person || '') || refuse('Choose a person.');
      const from = dateField(body.from, 'start date', true);
      const to = dateField(body.to, 'end date', true);
      if (to < from) refuse('The end date must be after the start date.');
      const hours = hoursField(body.hours);
      const recordId = prior?.recordId || nextRecordRef(db, BOOKING, 'BKG-');
      saveWorkspaceRecord(db, BOOKING, { ...prior, recordId, projectId: String(project.id),
        data: { person, from, to, hours, role: clean(body.role, 100) || String(prior?.data.role || ''), bookedBy: username, bookedAt: now } });
      logActivity(cmd, project.id, prior ? 'Booking changed' : 'Person booked', `${person} · ${hours} h a week`);
      return { target: recordId, details: `${person} · ${hours} h a week · ${from} to ${to}`, stamps, body: { id: recordId } };
    }

    const stamps = ['project_timesheets', 'project_activity'];
    const taskOf = (taskId: unknown, projectId: unknown): Row => {
      const task = queryById(db, 'project_tasks', clean(taskId, 140));
      if (!task || task.isDeleted) return refuse('Select an existing task.');
      return task.projectId === projectId ? task : refuse('Choose a task of this project.');
    };
    const checkWeek = (weekStart: string, hours: number, except = '') => {
      const others = queryAll(db, 'project_timesheets')
        .filter(row => !row.isDeleted && row.id !== except && row.status !== 'Rejected' && isActor(cmd, row.person) && row.weekStart === weekStart)
        .reduce((sum, row) => sum + (Number(row.hours) || 0), 0);
      if (others + hours > WEEK_LIMIT) refuse(`This week already has ${others} hours. The limit is ${WEEK_LIMIT} hours a week.`);
    };

    if (action === 'create') {
      const project = openProject(db, body.projectId);
      const task = taskOf(body.taskId, project.id);
      const hours = hoursField(body.hours);
      const weekStart = dateField(body.weekStart, 'week', true);
      if (new Date(weekStart + 'T00:00:00Z').getUTCDay() !== 1) refuse('The week must start on a Monday.');
      checkWeek(weekStart, hours);
      const newId = 'TS-' + randomUUID();
      const submitted = body.submit === true;
      putRow(db, 'project_timesheets', {
        id: newId, ref: nextTableRef(db, 'project_timesheets', 'PRJ-TS-'), projectId: project.id, taskId: task.id,
        person: username, weekStart, hours, description: clean(body.description, 500), status: submitted ? 'Submitted' : 'Draft',
      });
      logActivity(cmd, project.id, submitted ? 'Timesheet submitted' : 'Timesheet logged', `${hours}h on ${labelOf(task)}`);
      return { target: newId, details: `${hours}h on ${labelOf(task)}`, stamps, body: { id: newId } };
    }

    const row = queryById(db, 'project_timesheets', id);
    if (!row || row.isDeleted) return refuse('Timesheet entry not found.', 404);
    const status = String(row.status || 'Draft');
    const project = openProject(db, row.projectId);
    const own = isActor(cmd, row.person);
    const set = (patch: Row) => putRow(db, 'project_timesheets', { id, ...patch });
    const done = (details: string, extra: string[] = []) => ({ target: id, details, stamps: [...stamps, ...extra] });

    if (action === 'update') {
      if (!own) refuse('Only the person who logged the entry can edit it.', 403);
      if (!EDITABLE.includes(status)) refuse('Only a draft or returned entry can be edited.', 409);
      const hours = body.hours === undefined ? Number(row.hours) : hoursField(body.hours);
      checkWeek(String(row.weekStart), hours, id);
      set({ hours, status: 'Draft',
        ...(body.description !== undefined ? { description: clean(body.description, 500) } : {}),
        ...(body.taskId !== undefined ? { taskId: taskOf(body.taskId, row.projectId).id } : {}) });
      logActivity(cmd, project.id, 'Timesheet corrected', `${hours}h`);
      return done(`${hours}h`);
    }
    if (action === 'submit') {
      if (!own) refuse('Only the person who logged the entry can submit it.', 403);
      if (!EDITABLE.includes(status)) refuse('Only a draft or returned entry can be submitted.', 409);
      checkWeek(String(row.weekStart), Number(row.hours) || 0, id);
      set({ status: 'Submitted', reason: '' });
      logActivity(cmd, project.id, 'Timesheet submitted', `${Number(row.hours)}h`);
      return done(`${Number(row.hours)}h submitted`);
    }
    if (action === 'approve' || action === 'reject') {
      if (!canRun(cmd, project)) refuse('Only the project manager can decide a timesheet.', 403);
      if (own) refuse('You cannot decide your own timesheet.', 403);
      if (status !== 'Submitted') refuse('Only a submitted entry can be decided.', 409);
      const hours = Number(row.hours) || 0;
      if (action === 'reject') {
        const reason = clean(body.reason, 500) || refuse('Enter the reason for returning this timesheet.');
        set({ status: 'Rejected', approvedBy: username, approvedAt: now, reason });
        logActivity(cmd, project.id, 'Timesheet returned', reason);
        return done(reason);
      }
      if (hours <= 0) refuse('This entry has no hours to approve.');
      set({ status: 'Approved', approvedBy: username, approvedAt: now });
      const task = queryById(db, 'project_tasks', String(row.taskId || ''));
      if (task && !task.isDeleted) {
        putRow(db, 'project_tasks', { id: task.id, actualHrs: Math.round((Number(task.actualHrs || 0) + hours) * 100) / 100 });
      }
      logActivity(cmd, project.id, 'Timesheet approved', `${hours}h → ${labelOf(task)}`);
      return done(`${hours}h approved`, ['project_tasks']);
    }
    return refuse('Unknown action.');
  });
}
