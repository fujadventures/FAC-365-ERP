import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getDb, queryAll } from '@/lib/db';
import { canApprovePurchase, canProcessPurchase } from '@/lib/finance-purchase-posting';
import { isFinanceManager, isFinanceOperator, isMainManager, money } from '@/lib/event-finance';
import { isHrAdmin } from '@/lib/hr-roles';
import { activeDelegatorsFor, findProfile } from '@/lib/approval-engine';
import { currentStageId, normalizeConfig, projectReviewerActions, projectRolesForUser, stageById } from '@/lib/project-workflow';
import { parseProjectJson } from '@/lib/project-workspace';
import { getSettings } from '@/lib/settings-store';
import { expenseRows, financeSeat, managerSeat, records, tableRows } from '@/lib/marketing-server';
import { num } from '@/lib/marketing-rules';
import { eventRecords } from '@/lib/events-server';
import { DESTINATION_SEATS, destRecords } from '@/lib/destination-server';
import { FINANCE, HEAD, SUPERVISOR, WAITING } from '@/lib/destination-rules';
import { TRAINING_SEATS, trainingRecords } from '@/lib/training-server';
import { EXPLORATION_SEATS, expRecords } from '@/lib/exploration-server';
import { GM, STRATEGY, updateRows, OWNER as STRATEGY_OWNER } from '@/lib/strategy-rules';
import { dubaiToday } from '@/lib/marketing-server';
import { STRATEGY_SEATS, stRecords, strategyRows } from '@/lib/strategy-server';
import { HEAD as EXPLORATION_HEAD } from '@/lib/exploration-rules';
import { FINANCE as SERVICES_FINANCE, guideStage, HEAD as SERVICES_HEAD, permitStage, permitTitle } from '@/lib/services-rules';
import { SERVICES_SEATS, svcRecords } from '@/lib/services-server';
import { FINANCE as TRAINING_FINANCE, HEAD as TRAINING_HEAD, LINE as TRAINING_LINE, MAIN as TRAINING_MAIN } from '@/lib/training-rules';
import { approvalRows, isAssetsManager } from '@/lib/asset-server';
import type { Project } from '@/types';
import { departmentApiDenial, hasOrganizationAccess, inDepartment, isMarketingManager, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';

/**
 * The one place a person sees everything waiting on their decision.
 *
 * Every module already knows how to approve its own records; what was missing
 * was an answer to "what is on my desk?". Each block below therefore reuses
 * the predicate that the module's own action enforces, so the inbox can never
 * offer a decision the server would refuse - and never shows another
 * department's business.
 */

export const dynamic = 'force-dynamic';

type Actor = { username: string; name: string; role: string; dept: string };

export interface InboxItem {
  module: string;
  kind: string;
  id: string;
  title: string;
  amount: number | null;
  status: string;
  submittedBy: string;
  submittedAt: string;
  /** Where the decision is actually made, so the inbox never duplicates a form. */
  href: string;
  /** The record belongs to this account: the module will refuse their approval. */
  preparedByMe: boolean;
  /** Out of office: waiting on the person this account covers for. */
  onBehalfOf?: string;
}

const short = (value: unknown) => String(value ?? '').slice(0, 120);

function row(
  module: string, kind: string, record: Record<string, unknown>, href: string,
  fields: { title?: string; amount?: unknown; status?: string; by?: string; at?: string } = {},
): InboxItem {
  const amount = fields.amount === undefined ? null : Number(fields.amount);
  return {
    module, kind,
    id: short(record.id),
    title: short(fields.title || record.title || record.subject || record.description || record.purpose || record.item || record.name || record.id),
    amount: Number.isFinite(amount as number) ? amount : null,
    status: short(fields.status || record.status),
    submittedBy: short(fields.by || record.createdBy || record.requestedBy || record.submittedBy || record.requester || record.empName),
    submittedAt: short(fields.at || record.createdDate || record.submittedDate || record.date || record.requestedAt || record.submittedAt),
    href,
    preparedByMe: false,
  };
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const user = auth.user as Actor;
  const self = { username: auth.username, name: user?.name || '', role: user?.role || '', dept: user?.dept || '' };
  const items = await buildInbox(self);
  // Out of office (B4b): add what waits on the people this account covers for,
  // except their own records and this account's own records.
  const seen = new Set(items.map(i => `${i.kind}:${i.id}`));
  for (const name of await activeDelegatorsFor(auth.username)) {
    const p = await findProfile(name);
    if (!p) continue;
    const absent = { username: p.username, name: String((p as { name?: string }).name || ''), role: String(p.role || ''), dept: String(p.dept || '') };
    for (const item of await buildInbox(absent)) {
      if (item.preparedByMe || seen.has(`${item.kind}:${item.id}`)) continue;
      const by = normalizeAccess(item.submittedBy);
      if (by && (by === normalizeAccess(self.username) || by === normalizeAccess(self.name))) continue;
      seen.add(`${item.kind}:${item.id}`);
      items.push({ ...item, onBehalfOf: absent.name || absent.username });
    }
  }
  items.sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
  return NextResponse.json({ items, total: items.length, waitingOnMe: items.filter(item => !item.preparedByMe).length });
}

async function buildInbox(actor: Actor): Promise<InboxItem[]> {
  const admin = isSystemAdministrator(actor);
  const org = hasOrganizationAccess(actor);
  const db = await getDb();
  const items: InboxItem[] = [];
  const mine = (record: Record<string, unknown>) =>
    [record.createdBy, record.requestedBy, record.submittedBy, record.requester, record.employeeName]
      .some(value => normalizeAccess(value) === normalizeAccess(actor.username) || normalizeAccess(value) === normalizeAccess(actor.name));

  /* Events: Marketing reviews the event itself. */
  const marketingSeat = admin || isMarketingManager(actor);
  if (marketingSeat) {
    for (const event of queryAll(db, 'events')) {
      if (Number(event.softDeleted || 0)) continue;
      if (String(event.approvalStatus || '') !== 'Pending Review') continue;
      if (String(event.approvalStage || 'Marketing Review') !== 'Marketing Review') continue;
      const item = row('Events', 'Event approval', event, '/events/approvals', { title: short(event.title), amount: event.budget, by: short(event.eventManager || event.createdBy) });
      item.preparedByMe = mine(event);
      items.push(item);
    }
  }

  /* Marketing registers: the manager decides first, Finance signs a large campaign and new budget money. */
  const seats = { 'Marketing Manager': managerSeat(actor), Finance: financeSeat(actor) } as Record<string, boolean>;
  if (seats['Marketing Manager'] || seats.Finance) {
    const waiting = (kind: string, list: Record<string, unknown>[], status: string, title: (r: Record<string, unknown>) => unknown, amount?: (r: Record<string, unknown>) => number) => {
      for (const record of list) {
        const stage = String(record.stage || 'Marketing Manager');
        if (record.status !== status || Number(record.archived || 0) || !seats[stage]) continue;
        const item = row('Marketing', kind, record, '/marketing/approvals', {
          title: short(title(record)), amount: amount?.(record), status: `Awaiting ${stage}`, by: short(record.createdBy || record.owner || record.uploadedBy), at: short(record.submittedAt || record.createdAt || record.uploadDate),
        });
        item.preparedByMe = [record.createdBy, record.owner, record.uploadedBy, record.submittedBy].some(who => who && [actor.username, actor.name].some(me => normalizeAccess(me) === normalizeAccess(who)));
        items.push(item);
      }
    };
    waiting('Campaign', tableRows(db, 'campaigns'), 'Pending Approval', r => r.name, r => num(r.plannedBudget));
    waiting('Budget transfer', records(db, 'transfer'), 'Pending Approval', r => `${r.from} to ${r.to}`, r => num(r.amount));
    if (seats['Marketing Manager']) {
      waiting('Content', tableRows(db, 'social_posts'), 'Pending Approval', r => r.title);
      waiting('Media', tableRows(db, 'marketing_media'), 'Waiting approval', r => r.name);
      waiting('Audience', records(db, 'audience'), 'Pending Approval', r => r.name);
      waiting('Partner', tableRows(db, 'marketing_vendors'), 'Under review', r => r.name);
      waiting('Marketing expense', expenseRows(db).map(r => ({ ...r, stage: '' })), 'Submitted', r => r.vendor, r => num(r.amount));
    }
  }

  /* Event requests: a department asking for an event to be run. */
  if (admin || org || marketingSeat || inDepartment(actor, 'Events', 'Event Management')) {
    for (const request of queryAll(db, 'event_requests')) {
      if (!['Submitted', 'Under Review'].includes(String(request.status || ''))) continue;
      const item = row('Events', 'Event request', request, '/events/requests', { title: short(request.title), amount: request.estimatedBudget });
      item.preparedByMe = mine(request);
      items.push(item);
    }
  }

  /* Purchases and extra budget of an event wait on the seat named on the record. */
  const eventSeats: Record<string, boolean> = { 'Marketing Manager': marketingSeat, 'Finance Manager': isFinanceManager(actor) || seats.Finance, 'Main Manager': isMainManager(actor) };
  if (Object.values(eventSeats).some(Boolean)) {
    for (const [kind, label] of [['purchase', 'Event purchase'], ['budget-request', 'Event budget']] as const) {
      for (const record of eventRecords(db, kind)) {
        const seat = String(record.waitingFor || '');
        if (record.status !== 'Waiting approval' || !eventSeats[seat]) continue;
        const item = row('Events', label, record, '/events/approvals', { title: short(record.item || record.reason), amount: num(record.amount), status: `Awaiting ${seat}`, by: short(record.createdBy), at: short(record.waitingSince) });
        item.preparedByMe = mine(record);
        items.push(item);
      }
    }
  }

  /* Destinations: each record waits on one seat; the page keeps the same split. */
  const holds = (seat: string) => !!DESTINATION_SEATS[seat]?.(actor);
  if ([SUPERVISOR, HEAD, FINANCE].some(holds)) {
    const waits = (seat: string, kind: string, list: Record<string, unknown>[], title: (r: Record<string, unknown>) => string, amount?: (r: Record<string, unknown>) => number, owner: (r: Record<string, unknown>) => unknown = r => r.createdBy) => {
      if (!holds(seat)) return;
      for (const record of list) {
        const item = row('Destinations', kind, record, '/destination/approvals', { title: short(title(record)), amount: amount?.(record), status: `Awaiting ${seat}`, by: short(owner(record)), at: short(record.waitingSince || record.appealedAt || record.createdAt || record.createdDate) });
        item.preparedByMe = [record.createdBy, owner(record)].some(who => who && [actor.username, actor.name].some(me => normalizeAccess(me) === normalizeAccess(who)));
        items.push(item);
      }
    };
    const site = (r: Record<string, unknown>, what: unknown) => `${r.destName}: ${what}`;
    const open = (kind: string) => destRecords(db, kind).filter(r => r.status === WAITING);
    const fines = tableRows(db, 'fines');
    waits(SUPERVISOR, 'Fine', fines.filter(r => r.status === 'Issued' && !r.returnReason), r => site(r, r.violationCategory), r => num(r.amount), r => r.issuingOfficer);
    waits(HEAD, 'Appeal', fines.filter(r => r.status === 'Appealed'), r => site(r, r.violationCategory), r => num(r.amount), r => r.issuingOfficer);
    waits(HEAD, 'Work', tableRows(db, 'destination_work_orders').filter(r => r.status === 'Requested' && !Number(r.softDeleted || 0)), r => site(r, r.scopeOfWork), r => num(r.estimatedCost));
    waits(HEAD, 'Overtime', open('overtime'), r => `${r.rangerName}: ${r.hours} hours`, undefined, r => r.rangerName);
    waits(HEAD, 'Reopen site', open('reopen'), r => site(r, r.reason));
    waits(HEAD, 'Order', open('order'), r => site(r, `${r.quantity} ${r.item}`), r => num(r.cost));
    for (const seat of Object.keys(DESTINATION_SEATS)) waits(seat, 'Budget change', open('budget-change').filter(r => r.waitingFor === seat), r => String(r.line), r => num(r.amount));
  }

  /* Assets: the requester's line manager first, then the Assets manager. */
  const assetsManager = isAssetsManager(actor);
  for (const record of approvalRows(db)) {
    if (record.status !== 'Waiting') continue;
    if (record.stage === 'Supervisor' ? normalizeAccess(record.currentApprover) !== normalizeAccess(actor.username) : !assetsManager) continue;
    const item = row('Assets', `Asset ${String(record.type).toLowerCase()}`, record, '/assets/approvals', { title: short(record.title), amount: num(record.transactionValue) || undefined, status: `Awaiting ${record.stage}`, by: short(record.createdBy), at: short(record.createdAt) });
    item.preparedByMe = [record.createdBy, record.askedBy, record.empName].some(who => who && [actor.username, actor.name].some(me => normalizeAccess(me) === normalizeAccess(who)));
    items.push(item);
  }

  /* Training: a request waits for the person's own manager, then for Training; costs and transfers wait on a seat. */
  const same = (who: unknown) => !!who && [actor.username, actor.name].some(me => normalizeAccess(me) === normalizeAccess(who));
  const trainingItem = (kind: string, record: Record<string, unknown>, href: string, seat: string, title: string, amount?: number, owners: unknown[] = [record.createdBy]) => {
    const item = row('Training', kind, record, href, { title: short(title), amount, status: `Awaiting ${seat}`, by: short(owners.find(Boolean)), at: short(record.waitingSince || record.createdDate || record.createdAt) });
    item.preparedByMe = owners.some(same);
    items.push(item);
  };
  const trainingSeat = (seat: string) => !!TRAINING_SEATS[seat]?.(actor);
  for (const e of tableRows(db, 'training_enrollments')) {
    if (!['Requested', 'Manager approved'].includes(String(e.status))) continue;
    const line = e.waitingFor === TRAINING_LINE;
    if (line ? normalizeAccess(e.managerUser) !== normalizeAccess(actor.username) : e.waitingFor !== TRAINING_HEAD || !trainingSeat(TRAINING_HEAD)) continue;
    trainingItem('Enrolment', e, line ? '/my-training' : '/training/enrollments', String(e.waitingFor), `${e.studentName}: ${e.courseName}`, undefined, [e.studentName, e.createdBy]);
  }
  if (trainingSeat(TRAINING_HEAD)) for (const cost of tableRows(db, 'training_expenses')) if (cost.status === 'Pending') trainingItem('Cost', cost, '/training/budget', TRAINING_HEAD, String(cost.description), num(cost.amount));
  if ([TRAINING_HEAD, TRAINING_FINANCE, TRAINING_MAIN].some(trainingSeat)) for (const move of trainingRecords(db, 'transfer')) if (move.status === WAITING && trainingSeat(String(move.waitingFor))) trainingItem('Budget transfer', move, '/training/budget', String(move.waitingFor), `${move.from} to ${move.to}`, num(move.amount));
  if ([TRAINING_HEAD, TRAINING_FINANCE].some(trainingSeat)) for (const back of trainingRecords(db, 'refund')) if (back.status === WAITING && trainingSeat(String(back.waitingFor))) trainingItem('Refund', back, '/training/budget', String(back.waitingFor), `${back.who}: ${back.courseName}`, num(back.amount));

  /* Exploration: the plan's risk review, then its manager, then money. The same seats as its Approvals page. */
  const fieldItem = (kind: string, record: Record<string, unknown>, seat: string, title: unknown, amount?: unknown, owners: unknown[] = [record.createdBy]) => {
    if (!EXPLORATION_SEATS[seat]?.(db, actor)) return;
    const item = row('Exploration', kind, record, '/exploration/approvals', { title: short(title), amount: num(amount) || undefined, status: `Awaiting ${seat}`, by: short(record.createdBy), at: short(record.waitingSince || record.submittedAt || record.createdAt) });
    // Nobody signs their own request, nor twice on the same one.
    item.preparedByMe = [...owners, ...(Array.isArray(record.signed) ? record.signed : [])].some(same);
    items.push(item);
  };
  for (const m of tableRows(db, 'exploration_missions')) if (m.status === 'In approval') fieldItem('Mission plan', m, String(m.waitingFor), m.title, m.budget, [m.createdBy, m.teamLead]);
  for (const e of expRecords(db, 'equipment')) if (e.status === WAITING) fieldItem('Equipment', e, String(e.waitingFor), `${e.name} × ${e.quantity}`, e.amount);
  for (const r of expRecords(db, 'reroute')) if (r.status === WAITING) fieldItem('Re-route', r, EXPLORATION_HEAD, `${r.fromName} to ${r.siteName}`);
  for (const b of expRecords(db, 'budget-change')) if (b.status === WAITING) fieldItem('Budget transfer', b, String(b.waitingFor), `${b.from} to ${b.to}`, b.amount);
  for (const r of tableRows(db, 'exploration_reports')) if (r.status === 'Submitted') fieldItem('Field report', r, EXPLORATION_HEAD, `Report: ${r.missionName}`);

  /* Services: permits, guide licences and suspensions for its manager, then money. */
  const deskItem = (kind: string, record: Record<string, unknown>, page: string, seat: string, title: unknown, owners: unknown[], at: unknown, amount?: unknown) => {
    if (!SERVICES_SEATS[seat]?.(actor)) return;
    const item = row('Services', kind, record, '/services/' + page, { title: short(title), amount: num(amount) || undefined, status: `Awaiting ${seat}`, by: short(owners[0]), at: short(at) });
    item.preparedByMe = [...owners, ...(Array.isArray(record.signed) ? record.signed : [])].some(same);
    items.push(item);
  };
  for (const p of tableRows(db, 'permits')) if (permitStage(p, '') === 'Under review') deskItem('Permit', p, 'permits', SERVICES_HEAD, `${permitTitle(p)}: ${p.company}`, [p.createdBy], p.waitingSince || p.submittedDate);
  for (const g of tableRows(db, 'service_guides')) if (guideStage(g, '') === 'Applied' && !g.returnReason) deskItem('Guide licence', g, 'guides', SERVICES_HEAD, `${g.name}, ${g.company || ''}`, [g.createdBy], g.sentAt || g.registeredDate);
  for (const r of svcRecords(db, 'review')) if (r.status === 'Open') deskItem('Suspension review', r, 'inspections', SERVICES_HEAD, `${r.holder}: ${r.why}`, r.manual ? [r.createdBy] : [], r.since);
  for (const b of svcRecords(db, 'budget-change')) if (b.status === WAITING) deskItem('Budget transfer', b, 'my-budget', String(b.waitingFor), `${b.from} to ${b.to}`, [b.createdBy], b.waitingSince, b.amount);
  for (const i of svcRecords(db, 'invoice')) if (i.refundAsked && !i.refundedAt) deskItem('Refund', i, 'my-budget', SERVICES_FINANCE, `${i.payer}: ${i.title}`, [i.refundBy], i.refundAt, i.total);

  /* Strategy: plans, targets, figures and minutes wait on the page that decides them. */
  const planItem = (kind: string, record: Record<string, unknown>, page: string, seat: string, title: unknown, sender: unknown, amount?: unknown) => {
    if (seat === STRATEGY_OWNER ? !same(record.owner) : !STRATEGY_SEATS[seat]?.(actor)) return;
    const item = row('Strategy', kind, record, '/strategy/' + page, { title: short(title), amount: num(amount) || undefined, status: `Awaiting ${seat}`, by: short(sender), at: short(record.waitingSince || record.minutesAt || record.at || record.createdAt) });
    // The process owner may check their own process; every other seat needs somebody else.
    item.preparedByMe = seat !== STRATEGY_OWNER && [sender, ...(Array.isArray(record.signed) ? record.signed : [])].some(same);
    items.push(item);
  };
  if (Object.values(STRATEGY_SEATS).some(holds => holds(actor)) || tableRows(db, 'biz_processes').some(p => p.status === WAITING && same(p.owner)) || stRecords(db, 'review').some(r => r.minutesWaiting && same(r.chair))) {
    const today = dubaiToday();
    const plan = strategyRows(db, today);
    const named = (id: unknown) => { const found = [...plan.goals, ...plan.initiatives].find(entry => entry.id === id); return String(found?.title || found?.name || id); };
    for (const g of plan.goals) if (g.status === WAITING) planItem('Goal', g, 'goals', String(g.waitingFor), `${g.id} ${g.title}`, g.sentBy);
    for (const i of plan.initiatives) if (i.status === WAITING) planItem('Initiative', i, 'initiatives', String(i.waitingFor), `${i.id} ${i.name}`, i.sentBy, i.budget);
    for (const c of stRecords(db, 'change')) if (c.status === WAITING) planItem('Plan change', c, String(c.refId).startsWith('INI-') ? 'initiatives' : 'goals', String(c.waitingFor), `${named(c.refId)}: ${c.words}`, c.sentBy);
    for (const t of plan.targets) if (t.status === WAITING) planItem('KPI target', t, 'kpis-strategic', String(t.waitingFor), plan.kpis.find(k => k.id === t.kpiId)?.name, t.sentBy);
    if (STRATEGY_SEATS[STRATEGY](actor)) for (const u of updateRows(plan, today)) if (u.status === 'Submitted') planItem(u.kind, { id: u.id, at: u.at }, 'kpis-enter-readings', STRATEGY, u.name, u.by);
    for (const c of plan.criteria) if (c.status === WAITING) planItem('Excellence score', c, 'excellence', String(c.waitingFor), c.name, c.sentBy);
    for (const r of plan.risks) if (r.status === 'Escalated') planItem('Risk', { id: r.id, at: r.escalatedAt }, 'risks', GM, `${r.name}: ${r.escalateReason || ''}`, '');
    for (const p of plan.processes) if (p.status === WAITING) planItem('Process', p, 'processes', String(p.waitingFor), p.name, p.sentBy);
    for (const r of plan.reviews) if (r.minutesWaiting && (same(r.chair) || hasOrganizationAccess(actor))) {
      const item = row('Strategy', 'Minutes', r, '/strategy/reviews', { title: short(r.title), status: 'Awaiting the chair', by: short(r.minutesBy), at: short(r.minutesAt) });
      item.preparedByMe = same(r.minutesBy);
      items.push(item);
    }
  }

  /* Event money: the ceiling awaits the General Manager, advances move through
     Finance then the General Manager, and invoices wait on a verifier. */
  for (const allocation of queryAll(db, 'event_finance_allocations')) {
    if (String(allocation.status || '') !== 'Pending' || !isMainManager(actor)) continue;
    const event = queryAll(db, 'events').find(rowOf => String(rowOf.id) === String(allocation.eventId));
    const item = row('Event Finance', 'Budget release', {
      id: allocation.eventId, title: event?.title, createdBy: allocation.reviewedBy, createdDate: allocation.reviewDate,
    }, '/finance/event-finance', { amount: money(Number(allocation.amount)), status: 'Awaiting release' });
    items.push(item);
  }
  if (isFinanceManager(actor) || isMainManager(actor) || isFinanceOperator(actor) || admin) {
    for (const advance of queryAll(db, 'event_finance_advances')) {
      const status = String(advance.status || '');
      const wantsFinance = status === 'Requested' && (isFinanceManager(actor) || admin);
      const wantsManager = status === 'Verified' && (isMainManager(actor) || admin);
      if (!wantsFinance && !wantsManager) continue;
      const item = row('Event Finance', 'Cash advance', advance, '/finance/event-finance', {
        title: short(advance.purpose), amount: money(Number(advance.amount)),
        status: wantsFinance ? 'Awaiting Finance verification' : 'Awaiting General Manager approval',
      });
      item.preparedByMe = normalizeAccess(advance.requester) === normalizeAccess(actor.username);
      items.push(item);
    }
    for (const bill of queryAll(db, 'event_finance_bills')) {
      if (String(bill.status || '') !== 'Submitted') continue;
      if (!(isFinanceManager(actor) || inDepartment(actor, 'Finance', 'Accounting') || admin)) continue;
      const item = row('Event Finance', 'Invoice verification', bill, '/finance/event-finance', {
        title: short(bill.description), amount: money(Number(bill.amount)), status: 'Invoice awaiting verification',
      });
      item.preparedByMe = normalizeAccess(bill.uploadedBy) === normalizeAccess(actor.username);
      items.push(item);
    }
  }

  /* Purchasing: the manager's yes, then Finance placing the order. */
  for (const request of queryAll(db, 'purchase_requests')) {
    if (Number(request.isDeleted || 0)) continue;
    const status = String(request.status || '');
    const wantsManager = status === 'Pending Manager Approval' && canApprovePurchase(actor);
    const wantsFinance = status === 'Approved' && canProcessPurchase(actor);
    if (!wantsManager && !wantsFinance) continue;
    const item = row('Procurement', 'Purchase request', request, '/finance/purchases', {
      title: short(request.item || request.desc), amount: request.estCost,
      status: wantsManager ? 'Awaiting manager approval' : 'Approved, awaiting order',
    });
    item.preparedByMe = mine(request);
    items.push(item);
  }

  /* People: leave and service requests reach HR after the line manager. */
  const hrSeat = admin || isHrAdmin(actor) || inDepartment(actor, 'HR', 'Human Resources');
  if (hrSeat) {
    for (const leave of queryAll(db, 'leave_requests')) {
      if (String(leave.status || '') !== 'Pending') continue;
      const item = row('Human Resources', 'Leave request', leave, '/hr/leave', {
        title: `${short(leave.empName)} · ${short(leave.type)}`, status: 'Awaiting HR review', at: short(leave.appliedDate),
      });
      items.push(item);
    }
    for (const service of queryAll(db, 'hr_service_requests')) {
      if (String(service.status || '') !== 'Submitted') continue;
      items.push(row('Human Resources', 'Service request', service, '/hr/requests', { title: short(service.type), status: 'Awaiting HR' }));
    }
  }

  /* Projects: a project waits on the seat its approval stage names. */
  const projects = queryAll(db, 'projects').filter(project => !project.isDeleted);
  const staff = org || inDepartment(actor, 'Projects', 'Project Management');
  const reviewPage = !staff && inDepartment(actor, 'Finance', 'Accounting') ? '/projects/budget' : '/projects/approvals';
  if (projects.length) {
    const config = normalizeConfig(parseProjectJson((await getSettings()).projectWorkflowConfig, undefined));
    const reviewer = { ...actor, roles: projectRolesForUser(actor) };
    const scoped = Boolean(departmentApiDenial(actor, '/api/projects/workflow-config'));
    for (const record of projects) {
      const project = record as unknown as Project;
      if (!projectReviewerActions(project, reviewer, config, scoped).includes('Approve')) continue;
      const item = row('Projects', 'Project approval', record, reviewPage, {
        title: short(project.name), amount: project.estimatedBudget ?? project.budget, by: short(project.submittedBy || project.pm),
        status: 'Awaiting ' + (stageById(config, currentStageId(project))?.name || 'review'), at: short(project.submittedAt),
      });
      item.preparedByMe = mine(record);
      items.push(item);
    }
  }

  /* A change request waits on the managers who may decide it. */
  if (org || normalizeAccess(actor.role) === 'manager') {
    for (const change of queryAll(db, 'project_change_requests')) {
      if (!['Pending', 'Submitted', 'Under Review'].includes(String(change.status || ''))) continue;
      const project = projects.find(item => item.id === change.projectId);
      if (!staff && !(project?.dept && inDepartment(actor, String(project.dept)))) continue;
      const item = row('Projects', 'Change request', change, reviewPage, { title: short(change.title), amount: change.proposedBudget });
      item.preparedByMe = mine(change);
      items.push(item);
    }
  }

  /* Work reports: the manager signs off what their team submitted. */
  for (const report of queryAll(db, 'work_reports')) {
    if (String(report.status || '') !== 'Submitted') continue;
    if (!(org || normalizeAccess(report.managerUsername) === normalizeAccess(actor.username))) continue;
    items.push(row('Work Reports', 'Work report', report, '/work-report', {
      title: `${short(report.dept)} · ${short(report.periodKey)}`, status: 'Awaiting manager review', at: short(report.submittedAt),
    }));
  }

  return items;
}
