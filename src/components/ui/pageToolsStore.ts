'use client';

/**
 * The screen's single command line.
 *
 * A page action bar and the navigation chips or register under it are
 * siblings, so context cannot travel from one to the other. This store is the
 * handshake: the bar publishes the two slots its line ends with, the first
 * claimant of each kind takes it, and what it renders — a sub-nav's chips, a
 * table's search, columns and density — is portalled up onto the line instead
 * of forming a control row of its own.
 */

export type PageLineSlot = 'nav' | 'tools';

export type PageLineSnapshot = {
  /** The slot for navigation chips, or null while no line is mounted. */
  nav: HTMLElement | null;
  /** The slot for a register's controls. */
  tools: HTMLElement | null;
  /** Whether that line already names the view. */
  titled: boolean;
  navHolder: string | null;
  toolsHolder: string | null;
};

const empty: PageLineSnapshot = {
  nav: null, tools: null, titled: false, navHolder: null, toolsHolder: null,
};

type BarState = { nav: HTMLElement | null; tools: HTMLElement | null; titled: boolean };

let bars: { key: string; state: BarState }[] = [];
const queues: Record<PageLineSlot, string[]> = { nav: [], tools: [] };
let snapshot: PageLineSnapshot = empty;
const listeners = new Set<() => void>();

function publish() {
  const line = bars[bars.length - 1]?.state;
  snapshot = {
    nav: line?.nav ?? null,
    tools: line?.tools ?? null,
    titled: line?.titled ?? false,
    navHolder: queues.nav[0] ?? null,
    toolsHolder: queues.tools[0] ?? null,
  };
  listeners.forEach(listener => listener());
}

export const pageLine = {
  /** The newest line wins: on a tabbed screen the panel being left hands its
     slots back after the panel being shown has taken them. */
  setBar(key: string, state: BarState) {
    if (!state.nav && !state.tools) return this.clearBar(key);
    const index = bars.findIndex(bar => bar.key === key);
    const current = index >= 0 ? bars[index].state : null;
    if (current && current.nav === state.nav && current.tools === state.tools && current.titled === state.titled) return;
    bars = index >= 0
      ? bars.map(bar => (bar.key === key ? { key, state } : bar))
      : [...bars, { key, state }];
    publish();
  },
  clearBar(key: string) {
    const index = bars.findIndex(bar => bar.key === key);
    if (index < 0) return;
    bars = bars.filter(bar => bar.key !== key);
    publish();
  },
  claim(slot: PageLineSlot, id: string) {
    if (queues[slot].includes(id)) return;
    queues[slot] = [...queues[slot], id];
    publish();
  },
  release(slot: PageLineSlot, id: string) {
    if (!queues[slot].includes(id)) return;
    queues[slot] = queues[slot].filter(item => item !== id);
    publish();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  getSnapshot(): PageLineSnapshot { return snapshot; },
  getServerSnapshot(): PageLineSnapshot { return empty; },
};
