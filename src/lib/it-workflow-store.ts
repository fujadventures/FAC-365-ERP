import { randomUUID } from 'node:crypto';
import { slaDueDate } from '@/data/it';
import { getDb, queryAll, queryById, upsert } from '@/lib/db';
import { normalizeAccess } from './access-policy';
import type { AccessActor } from './access-policy';
import { PAUSED_STATUSES, shiftStamp } from './it-service-desk';
import { CHANGE_TRANSITIONS, IT_ASSET_FIELDS, IT_PATCH_STATES, TICKET_TRANSITIONS, isItAsset, isItStaff, requestActions } from './it-workflow';

type Db = Awaited<ReturnType<typeof getDb>>;
type Row = Record<string, unknown>;
export class ItWorkflowError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

function write(db: Db, table: string, row: Row) {
  if (!upsert(db, table, row)) throw new Error('Could not save ' + table);
}

export function applyItWorkflow(db: Db, actor: AccessActor, body: Row) {
  const kind = String(body.kind);
  const id = typeof body.id === 'string' ? body.id : '';
  const table = ({ request: 'it_requests', ticket: 'tickets', change: 'it_change_requests', asset: 'assets' } as Record<string, string>)[kind];
  if (!id || !['request', 'ticket', 'change', 'asset'].includes(kind)) throw new ItWorkflowError('Invalid IT workflow action.', 400);
  const row = queryById(db, table, id);
  if (!row || (kind === 'asset' && (!isItAsset(row) || !!row.isDeleted))) throw new ItWorkflowError('Record not found.', 404);
  if (kind !== 'asset' && body.expected !== row.status) throw new ItWorkflowError('The status changed. Reopen the record and try again.');

  const at = new Date().toISOString();
  /* SLA times are kept as UTC wall-clock text ("YYYY-MM-DD HH:mm"), the same as the browser's nowStr(). */
  const slaStart = at.slice(0, 16).replace('T', ' ');
  const by = actor.name || actor.username || '';
  const day = at.slice(0, 10);
  const action = String(body.action || '');
  const patch: Row = { id, updatedDate: at };
  const tables = new Set([table, 'it_audit_log']);
  let linked: Row | undefined;
  let request: Row | undefined;
  let notification: Row | undefined;

  db.run('BEGIN');
  try {
    if (kind === 'request' && action === 'Update checklist') {
      /* Starter, leaver and mover steps are ticked off by IT while the request is being done. */
      if (!isItStaff(actor)) throw new ItWorkflowError('IT access required.', 403);
      if (!['Approved', 'Assigned', 'In Progress'].includes(String(row.status))) throw new ItWorkflowError('The checklist opens once the request is approved.');
      const list = (body.fields as Row | undefined)?.checklist;
      if (!Array.isArray(list) || list.length > 20 || !list.every(item => item && typeof item === 'object' && typeof (item as Row).step === 'string')) {
        throw new ItWorkflowError('Invalid checklist.', 400);
      }
      patch.checklist = JSON.stringify(list.map(item => ({ step: String((item as Row).step).slice(0, 120), done: !!(item as Row).done, by: (item as Row).done ? by : '', at: (item as Row).done ? day : '' })));
    } else if (kind === 'request') {
      if (!requestActions(actor, row).includes(action)) throw new ItWorkflowError('This request action is unavailable.', 403);
      switch (action) {
        case 'Start review': patch.status = 'Under Review'; break;
        case 'Send for approval': patch.status = 'Pending Approval'; break;
        case 'Reject': patch.status = 'Rejected'; break;
        case 'Cancel request':
          if (queryById(db, 'tickets', String(row.fulfilmentRef))?.status !== 'Cancelled') throw new ItWorkflowError('Cancel the linked ticket first.');
          patch.status = 'Cancelled';
          break;
        case 'Manager approval':
          Object.assign(patch, { managerApproval: { by, date: day }, managerBy: actor.username, managerDate: day, ...(row.itApproval ? { status: 'Approved' } : {}) });
          break;
        case 'IT approval':
          Object.assign(patch, { itApproval: { by, date: day }, itBy: actor.username, status: 'Approved' });
          break;
        case 'Create fulfilment ticket': {
          const assignee = typeof body.assignee === 'string' ? body.assignee.trim() : '';
          if (!assignee) throw new ItWorkflowError('Choose a technician first.', 400);
          const policy = queryAll(db, 'it_sla_policies').find(item => item.active && item.priority === 'Medium');
          const due = policy ? slaDueDate(slaStart, Number(policy.resolutionHours), !!policy.businessHoursOnly) : '';
          const ticketId = 'TKT-' + randomUUID().slice(0, 12).toUpperCase();
          linked = {
            id: ticketId, title: String(row.type) + ' — ' + String(row.requestNo),
            desc: [row.requiredItem, row.justification].filter(Boolean).join('\n'),
            status: 'Assigned', priority: 'Medium', category: row.type, assignee,
            requester: row.requester, dept: row.dept, requesterDept: row.dept,
            assetRef: row.relatedAsset, dueDate: due, resolutionDue: due,
            responseDue: policy ? slaDueDate(slaStart, Number(policy.responseHours), !!policy.businessHoursOnly) : '',
            slaStatus: due ? 'On Track' : null, createdBy: row.createdBy, createdDate: day, updatedDate: at,
          };
          write(db, 'tickets', linked);
          write(db, 'it_sla_events', { id: randomUUID(), ticketId, event: 'assigned', date: at, details: by });
          tables.add('it_sla_events');
          tables.add('tickets');
          Object.assign(patch, { status: 'Assigned', fulfilmentRef: ticketId, fulfilmentType: 'ticket' });
          break;
        }
        case 'Confirm fulfilment': {
          const ticket = queryById(db, 'tickets', String(row.fulfilmentRef));
          if (!ticket || !['Resolved', 'Closed'].includes(String(ticket.status))) throw new ItWorkflowError('Resolve the linked ticket before confirming fulfilment.');
          patch.status = 'Fulfilled';
          break;
        }
        case 'Close request': patch.status = 'Closed'; break;
      }
    }

    if (kind === 'ticket' && action === 'Rate ticket') {
      /* Only the person who asked for help rates it, once, after it is resolved. */
      const me = [actor.name, actor.username].filter(Boolean).map(v => String(v).toLowerCase());
      const mine = [row.requester, row.createdBy].some(v => v && me.includes(String(v).toLowerCase()));
      if (!mine) throw new ItWorkflowError('Only the requester can rate this ticket.', 403);
      if (!['Resolved', 'Closed'].includes(String(row.status))) throw new ItWorkflowError('Rate a ticket once it is resolved.');
      if (row.rating) throw new ItWorkflowError('This ticket has already been rated.');
      const fields = body.fields as Row | undefined;
      const rating = Number(fields?.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ItWorkflowError('Rating must be 1 to 5.', 400);
      patch.rating = rating;
      patch.ratingComment = typeof fields?.ratingComment === 'string' ? fields.ratingComment.slice(0, 1000) : '';
      patch.ratedAt = at;
    } else if (kind === 'ticket') {
      if (action !== 'Update ticket') throw new ItWorkflowError('Invalid ticket action.', 400);
      const fields = body.fields as Row | undefined;
      if (typeof fields?.firstResponded === 'string' && !row.firstResponded) patch.firstResponded = at;
      for (const key of ['assignee', 'status', 'rootCause', 'resolutionNotes', 'resolutionCode', 'notes', 'problemRef']) {
        if (typeof fields?.[key] === 'string') patch[key] = fields[key];
      }
      if (patch.problemRef && !queryById(db, 'it_problems', String(patch.problemRef))) throw new ItWorkflowError('The problem record could not be found.', 400);
      /* Priority and major incident (Dec 2026). A new priority restarts the
         resolution clock from now on that priority's SLA policy. */
      if (typeof fields?.priority === 'string' && fields.priority !== row.priority) {
        if (!['Low', 'Medium', 'High', 'Critical'].includes(fields.priority)) throw new ItWorkflowError('Unknown priority.', 400);
        patch.priority = fields.priority;
        const policy = queryAll(db, 'it_sla_policies').find(item => item.active && item.priority === fields.priority);
        if (policy) {
          const due = slaDueDate(slaStart, Number(policy.resolutionHours), !!policy.businessHoursOnly);
          patch.resolutionDue = due;
          patch.dueDate = due;
          if (!row.firstResponded) patch.responseDue = slaDueDate(slaStart, Number(policy.responseHours), !!policy.businessHoursOnly);
        }
      }
      if (fields?.majorIncident !== undefined) patch.majorIncident = fields.majorIncident ? 1 : 0;
      const next = String(patch.status || row.status);
      const prior = String(row.status);
      /* SLA pause: waiting on the user, a vendor or a change stops the clock; the
         due times move later by the time spent waiting when work starts again. */
      if (next !== prior && PAUSED_STATUSES.includes(next) && !PAUSED_STATUSES.includes(prior)) {
        patch.pausedAt = at;
      }
      if (next !== prior && PAUSED_STATUSES.includes(prior) && !PAUSED_STATUSES.includes(next) && row.pausedAt) {
        const waited = Math.max(0, Date.parse(at) - Date.parse(String(row.pausedAt)));
        if (Number.isFinite(waited) && waited > 0) {
          for (const key of ['dueDate', 'resolutionDue']) if (row[key]) patch[key] = shiftStamp(String(row[key]), waited);
          patch.pausedMinutes = Number(row.pausedMinutes || 0) + Math.round(waited / 60000);
        }
        patch.pausedAt = null;
      }
      if (next !== prior && !TICKET_TRANSITIONS[prior]?.includes(next)) throw new ItWorkflowError('This ticket status change is unavailable.');
      if (['Assigned', 'In Progress'].includes(next) && !String(patch.assignee ?? row.assignee ?? '').trim()) throw new ItWorkflowError('Assign a technician first.');
      if (next !== prior && next === 'Resolved') {
        if (![patch.rootCause ?? row.rootCause, patch.resolutionNotes ?? row.resolutionNotes].every(x => String(x || '').trim())) {
          throw new ItWorkflowError('Add a root cause and resolution notes first.');
        }
        patch.resolvedDate = day;
        patch.slaStatus = row.slaStatus === 'Breached' || (row.dueDate && day > String(row.dueDate).slice(0, 10)) ? 'Breached' : 'Met';
      }
      if (next !== prior && ['Closed', 'Cancelled'].includes(next)) patch.closedDate = day;
      if (prior === 'Resolved' && next === 'In Progress') {
        const closed = queryAll(db, 'it_requests').some(parent => parent.fulfilmentRef === id && parent.status === 'Closed');
        if (closed) throw new ItWorkflowError('The linked service request is closed. Open a new ticket for follow-up work.');
        patch.resolvedDate = null;
        patch.reopenedCount = Number(row.reopenedCount || 0) + 1;
      }
      patch.updatedBy = by;
      if (next !== prior) {
        write(db, 'it_sla_events', { id: randomUUID(), ticketId: id, event: next, date: at, details: by });
        tables.add('it_sla_events');
      }
      if (next === 'In Progress' && next !== prior) {
        const parent = queryAll(db, 'it_requests').find(r => r.fulfilmentRef === id && ['Assigned', 'Fulfilled'].includes(String(r.status)));
        if (parent) {
          const updated = { id: parent.id, status: 'In Progress', updatedDate: at };
          write(db, 'it_requests', updated);
          request = updated;
          tables.add('it_requests');
        }
      }
    }

    if (kind === 'change') {
      if (!CHANGE_TRANSITIONS[String(row.status)]?.includes(action)) throw new ItWorkflowError('This change action is unavailable.');
      if (action === 'Scheduled') {
        if (normalizeAccess(row.createdBy) === normalizeAccess(actor.username)) throw new ItWorkflowError('Another authorized IT officer must approve this change.', 403);
        const window = body.window as Row | undefined;
        const plannedStart = String(window?.start ?? row.plannedStart ?? '');
        const plannedEnd = String(window?.end ?? row.plannedEnd ?? '');
        const start = Date.parse(plannedStart);
        const end = Date.parse(plannedEnd);
        if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) throw new ItWorkflowError('Set a valid change window before scheduling.');
        const systems = String(row.systems || '').split(',').map(normalizeAccess).filter(Boolean);
        const conflict = queryAll(db, 'it_change_requests').find(other =>
          other.id !== id && ['Scheduled', 'Implementation', 'Validation'].includes(String(other.status)) &&
          start < Date.parse(String(other.plannedEnd)) && end > Date.parse(String(other.plannedStart)) &&
          String(other.systems || '').split(',').some(s => systems.includes(normalizeAccess(s))));
        if (conflict) throw new ItWorkflowError('This window overlaps ' + String(conflict.changeNo || conflict.id) + '.');
        Object.assign(patch, { approvedBy: by, approvedDate: day, plannedStart, plannedEnd });
      }
      if (action === 'Completed' || action === 'Failed') {
        const review = typeof body.review === 'string' ? body.review.trim() : '';
        if (!review) throw new ItWorkflowError('Record the validation or failure result first.', 400);
        patch.review = review;
      }
      patch.status = action;
    }

    if (kind === 'asset') {
      delete patch.updatedDate;
      const fields = body.fields as Row | undefined;
      const previous = body.previous as Row | undefined;
      for (const key of IT_ASSET_FIELDS) {
        const value = fields?.[key];
        if (typeof value !== 'string') continue;
        if (String(row[key] ?? '') !== String(previous?.[key] ?? '')) throw new ItWorkflowError('Asset details changed. Reopen the asset before saving.');
        if (key === 'patchStatus' && value && !(IT_PATCH_STATES as readonly string[]).includes(value)) throw new ItWorkflowError('Choose a patch state from the list.', 400);
        if (value && ['warrantyEnd', 'nextMaint', 'patchedDate', 'lastSeen'].includes(key) &&
            (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)) {
          throw new ItWorkflowError('Enter a valid asset date.', 400);
        }
        if (String(row[key] ?? '') !== value.trim()) patch[key] = value.trim();
      }
      if (Object.keys(patch).length === 1) throw new ItWorkflowError('No asset details changed.', 400);
      write(db, 'asset_history', { id: randomUUID(), assetId: id, assetName: row.name, action: 'IT details updated', user: by, date: day, details: Object.keys(patch).filter(key => key !== 'id').join(', ') });
      tables.add('asset_history');
    }

    write(db, table, patch);
    const detail = patch.status ? String(row.status) + ' → ' + String(patch.status) : action;
    const ref = String(row.requestNo || row.changeNo || id);
    write(db, 'it_audit_log', { id: randomUUID(), action, entity: table, entityId: id, user: by, date: at, details: detail });
    if (kind !== 'asset' && (patch.status && patch.status !== row.status || kind === 'request')) {
      notification = {
        id: randomUUID(), title: ref + ' · ' + String(patch.status || action), message: detail, recordRef: id,
        recordType: { request: 'requests', ticket: 'tickets', change: 'changes' }[kind],
        category: { request: 'IT Request Updates', ticket: 'Ticket Updates', change: 'Change Approvals' }[kind],
        priority: 'Normal', read: 0, channel: 'in-app', createdDate: at, createdBy: actor.username,
      };
      write(db, 'it_notifications', notification);
      tables.add('it_notifications');
    }
    db.run('COMMIT');
    return { record: patch, linked, request, notification, tables: [...tables] };
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
}

