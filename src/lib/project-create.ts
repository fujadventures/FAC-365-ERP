import { randomUUID } from 'node:crypto';
import { queryAll } from '@/lib/db';
import { logActivity, putRow, refuse, type ProjectCommand, type Row } from '@/lib/project-records';
import { makeProjectNumber } from '@/lib/project-workflow';

/** Writes a new draft project. The portfolio page and an approved Strategy initiative both start one this way. */
export function addProject(cmd: ProjectCommand, fields: Row): { id: string; number: string } {
  const dept = String(fields.dept || cmd.user.dept || '');
  if (['it', 'ict'].includes(dept.toLowerCase())) refuse('IT projects are raised in the IT department.');
  const pm = String(fields.pm || cmd.actorName);
  const id = 'PRJ-' + randomUUID();
  const number = makeProjectNumber(queryAll(cmd.db, 'projects').map(row => String(row.projectNumber || '')), dept);
  putRow(cmd.db, 'projects', {
    id, projectNumber: number, code: number, ...fields, dept, pm, lead: pm, priority: fields.priority || 'Medium',
    currency: 'AED', status: 'Draft', workflowStage: 'draft', spent: 0, progress: 0, completion: 0, createdBy: cmd.username,
  });
  logActivity(cmd, id, 'Created project', String(fields.name || ''));
  return { id, number };
}
