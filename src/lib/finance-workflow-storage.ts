import type { Database } from 'sql.js';
import { getDb, saveDb } from '@/lib/db';

export type WorkflowKind = 'requests' | 'procurement';
export type WorkflowRecord = { id: string; [key: string]: unknown };
export function ensureWorkflowStore(db: Database) {
  db.run('CREATE TABLE IF NOT EXISTS finance_workflow_records (id TEXT PRIMARY KEY, kind TEXT NOT NULL, owner TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, data TEXT NOT NULL, updatedAt TEXT NOT NULL)');
}
export async function readWorkflow(kind: WorkflowKind): Promise<WorkflowRecord[]> {
  const db = await getDb(); ensureWorkflowStore(db);
  const result = db.exec('SELECT data,version FROM finance_workflow_records WHERE kind=?', [kind]);
  return (result[0]?.values || []).map(([data, version]) => ({ ...JSON.parse(String(data)), _version: Number(version) }));
}
export async function writeWorkflow(kind: WorkflowKind, data: WorkflowRecord, owner: string, version: number) {
  const db = await getDb(); ensureWorkflowStore(db);
  const current = db.exec('SELECT version FROM finance_workflow_records WHERE id=? AND kind=?', [kind+':'+data.id, kind]);
  const prior = Number(current[0]?.values[0]?.[0] || 0);
  if (prior !== version) throw new Error('This record changed in another session. Refresh before saving.');
  const next = { ...data, _version: prior + 1 };
  db.run('INSERT INTO finance_workflow_records(id,kind,owner,version,data,updatedAt) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version,data=excluded.data,updatedAt=excluded.updatedAt', [kind+':'+data.id, kind, owner, prior + 1, JSON.stringify(next), new Date().toISOString()]);
  saveDb(); return next;
}
