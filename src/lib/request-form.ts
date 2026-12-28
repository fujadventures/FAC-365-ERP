/**
 * Helpers for the New request form (RequestFormModal).
 * Everything here works from real request records: no fixed response times.
 */
import { reqGroup } from '@/components/ui/requestModel';

type Req = { targetDept?: string; category?: string; date?: string; resolvedDate?: string | null; status?: string; assignedTo?: string | null; assignedOfficer?: string | null; managerApproval?: string | null };

const DAY = 86400000;

/** Median days from submission to resolution for past requests of this type. Null below 3 finished requests. */
export function typicalDays(requests: Req[], dept: string, category: string): { days: number; count: number } | null {
  if (!dept || !category) return null;
  const spans = requests
    .filter(r => r.targetDept === dept && r.category === category && r.resolvedDate && r.date)
    .map(r => (Date.parse(String(r.resolvedDate).replace(' ', 'T')) - Date.parse(String(r.date).replace(' ', 'T'))) / DAY)
    .filter(d => Number.isFinite(d) && d >= 0)
    .sort((a, b) => a - b);
  if (spans.length < 3) return null;
  const mid = Math.floor(spans.length / 2);
  const median = spans.length % 2 ? spans[mid] : (spans[mid - 1] + spans[mid]) / 2;
  return { days: Math.max(1, Math.round(median)), count: spans.length };
}

/** Open (not finished) requests currently held by this employee. */
export function openLoad(requests: Req[], username: string): number {
  return requests.filter(r => (r.assignedTo === username || r.assignedOfficer === username) && reqGroup(r) !== 'done').length;
}

/** The date `days` calendar days from `from`, as yyyy-mm-dd in local time. */
export function isoInDays(days: number, from = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The next working day (Monday to Friday) on or after `days` calendar days from `from`. */
export function isoWorkingDay(days: number, from = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return isoInDays(0, d);
}

type Guide = { en: string; ar: string; outline: string };
const GUIDES: Record<string, Guide> = {
  'LPO Request': { en: 'Add the supplier, the items with quantities and the estimated amount in AED. Attach the quotation.', ar: 'أضف المورّد والأصناف والكميات والمبلغ التقديري بالدرهم، وأرفق عرض السعر.', outline: 'Supplier:\nItems and quantities:\nEstimated amount (AED):\nBudget line:\nReason:' },
  'Purchase Requisition': { en: 'List what to buy, how many, the estimated cost and why it is needed.', ar: 'اذكر ما يلزم شراؤه والكمية والتكلفة التقديرية وسبب الحاجة.', outline: 'Items and quantities:\nEstimated cost (AED):\nBudget line:\nReason:' },
  'Petty Cash Request': { en: 'Say what the cash is for, the amount in AED and when you need it.', ar: 'اذكر الغرض والمبلغ بالدرهم وموعد الحاجة إليه.', outline: 'Purpose:\nAmount (AED):\nNeeded by:' },
  'Payment Request': { en: 'Add the payee, the amount in AED, the invoice number and the due date.', ar: 'أضف المستفيد والمبلغ بالدرهم ورقم الفاتورة وتاريخ الاستحقاق.', outline: 'Payee:\nAmount (AED):\nInvoice number:\nDue date:' },
  'Expense Reimbursement': { en: 'List each expense with its date and amount, and attach the receipts.', ar: 'اذكر كل مصروف بتاريخه ومبلغه، وأرفق الإيصالات.', outline: 'Expenses (date, amount):\nTotal (AED):\nReason:' },
  'Technical Support': { en: 'Describe the problem, the device or system, and when it started.', ar: 'صف المشكلة والجهاز أو النظام ومتى بدأت.', outline: 'Device or system:\nWhat happens:\nSince when:' },
  'Hardware Request': { en: 'Say which device you need, for whom and why.', ar: 'اذكر الجهاز المطلوب ولمن وسبب الحاجة.', outline: 'Device:\nFor:\nReason:' },
  'System Access Request': { en: 'Name the system, the access level you need and why.', ar: 'اذكر النظام ومستوى الصلاحية المطلوب وسببه.', outline: 'System:\nAccess needed:\nReason:' },
  'Vehicle Request': { en: 'Add the trip date and time, the destination and the number of passengers.', ar: 'أضف تاريخ الرحلة ووقتها والوجهة وعدد الركاب.', outline: 'Trip date and time:\nDestination:\nPassengers:' },
  'Meeting Request': { en: 'Add the topic, the people to invite and the dates that suit you.', ar: 'أضف الموضوع والمدعوين والمواعيد المناسبة.', outline: 'Topic:\nAttendees:\nPreferred dates:' },
  'Leave Request': { en: 'Add the leave type, the dates and who covers your work.', ar: 'أضف نوع الإجازة والتواريخ ومن يغطي عملك.', outline: 'Leave type:\nFrom:\nTo:\nCovered by:' },
  'Salary Certificate': { en: 'Say who the certificate is addressed to and the language you need.', ar: 'اذكر الجهة الموجّه إليها الشهادة واللغة المطلوبة.', outline: 'Addressed to:\nLanguage:\nPurpose:' },
  'Event Request': { en: 'Add the event name, date, place and expected number of guests.', ar: 'أضف اسم الفعالية وتاريخها ومكانها وعدد الحضور المتوقع.', outline: 'Event:\nDate:\nPlace:\nExpected guests:' },
  'Asset Maintenance': { en: 'Name the asset, describe the fault and where it is now.', ar: 'اذكر الأصل وصف العطل ومكانه الحالي.', outline: 'Asset:\nFault:\nLocation:' },
};
const DEFAULT_GUIDE: Guide = { en: 'Explain what you need, why, and any deadline the receiving team should know.', ar: 'اشرح ما تحتاجه وسببه وأي موعد نهائي يجب أن يعرفه الفريق.', outline: 'What I need:\nWhy:\nDeadline:' };

export function requestGuide(category: string): Guide {
  return GUIDES[category] || DEFAULT_GUIDE;
}

/** Appends the outline for a category to whatever is already written. */
export function withOutline(text: string, category: string): string {
  const o = requestGuide(category).outline;
  return text.trim() ? `${text.replace(/\s+$/, '')}\n\n${o}` : o;
}
