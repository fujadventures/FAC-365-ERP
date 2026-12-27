import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll } from '@/lib/db';
import type { Account } from '@/lib/exploration-server';
import { parseData } from '@/lib/marketing-server';
import { getAllTasks } from '@/lib/my-task-store';
import { requestRows } from '@/lib/org-records';
import { feedbackRows, requestRows as governmentRows } from '@/lib/services-server';
import { updateRows } from '@/lib/strategy-rules';
import { strategyRows } from '@/lib/strategy-server';
import { unpack, type Row } from './core';
import { deptJobs, unitWork, type JobSource, type UnitWork, type WorkPerson } from './work';

/** The jobs of a unit as this reader may see them, read from the modules' own registers. */
export async function workOf(db: SqlJsDatabase, dept: string, me: WorkPerson, people: Account[], manages: boolean, today: string, now: string): Promise<UnitWork> {
  const from: JobSource = {
    today, now, me, people,
    rows: table => unpack(queryAll(db, table) as Row[]),
    records: (register, kind) => (db.exec(`SELECT id, data, createdAt FROM ${register} WHERE kind = ? ORDER BY createdAt, rowid`, [kind])[0]?.values || []).map(([id, data, createdAt]): Row => ({ createdAt, ...parseData(data), id })),
    requests: requestRows(db) as Row[], tasks: await getAllTasks(),
    updates: dept === 'strategy' ? updateRows(strategyRows(db, today), today) : [],
    government: dept === 'services' ? governmentRows(db) as Row[] : [], feedback: dept === 'services' ? feedbackRows(db) as Row[] : [],
  };
  return unitWork(dept, deptJobs(dept, from), from, manages);
}
