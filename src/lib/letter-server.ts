import { randomBytes } from 'crypto';
import { INITIAL_LETTERS } from '@/data/administration';
import { adminLetterCodec, toAdvancedLetter } from '@/lib/admin-datasets';
import { actingProfiles, findProfile, pickApprover } from '@/lib/approval-engine';
import { isGeneralManager } from '@/lib/access-policy';
import { writeAudit } from '@/lib/audit-store';
import { getDb, queryAll, queryById, saveDb, upsert } from '@/lib/db';
import { issueDocumentNumber } from '@/lib/document-number';
import { answeredLetter, decidesLetter, letterSave, letterStage, mayDecideLetter, mayReadLetter, replyDays, sentToMe, wroteLetter, type LetterPerson } from '@/lib/letter-rules';
import { dubaiToday } from '@/lib/marketing-server';
import { operationalDocumentDate, operationalSeries } from '@/lib/operational-numbering';
import { addNotification } from '@/lib/notification-store';
import { departmentOf } from '@/lib/org-rules';
import { ruleOn } from '@/lib/office-rules';
import { countAuto, officeRecords } from '@/lib/office-store';
import { addWorkDays, workPolicy } from '@/lib/services-server';
import { getUsers } from '@/lib/user-store';
import { fillPay } from '@/lib/letter-print';
import type { AdvancedLetter } from '@/types';

type Row = Record<string, unknown>;
type Reader = LetterPerson & { username: string };
const TABLE = 'admin_letters';

/** Letters hold no money, so any cover except "leave only" and "money only" reaches them. */
export const coveredBy = async (who: Reader) => (await actingProfiles(who, { money: false, amount: null })).slice(1).map(entry => entry.actor);

/**
 * The letters this person may read, or null when letters are not open to them.
 * An approver from another department, or somebody who covers for one, sees the letters that wait for them;
 * every department sees the incoming letters given to it.
 */
export async function readableLetters(rows: Row[], who: Reader, closed: boolean): Promise<Row[] | null> {
  const covering = await coveredBy(who);
  const readable = rows.filter(row => {
    const letter = adminLetterCodec.fromRow(row);
    const mine = ['review', 'sign'].includes(letterStage(letter)) && decidesLetter(letter, who, covering);
    return mine || sentToMe(letter, who) || (!closed && mayReadLetter(letter, who));
  });
  return closed && !readable.length ? null : readable;
}

/** Tells the people a new or changed incoming letter is for. The words of a confidential letter stay out of the bell. */
async function tellReceivers(before: AdvancedLetter | null, letter: AdvancedLetter, by: Reader) {
  const users = (await getUsers()).filter(user => String(user.status || 'Active') === 'Active');
  const units = (one: AdvancedLetter | null) => [one?.respDept, ...(one?.copyTo ?? [])].filter(Boolean).map(unit => departmentOf(unit)?.module || unit);
  const asked = !!letter.instruction && letter.instruction !== before?.instruction;
  const fresh = asked ? units(letter) : units(letter).filter(unit => !units(before).includes(unit));
  const name = letter.isConfidential ? 'a confidential letter' : `"${letter.subject}"`;
  const tell = (user: { username: string }, message: string, link: string) =>
    user.username === by.username ? null : addNotification({ user: user.username, title: 'Incoming letter', message, link, type: 'letters', requestId: letter.id, dedupeKey: `letter-in:${letter.id}:${letter.rev}:${user.username}` }, by.username);
  for (const user of users) {
    const own = [user.username, user.name].includes(letter.assignTo || '') && (asked || letter.assignTo !== before?.assignTo);
    if (own || (user.role === 'Manager' && fresh.includes(departmentOf(user.dept)?.module || user.dept)))
      await tell(user, `${letter.letterNo}: ${name}${letter.instruction && !letter.isConfidential ? ` · ${letter.instruction}` : ''}`, '/approvals-inbox');
    else if (!before && isGeneralManager(user)) await tell(user, `${letter.letterNo}: ${name} was received and waits for your instruction.`, `/administration/incoming?open=${encodeURIComponent(letter.id)}`);
  }
}

/** Saves letters one by one. A refused letter comes back with the stored version, or null when the reader may not see it. */
export async function saveLetters(list: Row[], who: Reader) {
  const db = await getDb();
  const savedRows: Row[] = [];
  const rejected: { id: unknown; reason: string; status: number; row: Row | null }[] = [];
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  for (const row of list) {
    const id = String(row?.id || '');
    if (!id) continue;
    const held = queryById(db, TABLE, id) as Row | null;
    const stored = held ? adminLetterCodec.fromRow(held) : null;
    const next = adminLetterCodec.fromRow(row);
    const deciding = !!stored && (next.status !== stored.status || (next.signatures?.length ?? 0) > (stored.signatures?.length ?? 0));
    const picked = deciding && !wroteLetter(stored, who)
      ? await pickApprover(who, person => mayDecideLetter(stored, person), [stored.createdBy, stored.createdByName], { module: 'Administration', id, money: false }) : null;
    const covering = picked?.onBehalfOf ? [picked.profile] : [];
    const visible = !stored || mayReadLetter(stored, who) || sentToMe(stored, who) || decidesLetter(stored, who, covering);
    const refuse = (reason: string, status: number) => rejected.push({ id, reason, status, row: visible ? held : null });

    if (!visible) { refuse('This letter is confidential.', 403); continue; }
    if (row.isDeleted) { refuse('Official letters stay on file. Archive the letter instead.', 409); continue; }

    if (!stored) {
      // The old register is loaded by the first browser that opens an empty system: use the ERP's own copy of it.
      const old = INITIAL_LETTERS.find(letter => letter.id === id);
      if (old) {
        if (upsert(db, TABLE, adminLetterCodec.toRow(toAdvancedLetter(old)))) savedRows.push(queryById(db, TABLE, id) as Row);
        continue;
      }
    }
    const verdict = letterSave(stored, next, { who, covering, now, today: dubaiToday() });
    if ('error' in verdict) { refuse(verdict.error, verdict.status); continue; }
    const { letter, action } = verdict;

    const waits = letter.direction === 'Outgoing' && letterStage(letter) === 'review';
    if (waits && (action || letter.managerAssignedTo !== stored?.managerAssignedTo)) {
      // Every letter waits for the General Manager, whoever the writer's page named.
      const named = letter.managerAssignedTo ? await findProfile(letter.managerAssignedTo) : null;
      if (!named || !mayDecideLetter(letter, named)) {
        const top = (await getUsers()).find(user => isGeneralManager(user) && String(user.status || 'Active') === 'Active');
        if (!top) { refuse('There is no General Manager account yet. Add it in the user accounts first.', 409); continue; }
        letter.managerAssignedTo = top.username;
      }
    }
    const rules = officeRecords(db, 'rule');
    if (letter.direction === 'Incoming' && letter.assignTo && !letter.dueDate && ruleOn(rules, 'reply-date')) {
      letter.dueDate = addWorkDays(dubaiToday(), replyDays(letter.priority), workPolicy(db));
      countAuto(db, 'reply-date', 1, dubaiToday(), new Date().toISOString());
    }
    if (action === 'Signed') {
      const paid = fillPay(db, letter.body || '', dubaiToday());
      if (paid === null) { refuse('Human Resources has no salary on file for this employee. Return the letter for correction.', 409); continue; }
      // A letter that names a salary is confidential from the moment the figure is in it.
      if (paid !== letter.body) Object.assign(letter, { body: paid, isConfidential: true });
    }
    if (letter.signatures?.length && !letter.checkCode) letter.checkCode = randomBytes(12).toString('hex');
    // The table's own numbering uses the same key, so the letter gets one number.
    if (!stored) letter.letterNo = issueDocumentNumber(db, operationalSeries(TABLE, 'LTR', { direction: letter.direction }), operationalDocumentDate({ date: letter.date }), `${TABLE}:${id}`);
    const fields = adminLetterCodec.toRow(letter);
    // Other modules write the category and notes columns; the letter pages do not know them.
    if (stored && !(letter as { category?: string }).category) delete fields.category;
    if (!upsert(db, TABLE, fields)) { refuse('The letter could not be saved.', 409); continue; }
    savedRows.push(queryById(db, TABLE, id) as Row);
    if (letter.direction === 'Incoming') await tellReceivers(stored, letter, who);
    if (action === 'Sent' && ruleOn(rules, 'link-reply')) {
      const first = answeredLetter(letter, queryAll(db, TABLE).filter(item => !item.isDeleted).map(item => adminLetterCodec.fromRow(item)));
      if (first && !['Completed', 'Archived', 'Rejected'].includes(first.status)) {
        const entry = { id: `${first.id}-${Number(first.rev || 0) + 1}`, letterId: first.id, action: 'Answered', user: who.username, userName: who.name || who.username, date: now, details: letter.letterNo };
        if (upsert(db, TABLE, adminLetterCodec.toRow({ ...first, status: 'Completed', sentDate: dubaiToday(), rev: Number(first.rev || 0) + 1, auditTrail: [entry, ...(first.auditTrail ?? [])] }))) {
          savedRows.push(queryById(db, TABLE, first.id) as Row);
          countAuto(db, 'link-reply', 1, dubaiToday(), new Date().toISOString());
        }
      }
    }
    if (action) await writeAudit({ action: `Letter ${action.toLowerCase()}`, actor: who.username, module: 'administration', target: id, details: [letter.letterNo, picked?.onBehalfOf ? `on behalf of ${picked.onBehalfOf}` : ''].filter(Boolean).join(' · ') });
  }
  if (savedRows.length) saveDb();
  return { savedRows, rejected };
}
