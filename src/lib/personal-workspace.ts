/* FAC360 — Per-user personal workspace preferences.
   Favourites, recently-viewed records and saved dashboard layouts, persisted
   per authenticated user in localStorage. Pure helpers with an injectable
   storage so they are testable and never throw on malformed data. */

export interface RecentItem {
  id: string;
  module: string;
  title: string;
  at: number;
}

export interface WorkspaceState {
  favourites: string[];
  recentlyViewed: RecentItem[];
  /** Named saved layouts: each maps a widget/section key list. */
  layouts: Record<string, string[]>;
  /** The layout name currently active for this user. */
  activeLayout: string;
}

const EMPTY: WorkspaceState = { favourites: [], recentlyViewed: [], layouts: {}, activeLayout: 'default' };

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const MAX_RECENT = 12;
const KEY = (user: string) => `fac_workspace_${user || 'anon'}`;

function safeStorage(explicit?: StorageLike): StorageLike | null {
  if (explicit) return explicit;
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* private mode / unavailable */
  }
  return null;
}

export function readWorkspace(user: string, storage?: StorageLike): WorkspaceState {
  const store = safeStorage(storage);
  if (!store) return { ...EMPTY };
  try {
    const raw = store.getItem(KEY(user));
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    return {
      favourites: Array.isArray(parsed.favourites) ? parsed.favourites.filter(x => typeof x === 'string') : [],
      recentlyViewed: Array.isArray(parsed.recentlyViewed)
        ? parsed.recentlyViewed.filter(r => r && typeof r.id === 'string' && typeof r.module === 'string' && typeof r.title === 'string')
        : [],
      layouts: parsed.layouts && typeof parsed.layouts === 'object' ? parsed.layouts : {},
      activeLayout: typeof parsed.activeLayout === 'string' ? parsed.activeLayout : 'default',
    };
  } catch {
    return { ...EMPTY };
  }
}

function write(user: string, state: WorkspaceState, storage?: StorageLike): void {
  const store = safeStorage(storage);
  if (!store) return;
  try {
    store.setItem(KEY(user), JSON.stringify(state));
  } catch {
    /* quota / private mode — preferences are best-effort */
  }
  // Notify in-app listeners (e.g. the sidebar) so changes show up live.
  try {
    if (!storage && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fac:workspace-change', { detail: { user } }));
    }
  } catch {
    /* no window / dispatch unavailable */
  }
}

/** Toggle a module/page in the user's favourites. Returns the updated list. */
export function toggleFavourite(user: string, moduleId: string, storage?: StorageLike): string[] {
  const state = readWorkspace(user, storage);
  const has = state.favourites.includes(moduleId);
  const favourites = has ? state.favourites.filter(x => x !== moduleId) : [...state.favourites, moduleId];
  write(user, { ...state, favourites }, storage);
  return favourites;
}

/** Record a viewed record; de-duplicates by module+id and caps history. */
export function recordViewed(user: string, item: Omit<RecentItem, 'at'>, storage?: StorageLike): RecentItem[] {
  const state = readWorkspace(user, storage);
  const rest = state.recentlyViewed.filter(r => !(r.id === item.id && r.module === item.module));
  const recentlyViewed = [{ ...item, at: Date.now() }, ...rest].slice(0, MAX_RECENT);
  write(user, { ...state, recentlyViewed }, storage);
  return recentlyViewed;
}

/** Save a named layout (ordered widget keys) and make it active. */
export function saveLayout(user: string, name: string, order: string[], storage?: StorageLike): Record<string, string[]> {
  const state = readWorkspace(user, storage);
  const layouts = { ...state.layouts, [name]: [...order] };
  write(user, { ...state, layouts, activeLayout: name }, storage);
  return layouts;
}

/** Restore the default (empty) layout: clears all named layouts. */
export function restoreDefaultLayout(user: string, storage?: StorageLike): void {
  const state = readWorkspace(user, storage);
  write(user, { ...state, layouts: {}, activeLayout: 'default' }, storage);
}

/** Set which saved layout is active. */
export function setActiveLayout(user: string, name: string, storage?: StorageLike): void {
  const state = readWorkspace(user, storage);
  write(user, { ...state, activeLayout: name }, storage);
}

export { KEY as workspaceStorageKey, MAX_RECENT };
