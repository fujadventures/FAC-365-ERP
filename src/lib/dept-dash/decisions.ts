import { ORGANIZATION_AR } from '@/i18n/organization-ar';
import type { InboxItem } from '@/lib/approval-inbox';
import { departmentOf } from '@/lib/org-rules';
import { ageDays, day, DECIDE, type DeptData, type DeptDecision, L, LATE_AFTER, openAt, REVIEW, sortDecisions } from './core';

/*
 * "Needs your decision" for one reader. Approvals come from the approval inbox,
 * so a dashboard never offers a decision the server would refuse. A few things a
 * department manager must act on are not approvals (a ticket nobody has, a late
 * work order); those stay from the dashboard itself, for its managers only.
 */
const MODULES: Record<string, string[]> = {
  Events: ['events'], 'Event Finance': ['events', 'finance'], Marketing: ['marketing'], Destinations: ['destination'], Assets: ['assets'], Training: ['training'],
  Exploration: ['exploration'], Services: ['services'], Strategy: ['strategy'], Procurement: ['finance'], Finance: ['finance'], 'Human Resources': ['hr'], Administration: ['administration'], Projects: ['projects'],
};
/** Dashboard items the inbox does not know, by the start of their key. */
const OWN: Record<string, RegExp> = { it: /./, marketing: /^mr/, assets: /^wo/, administration: /^ai/, destination: /^in/, projects: /^pc/, finance: /^(lpo|pay)/ };

export const belongs = (item: Pick<InboxItem, 'module' | 'dept'>, dept: string) => !!MODULES[item.module]?.includes(dept) || (!!item.dept && departmentOf(item.dept)?.module === dept);

/** @param manages the reader manages this department, or the organisation. */
export function personDecisions(data: DeptData, inbox: InboxItem[], manages = false): DeptData {
  const approvals = inbox.filter(item => !item.preparedByMe && belongs(item, data.dept)).map((item): DeptDecision => {
    const late = ageDays(item.submittedAt, data.today) > LATE_AFTER;
    return {
      key: item.key || `${item.module}|${item.kind}|${item.id}`, title: L(`${item.kind} · ${item.title}`, `${ORGANIZATION_AR[item.kind] || item.kind} · ${item.title}`),
      meta: [item.amount ? `AED ${Math.round(item.amount).toLocaleString('en-US')}` : '', item.title.includes(item.submittedBy) ? '' : item.submittedBy, item.onBehalfOf ? `↪ ${item.onBehalfOf}` : ''].filter(Boolean).join(' · '),
      date: day(item.submittedAt), waits: ageDays(item.submittedAt, data.today), late, go: openAt(item.href, item.id), action: item.decide ? DECIDE : REVIEW, ...(item.decide ? { decide: item.decide } : {}), tone: late ? 'red' : 'amb',
    };
  });
  const own = manages ? data.decisions.filter(item => OWN[data.dept]?.test(item.key)) : [];
  return { ...data, manages, decisions: sortDecisions([...approvals, ...own]) };
}
