/** Progressive enhancement for legacy department tables. Never rewrites cells,
 * rows or handlers. Complex document/merged tables intentionally opt out. */
/** Narrowest a resizable column may get: enough for a short header label. */
const MIN_COL = 80;
const MAX_COL = 900;

export function installTableColumnResize(root: HTMLElement): () => void {
  const registered = new Map<HTMLTableElement, { headers: HTMLTableCellElement[]; handles: HTMLElement[]; dispose: () => void }>();
  const scrollParents = new Map<HTMLElement, { count: number; overflow: string }>();
  let stopped = false;
  let scheduled = false;
  const scan = () => {
    scheduled = false;
    if (stopped) return;
    for (const [table, state] of registered) {
      const headers = Array.from(table.tHead?.rows[0]?.cells || []);
      if (!root.contains(table) || headers.length !== state.headers.length || headers.some((h, i) => h !== state.headers[i]) || state.handles.some(h => !h.isConnected)) {
        state.dispose(); registered.delete(table);
      }
    }
    for (const table of root.querySelectorAll<HTMLTableElement>('table')) {
      if (registered.has(table) || table.hasAttribute('data-resizable-table') || table.closest('.fac-report-root, [data-table-design="custom"], [data-column-resize="off"]') || table.matches('.corr-table')) continue;
      const headers = Array.from(table.tHead?.rows[0]?.cells || []);
      if (!headers.length || table.tHead?.rows.length !== 1 || Array.from(table.rows).some(row => Array.from(row.cells).some(cell => cell.colSpan > 1 || cell.rowSpan > 1))) continue;
      // Keep specialist colgroups under module control.
      if (table.querySelector(':scope > colgroup')) continue;
      // Measure the header's rendered content (nowrap labels report via
      // scrollWidth) instead of its possibly already-cramped box, so a
      // 10-column register never starts out narrower than its own headers.
      const measure = (h: HTMLTableCellElement) => {
        const content = Math.max(Math.ceil(h.scrollWidth), Math.ceil(h.getBoundingClientRect().width)) || 150;
        return Math.max(MIN_COL, Math.min(MAX_COL, content));
      };
      const initial = headers.map(measure);
      const sizes = [...initial];
      const oldStyle = table.getAttribute('style');
      const parent = table.parentElement;
      const group = document.createElement('colgroup');
      const cols = headers.map(() => { const col = document.createElement('col'); group.append(col); return col; });
      table.insertBefore(group, table.tHead);
      table.dataset.columnResizeEnhanced = 'true';
      if (parent) {
        const state = scrollParents.get(parent) || { count: 0, overflow: parent.style.overflowX };
        state.count++; scrollParents.set(parent, state); parent.style.overflowX = 'auto';
      }
      const render = () => {
        const sum = sizes.reduce((total, size) => total + size, 0);
        // Never shrink below the container: the table keeps filling the page
        // and only scrolls when the columns genuinely need more room.
        const available = parent?.clientWidth || 0;
        table.style.tableLayout = 'fixed';
        table.style.width = `${Math.max(sum, available)}px`;
        table.style.minWidth = '0';
        table.style.maxWidth = 'none';
        cols.forEach((col, i) => { col.style.width = `${sizes[i]}px`; });
      };
      const releases: (() => void)[] = [];
      const handles = headers.map((header, i) => {
        const handle = document.createElement('span');
        const label = header.textContent?.trim() || `Column ${i + 1}`;
        handle.className = 'erp-column-resize-handle';
        handle.tabIndex = 0;
        handle.setAttribute('role', 'separator');
        handle.setAttribute('aria-label', `Resize ${label} column`);
        handle.setAttribute('aria-orientation', 'vertical');
        handle.setAttribute('aria-valuemin', String(MIN_COL));
        handle.setAttribute('aria-valuemax', String(MAX_COL));
        handle.setAttribute('aria-valuenow', String(sizes[i]));
        handle.title = 'Drag to resize · arrow keys adjust · double-click to reset';
        const oldPosition = header.style.position;
        header.style.position = 'relative';
        // Fixed layout must never stack a header label letter-by-letter:
        // keep it on one line and let it ellipsize instead.
        header.style.whiteSpace = 'nowrap';
        header.style.overflow = 'hidden';
        header.style.textOverflow = 'ellipsis';
        let drag: { x: number; width: number; direction: number } | null = null;
        const resize = (size: number) => { sizes[i] = Math.max(MIN_COL, Math.min(MAX_COL, size)); handle.setAttribute('aria-valuenow', String(sizes[i])); render(); };
        const direction = () => getComputedStyle(header).direction === 'rtl' ? -1 : 1;
        const down = (e: PointerEvent) => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); drag = { x: e.clientX, width: sizes[i], direction: direction() }; handle.setPointerCapture?.(e.pointerId); };
        const move = (e: PointerEvent) => { if (drag) resize(drag.width + (e.clientX - drag.x) * drag.direction); };
        const up = (e: PointerEvent) => { drag = null; if (handle.hasPointerCapture?.(e.pointerId)) handle.releasePointerCapture(e.pointerId); };
        const cancel = () => { drag = null; };
        const reset = (e: MouseEvent) => { e.stopPropagation(); resize(initial[i]); };
        const click = (e: MouseEvent) => e.stopPropagation();
        const key = (e: KeyboardEvent) => { if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); resize(e.key === 'Home' ? initial[i] : sizes[i] + (e.key === 'ArrowRight' ? 1 : -1) * direction() * (e.shiftKey ? 40 : 10)); };
        handle.addEventListener('pointerdown', down); handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', cancel); handle.addEventListener('lostpointercapture', cancel); handle.addEventListener('dblclick', reset); handle.addEventListener('click', click); handle.addEventListener('keydown', key);
        header.append(handle);
        releases.push(() => {
          handle.removeEventListener('pointerdown', down); handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', cancel); handle.removeEventListener('lostpointercapture', cancel); handle.removeEventListener('dblclick', reset); handle.removeEventListener('click', click); handle.removeEventListener('keydown', key);
          handle.remove();
          header.style.position = oldPosition;
          header.style.whiteSpace = '';
          header.style.overflow = '';
          header.style.textOverflow = '';
        });
        return handle;
      });
      render();
      registered.set(table, { headers, handles, dispose: () => {
        releases.forEach(release => release()); group.remove(); delete table.dataset.columnResizeEnhanced;
        if (oldStyle === null) table.removeAttribute('style'); else table.setAttribute('style', oldStyle);
        if (parent) {
          const state = scrollParents.get(parent);
          if (state && --state.count === 0) { parent.style.overflowX = state.overflow; scrollParents.delete(parent); }
        }
      } });
    }
  };
  const observer = new MutationObserver(() => { if (!scheduled && !stopped) { scheduled = true; queueMicrotask(scan); } });
  scan();
  observer.observe(root, { childList: true, subtree: true });
  return () => { stopped = true; observer.disconnect(); registered.forEach(state => state.dispose()); registered.clear(); };
}
