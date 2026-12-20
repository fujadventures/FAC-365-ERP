import { act, fireEvent } from '@testing-library/react';

/** The sidebar splits a department's pages into Daily work / Requests / Manage tabs.
 *  Walk every tab and return each page link once (the dashboard is pinned on all tabs),
 *  then go back to the tab that was open. */
export function allMenuHrefs(nav: HTMLElement): (string | null)[] {
  const card = nav.closest('section') ?? nav.parentElement ?? nav;
  const tabs = () => [...card.querySelectorAll<HTMLButtonElement>('.g-seg-tab')];
  if (!tabs().length) return [...nav.querySelectorAll('a')].map(a => a.getAttribute('href'));
  const start = tabs().findIndex(t => t.getAttribute('aria-selected') === 'true');
  const seen = new Set<string>();
  const out: (string | null)[] = [];
  tabs().forEach((_, i) => {
    act(() => { fireEvent.click(tabs()[i]); });
    for (const a of nav.querySelectorAll('a')) {
      const key = (a.getAttribute('href') ?? '') + '|' + a.textContent;
      if (!seen.has(key)) { seen.add(key); out.push(a.getAttribute('href')); }
    }
  });
  if (start >= 0) act(() => { fireEvent.click(tabs()[start]); });
  return out;
}

/** Open the tab that holds the link with this href (if the switch is shown). */
export function showMenuLink(nav: HTMLElement, href: string): HTMLAnchorElement | null {
  const card = nav.closest('section') ?? nav.parentElement ?? nav;
  const find = () => [...nav.querySelectorAll('a')].find(a => a.getAttribute('href') === href) ?? null;
  if (find()) return find();
  for (const tab of [...card.querySelectorAll<HTMLButtonElement>('.g-seg-tab')]) {
    act(() => { fireEvent.click(tab); });
    if (find()) return find();
  }
  return null;
}

/** Inside a department, organisation users see one department card; its
 *  Change button opens the full department grid. Open it if it is closed. */
export function openDepartments(): void {
  const card = document.querySelector<HTMLButtonElement>('.g-dept-card');
  if (card && card.getAttribute('aria-expanded') !== 'true') act(() => { fireEvent.click(card); });
}
