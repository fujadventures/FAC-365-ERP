import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb, queryAll } from '@/lib/db';
import { getSettings } from '@/lib/settings-store';
import { departmentApiDenial, hasOrganizationAccess, inDepartment, normalizeAccess } from '@/lib/access-policy';
import { normalizeConfig, projectReviewerActions, projectRolesForUser } from '@/lib/project-workflow';
import { activeDelegatorsFor } from '@/lib/approval-engine';
import { getUserByUsername } from '@/lib/user-store';
import { dubaiDate } from '@/lib/department-kpis';
import { parseProjectJson } from '@/lib/project-workspace';
import { inboxItems } from '@/lib/project-approval-inbox';
import type { Project } from '@/types';

/*
 * Projects approval inbox (Projects V2, Phase 1). Read only: decisions go to
 * /api/projects/review (projects, stage gates) and /api/projects/change-request.
 * "Waiting for me" uses the same reviewer rules as the review route, including
 * approvers this user covers through an active out-of-office delegation.
 */

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const [db, settings] = await Promise.all([getDb(), getSettings()]);
  let config;
  try { config = normalizeConfig(JSON.parse(settings.projectWorkflowConfig || 'null')); } catch { config = normalizeConfig(undefined); }
  const toActor = (u: { username: string; name?: string; role?: string; dept?: string }) => ({
    name: u.name || u.username, username: u.username, role: u.role || '', dept: u.dept || '', roles: projectRolesForUser(u),
  });
  const me = { ...auth.user, username: auth.username };
  const covered: { username: string; name?: string; role?: string; dept?: string }[] = [];
  for (const name of await activeDelegatorsFor(auth.username).catch(() => [] as string[])) {
    const p = await getUserByUsername(name).catch(() => null);
    if (p) covered.push({ ...p, username: (p as { username: string }).username });
  }
  const today = dubaiDate();
  const all = queryAll(db, 'projects').filter(p => !p.isDeleted);
  const fullAccess = hasOrganizationAccess(me) || inDepartment(me, 'Projects', 'Project Management');
  const ids = [auth.username, auth.user.name].map(normalizeAccess).filter(Boolean);
  const involved = (p: Record<string, unknown>) => fullAccess || ids.includes(normalizeAccess(p.pm)) || ids.includes(normalizeAccess(p.submittedBy));

  type Person = { username: string; name?: string; role?: string; dept?: string };
  const same = (a: Person, who: unknown) => !!who && [a.username, a.name].map(normalizeAccess).filter(Boolean).includes(normalizeAccess(who));
  /* Same rules as the route that takes each decision:
     closure -> /api/projects/review "Approve Closure" (final approver or project admin, no cover);
     change  -> /api/projects/change-request "decide" (Manager or Super Admin with access, never the raiser). */
  const closes = (a: Person) => { const r = projectRolesForUser(a); return r.includes('final-approver') || r.includes('project-admin'); };
  const decidesChange = (a: Person, p: Partial<Project>) => (a.role === 'Super Admin' || a.role === 'Manager')
    && (hasOrganizationAccess(a) || inDepartment(a, 'Projects', 'Project Management') || (normalizeAccess(a.role) === 'manager' && !!p.dept && inDepartment(a, String(p.dept))));
  const mayAct = (p: Partial<Project>, what: { kind: 'approval' | 'closure' | 'change'; change?: { requestedBy?: string } & Record<string, unknown> }) => {
    if (what.kind === 'closure') return { allowed: closes(me) && !departmentApiDenial(me, '/api/projects/workflow-config') };
    if (what.kind === 'change') {
      const raisers = [what.change?.requestedBy, what.change?.createdBy, what.change?.submittedBy];
      if (me.role !== 'Super Admin' && same(me, what.change?.requestedBy)) return { allowed: false };
      if (decidesChange(me, p)) return { allowed: true };
      const c = covered.find(x => !raisers.some(r => same(x, r)) && decidesChange(x, p));
      return c ? { allowed: true, onBehalfOf: c.name || c.username } : { allowed: false };
    }
    if (projectReviewerActions(p, toActor(me), config, Boolean(departmentApiDenial(me, '/api/projects/workflow-config'))).length) return { allowed: true };
    if ([p.submittedBy, p.pm].some(x => same(me, x))) return { allowed: false }; // no cover on your own project
    for (const c of covered) {
      const owners = [p.submittedBy, p.pm].map(normalizeAccess);
      if (owners.includes(normalizeAccess(c.username)) || owners.includes(normalizeAccess((c as { name?: string }).name))) continue;
      if (projectReviewerActions(p, toActor(c), config, Boolean(departmentApiDenial(c, '/api/projects/workflow-config'))).length) return { allowed: true, onBehalfOf: (c as { name?: string }).name || c.username };
    }
    return { allowed: false };
  };
  const monthAgo = new Date(Date.now() - 31 * 86400000).toISOString();
  const approvedRecently = (p: Record<string, unknown>) => {
    const h = parseProjectJson<{ action?: string; date?: string }[]>(p.workflowHistory, []);
    return Array.isArray(h) && h.some(s => s.action === 'Approve' && String(s.date || '') >= monthAgo) && ['approved', 'planned', 'in-progress'].includes(String(p.workflowStage));
  };
  const items = inboxItems({
    projects: all.map(p => p as never), today,
    changes: queryAll(db, 'project_change_requests').map(c => ({ ...c, title: c.title, costImpact: Number(c.proposedBudget || 0) }) as never),
    mayAct: (p, what) => mayAct(p as Partial<Project>, what as never),
    approvedRecently: p => approvedRecently(p as unknown as Record<string, unknown>),
  }).filter(i => i.status === 'Waiting for me' || involved(all.find(p => p.id === i.projectId) || {}));

  /* Raw fields the page needs to call the review route safely (expected stage, status, history length). */
  const guards = Object.fromEntries(all.filter(p => items.some(i => i.projectId === p.id)).map(p => [p.id, {
    stage: p.workflowStage || 'draft', status: p.status || '', historyLength: parseProjectJson<unknown[]>(p.workflowHistory, []).length || 0,
  }]));
  return NextResponse.json({ items, guards, coveringFor: covered.map(c => (c as { name?: string }).name || c.username) }, { headers: { 'Cache-Control': 'private, no-store' } });
}
