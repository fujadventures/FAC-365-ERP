import type { NextRequest } from 'next/server';
import {
  canRun, clean, dateField, isActor, logActivity, nextRecordRef, openProject, projectCommand, projectRead, refuse, saveFiles,
  saveWorkspaceRecord, visibleProjects, workspaceRecords, type Row,
} from '@/lib/project-records';

/*
 * Site and quality records (06-Projects--site.html): daily logs, snags,
 * questions to the designer and inspections. Anyone in Projects can raise one
 * from the site. Open → Assigned → Fixed → Closed (checked by someone else),
 * and Reopen sends it back. A daily log or passed inspection is closed at once.
 * Stored in project_workspace_records with kind 'site'.
 */

const KIND = 'site';
const TYPES = ['Daily log', 'Snag', 'Question to designer', 'Inspection', 'Safety inspection'];
const LOG_FIELDS = ['workers', 'weather', 'workDone', 'deliveries', 'visitors'];
const FINISHED = ['Fixed', 'Closed'];

export async function GET(req: NextRequest) {
  return projectRead(req, db => {
    const visible = visibleProjects(db);
    return {
      records: workspaceRecords(db, KIND).filter(record => visible.has(record.projectId))
        .sort((a, b) => b.recordId.localeCompare(a.recordId))
        .map(record => ({ ...record.data, id: record.recordId, projectId: record.projectId })),
    };
  });
}

export async function POST(req: NextRequest) {
  return projectCommand(req, 'projects-site', cmd => {
    const { db, body, action, username, now } = cmd;
    const stamps = ['project_workspace_records', 'project_activity'];
    const readFields = (prior: Row = {}) => {
      const pick = (key: string, limit = 2000) => body[key] === undefined ? String(prior[key] ?? '') : clean(body[key], limit);
      return {
        title: pick('title', 200) || refuse('Enter the record title.'),
        location: pick('location', 200), description: pick('description'),
        due: body.due === undefined ? String(prior.due ?? '') : dateField(body.due, 'due date'),
        ...Object.fromEntries(LOG_FIELDS.map(key => [key, pick(key, 300)])),
      };
    };

    if (action === 'create') {
      const project = openProject(db, body.projectId);
      const type = clean(body.type, 40);
      if (!TYPES.includes(type)) refuse('Choose a record type.');
      const fields = readFields();
      const assignee = clean(body.assignee, 180);
      const result = type.toLowerCase().includes('inspection') ? clean(body.result, 10) : '';
      if (result && !['Pass', 'Fail'].includes(result)) refuse('Choose Pass or Fail.');
      const recordId = nextRecordRef(db, KIND, 'SITE-');
      const closed = type === 'Daily log' || result === 'Pass';
      saveWorkspaceRecord(db, KIND, { recordId, projectId: String(project.id), data: {
        type, ...fields, result, assignee, raisedBy: cmd.actorName, createdBy: username, createdDate: now,
        status: closed ? 'Closed' : assignee ? 'Assigned' : 'Open', ...(closed ? { closedDate: now, closedBy: username } : {}),
      } });
      saveFiles(cmd, body.files, recordId, String(project.id));
      logActivity(cmd, project.id, 'Site record raised', `${type}: ${fields.title}`);
      return { target: recordId, details: `${type} · ${fields.title}`, stamps, body: { recordId } };
    }

    const recordId = clean(body.id, 40);
    const record = workspaceRecords(db, KIND).find(item => item.recordId === recordId);
    if (!record) return refuse('Site record not found.', 404);
    const project = openProject(db, record.projectId);
    const data = record.data;
    const status = String(data.status || 'Open');
    const manager = canRun(cmd, project);
    const raised = isActor(cmd, data.raisedBy) || isActor(cmd, data.createdBy);
    const save = (patch: Row, label: string, note = '') => {
      const text = [patch.title || data.title, note].filter(Boolean).join(': ');
      saveWorkspaceRecord(db, KIND, { ...record, data: { ...data, ...patch } });
      logActivity(cmd, record.projectId, label, text);
      return { target: recordId, details: text, stamps };
    };

    if (action === 'update') {
      if (!manager && !raised) refuse('Only the person who raised it or a manager can edit this record.', 403);
      if (FINISHED.includes(status)) refuse('A finished record cannot be edited. Reopen it first.', 409);
      return save(readFields(data), 'Site record updated');
    }
    if (action === 'assign') {
      if (!manager) refuse('Only the project manager can assign a record.', 403);
      if (FINISHED.includes(status)) refuse('This record is already finished.', 409);
      const assignee = clean(body.assignee, 180) || refuse('Choose who should fix it.');
      return save({ assignee, due: dateField(body.due, 'due date', true), status: 'Assigned' }, 'Site record assigned', assignee);
    }
    if (action === 'fix') {
      if (!manager && !raised && !isActor(cmd, data.assignee)) refuse('Only the person it is assigned to or a manager can mark it fixed.', 403);
      if (FINISHED.includes(status)) refuse('This record is already finished.', 409);
      const note = clean(body.note, 500) || refuse('Enter what was done.');
      return save({ status: 'Fixed', fixedDate: now, fixedBy: username, fixNote: note }, 'Site record fixed', note);
    }
    if (action === 'close') {
      if (!manager && !raised) refuse('Only the person who raised it or a manager can close this record.', 403);
      if (status !== 'Fixed') refuse('Mark it fixed before checking and closing it.', 409);
      if (isActor(cmd, data.fixedBy)) refuse('Someone else must check the fix.', 403);
      return save({ status: 'Closed', closedDate: now, closedBy: username }, 'Site record closed');
    }
    if (action === 'reopen') {
      if (!manager && !raised) refuse('Only the person who raised it or a manager can reopen this record.', 403);
      if (!FINISHED.includes(status)) refuse('Only a finished record can be reopened.', 409);
      if (data.type === 'Daily log') refuse('A daily log cannot be reopened.', 409);
      const reason = clean(body.reason, 500) || refuse('Enter the reason for reopening.');
      return save({ status: data.assignee ? 'Assigned' : 'Open', fixedDate: '', fixedBy: '', closedDate: '', closedBy: '' }, 'Site record reopened', reason);
    }
    return refuse('Unknown action.');
  });
}
