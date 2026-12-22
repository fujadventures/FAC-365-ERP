import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import type { Database as SqlJsDatabase } from 'sql.js';
import { queryAll, queryById } from '@/lib/db';
import { isSystemAdministrator } from '@/lib/access-policy';
import { makeProjectNumber } from '@/lib/project-workflow';
import {
  clean, isActor, isManager, logActivity, nextTableRef, projectCommand, projectRead, putRow, refuse, saveFiles, type Row,
} from '@/lib/project-records';

/*
 * Scored project requests (06-Projects--requests.html).
 * Draft → Scoring → In approval → Approved | Rejected, with Parked on the side.
 * Approval creates a draft project; the normal approval chain
 * (department manager, Finance, strategic, final) then decides on the money.
 */

const SCORES = ['fitScore', 'valueScore', 'riskScore', 'urgencyScore'] as const;
const EDITABLE = ['Draft', 'Scoring'];
const isScored = (row: Row) => SCORES.every(key => row[key] !== null && row[key] !== undefined && row[key] !== '');
const scoreOf = (row: Row) => SCORES.reduce((sum, key) => sum + (Number(row[key]) || 0), 0);

/** Open requests only, highest score first; earlier requests win a tie. */
function recomputeRanks(db: SqlJsDatabase) {
  db.run('UPDATE project_requests SET rank = NULL');
  queryAll(db, 'project_requests')
    .filter(row => !row.isDeleted && isScored(row) && ['Draft', 'Scoring', 'In approval'].includes(String(row.status)))
    .sort((a, b) => scoreOf(b) - scoreOf(a) || String(a.ref).localeCompare(String(b.ref)))
    .forEach((row, index) => db.run('UPDATE project_requests SET rank = ? WHERE id = ?', [index + 1, String(row.id)]));
}

function idea(body: Row, prior: Row = {}) {
  const pick = (key: string, limit = 2000) => body[key] === undefined ? String(prior[key] ?? '') : clean(body[key], limit);
  const title = pick('title', 200) || refuse('Enter the request title.');
  const estimate = Number(body.estimate === undefined ? prior.estimate : body.estimate);
  if (!Number.isFinite(estimate) || estimate < 0 || estimate > 1e10) refuse('Enter a nonnegative estimate.');
  const months = Number((body.months === undefined ? prior.months : body.months) || 0);
  if (!Number.isFinite(months) || months < 0 || months > 120) refuse('Enter the time needed in months, up to 120.');
  return { title, description: pick('description'), benefit: pick('benefit'), dept: pick('dept', 100), teamNeeded: pick('teamNeeded', 500), estimate, months };
}

export async function GET(req: NextRequest) {
  return projectRead(req, db => ({
    requests: queryAll(db, 'project_requests').filter(row => !row.isDeleted)
      .map((row): Row => ({ ...row, totalScore: scoreOf(row), scored: isScored(row) }))
      .sort((a, b) => Number(a.rank || 999) - Number(b.rank || 999) || String(b.ref).localeCompare(String(a.ref))),
  }));
}

export async function POST(req: NextRequest) {
  return projectCommand(req, 'projects-requests', cmd => {
    const { db, body, action, user, username, now } = cmd;
    const done = (target: string, details: string, extra: Row = {}, stamps: string[] = []) =>
      ({ target, details, stamps: ['project_requests', ...stamps], body: extra });

    if (action === 'create') {
      const fields = idea(body);
      const id = 'PRQ-' + randomUUID();
      putRow(db, 'project_requests', {
        id, ref: nextTableRef(db, 'project_requests', 'PRJ-REQ-'), ...fields,
        dept: fields.dept || user.dept || '', requestedBy: username, createdDate: now,
        status: body.send === true ? 'Scoring' : 'Draft',
      });
      saveFiles(cmd, body.files, id, '');
      return done(id, `${fields.title} · AED ${fields.estimate}`, { id });
    }

    const id = clean(body.id, 140);
    const row = queryById(db, 'project_requests', id);
    if (!row || row.isDeleted) return refuse('Request not found.', 404);
    const status = String(row.status || 'Draft');
    const title = String(row.title);
    const owner = isActor(cmd, row.requestedBy);
    const manager = isManager(user);
    const set = (patch: Row) => putRow(db, 'project_requests', { id, ...patch });
    const managerOnly = (verb: string) => { if (!manager) refuse(`Only a manager can ${verb} requests.`, 403); };
    const from = (allowed: string[], verb: string) => { if (!allowed.includes(status)) refuse(`This request is ${status.toLowerCase()} and cannot be ${verb}.`, 409); };

    if (action === 'update') {
      if (!owner && !manager) refuse('Only the requester or a manager can edit this request.', 403);
      from(EDITABLE, 'edited');
      set(idea(body, row));
      saveFiles(cmd, body.files, id, '');
      return done(id, title);
    }
    if (action === 'send') {
      if (!owner && !manager) refuse('Only the requester or a manager can send this request.', 403);
      from(['Draft'], 'sent for scoring');
      set({ status: 'Scoring' });
      return done(id, title);
    }
    if (action === 'score') {
      managerOnly('score');
      from(EDITABLE, 'scored');
      const scores: Row = Object.fromEntries(SCORES.map(key => {
        const n = body[key] === '' || body[key] === undefined ? NaN : Number(body[key]);
        return [key, Number.isInteger(n) && n >= 0 && n <= 25 ? n : refuse('Each score must be a whole number from 0 to 25.')];
      }));
      set({ ...scores, totalScore: scoreOf(scores), status: 'Scoring' });
      recomputeRanks(db);
      return done(id, `Total ${scoreOf(scores)}/100`);
    }
    if (action === 'submit') {
      if (!owner && !manager) refuse('Only the requester or a manager can submit.', 403);
      from(EDITABLE, 'submitted');
      if (!isScored(row)) refuse('Score the request before sending it for approval.', 409);
      set({ status: 'In approval', submittedAt: now });
      return done(id, title);
    }
    if (action === 'park') {
      managerOnly('park');
      from(['Draft', 'Scoring', 'In approval'], 'parked');
      set({ status: 'Parked', decidedAt: now, decidedBy: username, decisionReason: clean(body.reason, 500) });
      recomputeRanks(db);
      return done(id, title);
    }
    if (action === 'unpark') {
      managerOnly('bring back');
      from(['Parked'], 'brought back');
      set({ status: 'Scoring', decidedAt: '', decidedBy: '', decisionReason: '' });
      recomputeRanks(db);
      return done(id, title);
    }
    if (action === 'approve' || action === 'reject') {
      managerOnly(action);
      from(['In approval'], 'decided');
      if (action === 'reject') {
        const reason = clean(body.reason, 500) || refuse('Enter the reason for rejecting this request.');
        set({ status: 'Rejected', decidedAt: now, decidedBy: username, decisionReason: reason });
        recomputeRanks(db);
        return done(id, reason);
      }
      if (owner && !isSystemAdministrator(user)) refuse('You cannot approve a request you raised. Another manager must decide it.', 403);
      const projectId = 'PRJ-' + randomUUID();
      const dept = String(row.dept || user.dept || '');
      const number = makeProjectNumber(queryAll(db, 'projects').map(p => String(p.projectNumber || '')), dept);
      const estimate = Number(row.estimate) || 0;
      const pm = String(row.requestedBy || '');
      // approvedBudget stays empty: only the approval chain may approve money.
      putRow(db, 'projects', {
        id: projectId, projectNumber: number, code: number, name: title, desc: String(row.description || ''), dept,
        pm, lead: pm, startDate: '', endDate: '', status: 'Draft', workflowStage: 'draft', priority: 'Medium',
        budget: estimate, estimatedBudget: estimate, currency: 'AED', spent: 0, progress: 0, completion: 0,
        justification: [row.description, row.benefit].filter(Boolean).join('\n\n'), createdBy: username,
      });
      set({ status: 'Approved', decidedAt: now, decidedBy: username, projectId });
      recomputeRanks(db);
      db.run('UPDATE project_workspace_files SET projectId = ? WHERE recordId = ?', [projectId, id]);
      logActivity(cmd, projectId, 'Created from approved request', String(row.ref));
      return done(id, `Became project ${number}`, { projectId }, ['projects', 'project_activity']);
    }
    return refuse('Unknown action.');
  });
}
