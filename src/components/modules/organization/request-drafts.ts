import type { Values } from '../projects/shared';

/*
 * Requests somebody typed and did not send. They stay in this browser under the
 * person's own account, at most three and for two weeks; files are too large to
 * keep. "Save as draft" is the one that is stored with the request.
 */

export interface KeptDraft { at: string; files: boolean; values: Values }
const DAYS = 14;
const keyOf = (user: string) => `fac-request-drafts:${user.toLowerCase()}`;
const read = (user: string): KeptDraft[] => {
  try {
    const list = JSON.parse(localStorage.getItem(keyOf(user)) || '[]');
    return Array.isArray(list) ? (list as KeptDraft[]).filter(d => d?.values?.draftId && Date.now() - Date.parse(d.at) < DAYS * 86400000) : [];
  } catch { return []; }
};
const write = (user: string, list: KeptDraft[]) => {
  try { if (list.length) localStorage.setItem(keyOf(user), JSON.stringify(list)); else localStorage.removeItem(keyOf(user)); return true; } catch { return false; }
};
/** A chosen service alone is not work that could be lost. */
export const hasText = (v: Values) => [v.title, v.details, v.urgentReason].some(value => !!value?.trim()) || Object.values(answers(v.answers)).some(Boolean);
const answers = (value?: string): Values => { try { return JSON.parse(value || '{}'); } catch { return {}; } };

export function keepDraft(user: string, { files, ...values }: Values): boolean {
  return !!user && write(user, [{ at: new Date().toISOString(), files: !!files, values }, ...read(user).filter(d => d.values.draftId !== values.draftId)].slice(0, 3));
}
export const forgetDraft = (user: string, draftId?: string) => { if (user && draftId) write(user, read(user).filter(d => d.values.draftId !== draftId)); };
/** The last one that is not the request being written now. */
export const olderDraft = (user: string, now?: string): KeptDraft | undefined => user ? read(user).find(d => d.values.draftId !== now) : undefined;
