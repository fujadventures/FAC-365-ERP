import type { NextRequest } from 'next/server';
import {
  clean, isActor, isManager, nextRecordRef, projectCommand, projectRead, refuse, saveWorkspaceRecord, workspaceRecords,
  type WorkspaceRecord,
} from '@/lib/project-records';

/*
 * Report settings (06-Projects--reports.html): who owns a report, how often it
 * is due and when it was last run. The figures themselves are built in the
 * browser from live records. The standing reports have fixed ids; people's own
 * reports get RPT-NNNN.
 */

const KIND = 'report';
const SCHEDULES = ['On demand', 'Weekly', 'Monthly', 'Quarterly'];
const FORMATS = ['PDF', 'Excel'];

export async function GET(req: NextRequest) {
  return projectRead(req, db => ({ reports: workspaceRecords(db, KIND).map(record => ({ ...record.data, id: record.recordId })) }));
}

export async function POST(req: NextRequest) {
  return projectCommand(req, 'projects-reports', cmd => {
    const { db, body, action, username, now } = cmd;
    const stamps = ['project_workspace_records'];
    const choice = (value: unknown, allowed: string[], label: string) => allowed.includes(String(value)) ? String(value) : refuse(`Choose a ${label}.`);

    if (action === 'create') {
      const name = clean(body.name, 200) || refuse('Enter the report name.');
      const recordId = nextRecordRef(db, KIND, 'RPT-');
      saveWorkspaceRecord(db, KIND, { recordId, projectId: '', data: {
        name, source: clean(body.source, 60) || refuse('Choose what the report is about.'), owner: clean(body.owner, 180) || cmd.actorName,
        schedule: choice(body.schedule || 'On demand', SCHEDULES, 'schedule'), format: choice(body.format || 'PDF', FORMATS, 'format'), createdBy: username,
      } });
      return { target: recordId, details: name, stamps, body: { id: recordId } };
    }

    const recordId = clean(body.id, 60) || refuse('Select a report.');
    const own = recordId.startsWith('RPT-');
    const saved = workspaceRecords(db, KIND).find(item => item.recordId === recordId);
    if (own && !saved) refuse('Report not found.', 404);
    const record: WorkspaceRecord = saved || { recordId, projectId: '', data: {}, version: 0 };
    const save = (patch: WorkspaceRecord['data'], details: string) => {
      saveWorkspaceRecord(db, KIND, { ...record, data: { ...record.data, ...patch } });
      return { target: recordId, details, stamps };
    };

    if (action === 'run') return save({ lastRun: now, lastRunBy: cmd.actorName }, 'Report run');
    if (!isManager(cmd.user) && !(own && (isActor(cmd, record.data.createdBy) || isActor(cmd, record.data.owner)))) {
      refuse('Only the report owner or a manager can change this report.', 403);
    }
    if (action === 'update') {
      return save({
        ...(own && body.name !== undefined ? { name: clean(body.name, 200) || refuse('Enter the report name.') } : {}),
        ...(body.owner !== undefined ? { owner: clean(body.owner, 180) } : {}),
        ...(body.schedule !== undefined ? { schedule: choice(body.schedule, SCHEDULES, 'schedule') } : {}),
        ...(body.format !== undefined ? { format: choice(body.format, FORMATS, 'format') } : {}),
      }, 'Report settings updated');
    }
    if (action === 'delete') {
      if (!own || !record.key) return refuse('A standing report cannot be deleted.', 409);
      db.run('DELETE FROM project_workspace_records WHERE id = ?', [record.key]);
      return { target: recordId, details: String(record.data.name), stamps };
    }
    return refuse('Unknown action.');
  });
}
