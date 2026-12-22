import type { NextRequest } from 'next/server';
import { queryById } from '@/lib/db';
import {
  canRun, clean, dateField, isActor, logActivity, nextRecordRef, openProject, projectCommand, projectRead, refuse, saveFiles,
  saveWorkspaceRecord, visibleProjects, workspaceRecords, type Row,
} from '@/lib/project-records';

/*
 * Deliverables of the Project Workspace (06-Projects--workspace.html).
 * Not started → In progress → For review → Accepted. The project manager
 * accepts; the owner cannot accept their own work.
 */

const KIND = 'deliverable';

export async function GET(req: NextRequest) {
  return projectRead(req, db => {
    const visible = visibleProjects(db);
    return { deliverables: workspaceRecords(db, KIND).filter(record => visible.has(record.projectId))
      .map(record => ({ ...record.data, id: record.recordId, projectId: record.projectId })) };
  });
}

export async function POST(req: NextRequest) {
  return projectCommand(req, 'projects-deliverables', cmd => {
    const { db, body, action, username, now } = cmd;
    const stamps = ['project_workspace_records', 'project_activity'];
    const milestone = (projectId: string, value: unknown) => {
      const id = clean(value, 140);
      const row = queryById(db, 'project_milestones', id);
      return row && !row.isDeleted && row.projectId === projectId ? id : refuse('Choose a milestone of this project.');
    };

    if (action === 'create') {
      const project = openProject(db, body.projectId);
      if (!canRun(cmd, project)) refuse('Only the project manager can add deliverables.', 403);
      const projectId = String(project.id);
      const title = clean(body.title, 200) || refuse('Enter the title.');
      const recordId = nextRecordRef(db, KIND, 'DLV-');
      saveWorkspaceRecord(db, KIND, { recordId, projectId, data: {
        title, milestoneId: milestone(projectId, body.milestoneId), owner: clean(body.owner, 180) || refuse('Choose an owner.'),
        due: dateField(body.due, 'due date', true), criteria: clean(body.criteria) || refuse('Enter the acceptance criteria.'),
        progress: 0, status: 'Not started', createdBy: username, createdDate: now,
      } });
      saveFiles(cmd, body.files, recordId, projectId);
      logActivity(cmd, projectId, 'Added deliverable', title);
      return { target: recordId, details: title, stamps, body: { id: recordId } };
    }

    const recordId = clean(body.id, 40);
    const record = workspaceRecords(db, KIND).find(item => item.recordId === recordId);
    if (!record) return refuse('Deliverable not found.', 404);
    const project = openProject(db, record.projectId);
    const { data } = record;
    const status = String(data.status);
    const owner = isActor(cmd, data.owner);
    const save = (patch: Row, label: string, note = '') => {
      const text = [patch.title || data.title, note].filter(Boolean).join(': ');
      saveWorkspaceRecord(db, KIND, { ...record, data: { ...data, ...patch } });
      logActivity(cmd, record.projectId, label, text);
      return { target: recordId, details: text, stamps };
    };
    if (!canRun(cmd, project) && !(owner && ['progress', 'review'].includes(action))) refuse('Only the project manager can do this.', 403);
    if (status === 'Accepted') refuse('This deliverable is already accepted.', 409);

    if (action === 'update') {
      return save({
        title: body.title === undefined ? data.title : clean(body.title, 200) || refuse('Enter the title.'),
        ...(body.milestoneId !== undefined ? { milestoneId: milestone(record.projectId, body.milestoneId) } : {}),
        ...(body.owner !== undefined ? { owner: clean(body.owner, 180) || data.owner } : {}),
        ...(body.due !== undefined ? { due: dateField(body.due, 'due date', true) } : {}),
        ...(body.criteria !== undefined ? { criteria: clean(body.criteria) || data.criteria } : {}),
      }, 'Updated deliverable');
    }
    if (action === 'progress') {
      if (status === 'For review') refuse('This deliverable is in review.', 409);
      const progress = Number(body.progress);
      if (body.progress === '' || !Number.isInteger(progress) || progress < 0 || progress > 100) refuse('Enter progress from 0 to 100.');
      return save({ progress, status: progress ? 'In progress' : 'Not started' }, 'Deliverable progress', `${progress}%`);
    }
    if (action === 'review') {
      if (status !== 'In progress') refuse('Record progress before sending it for review.', 409);
      return save({ status: 'For review', progress: 100, sentBy: username }, 'Deliverable sent for review');
    }
    if (action === 'accept') {
      if (status !== 'For review') refuse('Only a deliverable in review can be accepted.', 409);
      if (owner) refuse('The owner cannot accept their own deliverable.', 403);
      return save({ status: 'Accepted', acceptedBy: cmd.actorName, acceptedDate: now }, 'Deliverable accepted');
    }
    if (action === 'return') {
      if (status !== 'For review') refuse('Only a deliverable in review can be returned.', 409);
      const reason = clean(body.reason, 500) || refuse('Enter the reason for returning it.');
      return save({ status: 'In progress', progress: 90, returnReason: reason }, 'Deliverable returned', reason);
    }
    return refuse('Unknown action.');
  });
}
