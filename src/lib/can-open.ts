import { getAllowedModules } from '@/data/constants';

interface Who { dept?: string; role?: string }

/**
 * Can this person open the page behind a dashboard button? A page outside their
 * access silently returns them to Home, so such a button is not shown at all.
 * `own` is the department whose dashboard they are already on.
 */
export function canOpen(user: Who | null | undefined, to: string | undefined, own?: string): boolean {
  if (!user || !to) return false;
  const id = to.startsWith('/') ? to.slice(1).split(/[/?#]/)[0] : to;
  if (own && (id === own || id.startsWith(`${own}-`))) return true;
  return (getAllowedModules(user.dept || '', user.role || '') as string[]).includes(id);
}

/** The calendar each department really has. A department without one shows no Calendar button. */
export const CALENDARS: Record<string, string> = {
  hr: '/hr/calendar', it: '/it/calendar', administration: '/administration/calendar', events: '/events/all?view=calendar',
};
