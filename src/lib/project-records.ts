import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, queryAll, queryById, saveDb, upsert } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { writeAudit } from '@/lib/audit-store';
import { hasOrganizationAccess, normalizeAccess, type AccessActor } from '@/lib/access-policy';
import { isItProject } from '@/lib/it-workflow';
import { parseProjectJson } from '@/lib/project-workspace';

/*
 * The rules every Projects register shares (requests, risks, milestones,
 * timesheets, site, costs, deliverables, reports): one command per POST, one
 * transaction, one audit line carrying the operation id, and one activity line
 * on the project. A replayed operation id changes nothing.
 */

export type Row = Record<string, unknown>;

/** A refusal the user should read. Thrown inside a command; nothing is saved. */
export class ProjectRecordError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
export function refuse(message: string, status = 400): never { throw new ProjectRecordError(message, status); }

export const clean = (value: unknown, limit = 2000) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

const isIsoDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

/** A valid date, or '' when it may be left empty. */
export function dateField(value: unknown, label: string, required = false): string {
  const text = clean(value, 10);
  if (!text) return required ? refuse(`Enter the ${label}.`) : '';
  return isIsoDate(text) ? text : refuse(`Enter a valid ${label}.`);
}

export interface ProjectCommand {
  db: SqlJsDatabase;
  user: AccessActor;
  username: string;
  actorName: string;
  now: string;
  action: string;
  body: Row;
}

export interface CommandResult {
  target: string;
  details: string;
  stamps: string[];
  body?: Row;
}

export const isManager = (user: AccessActor) => normalizeAccess(user.role) === 'manager' || hasOrganizationAccess(user);
/** People are stored by username or by full name; both mean the same person. */
export const isActor = (who: Pick<ProjectCommand, 'username' | 'user'>, identity: unknown) =>
  !!identity && [who.username, who.user.name].map(normalizeAccess).includes(normalizeAccess(identity));
/** The project's own manager, or a department manager. */
export const canRun = (cmd: ProjectCommand, project: Row | null) => isManager(cmd.user) || isActor(cmd, project?.pm);

const CLOSED = ['Completed', 'Cancelled'];

/** A project of this department that still takes new records. IT keeps its own register. */
export function openProject(db: SqlJsDatabase, id: unknown): Row {
  const key = clean(id, 140);
  const project = key ? queryById(db, 'projects', key) : null;
  if (!project || project.isDeleted) return refuse('Select an existing project.');
  if (isItProject(project)) return refuse('IT projects are managed in the IT department.');
  if (CLOSED.includes(String(project.status))) return refuse('This project is closed.', 409);
  return project;
}

/** Ids of the projects these registers show: live rows, without IT projects. */
export const visibleProjects = (db: SqlJsDatabase) =>
  new Set(queryAll(db, 'projects').filter(row => !row.isDeleted && !isItProject(row)).map(row => String(row.id)));

export const baselineLocked = (project: Row) => ['true', '1'].includes(String(project.baselineLocked).toLowerCase());

export function nextRef(refs: unknown[], prefix: string) {
  const max = refs.reduce<number>((top, ref) => {
    const text = String(ref || '');
    const n = text.startsWith(prefix) ? Number(text.slice(prefix.length)) : NaN;
    return Number.isInteger(n) ? Math.max(top, n) : top;
  }, 0);
  return prefix + String(max + 1).padStart(4, '0');
}

export const nextTableRef = (db: SqlJsDatabase, table: string, prefix: string) => nextRef(queryAll(db, table).map(row => row.ref), prefix);

export function logActivity(cmd: ProjectCommand, projectId: unknown, action: string, details: string) {
  cmd.db.run('INSERT INTO project_activity (id, projectId, user, action, details, date) VALUES (?,?,?,?,?,?)',
    [randomUUID(), String(projectId || ''), cmd.username, action, details.slice(0, 500), cmd.now]);
}

export function putRow(db: SqlJsDatabase, table: string, row: Row) {
  if (!upsert(db, table, row)) throw new Error(`Could not save ${table}.`);
}

/* ── Records kept as JSON in project_workspace_records ─────────────────── */

export interface WorkspaceRecord { key?: string; recordId: string; projectId: string; version: number; data: Row }

export function workspaceRecords(db: SqlJsDatabase, kind: string): WorkspaceRecord[] {
  return queryAll(db, 'project_workspace_records').filter(row => row.kind === kind).map(row => ({
    key: String(row.id), recordId: String(row.recordId), projectId: String(row.projectId || ''),
    version: Number(row.version || 1), data: parseProjectJson<Row>(row.data, {}),
  }));
}

export const nextRecordRef = (db: SqlJsDatabase, kind: string, prefix: string) =>
  // The audit log is read too: a deleted record's id must not come back with its history.
  nextRef([...workspaceRecords(db, kind).map(record => record.recordId),
    ...(db.exec('SELECT DISTINCT target FROM admin_audit_logs WHERE target LIKE ?', [prefix + '%'])[0]?.values.flat() || [])], prefix);

export function saveWorkspaceRecord(db: SqlJsDatabase, kind: string, record: Omit<WorkspaceRecord, 'version'> & { version?: number }) {
  db.run('INSERT OR REPLACE INTO project_workspace_records (id, kind, recordId, projectId, data, version) VALUES (?,?,?,?,?,?)',
    [record.key || randomUUID(), kind, record.recordId, record.projectId, JSON.stringify(record.data), Number(record.version || 0) + 1]);
}

/* ── Files dropped in a form: [{ name, data: dataURL }] ────────────────── */

const FILE_SIGNATURES: Record<string, string> = { pdf: '25504446', png: '89504e47', jpg: 'ffd8ff', jpeg: 'ffd8ff' };
const MAX_FILE = 10 * 1024 * 1024;

/** The dropped files after the type, size and signature checks. */
export function checkedFiles(files: unknown, video = false): { name: string; bytes: Uint8Array }[] {
  const list = parseProjectJson<unknown>(files, []);
  if (!Array.isArray(list)) return [];
  if (list.length > 10) refuse('Attach up to 10 files at a time.');
  return (list as Row[]).map(item => {
    const name = clean(item?.name, 240).replace(/[\r\n]/g, '');
    const type = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
    const clip = video && type === 'mp4';
    const signature = FILE_SIGNATURES[type];
    if (!signature && !clip) refuse(video ? 'Attach PDF, JPG, PNG or MP4 files.' : 'Attach PDF, JPG or PNG files.', 415);
    const bytes = Buffer.from(String(item?.data || '').split(',')[1] || '', 'base64');
    if (!bytes.length || bytes.length > MAX_FILE) refuse('Each file must be up to 10 MB.', 413);
    // An MP4 names its type ("ftyp") after a four-byte length.
    const real = clip ? bytes.subarray(4, 8).toString('latin1') === 'ftyp' : bytes.subarray(0, 8).toString('hex').startsWith(signature);
    if (!real) refuse(`${name} is not a real ${type.toUpperCase()} file.`, 415);
    return { name, bytes: new Uint8Array(bytes) };
  });
}

export function saveFiles(cmd: ProjectCommand, files: unknown, recordId: string, projectId: string) {
  const list = checkedFiles(files);
  for (const { name, bytes } of list) {
    cmd.db.run('INSERT INTO project_workspace_files (id, projectId, name, type, size, uploadedBy, uploadedAt, content, recordId) VALUES (?,?,?,?,?,?,?,?,?)',
      [randomUUID(), projectId, name, 'Attachment', bytes.length, cmd.actorName, cmd.now, bytes, recordId]);
  }
  return list.length;
}

/* ── Request handling ──────────────────────────────────────────────────── */

const errorResponse = (message: string, status: number) => NextResponse.json({ error: message }, { status });

/** Authenticated read. */
export async function projectRead(req: NextRequest, read: (db: SqlJsDatabase, reader: { user: AccessActor; username: string }) => Row | NextResponse | Promise<Row | NextResponse>) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const result = await read(await getDb(), { user: auth.user, username: auth.username });
  return result instanceof NextResponse ? result : NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
}

/** One state-changing command. `run` calls `refuse(...)` to reject it. `prepare` looks up what `run` needs before the transaction starts. */
export async function projectCommand(req: NextRequest, module: string, run: (cmd: ProjectCommand) => CommandResult, prepare?: (cmd: ProjectCommand) => Promise<void>) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  let body: Row;
  try {
    body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
  } catch { return errorResponse('Invalid request body.', 400); }
  const operationId = clean(body.operationId, 60);
  if (!/^[a-f0-9-]{36}$/i.test(operationId)) return errorResponse('Missing operation reference.', 400);

  const db = await getDb();
  const cmd: ProjectCommand = {
    db, body, user: auth.user, username: auth.username, actorName: auth.user.name || auth.username,
    now: new Date().toISOString(), action: clean(body.action, 40),
  };
  // Before the replay check: no await may sit between that check and the write.
  await prepare?.(cmd);
  const op = 'op:' + operationId;
  const replayed = db.exec('SELECT 1 FROM admin_audit_logs WHERE module = ? AND details LIKE ? LIMIT 1', [module, '%' + op + '%']);
  if (replayed.length) return NextResponse.json({ ok: true, replay: true });

  let result: CommandResult;
  db.run('BEGIN');
  try {
    result = run(cmd);
    db.run('COMMIT');
  } catch (cause) {
    db.run('ROLLBACK');
    if (cause instanceof ProjectRecordError) return errorResponse(cause.message, cause.status);
    console.error(`[${module}]`, cause);
    return errorResponse('Could not save this change.', 500);
  }
  saveDb();
  await writeAudit({ action: cmd.action, actor: cmd.actorName, module, target: result.target, details: `${result.details.slice(0, 400)} · ${op}` });
  bumpDataStamp(...result.stamps);
  return NextResponse.json({ ok: true, ...result.body });
}
