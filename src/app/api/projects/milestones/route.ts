import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { queryAll, queryById } from '@/lib/db';
import {
  canRun, clean, dateField, isActor, logActivity, nextTableRef, openProject, projectCommand, projectRead,
  putRow, refuse, visibleProjects, type Row,
} from '@/lib/project-records';
import { milestonesLocked } from '@/lib/project-workflow';

/*
 * Milestone register (06-Projects--schedule.html).
 * Slip = forecast − baseline. Once execution starts the plan is frozen (an approved
 * scope or schedule change opens it again) but the forecast still moves:
 * reporting a slip is the reason the two dates exist.
 */

const LOCKED = 'Baseline is locked — raise a change request.';

export async function GET(req: NextRequest) {
  return projectRead(req, db => {
    const visible = visibleProjects(db);
    return {
      milestones: queryAll(db, 'project_milestones').filter(row => !row.isDeleted && visible.has(String(row.projectId)))
        .sort((a, b) => String(a.baselineDate || '9999').localeCompare(String(b.baselineDate || '9999'))),
    };
  });
}

export async function POST(req: NextRequest) {
  return projectCommand(req, 'projects-milestones', cmd => {
    const { db, body, action, username, now } = cmd;
    const stamps = ['project_milestones', 'project_activity'];
    const dependency = (projectId: unknown, self = '') => {
      const id = clean(body.dependsOn, 140);
      if (!id) return '';
      const other = queryById(db, 'project_milestones', id);
      if (!other || other.isDeleted || other.projectId !== projectId || id === self || (self && other.dependsOn === self)) refuse('Choose another milestone of this project.');
      return id;
    };

    if (action === 'baseline') {
      const project = openProject(db, body.projectId);
      if (!canRun(cmd, project)) refuse('Only the project manager can save a baseline.', 403);
      if (milestonesLocked(project)) refuse(LOCKED, 409);
      const rows = queryAll(db, 'project_milestones').filter(row => !row.isDeleted && row.projectId === project.id);
      if (!rows.length) refuse('Add milestones before saving a baseline.', 409);
      rows.filter(row => row.status !== 'Done' && row.forecastDate)
        .forEach(row => db.run('UPDATE project_milestones SET baselineDate = forecastDate WHERE id = ?', [String(row.id)]));
      putRow(db, 'projects', { id: project.id, baselineSetAt: now, scheduleSetAt: now });
      logActivity(cmd, project.id, 'New baseline saved', `${rows.length} milestone(s)`);
      return { target: String(project.id), details: `${rows.length} milestone(s)`, stamps: [...stamps, 'projects'] };
    }

    if (action === 'create') {
      const project = openProject(db, body.projectId);
      if (!canRun(cmd, project)) refuse('Only a project manager can add milestones.', 403);
      if (milestonesLocked(project)) refuse(LOCKED, 409);
      const name = clean(body.name, 200) || refuse('Enter the milestone name.');
      const id = 'MS-' + randomUUID();
      putRow(db, 'project_milestones', {
        id, ref: nextTableRef(db, 'project_milestones', 'PRJ-MS-'), projectId: project.id, name,
        phase: clean(body.phase, 100), baselineDate: dateField(body.baselineDate, 'baseline date', true),
        owner: clean(body.owner, 180) || username, status: 'Open', critical: Number(body.critical) === 1 ? 1 : 0,
        dependsOn: dependency(project.id), paymentLink: clean(body.paymentLink, 100),
      });
      logActivity(cmd, project.id, 'Added milestone', name);
      return { target: id, details: name, stamps, body: { id } };
    }

    const id = clean(body.id, 140);
    const row = queryById(db, 'project_milestones', id);
    if (!row || row.isDeleted) return refuse('Milestone not found.', 404);
    const project = openProject(db, row.projectId);
    const manager = canRun(cmd, project);
    const name = String(row.name);
    const done = (details: string) => ({ target: id, details, stamps });
    const set = (patch: Row) => putRow(db, 'project_milestones', { id, ...patch });
    if (!manager && !(action === 'complete' && isActor(cmd, row.owner))) refuse('Only the project manager can change this milestone.', 403);

    if (action === 'delete') {
      if (milestonesLocked(project)) refuse(LOCKED, 409);
      set({ isDeleted: 1 });
      logActivity(cmd, project.id, 'Deleted milestone', name);
      return done(name);
    }
    if (row.status === 'Done') refuse('This milestone is already done.', 409);

    if (action === 'update') {
      const baselineDate = body.baselineDate === undefined ? String(row.baselineDate || '') : dateField(body.baselineDate, 'baseline date', true);
      if (baselineDate !== String(row.baselineDate || '') && milestonesLocked(project)) refuse(LOCKED, 409);
      const next = body.name === undefined ? name : clean(body.name, 200) || refuse('Enter the milestone name.');
      set({
        name: next, baselineDate,
        ...(body.phase !== undefined ? { phase: clean(body.phase, 100) } : {}),
        ...(body.owner !== undefined ? { owner: clean(body.owner, 180) || row.owner } : {}),
        ...(body.critical !== undefined ? { critical: Number(body.critical) === 1 ? 1 : 0 } : {}),
        ...(body.dependsOn !== undefined ? { dependsOn: dependency(row.projectId, id) } : {}),
        ...(body.paymentLink !== undefined ? { paymentLink: clean(body.paymentLink, 100) } : {}),
      });
      logActivity(cmd, project.id, 'Updated milestone', next);
      return done(next);
    }
    if (action === 'forecast') {
      const forecastDate = dateField(body.forecastDate, 'forecast date', true);
      set({ forecastDate });
      logActivity(cmd, project.id, 'Forecast updated', `${name} → ${forecastDate}`);
      return done(`${name} → ${forecastDate}`);
    }
    if (action === 'complete') {
      if (project.status === 'On Hold') refuse('This project is on hold.', 409);
      const actualDate = dateField(body.actualDate, 'completion date', true);
      set({ status: 'Done', actualDate });
      logActivity(cmd, project.id, 'Milestone completed', `${name} · ${actualDate}`);
      return done(`${name} · ${actualDate}`);
    }
    return refuse('Unknown action.');
  });
}
