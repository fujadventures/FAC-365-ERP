import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { queryById } from '@/lib/db';
import { listResolvedUsernames, resolveSystemUser } from '@/lib/user-auth';
import {
  clean, logActivity, projectCommand, projectRead, refuse, saveFiles, saveWorkspaceRecord, workspaceRecords, type Row,
} from '@/lib/project-records';

/*
 * The Documents, History and Comments tabs of every Projects record.
 * Files: project_workspace_files.recordId. Comments: workspace records of kind
 * 'comment'. History: the audit lines the Projects routes write. `names` turns
 * the stored usernames into full names on screen.
 */

const KIND = 'comment';

export async function GET(req: NextRequest) {
  return projectRead(req, async db => {
    const rows = (sql: string) => db.exec(sql).flatMap(result => result.values.map((values): Row =>
      Object.fromEntries(result.columns.map((column, index) => [column, values[index]]))));
    const fileId = req.nextUrl.searchParams.get('file');
    if (fileId) {
      const file = queryById(db, 'project_workspace_files', fileId);
      if (!file?.recordId || !(file.content instanceof Uint8Array)) return NextResponse.json({ error: 'File not found.' }, { status: 404 });
      return new NextResponse(new Uint8Array(file.content), { headers: {
        'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
        'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(String(file.name).toWellFormed()).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16)),
      } });
    }
    const users = await Promise.all((await listResolvedUsernames()).map(resolveSystemUser));
    return {
      names: Object.fromEntries(users.flatMap(user => user?.name ? [[user.username, user.name]] : [])),
      files: rows("SELECT id, recordId, projectId, name, size, uploadedBy, uploadedAt FROM project_workspace_files WHERE recordId != '' ORDER BY uploadedAt DESC"),
      comments: workspaceRecords(db, KIND).map((record): Row => ({ ...record.data, recordId: record.recordId }))
        .sort((a, b) => String(a.date).localeCompare(String(b.date))),
      history: rows("SELECT target AS recordId, action, actor, details, date FROM admin_audit_logs WHERE module LIKE 'projects-%' ORDER BY date DESC LIMIT 2000")
        .map(row => ({ ...row, details: String(row.details || '').replace(/( · )?op:[a-f0-9-]{36}/i, '') })),
    };
  });
}

export async function POST(req: NextRequest) {
  return projectCommand(req, 'projects-notes', cmd => {
    const { db, body, action, now } = cmd;
    const recordId = clean(body.recordId, 140) || refuse('Select a record.');
    const projectId = clean(body.projectId, 140);
    if (projectId && !queryById(db, 'projects', projectId)) refuse('Select an existing project.');
    const stamps = ['project_workspace_records', 'project_activity'];
    if (action === 'comment') {
      const text = clean(body.text) || refuse('Write a comment.');
      saveWorkspaceRecord(db, KIND, { key: randomUUID(), recordId, projectId, data: { who: cmd.actorName, text, date: now } });
      if (projectId) logActivity(cmd, projectId, 'Comment', text);
      return { target: recordId, details: 'Comment added', stamps };
    }
    if (action === 'attach') {
      const count = saveFiles(cmd, body.files, recordId, projectId) || refuse('Choose a file.');
      if (projectId) logActivity(cmd, projectId, 'Document added', `${count} file(s)`);
      return { target: recordId, details: `${count} file(s) added`, stamps };
    }
    return refuse('Unknown action.');
  });
}
