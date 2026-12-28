import { isGeneralManager, isSystemAdministrator, normalizeAccess, type AccessActor } from '@/lib/access-policy';

/** The accounts told that leave in the peak season waits: the General Manager, or the administrators when it is the only General Manager's own. */
export function gmFor<T extends AccessActor>(people: T[], asker: unknown): T[] {
  const others = people.filter(user => normalizeAccess(user.name) !== normalizeAccess(asker));
  const found = others.filter(isGeneralManager);
  return found.length ? found : others.filter(isSystemAdministrator);
}
