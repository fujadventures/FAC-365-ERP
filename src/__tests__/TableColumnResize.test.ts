import { afterEach, describe, expect, it, vi } from 'vitest';
import { installTableColumnResize } from '@/lib/table-column-resize';

let dispose: (() => void) | undefined;
afterEach(() => { dispose?.(); dispose = undefined; document.body.innerHTML = ''; });
const simple = '<table><thead><tr><th>Subject</th><th>Date</th></tr></thead><tbody><tr><td><button>Open</button></td><td>2026-10-26</td></tr></tbody></table>';
function mount(html = simple) {
  const root = document.createElement('div'); root.innerHTML = html; document.body.append(root);
  dispose = installTableColumnResize(root); return root;
}
describe('ERP-wide spreadsheet enhancement', () => {
  it('adds widths and keyboard handles without replacing actions', () => {
    const root = mount(); const button = root.querySelector('button')!;
    const click = vi.fn(); button.addEventListener('click', click); button.click(); expect(click).toHaveBeenCalledOnce();
    const handle = root.querySelector<HTMLElement>('[role=separator]')!;
    expect(root.querySelectorAll('[role=separator]')).toHaveLength(2);
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(handle.getAttribute('aria-valuenow')).toBe('160');
    handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(handle.getAttribute('aria-valuenow')).toBe('150');
    expect(root.querySelector('button')).toBe(button);
  });
  it('skips documents, merged tables, custom colgroups and already-resizable tables', () => {
    const root = mount(`<div class="fac-report-root">${simple}</div><div data-column-resize="off">${simple}</div>${simple.replace('<table>', '<table data-resizable-table>')}${simple.replace('<th>Subject</th>', '<th colspan="2">Subject</th>')}${simple.replace('<thead>', '<colgroup><col/><col/></colgroup><thead>')}`);
    expect(root.querySelectorAll('.erp-column-resize-handle')).toHaveLength(0);
  });
  it('handles newly mounted tabs once and cleans up all added elements', async () => {
    const root = mount(); root.insertAdjacentHTML('beforeend', simple);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(root.querySelectorAll('[role=separator]')).toHaveLength(4);
    dispose?.(); dispose = undefined;
    expect(root.querySelectorAll('[role=separator],colgroup')).toHaveLength(0);
    expect(root.querySelector('table')!.hasAttribute('style')).toBe(false);
    expect(root.style.overflowX).toBe('');
  });
  it('resizing does not trigger header sorting and clamps the minimum', () => {
    const root = mount(); const th = root.querySelector('th')!; const sort = vi.fn(); th.addEventListener('click', sort);
    const handle = root.querySelector<HTMLElement>('[role=separator]')!; handle.click(); expect(sort).not.toHaveBeenCalled();
    for (let i = 0; i < 40; i++) handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(handle.getAttribute('aria-valuenow')).toBe('80');
  });
});
