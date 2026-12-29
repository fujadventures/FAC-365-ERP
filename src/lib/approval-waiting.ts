import { getDb, queryAll } from '@/lib/db';
import { getUsers } from '@/lib/user-store';
import { USERS } from '@/data/users';
import { DEPT_TO_MODULE } from '@/data/constants';
import { isGeneralManager, normalizeAccess } from '@/lib/access-policy';
import { mayDecideLetter, wroteLetter } from '@/lib/letter-rules';
import { unpack } from '@/lib/marketing-server';
import { gmFor } from '@/lib/leave-gm';
import { waitsForGm } from '@/lib/leave-policy';
import { departmentName } from '@/lib/org-rules';
import { approvalRows, managersOf as assetManagers, type Account } from '@/lib/asset-server';
import { reportRef } from '@/lib/it-plan-server';
import { waitingReports } from '@/lib/it-plan-report-server';
import { getAllRequests } from '@/app/api/sync/store';
import type { WaitingItem } from '@/lib/approval-engine';
import type { AdvancedLetter } from '@/types';

/**
 * Everything currently waiting on one person's decision, for the reminder job.
 * Covers the centre-wide request workflow, purchase requests and leave — the
 * decisions that wait on a named person. Each rule mirrors who the module
 * itself lets decide.
 */
const lastDate = (r: Record<string, unknown>) => {
  const h = Array.isArray(r.history) ? (r.history as { date?: string }[]) : [];
  return String((h.length ? h[h.length - 1]?.date : '') || r.date || r.submittedDate || r.createdDate || '');
};

export async function collectWaitingItems(): Promise<WaitingItem[]> {
  const people = [...(await getUsers().catch(() => [])), ...USERS]
    .filter((p, i, arr) => arr.findIndex(q => normalizeAccess(q.username) === normalizeAccess(p.username)) === i)
    .filter(p => String(p.status || 'Active') === 'Active');
  const managersOf = (module: string) => people.filter(p => String(p.role) === 'Manager' && DEPT_TO_MODULE[String(p.dept)] === module);
  const lineManagerOf = (username: string) => people.find(p => normalizeAccess(p.username) === normalizeAccess(username))?.managerUsername || '';
  const items: WaitingItem[] = [];

  for (const r of await getAllRequests() as Record<string, unknown>[]) {
    const status = String(r.status || '');
    const title = String(r.title || r.id);
    const since = lastDate(r);
    if (status === 'Pending Department Approval') {
      for (const m of managersOf(String(r.targetDept || ''))) {
        if (normalizeAccess(m.username) === normalizeAccess(r.submittedBy)) continue;
        items.push({ key: `request:${r.id}:dept:${m.username}`, escalationKey: `request:${r.id}:dept`, title, holder: m.username, since, priority: String(r.priority || ''), requestId: String(r.id) });
      }
    } else if (status === 'Pending Final Approval') {
      const lm = lineManagerOf(String(r.submittedBy || ''));
      if (lm) items.push({ key: `request:${r.id}:final`, title, holder: lm, since, priority: String(r.priority || ''), requestId: String(r.id) });
    }
  }

  const db = await getDb();
  for (const p of queryAll(db, 'purchase_requests')) {
    if (Number(p.isDeleted || 0) || String(p.status || '') !== 'Pending Manager Approval' || /"hold":\{/.test(String(p.data || ''))) continue;
    const requester = people.find(u => [u.username, u.name].map(normalizeAccess).includes(normalizeAccess(p.requester || p.requestedBy)));
    // Without a named manager, the managers of the requesting department decide.
    const heads = requester?.managerUsername ? [requester.managerUsername] : people.filter(u => String(u.role) === 'Manager' && departmentName(u.dept) === departmentName(p.dept) && u !== requester).map(u => u.username);
    for (const lm of heads) items.push({ key: `purchase:${p.id}${requester?.managerUsername ? '' : `:${lm}`}`, escalationKey: `purchase:${p.id}`, title: `Purchase request: ${String(p.item || p.desc || p.id)}`, holder: lm, since: String(p.createdDate || p.date || ''), link: '/finance/purchases' });
  }
  for (const l of queryAll(db, 'leave_requests')) {
    if (waitsForGm(l)) {
      const review = (() => { try { return (typeof l.hrReview === 'string' ? JSON.parse(l.hrReview) : l.hrReview) as { date?: string } | null; } catch { return null; } })();
      for (const m of gmFor(people, l.empName)) items.push({ key: `leave:${l.id}:gm:${m.username}`, escalationKey: `leave:${l.id}:gm`, title: `Leave in peak season: ${String(l.empName || '')} · ${String(l.type || '')}`, holder: m.username, since: String(review?.date || l.submittedDate || ''), link: '/hr/leave' });
      continue;
    }
    if (String(l.status || '') !== 'Pending') continue;
    for (const m of managersOf('hr')) {
      items.push({ key: `leave:${l.id}:${m.username}`, escalationKey: `leave:${l.id}`, title: `Leave request: ${String(l.empName || '')} · ${String(l.type || '')}`, holder: m.username, since: String(l.appliedDate || ''), link: '/hr/leave' });
    }
  }
  /* Assets: the named line manager, then the Assets managers. */
  for (const a of approvalRows(db)) {
    if (a.status !== 'Waiting') continue;
    const holders = a.stage === 'Supervisor' ? [String(a.currentApprover || '')] : assetManagers(people as Account[], [a.createdBy]).map(m => m.username);
    for (const holder of holders) {
      if (!holder || normalizeAccess(holder) === normalizeAccess(a.createdBy)) continue;
      items.push({ key: `asset:${a.id}:${holder}`, escalationKey: `asset:${a.id}`, title: `Asset ${String(a.type).toLowerCase()}: ${String(a.title || a.recordRef)}`, holder, since: String(a.createdAt || ''), link: '/assets/approvals' });
    }
  }
  /* IT plan reports wait on the person they were sent to. */
  for (const r of waitingReports(db)) items.push({ key: `it-plan:${r.id}:${r.sentAt}`, title: `IT plan report ${reportRef(String(r.period))}`, holder: String(r.approver), since: String(r.sentAt || ''), link: '/it/reports' });
  /* Administration letters (16 Dec 2026): a letter in review waits on its assigned manager
     (or the Administration managers when none is named); a returned letter waits on its author.
     Signature stays with the signing authority and is not chased here. */
  const userOf = (handle: unknown) => people.find(u => [u.username, u.name].map(normalizeAccess).includes(normalizeAccess(handle)));
  for (const stored of queryAll(db, 'admin_letters')) {
    // Direction, named approver and history travel in `data`; the columns alone made every incoming letter look like an outgoing one.
    const l = unpack(stored);
    if (String(l.direction || '') === 'Incoming' || l.archivedAt) continue;
    const status = String(l.status || '');
    const trail = (() => { try { return Array.isArray(l.auditTrail) ? l.auditTrail as { date?: string }[] : JSON.parse(String(l.auditTrail || '[]')); } catch { return []; } })();
    const since = String(trail?.[0]?.date || l.date || '');
    const title = `Letter ${String(l.letterNo || l.id)}: ${String(l.subject || '').slice(0, 80)}`;
    if (['Pending Manager Approval', 'Resubmitted', 'New'].includes(status)) {
      const named = userOf(l.managerAssignedTo);
      const letter = l as unknown as AdvancedLetter;
      const may = (list: typeof people) => list.filter(p => !wroteLetter(letter, p) && mayDecideLetter(letter, p));
      // The General Manager decides every letter; an older letter may still name somebody else.
      const chosen = named && isGeneralManager(named) ? may([named]) : [];
      for (const h of chosen.length ? chosen : may(people.filter(isGeneralManager))) {
        items.push({ key: `letter:${l.id}:review:${h.username}`, escalationKey: `letter:${l.id}:review`, title, holder: h.username, since, priority: String(l.priority || ''), link: '/administration/outgoing' });
      }
    } else if (status === 'Returned for Correction') {
      const author = userOf(l.createdBy) ?? userOf(l.createdByName);
      if (author) items.push({ key: `letter:${l.id}:returned`, title: `${title} (returned to you)`, holder: author.username, since, priority: String(l.priority || ''), link: '/administration/outgoing' });
    }
  }
  return items;
}
