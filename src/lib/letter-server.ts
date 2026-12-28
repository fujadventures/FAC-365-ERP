import { INITIAL_LETTERS } from '@/data/administration';
import { adminLetterCodec, toAdvancedLetter } from '@/lib/admin-datasets';
import { actingProfiles, findProfile, pickApprover } from '@/lib/approval-engine';
import { writeAudit } from '@/lib/audit-store';
import { getDb, queryById, saveDb, upsert } from '@/lib/db';
import { issueDocumentNumber } from '@/lib/document-number';
import { decidesLetter, letterSave, letterStage, mayDecideLetter, mayReadLetter, wroteLetter, type LetterPerson } from '@/lib/letter-rules';
import { dubaiToday } from '@/lib/marketing-server';
import { operationalDocumentDate, operationalSeries } from '@/lib/operational-numbering';
import type { AdvancedLetter } from '@/types';

type Row = Record<string, unknown>;
type Reader = LetterPerson & { username: string };
const TABLE = 'admin_letters';

/** Letters hold no money, so any cover except "leave only" and "money only" reaches them. */
const coveredBy = async (who: Reader) => (await actingProfiles(who, { money: false, amount: null })).slice(1).map(entry => entry.actor);

/**
 * The letters this person may read, or null when letters are not open to them.
 * An approver from another department, or somebody who covers for one, sees only the letters that wait for them.
 */
export async function readableLetters(rows: Row[], who: Reader, closed: boolean): Promise<Row[] | null> {
  const covering = await coveredBy(who);
  const readable = rows.filter(row => {
    const letter = adminLetterCodec.fromRow(row);
    const mine = ['review', 'sign'].includes(letterStage(letter)) && decidesLetter(letter, who, covering);
    return mine || (!closed && mayReadLetter(letter, who));
  });
  return closed && !readable.length ? null : readable;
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
    const visible = !stored || mayReadLetter(stored, who) || decidesLetter(stored, who, covering);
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
    if (waits && letter.managerAssignedTo && (action || letter.managerAssignedTo !== stored?.managerAssignedTo)) {
      const approver = await findProfile(letter.managerAssignedTo);
      if (!mayDecideLetter(letter, approver)) {
        refuse(wroteLetter(letter, approver) ? 'Choose somebody else as approver: nobody approves a letter they wrote.' : 'The chosen person is not a manager. Open the letter and choose another approver.', 400);
        continue;
      }
    }
    // The table's own numbering uses the same key, so the letter gets one number.
    if (!stored) letter.letterNo = issueDocumentNumber(db, operationalSeries(TABLE, 'LTR', { direction: letter.direction }), operationalDocumentDate({ date: letter.date }), `${TABLE}:${id}`);
    const fields = adminLetterCodec.toRow(letter);
    // Other modules write the category and notes columns; the letter pages do not know them.
    if (stored && !(letter as { category?: string }).category) delete fields.category;
    if (!upsert(db, TABLE, fields)) { refuse('The letter could not be saved.', 409); continue; }
    savedRows.push(queryById(db, TABLE, id) as Row);
    if (action) await writeAudit({ action: `Letter ${action.toLowerCase()}`, actor: who.username, module: 'administration', target: id, details: [letter.letterNo, picked?.onBehalfOf ? `on behalf of ${picked.onBehalfOf}` : ''].filter(Boolean).join(' · ') });
  }
  if (savedRows.length) saveDb();
  return { savedRows, rejected };
}
