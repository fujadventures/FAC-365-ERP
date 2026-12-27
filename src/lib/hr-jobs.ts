import { createHash } from 'node:crypto';
import type { Database as SqlJsDatabase } from 'sql.js';
import { hasOrganizationAccess, inDepartment, isSystemAdministrator, normalizeAccess } from '@/lib/access-policy';
import { getDb, queryAll } from '@/lib/db';
import { daysToExpiry } from '@/lib/employee-docs';
import { accountList, type Account } from '@/lib/exploration-server';
import { liveDocs, profileOf } from '@/lib/hr-profile';
import { papersOf, text } from '@/lib/hr-profile-rules';
import { dubaiToday } from '@/lib/marketing-server';
import { tell } from '@/lib/workspace-summaries';

/*
 * What HR does by itself once a day: tells a person when one of their papers is
 * about to end, and HR once for all of them. Each stage is told once for each
 * paper and end date, so a restart or a second run says nothing new.
 */
const STAGES = [7, 14, 30, 60];
const GONE = /inactive|terminated|resigned|left|deleted/i;
const PAPER_AR: Record<string, string> = { 'Emirates ID': 'الهوية الإماراتية', Passport: 'جواز السفر', 'Residence visa': 'تأشيرة الإقامة', 'Labour card': 'بطاقة العمل', 'Health insurance': 'التأمين الصحي' };
const dayName = (date: string, lang: 'en' | 'ar') => new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ar-AE-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z'));

interface Said { en: string; ar: string }
export interface PaperAlert { users: string[]; title: Said; said: Said; link: string; dedupeKey: string }

export function paperAlerts(db: SqlJsDatabase, accounts: Account[], today: string): PaperAlert[] {
  const docs = liveDocs(db);
  const due: { stage: string; key: string; alert: PaperAlert | null }[] = [];
  for (const employee of queryAll(db, 'employees')) {
    if (GONE.test(text(employee.status))) continue;
    const id = text(employee.id);
    const papers = papersOf(employee, profileOf(db, id).data, today).map(paper => ({ key: paper.key, name: paper.label, expiry: paper.expiry.slice(0, 10) }));
    // The scan of a paper that is already on the profile ends on the same day; it is not a second paper.
    const files = docs.filter(doc => text(doc.empId) === id).map(doc => ({ key: text(doc.id), name: text(doc.name) || text(doc.category), expiry: text(doc.expiryDate).slice(0, 10) }))
      .filter(doc => !papers.some(paper => paper.expiry && paper.expiry === doc.expiry));
    const account = accounts.find(user => text(employee.email) && normalizeAccess(user.email) === normalizeAccess(employee.email)) ?? accounts.find(user => normalizeAccess(user.name) === normalizeAccess(employee.name));
    for (const paper of [...papers, ...files]) {
      const days = daysToExpiry(paper.expiry, today);
      if (days === null || days > STAGES[STAGES.length - 1]) continue;
      const stage = days < 0 ? 'over' : String(STAGES.find(limit => days <= limit));
      const key = `hr-paper:${id}:${paper.key}:${paper.expiry}:${stage}`;
      due.push({ stage, key, alert: account ? {
        users: [account.username], title: days < 0 ? { en: 'A paper of yours has ended', ar: 'انتهت صلاحية إحدى وثائقك' } : { en: 'A paper of yours ends soon', ar: 'إحدى وثائقك تنتهي قريبًا' },
        said: { en: `${paper.name}, ${dayName(paper.expiry, 'en')}. Give HR the new one.`, ar: `${PAPER_AR[paper.name] || paper.name}، ${dayName(paper.expiry, 'ar')}. سلّم الوثيقة الجديدة للموارد البشرية.` },
        link: '/hr/self-service', dedupeKey: key,
      } : null });
    }
  }
  if (!due.length) return [];
  const alerts = due.flatMap(item => (item.alert ? [item.alert] : []));
  const desk = accounts.filter(user => inDepartment(user, 'HR', 'Human Resources') && !hasOrganizationAccess(user) && !isSystemAdministrator(user));
  const heads = desk.filter(user => normalizeAccess(user.role) === 'manager');
  const users = (heads.length ? heads : desk).map(user => user.username);
  if (users.length) {
    const over = due.filter(item => item.stage === 'over').length;
    alerts.push({
      users, title: { en: 'Employee papers to renew', ar: 'وثائق موظفين تحتاج تجديدًا' },
      said: { en: `${due.length} ${due.length === 1 ? 'paper' : 'papers'} to renew, ${over} already ended, the others within ${STAGES[STAGES.length - 1]} days.`, ar: `عدد الوثائق ${due.length}، منها ${over} منتهية، والباقي خلال ${STAGES[STAGES.length - 1]} يومًا.` },
      // A new line in the bell only when some paper reached its next stage.
      link: '/hr/documents', dedupeKey: `hr-papers:${createHash('sha256').update(due.map(item => item.key).sort().join('|')).digest('hex').slice(0, 24)}`,
    });
  }
  return alerts;
}

let ranOn = '';
export async function runHrDaily(today = dubaiToday()): Promise<number> {
  if (ranOn === today) return 0;
  const alerts = paperAlerts(await getDb(), await accountList(), today);
  let sent = 0;
  for (const alert of alerts) for (const user of alert.users) {
    try { if (await tell(user, 'hr', alert.title, alert.said, alert.link, alert.dedupeKey)) sent++; } catch (cause) { console.error('[hr] an alert was not saved:', cause instanceof Error ? cause.message : ''); }
  }
  ranOn = today;
  return sent;
}
let started = false;
/** Inside the ERP server: four minutes after it starts, then every hour; the work itself runs once a day. */
export function startHrJobs(every = 60 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = () => runHrDaily().catch(cause => console.error('[hr] daily checks failed:', cause));
  setTimeout(tick, 4 * 60 * 1000).unref?.();
  setInterval(tick, every).unref?.();
}
