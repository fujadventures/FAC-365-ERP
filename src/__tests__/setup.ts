import '@testing-library/jest-dom';

// global-setup.ts points each run at a temporary copy. Stop here rather than open the live database.
if (!/erp-test-data-/.test(process.env.ERP_DATA_DIR || '')) throw new Error('Tests need their own data folder: global-setup.ts did not run.');

// jsdom lacks matchMedia, and Node's experimental localStorage can be absent;
// GlassProvider reads both on mount.
if (typeof window !== 'undefined') {
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false, media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {},
      addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
  if (!window.localStorage) {
    const store = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => { store.set(k, String(v)); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => store.clear(),
      },
    });
  }
}
