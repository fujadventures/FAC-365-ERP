import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DeptDashboard from '@/components/ui/DeptDashboard';
import { periodOf, choices } from '@/lib/dept-dash/period';
import type { DeptData } from '@/lib/dept-dash/core';

const erp = vi.hoisted(() => ({ lang: 'en' }));
const pdf = vi.hoisted(() => vi.fn());
vi.mock('@/context/ERPContext', () => ({ useERP: () => ({ currentUser: { username: 'hala', name: 'Hala Test', role: 'Manager', dept: 'IT' }, requests: [], lang: erp.lang, setActiveModule: vi.fn() }) }));
vi.mock('@/lib/pdf-export', () => ({ exportToPdf: pdf }));

const L = (en: string, ar = en) => ({ en, ar });
const TODAY = '2026-12-28';
const answer = (key: string) => {
  const p = periodOf(key, TODAY)!;
  return { dept: 'it', today: TODAY, fiscalYear: 2026, title: L('IT', 'تقنية المعلومات'), subtitle: L('Tickets and systems'), alert: null, panels: [], deadlines: [], note: null, decisions: [], manages: true, member: true,
    kpis: Array.from({ length: 7 }, (_, i) => ({ key: `k${i}`, label: L(`Figure ${i}`), value: i, meta: L(''), color: '#005172' })),
    period: { key: p.key, grain: p.grain, running: p.running, name: p.name, choices: choices(p.grain, TODAY).map(c => ({ key: c.key, name: c.name })) } } as unknown as DeptData;
};
const asked = vi.fn();
const show = async (more: object = {}) => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => { asked(url); return new Response(JSON.stringify({ ...answer(new URL(url, 'http://x').searchParams.get('period') || '2026-12'), ...more })); }));
  render(<DeptDashboard dept="it" actions={[]} />);
  await screen.findByText('Figure 0');
};
const period = () => screen.getByRole('button', { name: /^(Period|الفترة)/ });
const download = () => screen.getByRole('button', { name: /^(Download|تنزيل)$/ });

beforeEach(() => { vi.clearAllMocks(); erp.lang = 'en'; vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(2026, 11, 28, 9, 14) }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('the top of a department dashboard', () => {
  it('is one row: the name, the day and four controls', async () => {
    await show();
    const head = screen.getByRole('heading', { level: 1, name: 'IT' }).closest('header')!;
    expect(head).toHaveTextContent('Monday 28 December 2026 · Updated 09:14');
    expect(within(head).getAllByRole('button').map(b => b.getAttribute('aria-label') || b.textContent)).toEqual(['Period: December 2026', 'Download', 'Refresh']);
    expect(head).not.toHaveTextContent('Tickets and systems');
  });
  it('opens on the work: alert, own work with decisions and quick actions, then the seven figures', async () => {
    await show({ alert: L('1 ticket is late') });
    const parts = [...document.querySelector('.h360')!.children];
    expect(parts.slice(0, 4).map(e => e.getAttribute('aria-label') || e.className)).toEqual(['h-head h-one', 'h-alert', 'h-work', 'h-sec']);
    expect(parts[4]).toHaveAttribute('aria-label', 'Key figures');
    for (const name of ['Waiting for your decision', 'My open requests', 'This week']) expect(within(parts[2] as HTMLElement).getByText(name)).toBeInTheDocument();
  });
  it('says when the figures were read, not what time it is now', async () => {
    await show();
    await act(async () => { vi.advanceTimersByTime(5 * 60000); });
    expect(screen.getByText(/Updated 09:14/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await screen.findByText(/Updated 09:19/);
  });
  it('changes from month to quarter and to an older quarter in the same menu', async () => {
    await show();
    expect(period()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(period());
    fireEvent.click(screen.getByRole('button', { name: 'Quarter' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Q3 2026' }));
    await waitFor(() => expect(asked).toHaveBeenLastCalledWith('/api/dashboard/dept/it?period=2026-Q3'));
    await waitFor(() => expect(period()).toHaveAccessibleName('Period: Q3 2026'));
    expect(screen.queryByRole('button', { name: 'Quarter' })).toBeNull();
  });
  it('closes a menu with Escape, giving the focus back, and with a click elsewhere', async () => {
    await show();
    fireEvent.click(download());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: /^Excel/ })).toBeNull();
    expect(download()).toHaveFocus();
    fireEvent.click(download());
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('button', { name: /^Excel/ })).toBeNull();
  });
  it('makes the monthly report from the download menu', async () => {
    await show();
    fireEvent.click(download());
    fireEvent.click(screen.getByRole('button', { name: /^Monthly report/ }));
    await waitFor(() => expect(pdf).toHaveBeenCalledOnce());
    expect(screen.queryByRole('button', { name: /^Excel/ })).toBeNull();
  });
  it('reads in Arabic', async () => {
    erp.lang = 'ar';
    await show();
    expect(period()).toHaveAccessibleName('الفترة: ديسمبر 2026');
    fireEvent.click(download());
    expect(screen.getByRole('button', { name: /^التقرير الشهري/ })).toBeInTheDocument();
  });
});
