import { getDb, queryAll, queryById, upsert, remove, saveDb } from '@/lib/db';

// In-memory stores for cross-browser tab sync (transient)
export const requests: any[] = [];
export const notifications: any[] = [];
export const auditLogs: any[] = [];

// Database-backed CRUD for persistent data
export async function getAll(table: string) {
  const db = await getDb();
  return queryAll(db, table);
}

export async function getById(table: string, id: string) {
  const db = await getDb();
  return queryById(db, table, id);
}

export async function createOrUpdate(table: string, data: Record<string, unknown>) {
  const db = await getDb();
  const result = upsert(db, table, data);
  saveDb();
  return result;
}

export async function deleteById(table: string, id: string) {
  const db = await getDb();
  const result = remove(db, table, id);
  saveDb();
  return result;
}
