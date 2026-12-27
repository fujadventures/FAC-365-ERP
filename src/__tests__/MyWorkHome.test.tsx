import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HomeData } from '@/lib/workspace-home';

const erp = vi.hoisted(() => ({ lang: 'en', currentUser: { username: 'emp', name: 'Emma Staff', role: 'Employee', dept: 'Services' } }));
vi.mock('@/context/ERPContext', () => ({ useERP: () => erp }));
import MyWorkHome from '@/components/ui/MyWorkHome';

const item = (id: string, more: object = {}) => ({ id, title: id, from: 'My own', ref: id, due: '', priority: 'Medium', state: 'To do', doneOn: '', url: '/planner', own: true, task: true, notes: '', asked: '', ...more });
const full = {
  today: '2026-12-28', linked: true, help: 'SVC-1',
  items: [item('Count cards', { due: '2026-12-26' }), item('Call the printer', { due: '2026-12-28' }), item('Trail report', { task: false, from: 'Events', url: '/events/workspace' }), item('Visitor permit', { task: false, approval: true, from: 'Services', url: '/approvals-inbox' })],
  day: [{ id: 'check-in', kind: 'check-in', time: '07:52', end: '', title: '', place: '', allDay: false, late: false, url: '/calendar' }, { id: 'm', kind: 'Meeting', time: '10:00', end: '', title: 'Weekly meeting', place: 'Room 2', allDay: false, late: false, url: '/calendar' }],
  leave: { left: 18, total: 30 }, nextLeave: { from: '2027-01-07', to: '2027-01-11' }, papers: [{ id: 'doc:1', title: 'Passport', days: 24 }, { id: 'doc:2', title: 'Visa', days: -2 }], notices: [{ id: 'notice:1', title: 'New policy', from: 'HR', must: true }],
  month: { done: 14, before: 11, onTime: 93, training: 6 }, journey: null, openRequests: 1,
  requests: [{ id: 'R1', ref: 'RQ-1', title: 'Room booking', due: '2026-12-30', late: false, holder: 'Manager', needs: '', url: '/requests?mine=1&open=RQ-1', steps: ['Sent', 'Manager', 'In progress', 'Done'], at: 1, end: '' }],
} as unknown as HomeData;
const none = { ...full, linked: false, help: '', items: [], day: [], leave: null, nextLeave: null, papers: [], notices: [], month: { done: 0, before: 0, onTime: null, training: 0 }, requests: [], openRequests: 0 } as HomeData;
let data = full;
const calls: { url: string; method: string; body: string }[] = [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-28T08:30:00+04:00'));
  data = full; calls.length = 0; erp.lang = 'en'; window.history.pushState({}, '', '/my-work');
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => { calls.push({ url, method: init?.method || 'GET', body: String(init?.body || '') }); return new Response(JSON.stringify(data), { status: 200 }); }) as unknown as typeof fetch;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const row = async (title: string) => (await screen.findByText(title, { selector: 'b' })).closest('li')!;

describe('My work, the Home of an employee', () => {
  it('greets once and says the day in one sentence', async () => {
    render(<MyWorkHome />);
    expect(await screen.findByText('1 task is late, 1 is due today. Your next meeting is at 10:00.')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 }).map(h => h.textContent)).toEqual(['Good morning, Emma Staff']);
  });
  it('finishes a task in the row and can take it back', async () => {
    render(<MyWorkHome />);
    fireEvent.click(within(await row('Count cards')).getByRole('button', { name: 'Done: Count cards' }));
    await waitFor(() => expect(calls.find(call => call.method === 'PATCH')).toMatchObject({ url: '/api/my-tasks/Count%20cards' }));
    expect(calls.find(call => call.method === 'PATCH')!.body).toContain('"status":"Completed"');
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(calls.filter(call => call.method === 'PATCH')).toHaveLength(2));
    expect(calls.filter(call => call.method === 'PATCH')[1].body).toContain('"status":"Not Started"');
  });
  it('sends work of another page there, and a decision to the approvals', async () => {
    render(<MyWorkHome />);
    const report = await row('Trail report');
    expect(within(report).queryByRole('button', { name: /^Done/ })).toBeNull();
    // Services staff cannot open Events, so the line opens in My Tasks, which says who to ask.
    expect(within(report).getByRole('link', { name: 'Open: Trail report' })).toHaveAttribute('href', '/planner?open=Trail%20report');
    expect(within(await row('Visitor permit')).getByRole('link', { name: 'Review: Visitor permit' })).toHaveAttribute('href', '/approvals-inbox');
  });
  it('filters by the tabs', async () => {
    render(<MyWorkHome />);
    fireEvent.click(await screen.findByRole('button', { name: 'Late 1' }));
    expect(screen.getByText('Count cards', { selector: 'b' })).toBeInTheDocument();
    expect(screen.queryByText('Trail report', { selector: 'b' })).toBeNull();
  });
  it('shows leave, papers, notices, the month and where a request is', async () => {
    render(<MyWorkHome />);
    expect(await screen.findByText('Next leave: 7 Jan to 11 Jan')).toBeInTheDocument();
    expect(screen.getByText('24 days')).toBeInTheDocument();
    expect(screen.getByText('Expired')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Read and confirm: New policy' })).toHaveAttribute('href', '/notifications?open=notice%3A1');
    expect(screen.getByText('93%')).toBeInTheDocument();
    expect(screen.getByText('With: Manager', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Manager', { selector: 'li' })).toHaveAttribute('aria-current', 'step');
  });
  it('invents nothing for a new person', async () => {
    data = none;
    render(<MyWorkHome />);
    expect(await screen.findByText('Nothing waits for you today.')).toBeInTheDocument();
    expect(screen.getByText('Your account is not linked to an employee record. Ask HR to put your work email on it.')).toBeInTheDocument();
    expect(screen.queryByText('0%')).toBeNull();
    // IT's address shows this person the ways to ask IT and where the earlier requests are.
    expect(screen.getByRole('link', { name: 'IT help' })).toHaveAttribute('href', '/it');
  });
  it('says when it cannot load and tries again', async () => {
    globalThis.fetch = vi.fn(async () => new Response('{"error":"No connection"}', { status: 500 })) as unknown as typeof fetch;
    render(<MyWorkHome />);
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection');
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(full), { status: 200 })) as unknown as typeof fetch;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Weekly meeting')).toBeInTheDocument();
  });
  it('speaks Arabic from right to left', async () => {
    erp.lang = 'ar';
    const { container } = render(<MyWorkHome />);
    expect(await screen.findByText('مهمة واحدة متأخرة، ومهمة واحدة مطلوبة اليوم. اجتماعك القادم الساعة 10:00.')).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute('dir', 'rtl');
  });
  it('is short above the Finance dashboard', async () => {
    render(<MyWorkHome showOverviewLink />);
    expect(await screen.findByText('Weekly meeting')).toBeInTheDocument();
    expect(screen.queryByText('My requests')).toBeNull();
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '#overview');
  });
});
