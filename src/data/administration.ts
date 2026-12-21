import type { AdminLetter, AdminMeeting, AdminDocument, AdminTask, AdminNotification } from '@/types';

/*
 * The outgoing-letter register and the Director's meeting calendar used to be
 * seeded from this file, which put real correspondence and the Director's
 * schedule into source control. Both now live only in the server tables
 * (admin letters / meetings), which received these rows the first time a
 * browser loaded the seed. useServerDataset never deletes a server row just
 * because the seed no longer lists it.
 */
export const INITIAL_LETTERS: AdminLetter[] = [];
export const INITIAL_MEETINGS: AdminMeeting[] = [];
export const INITIAL_DOCUMENTS: AdminDocument[] = [];
export const INITIAL_ADMIN_TASKS: AdminTask[] = [];
export const INITIAL_ADMIN_NOTIFS: AdminNotification[] = [];
export const ADMIN_STAFF: { name: string; role: string; email: string; avatar: string; color: string }[] = [];

export const ORG_DEPARTMENTS = [
  'Administration', 'HR', 'Finance', 'IT', 'Marketing', 'Rangers',
  'Training', 'Permits', 'Projects', 'Assets', 'Strategy', 'Management',
];

export const LETTER_TYPES = ['Internal', 'External'] as const;
export const PRIORITY_OPTIONS = ['Low', 'Medium', 'High', 'Urgent'] as const;

export function generateLetterNo(direction: 'Outgoing' | 'Incoming'): string {
  const prefix = direction === 'Outgoing' ? 'FAC/LTR/2026' : 'IN/2026';
  const seq = String(Math.floor(Math.random() * 900) + 100);
  return `${prefix}/${seq}`;
}
