import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiJson } from '@/lib/api-client';
import DeptDashboard from '@/components/ui/DeptDashboard';
import { DeptStaff } from '@/components/ui/DeptRoles';
import { navigateTo } from '@/lib/erp-routes';
import type { DeptData } from '@/lib/dept-dash/core';
import type { DeptMine } from '@/lib/dept-dash/mine';
import type { Job } from '@/lib/dept-dash/work';

const erp = vi.hoisted(() => ({ lang: 'en', role: 'Manager' }));
vi.mock('@/context/ERPContext', () => ({ useERP: () => ({ currentUser: { username: 'hala', name: 'Hala Test', role: erp.role, dept: 'IT' }, requests: [], lang: erp.lang, setActiveModule: vi.fn() }) }));
vi.mock('@/lib/api-client', async load => ({ ...await load<typeof import('@/lib/api-client')>(), apiJson: vi.fn() }));
vi.mock('@/lib/erp-routes', async load => ({ ...await load<typeof import('@/lib/erp-routes')>(), navigateTo: vi.fn() }));

const L = (en: string, ar = en) => ({ en, ar });
const job = (key: string, more: Partial<Job> = {}): Job => ({ key, title: key, kind: L('Ticket'), priority: '', due: '2026-12-25', since: '', days: -2, late: true, state: 'todo', doneOn: '', owner: '', go: `/it/tickets?open=${key}`, ...more });
const take = { kind: 'take' as const, url: '/api/it', method: 'PATCH' as const, body: { kind: 'ticket', id: 'Free' } };
const unitJobs = [job('Wi-Fi', { owner: 'Noor Test' }), job('Laptop', { act: take }), job('Printer', { owner: 'Noor Test', late: false, days: 1, due: '2026-12-28' })];
const data = (more: Partial<DeptData>): DeptData => ({
  dept: 'it', today: '2026-12-27', fiscalYear: 2026, title: L('IT'), subtitle: L(''), alert: null, panels: [], deadlines: [], note: null, decisions: [{ key: 'd', title: L('Purchase request'), meta: 'AED 10', go: '/it/requests', action: L('Decide'), tone: 'red', late: true, date: '2026-12-20' }],
  kpis: Array.from({ length: 7 }, (_, i) => ({ key: `k${i}`, label: L(`Figure ${i}`), value: i, meta: L(''), color: '#005172' })),
  member: true, work: { mine: { jobs: [job('My ticket', { owner: 'Hala Test', state: 'doing' })], open: 1, waiting: [job('Return', { state: 'waiting', withWho: L('With Mona Test'), act: { kind: 'remind', url: '/api/x', body: { action: 'remind', id: 'Q' } } })], late: 1, today: 0, doneWeek: 3, doneLast: 2 }, free: [job('Free', { act: take })], freeCount: 1 },
  ...more,
} as DeptData);
const MANAGER = data({ manages: true }); MANAGER.work!.unit = { jobs: unitJobs, late: 2, unassigned: 1, people: [{ name: 'Noor Test', open: 2, late: 1 }, { name: 'Omar Test', open: 0, late: 0 }] };
const OFFICER = data({ manages: false, decisions: [] });
const show = async (body: DeptData) => { vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body)))); render(<DeptDashboard dept="it" actions={[{ label: L('New ticket'), icon: 'ticket', go: '/it/tickets?add=1' }]} />); await screen.findByRole('button', { name: /^(Whole unit|الوحدة كاملة)$/ }).catch(() => screen.findByText('Figure 0')); };
const card = (name: string | RegExp) => screen.getByRole('heading', { name }).closest('article')!;

beforeEach(() => { vi.clearAllMocks(); erp.lang = 'en'; erp.role = 'Manager'; vi.mocked(apiJson).mockResolvedValue({}); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the manager', () => {
  it('opens on the whole unit: decisions, late work and people first, then the seven figures', async () => {
    await show(MANAGER);
    expect(screen.getByRole('button', { name: 'Whole unit' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Manager view · 1 decision waits for you, 2 jobs are late/)).toBeInTheDocument();
    expect(document.querySelectorAll('[data-kpi]')).toHaveLength(7);
    const order = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent);
    expect(order.slice(0, 3)).toEqual(['Needs your decision', 'Late in the unit', 'Team workload']);
    expect(within(card('Late in the unit')).getAllByRole('button').map(b => b.textContent)).toEqual(['Open', 'Assign']);
  });
  it('shows the jobs of a person after a click on the name, and goes back', async () => {
    await show(MANAGER);
    fireEvent.click(screen.getByRole('button', { name: 'Noor Test' }));
    expect(within(card('Jobs of Noor Test')).getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Back to late' }));
    expect(card('Late in the unit')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Not assigned' }));
    expect(within(card('Not assigned')).getAllByRole('listitem')).toHaveLength(1);
  });
  it('switches to the own work, where the period and the monthly report have no place', async () => {
    await show(MANAGER);
    fireEvent.click(screen.getByRole('button', { name: 'My work' }));
    expect(document.querySelectorAll('[data-kpi]')).toHaveLength(4);
    expect(screen.queryByRole('group', { name: 'Period' })).toBeNull();
    expect(screen.queryByRole('button', { name: /report/i })).toBeNull();
  });
});

describe('the officer', () => {
  it('opens on the own work', async () => {
    erp.role = 'Employee';
    await show(OFFICER);
    expect(screen.getByRole('button', { name: 'My work' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Officer view · 1 job is yours, 0 to finish today/)).toBeInTheDocument();
    expect(within(card('My jobs, in order')).getByRole('button', { name: 'Continue: My ticket' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Whole unit' }));
    expect(document.querySelectorAll('[data-kpi]')).toHaveLength(7);
    expect(screen.queryByText('Team workload')).toBeNull();
  });
  it('takes a job once, through its module, and reads the page again', async () => {
    await show(OFFICER);
    const reloaded = vi.fn(); window.addEventListener('it-records-changed', reloaded, { once: true });
    const button = screen.getByRole('button', { name: 'Take: Free' });
    fireEvent.click(button); fireEvent.click(button);
    expect(await screen.findByText('Now on your list: Free')).toBeInTheDocument();
    expect(apiJson).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(apiJson).mock.calls[0];
    expect([url, init!.method, JSON.parse(String(init!.body))]).toEqual(['/api/it', 'PATCH', { operationId: expect.any(String), kind: 'ticket', id: 'Free' }]);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(reloaded).toHaveBeenCalledOnce();
  });
  it('says why when the module refuses, and lets the person try again', async () => {
    vi.mocked(apiJson).mockRejectedValue(new Error('The status changed.'));
    await show(OFFICER);
    fireEvent.click(screen.getByRole('button', { name: 'Remind: Return' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The status changed.');
    expect(screen.getByRole('button', { name: 'Remind: Return' })).toBeEnabled();
  });
  it('speaks Arabic', async () => {
    erp.lang = 'ar'; await show(OFFICER);
    expect(screen.getByRole('heading', { name: 'أعمالي بالترتيب' })).toBeInTheDocument();
  });
});

it('a reader without a place in the unit gets the figures, no switch and no lists of work', async () => {
  await show(data({ manages: false, member: false, work: undefined, decisions: [] }));
  expect(document.querySelectorAll('[data-kpi]')).toHaveLength(7);
  expect(screen.queryByRole('button', { name: 'My work' })).toBeNull();
});

describe('a person of another department', () => {
  const MINE: DeptMine = { dept: 'marketing', name: 'Marketing', today: '2026-12-27', open: 1, answered: 0, needs: 1, doneMonth: 2, requests: [{ key: 'RQ', title: 'Poster', meta: L('The team asks you something'), tone: 'red', go: '/requests?mine=1&open=RQ', needs: 'answer' }, { key: 'x', title: 'Old', meta: L('New'), tone: 'amb', needs: '' }], ask: [{ id: 'S 1', name: L('Design Request') }], notes: [{ key: 'g', title: 'How to', meta: L('Guide'), tone: 'gry', needs: '', body: 'Press here' }] };
  it('sees the own requests, the ways to ask and the notes', async () => {
    vi.mocked(apiJson).mockResolvedValue(MINE);
    render(<DeptStaff dept="marketing" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Answer: Poster' }));
    expect(navigateTo).toHaveBeenCalledWith('/requests?mine=1&open=RQ');
    expect(screen.queryByRole('button', { name: 'Open: Old' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Design Request' }));
    expect(navigateTo).toHaveBeenCalledWith('/requests?mine=1&service=S%201');
    fireEvent.click(screen.getByRole('button', { name: 'Read: How to' }));
    expect(screen.getByText('Press here')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-kpi]')).toHaveLength(3);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });
});
