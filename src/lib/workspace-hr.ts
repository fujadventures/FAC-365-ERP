import { bySoonest, CHANGE_FIELDS, masked, needsAction, text, type DetailChange, type Paper, type Rec } from '@/lib/hr-profile-rules';
import { dayAfter, type Tone } from '@/lib/workspace-rules';

/*
 * My HR & Pay: one person's leave, payslips, documents and details as one list.
 * It is built from the profile snapshot of the person who is signed in and from
 * nothing else, so another person's pay or leave cannot get in. No database here.
 */

export type HrKind = 'Leave' | 'Payslip' | 'Document' | 'My details';
export interface HrItem {
  id: string; kind: HrKind; title: string; ref: string;
  /** First and last day, or the day a paper expires in `to`. `month` is "YYYY-MM" of a payslip. */
  from: string; to: string; month?: string; days?: number; pay?: number; value?: string;
  updated: string; status: string; tone: Tone; pending: boolean;
  /** Can be downloaded. */
  docId?: string;
  /** Can still be withdrawn. */
  leaveId?: string;
  /** A detail that needs an update. */
  due?: boolean;
  lines: [string, string][]; steps: { title: string; by: string; at: string }[];
}
export interface LeaveBucket { key: string; label: string; total: number; used: number; pending: number; left: number }
export interface HrPage {
  today: string; linked: boolean; id: string; name: string; items: HrItem[]; balance: LeaveBucket[]; year: string;
  counts: { lettersOpen: number; ready: number; toUpdate: number; leaveWaiting: number }; lastPay: { net: number; month: string } | null;
  /** The present values, to fill the form for a change. */
  details: Record<string, string>; changeOpen: boolean;
}

const parse = (value: unknown): Rec => {
  if (value && typeof value === 'object') return value as Rec;
  try { const found = JSON.parse(text(value) || '{}'); return found && typeof found === 'object' ? found : {}; } catch { return {}; }
};
const LEAVE_TONE: Record<string, Tone> = { Pending: 'at', 'Manager Approved': 'in', 'HR Reviewed': 'in', Approved: 'ok', Rejected: 'cr', Withdrawn: 'nu' };
const PAPER_TONE: Record<string, Tone> = { Valid: 'ok', 'No Expiry': 'ok', 'Expiring Soon': 'at', Expiring: 'at', Expired: 'cr', Missing: 'at', 'No date': 'at' };
const ASKED_TONE = (status: string): Tone => /reject/i.test(status) ? 'cr' : /complete|approved$|closed/i.test(status) && status !== 'Manager Approved' ? 'ok' : /pending|draft/i.test(status) ? 'at' : 'in';
const closed = (status: string) => /^(completed|closed|rejected|cancelled)$/i.test(status);
const monthOf = (row: Rec) => {
  const raw = text(row.month);
  const full = /^(\d{4})-(\d{1,2})/.exec(raw);
  const names = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const month = full ? Number(full[2]) : Number(raw) || names.indexOf(raw.slice(0, 3).toLowerCase()) + 1;
  return month ? `${full ? full[1] : text(row.year)}-${String(month).padStart(2, '0')}` : text(row.year);
};
const aed = (value: unknown) => 'AED ' + (Number(value) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });

export function leaveBuckets(balance: Rec | null): LeaveBucket[] {
  if (!balance) return [];
  return ([['annual', 'Annual leave'], ['sick', 'Sick leave'], ['emergency', 'Emergency leave'], ['unpaid', 'Unpaid leave']] as const).map(([key, label]) => {
    const bucket = parse(balance[key]);
    const [total, used, pending] = [bucket.total, bucket.used, bucket.pending].map(n => Number(n) || 0);
    return { key, label, total, used, pending, left: Math.max(0, total - used - pending) };
  });
}

const GROUPS: [string, string[]][] = [
  ['Personal contact', ['personalPhone', 'personalEmail', 'address']], ['Emergency contact', ['emergencyName', 'emergencyRelation', 'emergencyPhone']], ['Bank account', ['bankName', 'iban']],
];

/** `snapshot` is what /api/hr/employee-profile gives the person about their own record. */
export function hrPage(snapshot: Rec, withdrawn: string): HrPage {
  const rows = (key: string) => (Array.isArray(snapshot[key]) ? snapshot[key] : []) as Rec[];
  const employee = parse(snapshot.employee);
  const profile = parse(snapshot.profile);
  const bank = parse(snapshot.bank);
  const today = text(snapshot.today);
  const details: Record<string, string> = Object.fromEntries(Object.keys(CHANGE_FIELDS).map(key => [key, text(key === 'phone' ? employee.phone : key in bank ? bank[key] : profile[key])]));
  const items: HrItem[] = [];

  for (const row of rows('leaves')) {
    const [manager, hr, gm] = [parse(row.managerApproval), parse(row.hrReview), parse(row.gmApproval)];
    const back = text(manager.note) === withdrawn;
    const status = back ? 'Withdrawn' : text(row.status) || 'Pending';
    const last = gm.by ? gm : hr.by ? hr : manager;
    items.push({
      id: 'leave:' + row.id, kind: 'Leave', title: text(row.type), ref: text(row.id), from: text(row.from), to: text(row.to), days: Number(row.days) || 0,
      updated: text(last.date) || text(row.submittedDate), status, tone: LEAVE_TONE[status] ?? 'nu', pending: ['Pending', 'Manager Approved', 'HR Reviewed'].includes(status), ...(status === 'Pending' ? { leaveId: text(row.id) } : {}),
      lines: ([['Reason', text(row.reason)], ['Answer', back ? '' : text(last.note)], ['Back at work', dayAfter(text(row.to))]] as [string, string][]).filter(([, value]) => value),
      steps: [{ title: 'Asked', by: text(row.submittedBy), at: text(row.submittedDate) },
        ...(manager.by ? [{ title: back ? 'Withdrawn' : status === 'Rejected' && !hr.by ? 'Rejected' : 'Manager approved', by: text(manager.by), at: text(manager.date) }] : []),
        ...(hr.by ? [{ title: status === 'Rejected' && !gm.by ? 'Rejected' : 'HR approved', by: text(hr.by), at: text(hr.date) }] : []),
        ...(gm.by ? [{ title: status === 'Rejected' ? 'Rejected' : 'General Manager approved', by: text(gm.by), at: text(gm.date) }] : [])],
    });
  }

  // A payslip exists for the person only after payroll released it; a draft is payroll's own work.
  const pay = rows('payroll').filter(row => ['Processed', 'Released', 'Paid'].includes(text(row.status))).map(row => ({ row, month: monthOf(row) })).sort((a, b) => b.month.localeCompare(a.month));
  for (const { row, month } of pay) items.push({
    id: 'pay:' + row.id, kind: 'Payslip', title: 'Payslip', ref: '', from: '', to: '', month, pay: Number(row.netPay) || 0, updated: text(row.paymentDate), status: row.status === 'Paid' ? 'Paid' : 'Released', tone: row.status === 'Paid' ? 'ok' : 'in', pending: false,
    lines: ([['Basic salary', row.basic], ['Allowances', row.allowances], ['Overtime', row.overtime], ['Bonus', row.bonus], ['Deductions', row.deductions], ['Net pay', row.netPay]] as [string, unknown][]).map(([label, value]) => [label, aed(value)]), steps: [],
  });

  for (const row of rows('documents')) {
    const status = text(row.status);
    items.push({
      id: 'doc:' + row.id, kind: 'Document', title: text(row.name) || text(row.category), ref: text(row.docNumber), from: text(row.issueDate), to: text(row.expiryDate), updated: text(row.uploadDate), status, tone: PAPER_TONE[status] ?? 'nu', pending: false, docId: text(row.id),
      lines: ([['Category', text(row.category)], ['Added by', text(row.uploadedBy)]] as [string, string][]).filter(([, value]) => value), steps: [],
    });
  }
  const changes = rows('changes') as unknown as DetailChange[];
  for (const row of rows('requests')) {
    const status = text(row.status) || 'Pending';
    const change = changes.find(item => item.requestId === row.id);
    items.push({
      id: 'ask:' + row.id, kind: row.type === 'Data Update' ? 'My details' : 'Document', title: text(row.type), ref: text(row.ref), from: '', to: '', updated: text(row.completedDate) || text(row.submittedDate), status, tone: ASKED_TONE(status), pending: !closed(status),
      lines: change ? change.fields.map((field): [string, string] => [field.label, `${(field.key === 'iban' ? masked(field.was) : field.was) || 'Not set'} → ${(field.key === 'iban' ? masked(field.now) : field.now) || 'Not set'}`])
        : ([['Details', text(row.details)], ['Answer', text(row.answer)]] as [string, string][]).filter(([, value]) => value),
      steps: [{ title: 'Asked', by: text(row.submittedBy), at: text(row.submittedDate) }, ...(text(row.completedDate) ? [{ title: status === 'Rejected' ? 'Rejected' : 'Completed', by: 'HR', at: text(row.completedDate) }] : [])],
    });
  }

  for (const paper of ([...rows('papers')] as unknown as Paper[]).sort(bySoonest)) {
    const due = needsAction(paper) || paper.state === 'Missing' || paper.state === 'No date';
    items.push({ id: 'paper:' + paper.key, kind: 'My details', title: paper.label, ref: '', from: '', to: paper.expiry, value: masked(paper.number), updated: '', status: paper.state, tone: PAPER_TONE[paper.state] ?? 'nu', pending: false, due, lines: paper.number ? [['Number', paper.number]] : [], steps: [] });
  }
  for (const [title, keys] of GROUPS) {
    const missing = keys.filter(key => !details[key]);
    items.push({
      id: 'group:' + title, kind: 'My details', title, ref: '', from: '', to: '', value: title === 'Bank account' ? masked(details.iban) : '', updated: title === 'Bank account' ? text(bank.reviewedAt).slice(0, 10) : '', status: missing.length ? 'Missing' : 'On record', tone: missing.length ? 'at' : 'ok', pending: false, due: missing.length > 0,
      lines: keys.map(key => [CHANGE_FIELDS[key], (key === 'iban' ? masked(details[key]) : details[key]) || 'Not set']), steps: [],
    });
  }

  // What waits first, then what needs an update, then the newest.
  const rank = (item: HrItem) => item.pending ? 0 : item.due ? 1 : 2;
  const when = (item: HrItem) => item.updated || item.month || item.from;
  return {
    today, linked: true, id: text(employee.id), name: text(employee.name), items: items.sort((a, b) => rank(a) - rank(b) || when(b).localeCompare(when(a))), balance: leaveBuckets(snapshot.balance as Rec | null), year: today.slice(0, 4),
    counts: {
      lettersOpen: items.filter(item => item.id.startsWith('ask:') && item.kind === 'Document' && item.pending).length, ready: items.filter(item => item.docId).length,
      toUpdate: items.filter(item => item.due).length, leaveWaiting: items.filter(item => item.kind === 'Leave' && item.pending).length,
    },
    lastPay: pay[0] ? { net: Number(pay[0].row.netPay) || 0, month: pay[0].month } : null, details, changeOpen: changes.length > 0,
  };
}
