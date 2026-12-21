/**
 * Business data the screens cache in the browser (employees, documents, LPOs,
 * budgets, projects and every module's own store) must not outlive the
 * session: on a shared office PC the next person to open the browser could
 * otherwise read it. The module stores use many keys, some built at runtime,
 * so logout keeps a short list of display preferences and removes the rest.
 */

/** Keys that only hold this browser's display preferences. */
const KEEP_KEYS = ['erpLang', 'm365_msal_config'];
/** Prefixes of per-browser layout preferences (table columns, hidden panels). */
const KEEP_PREFIXES = ['dt:', 'pv2-cols:', 'fac_projects_dashboard_hidden', 'fac_hr_dashboard_hidden'];

export function isPreferenceKey(key: string): boolean {
  return KEEP_KEYS.includes(key) || KEEP_PREFIXES.some(prefix => key.startsWith(prefix));
}

/** Remove every cached record from local and session storage, keeping display preferences. */
export function clearCachedBusinessData(): void {
  for (const storage of [safeStorage('localStorage'), safeStorage('sessionStorage')]) {
    if (!storage) continue;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key !== null) keys.push(key);
    }
    for (const key of keys) {
      if (!isPreferenceKey(key)) {
        try { storage.removeItem(key); } catch { /* storage blocked: nothing to clear */ }
      }
    }
  }
}

function safeStorage(name: 'localStorage' | 'sessionStorage'): Storage | null {
  try { return typeof window !== 'undefined' ? window[name] : null; } catch { return null; }
}
