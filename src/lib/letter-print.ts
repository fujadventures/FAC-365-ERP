import type { Database as SqlJsDatabase } from 'sql.js';
import { isGeneralManager, type AccessActor } from '@/lib/access-policy';
import { queryAll } from '@/lib/db';
import type { AdvancedLetter } from '@/types';

/*
 * What the server adds to a letter on paper: the signature, the stamp and the salary figure.
 * None of them is ever a public file; the browser gets them for one letter it may read.
 */

export type MarkKind = 'signature' | 'stamp';
interface Mark { id: string; kind: string; owner: string; image: string; at: string; by: string }

/** The newest upload, or the newest one before `until` (the moment a letter was signed). UTC, as text. */
export function markOf(db: SqlJsDatabase, kind: MarkKind, owner: string, until = ''): Mark | null {
  const found = (queryAll(db, 'letter_marks') as unknown as Mark[])
    .filter(mark => mark.kind === kind && (kind === 'stamp' || mark.owner === owner))
    .sort((a, b) => b.at.localeCompare(a.at));
  // `until` has minutes only, so an upload in the same minute counts.
  return found.find(mark => !until || mark.at.slice(0, 16) <= until.slice(0, 16)) ?? null;
}

/** Everybody signs with their own signature. The stamp goes only on a letter the General Manager signed. */
export function marksFor(db: SqlJsDatabase, letter: AdvancedLetter, signer: AccessActor | null) {
  const signed = letter.signatures?.[letter.signatures.length - 1];
  if (!signed) return { signature: '', stamp: '' };
  return {
    signature: markOf(db, 'signature', signed.userId, signed.signedAt)?.image || '',
    stamp: isGeneralManager(signer) ? markOf(db, 'stamp', '', signed.signedAt)?.image || '' : '',
  };
}

/* The writer of a salary letter sees {{salary:EMP001}} or, for Arabic text, {{salary.ar:EMP001}}: never the figure. */
const PAY = /\{\{salary(\.ar)?:([^}]+)\}\}/g;
export function payText(db: SqlJsDatabase, empId: string, arabic: boolean, today: string): string | null {
  const pay = queryAll(db, 'salary_structures')
    .filter(row => String(row.empId) === empId && !row.isDeleted && String(row.effectiveFrom || '') <= today && (!row.effectiveTo || String(row.effectiveTo) >= today))
    .sort((a, b) => String(b.effectiveFrom || '').localeCompare(String(a.effectiveFrom || '')))[0];
  const total = pay ? ['basic', 'housing', 'transport', 'otherAllowances'].reduce((sum, key) => sum + (Number(pay[key]) || 0), 0) : 0;
  if (!total) return null;
  const amount = total.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return arabic ? `${amount} درهم شهريًا` : `AED ${amount} per month`;
}
/** Puts the salary in the text. Null when somebody named in it has no salary on file. */
export function fillPay(db: SqlJsDatabase, body: string, today: string): string | null {
  let missing = false;
  const filled = body.replace(PAY, (_, ar: string | undefined, id: string) => { const words = payText(db, id.trim(), !!ar, today); if (!words) missing = true; return words || ''; });
  return missing ? null : filled;
}
/** The same figures as a list, for the approver who checks the letter before signing. */
export const payIn = (db: SqlJsDatabase, body: string, today: string) =>
  Object.fromEntries([...body.matchAll(PAY)].map(([token, ar, id]) => [token, payText(db, id.trim(), !!ar, today) || '']));
