import type { Database as SqlJsDatabase } from 'sql.js';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';
import { isActiveOn, type Delegation } from '@/lib/approval-engine';
import { assetsHeldBy } from '@/lib/asset-holders';
import { employeeOf } from '@/lib/asset-server';
import { queryAll } from '@/lib/db';
import type { Account } from '@/lib/exploration-server';
import { isItProject } from '@/lib/it-workflow';
import { tableRows } from '@/lib/marketing-server';
import { isPerson, requestRows, same, stepHolders } from '@/lib/org-records';
import { covered, day, DEPT_HEAD, MANAGER, requestStage, text } from '@/lib/org-rules';
import type { Row } from '@/lib/project-records';
import type { Approver, Approvers } from '@/lib/request-form';

/* What the New request form needs from the server: who will approve, and the records it may be linked to. */

type Person = { username: string; name: string; role?: string | null; dept?: string | null; email?: unknown };

/** The people of each step for a request of this account, with the stand-in of somebody who is away. */
export function approversFor(db: SqlJsDatabase, me: Person, accounts: Account[], services: Row[], delegations: Delegation[], today: string): Approvers {
  const leave = tableRows(db, 'leave_requests').filter(row => row.status === 'Approved' && day(row.from) <= today && day(row.to) >= today);
  const face = (user: Account): Approver => {
    // Nobody decides their own request, also not for somebody else. A request has no amount.
    const grant = delegations.find(d => same(d.delegator, user.username) && isActiveOn(d, today) && covered(d, { money: false, amount: null }) && !isPerson(me, d.delegate));
    const standIn = grant && accounts.find(person => same(person.username, grant.delegate));
    if (standIn) return { name: user.name, standIn: standIn.name, until: grant.endDate };
    const away = leave.find(row => same(row.empName, user.name) || (!!text(row.email) && same(row.email, user.email)));
    return { name: user.name, ...(away ? { until: day(away.to) } : {}) };
  };
  const holders = (step: string, dept: unknown) => stepHolders(accounts, step, { requester: me.username, dept }).map(face);
  return { manager: holders(MANAGER, ''), heads: Object.fromEntries([...new Set(services.filter(s => !s.link).map(s => text(s.dept)))].map(dept => [dept, holders(DEPT_HEAD, dept)])) };
}

export interface LinkChoice { id: string; kind: 'Project' | 'Asset' | 'Request'; label: string }
/** Records this account may name in a request: projects it works on, assets in its name, requests it sent. */
export function linkChoices(db: SqlJsDatabase, me: Person): LinkChoice[] {
  const all = hasOrganizationAccess(me);
  const mine = (...values: unknown[]) => values.some(value => isPerson(me, value));
  const tasks = new Set(queryAll(db, 'project_tasks').filter(task => mine(task.assigneeUsername, task.assignee)).map(task => task.projectId));
  const projects = queryAll(db, 'projects').filter(row => !Number(row.isDeleted || 0) && !['Completed', 'Cancelled'].includes(text(row.status)))
    .filter(row => all || inDepartment(me, ...(isItProject(row) ? ['IT'] : ['Projects', 'Project Management'])) || tasks.has(row.id) || mine(row.pm, row.lead, row.owner, row.createdBy));
  const card = employeeOf(db, me);
  return [
    ...projects.map((row): LinkChoice => ({ id: `project:${row.id}`, kind: 'Project', label: text(row.name) || text(row.id) })),
    ...(card ? assetsHeldBy(db, text(card.id)) : []).map((row): LinkChoice => ({ id: `asset:${row.id}`, kind: 'Asset', label: [text(row.name), text(row.assetTag)].filter(Boolean).join(' · ') || text(row.id) })),
    ...requestRows(db).filter(r => r.serviceId && requestStage(r) !== 'Draft' && isPerson(me, r.submittedBy)).slice(-50).reverse().map((r): LinkChoice => ({ id: `request:${r.id}`, kind: 'Request', label: `${text(r.id)} · ${text(r.title)}` })),
  ];
}
