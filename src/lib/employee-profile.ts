/*
 * Employee profile: one read-only summary of an employee, built from the
 * tables the ERP already keeps (employee master, attendance, leave, KPI
 * scorecards, performance reviews, documents, assets, requests, activity and
 * payroll). The route decides who may read it; this file only shapes data.
 */
import type { Scorecard } from '@/lib/kpi-scorecard';
import type { RagTone } from '@/lib/strategy-kpi-rules';

export type Row = Record<string, unknown>;

export interface ProfileTables {
  employees: Row[];
  attendance: Row[];
  leaveRequests: Row[];
  leaveBalances: Row[];
  reviews: Row[];
  documents: Row[];
  assets: Row[];
  serviceRequests: Row[];
  docRequests: Row[];
  activities: Row[];
  payroll: Row[];
}

export interface ProfileOptions {
  /** Salary figures are included only for payroll staff and the employee themself. */
  includePay: boolean;
  /** Recent KPI scorecards, newest quarter first. */
  scorecards: Scorecard[];
  /** The employee whose job card this employee's card reports to, if any. */
  manager: Row | null;
  today?: string;
}

export interface LeaveBucket { key: string; label: string; total: number; used: number; pending: number; left: number }

export interface EmployeeProfile {
  employee: {
    id: string; name: string; role: string; dept: string; email: string; phone: string;
    status: string; nationality: string; visa: string; join: string; probationEnd: string;
    jobCode: string; avatar: string; description: string;
  };
  manager: { id: string; name: string; role: string } | null;
  tenure: string;
  kpi: {
    period: string;
    cardTitle: string;
    score: number | null;
    rag: RagTone;
    lines: { text: string; target: number | null; actual: number | null; achievement: number | null; status: string; rag: RagTone; direction: string }[];
    trend: { period: string; score: number | null }[];
  };
  review: { date: string; rating: string; kpiScore: number | null; targetsAchieved: number | null; targetsTotal: number | null; feedback: string; reviewer: string } | null;
  attendance: { month: string; present: number; late: number; absent: number; halfDay: number; overtimeHours: number; days: number; rate: number | null };
  leave: { year: string; buckets: LeaveBucket[]; next: { type: string; from: string; to: string; days: number } | null };
  documents: { total: number; expiringSoon: number; expired: number; items: { name: string; type: string; category: string; expiryDate: string; daysLeft: number | null }[] };
  assets: { id: string; name: string; tag: string; category: string }[];
  requests: { kind: string; type: string; status: string; date: string }[];
  activity: { type: string; description: string; date: string }[];
  pay: { period: string; basic: number; allowances: number; deductions: number; net: number; status: string } | null;
}

const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const lc = (v: unknown) => s(v).trim().toLowerCase();
const n = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
const day = (v: unknown) => s(v).slice(0, 10);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function parseJson<T>(v: unknown): T | null {
  if (v && typeof v === 'object') return v as T;
  try { return v ? JSON.parse(String(v)) as T : null; } catch { return null; }
}

export function daysBetween(from: string, to: string): number | null {
  const a = Date.parse(from.slice(0, 10)), b = Date.parse(to.slice(0, 10));
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86_400_000) : null;
}

/** "3 yrs 4 mo" from a join date; empty when the date is missing or in the future. */
export function tenureOf(join: string, today: string): string {
  const a = new Date(join.slice(0, 10)), b = new Date(today.slice(0, 10));
  if (!join || Number.isNaN(+a) || Number.isNaN(+b) || a > b) return '';
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months -= 1;
  const y = Math.floor(months / 12), m = months % 12;
  if (y === 0 && m === 0) return 'Under a month';
  return [y ? `${y} yr${y === 1 ? '' : 's'}` : '', m ? `${m} mo` : ''].filter(Boolean).join(' ');
}

const RATING_LABELS: Record<string, string> = { '5': 'Excellent', '4': 'Good', '3': 'Average', '2': 'Needs Improvement', '1': 'Needs Improvement' };
const ratingLabel = (r: Row) => s(r.overall) || RATING_LABELS[s(r.rating)] || s(r.rating);

const reviewDate = (r: Row) => day(r.reviewDate) || (n(r.year) && n(r.month) ? `${n(r.year)}-${String(n(r.month)).padStart(2, '0')}-01` : '');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Nov 2026" from a payroll row's month (a number or a name) and year. */
const payPeriod = (month: string, year: string) => [/^\d{1,2}$/.test(month) ? MONTHS[Number(month) - 1] || month : month, year].filter(Boolean).join(' ');

const OPEN_REQUEST = /^(pending|submitted|in progress|manager approved|hr reviewed|under review|open|new)$/i;

export function buildEmployeeProfile(empId: string, t: ProfileTables, opts: ProfileOptions): EmployeeProfile | null {
  const emp = t.employees.find(e => s(e.id) === empId);
  if (!emp) return null;
  const today = (opts.today || isoDay(new Date())).slice(0, 10);
  const mine = (rows: Row[]) => rows.filter(r => s(r.empId) === empId);
  const name = s(emp.name);

  // KPI scorecard: current quarter plus the trend of the recent ones (oldest first for a chart).
  const current = opts.scorecards[0];
  const kpi: EmployeeProfile['kpi'] = {
    period: current?.period || '',
    cardTitle: current?.card?.title || '',
    score: current?.summary.score ?? null,
    rag: current?.summary.rag ?? 'nu',
    lines: (current?.lines || []).map(l => ({ text: l.text, target: l.target, actual: l.actual, achievement: l.achievement, status: l.status, rag: l.rag, direction: l.direction })),
    trend: [...opts.scorecards].reverse().map(c => ({ period: c.period, score: c.summary.score })),
  };

  const reviews = mine(t.reviews).sort((a, b) => reviewDate(b).localeCompare(reviewDate(a)));
  const last = reviews[0];
  const review = last ? {
    date: reviewDate(last),
    rating: ratingLabel(last),
    kpiScore: n(last.kpiScore),
    targetsAchieved: n(last.targetsAchieved),
    targetsTotal: n(last.targetsTotal),
    feedback: s(last.managerFeedback) || s(last.achievements),
    reviewer: s(last.reviewedBy) || s(last.reviewer),
  } : null;

  // Attendance this calendar month.
  const month = today.slice(0, 7);
  const att = mine(t.attendance).filter(r => day(r.date).startsWith(month));
  const count = (st: string) => att.filter(r => lc(r.status) === st).length;
  const present = count('present'), late = count('late'), absent = count('absent'), halfDay = count('half day');
  const counted = present + late + absent + halfDay;
  const attendance = {
    month,
    present, late, absent, halfDay,
    overtimeHours: Math.round(att.reduce((sum, r) => sum + (n(r.overtime) || 0), 0) * 10) / 10,
    days: att.length,
    rate: counted ? Math.round(((present + late + halfDay * 0.5) / counted) * 100) : null,
  };

  // Leave: this year's balance row (or the newest one), and the next approved leave.
  const year = today.slice(0, 4);
  const balRows = mine(t.leaveBalances);
  const bal = balRows.find(r => s(r.year) === year) || balRows[0];
  const buckets: LeaveBucket[] = bal ? (['annual', 'sick', 'emergency'] as const).map(key => {
    const b = parseJson<{ total?: number; used?: number; pending?: number }>(bal[key]) || {};
    const total = Number(b.total) || 0, used = Number(b.used) || 0, pending = Number(b.pending) || 0;
    return { key, label: key[0].toUpperCase() + key.slice(1), total, used, pending, left: Math.max(0, total - used - pending) };
  }).filter(b => b.total > 0) : [];
  const startOf = (r: Row) => day(r.from) || day(r.startDate);
  const endOf = (r: Row) => day(r.to) || day(r.endDate);
  const nextLeave = mine(t.leaveRequests)
    .filter(r => s(r.status) === 'Approved' && endOf(r) >= today)
    .sort((a, b) => startOf(a).localeCompare(startOf(b)))[0];

  // Documents: active ones, nearest expiry first.
  const docs = mine(t.documents).filter(d => !/deleted|replaced|archived/i.test(s(d.status)) && !s(d.replacedBy));
  const docItems = docs.map(d => {
    const expiryDate = day(d.expiryDate);
    return { name: s(d.name) || s(d.type), type: s(d.type), category: s(d.category), expiryDate, daysLeft: expiryDate ? daysBetween(today, expiryDate) : null };
  }).sort((a, b) => (a.daysLeft ?? 1e9) - (b.daysLeft ?? 1e9));

  // Assets held: the asset register names the holder by name or id in one of three fields.
  const assets = t.assets
    .filter(a => !/disposed|retired/i.test(s(a.status)))
    .filter(a => [a.custodian, a.assignedEmp, a.assignedTo].some(v => { const x = lc(v); return !!x && (x === lc(name) || x === lc(empId)); }))
    .map(a => ({ id: s(a.id), name: s(a.name), tag: s(a.assetTag) || s(a.id), category: s(a.cat) }));

  const requests = [
    ...mine(t.serviceRequests).map(r => ({ kind: 'Service', type: s(r.type), status: s(r.status), date: day(r.submittedDate) })),
    ...mine(t.docRequests).map(r => ({ kind: 'Document', type: s(r.type) || s(r.subject), status: s(r.status), date: day(r.submittedDate) })),
    ...mine(t.leaveRequests).filter(r => s(r.status) !== 'Approved' && s(r.status) !== 'Rejected').map(r => ({ kind: 'Leave', type: s(r.type), status: s(r.status), date: day(r.submittedDate) || startOf(r) })),
  ].filter(r => OPEN_REQUEST.test(r.status)).sort((a, b) => b.date.localeCompare(a.date));

  const activity = mine(t.activities)
    .map(a => ({ type: s(a.type), description: s(a.description), date: day(a.date) }))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  let pay: EmployeeProfile['pay'] = null;
  if (opts.includePay) {
    const p = mine(t.payroll).sort((a, b) => `${s(b.year)}-${s(b.month).padStart(2, '0')}`.localeCompare(`${s(a.year)}-${s(a.month).padStart(2, '0')}`))[0];
    if (p) pay = { period: payPeriod(s(p.month), s(p.year)), basic: n(p.basic) || 0, allowances: n(p.allowances) || 0, deductions: n(p.deductions) || 0, net: n(p.netPay) || 0, status: s(p.status) };
  }

  const avatar = s(emp.avatar);
  return {
    employee: {
      id: empId, name, role: s(emp.role) || s(emp.designation), dept: s(emp.dept), email: s(emp.email), phone: s(emp.phone),
      status: s(emp.status), nationality: s(emp.nationality), visa: s(emp.visa), join: day(emp.join) || day(emp.joinDate),
      probationEnd: day(emp.probationEnd), jobCode: s(emp.jobCode),
      // Only image data URLs are passed on, so a stored value can never become a script URL.
      avatar: /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(avatar) ? avatar : '',
      description: s(emp.description),
    },
    manager: opts.manager ? { id: s(opts.manager.id), name: s(opts.manager.name), role: s(opts.manager.role) } : null,
    tenure: tenureOf(day(emp.join) || day(emp.joinDate), today),
    kpi,
    review,
    attendance,
    leave: { year: bal ? s(bal.year) || year : year, buckets, next: nextLeave ? { type: s(nextLeave.type), from: startOf(nextLeave), to: endOf(nextLeave), days: n(nextLeave.days) || 0 } : null },
    documents: {
      total: docItems.length,
      expiringSoon: docItems.filter(d => d.daysLeft !== null && d.daysLeft >= 0 && d.daysLeft <= 60).length,
      expired: docItems.filter(d => d.daysLeft !== null && d.daysLeft < 0).length,
      items: docItems,
    },
    assets,
    requests,
    activity,
    pay,
  };
}
