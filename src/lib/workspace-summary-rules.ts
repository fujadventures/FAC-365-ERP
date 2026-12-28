import { plural } from '@/components/ui/requestModel';
import { addDaysISO, isWorkingDay, type AttendancePolicy } from '@/lib/attendance';
import { weekStart } from '@/lib/workspace-rules';

/* The words of the summaries the ERP sends by itself, in both languages. No reading here. */

export interface Said { en: string; ar: string }
const SHOWN = 3;
const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MON_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const dayName = (iso: string, ar: boolean) => `${Number(iso.slice(8, 10))} ${(ar ? MON_AR : MON_EN)[Number(iso.slice(5, 7)) - 1]}`;
/** A name or title inside an Arabic line, in either script, keeps its own direction. */
export const own = (words: string, ar: boolean) => ar ? `\u2068${words}\u2069` : words;
/** The first few by name, the others as a number. */
const some = (names: string[], ar: boolean) => {
  const rest = names.length - SHOWN;
  return names.slice(0, SHOWN).join(ar ? '، ' : ', ') + (rest > 0 ? ar ? ` و${rest} غيرها` : ` and ${rest} more` : '');
};
const arTasks = (n: number) => plural(n, 'ar', 'مهمة واحدة', 'مهمتان', 'مهام', 'مهمة');
const arLate = (n: number) => `${arTasks(n)} ${n === 2 ? 'متأخرتان' : 'متأخرة'}`;

export function morningText({ late, due, approvals, meetings }: { late: number; due: number; approvals: number; meetings: { time: string; title: string }[] }): Said | null {
  if (!late && !due && !approvals && !meetings.length) return null;
  const work = [
    late ? `${late} ${late === 1 ? 'task is' : 'tasks are'} late` : '',
    due ? `${due} ${late ? '' : due === 1 ? 'task ' : 'tasks '}${due === 1 ? 'is' : 'are'} due today` : '',
    approvals ? `${approvals} ${approvals === 1 ? 'decision waits' : 'decisions wait'} for you` : '',
  ].filter(Boolean).join(', ');
  const workAr = [
    late ? arLate(late) : '', due ? `${arTasks(due)} ${due === 2 ? 'مطلوبتان' : 'مطلوبة'} اليوم` : '',
    approvals ? `${plural(approvals, 'ar', 'قرار واحد', 'قراران', 'قرارات', 'قرارًا')} بانتظارك` : '',
  ].filter(Boolean).join('، ');
  const list = (ar: boolean) => some(meetings.map(m => [m.time, m.title && own(m.title, ar)].filter(Boolean).join(' ')), ar);
  return {
    en: [work && work + '.', meetings.length ? `Meetings: ${list(false)}.` : ''].filter(Boolean).join(' '),
    ar: [workAr && workAr + '.', meetings.length ? `الاجتماعات: ${list(true)}.` : ''].filter(Boolean).join(' '),
  };
}

export function weeklyText({ done, late, away }: { done: number; late: { title: string; who: string }[]; away: { name: string; from: string; to: string }[] }): Said | null {
  if (!done && !late.length && !away.length) return null;
  const tasks = (ar: boolean) => some(late.map(item => `${own(item.title, ar)} (${own(item.who, ar)})`), ar);
  const people = (ar: boolean) => some(away.map(one => `${own(one.name, ar)} (${one.from === one.to ? dayName(one.from, ar) : `${dayName(one.from, ar)} ${ar ? 'إلى' : 'to'} ${dayName(one.to, ar)}`})`), ar);
  return {
    en: [`${done || 'No'} ${done > 1 ? 'tasks were' : 'task was'} finished last week.`, late.length ? `${late.length} ${late.length === 1 ? 'is' : 'are'} late now: ${tasks(false)}.` : '', away.length ? `On leave this week: ${people(false)}.` : ''].filter(Boolean).join(' '),
    ar: [done ? `أُنجز الأسبوع الماضي: ${arTasks(done)}.` : 'لم تُنجز أي مهمة الأسبوع الماضي.', late.length ? `${arLate(late.length)} الآن: ${tasks(true)}.` : '', away.length ? `في إجازة هذا الأسبوع: ${people(true)}.` : ''].filter(Boolean).join(' '),
  };
}

export function lateTaskText(items: { title: string; who: string; days: number }[]): Said {
  const list = (ar: boolean) => some(items.map(item => `${own(item.title, ar)} (${own(item.who, ar)}${ar ? '، ' : ', '}${plural(item.days, ar ? 'ar' : 'en', 'يوم واحد', 'يومان', 'أيام', 'يومًا', 'day', 'days')})`), ar);
  return {
    en: `${items.length === 1 ? 'A task you gave is late' : `${items.length} tasks you gave are late`}: ${list(false)}.`,
    ar: `${items.length === 1 ? 'مهمة كلّفت بها متأخرة' : `مهام كلّفت بها متأخرة (${items.length})`}: ${list(true)}.`,
  };
}

/** The first working day of its week, after the weekend days and holidays of HR Settings. */
export function firstWorkday(day: string, policy: AttendancePolicy): boolean {
  if (!isWorkingDay(day, policy)) return false;
  for (let d = weekStart(day); d < day; d = addDaysISO(d, 1)) if (isWorkingDay(d, policy)) return false;
  return true;
}
