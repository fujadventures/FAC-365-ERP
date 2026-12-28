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
const show = async (body: DeptData) => { vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body)))); render(<DeptDashboard dept="it" actions={[{ label: L('New ticket'), icon: 'ticket', go: '/it/tickets?add=1' }]} />); await screen.findByText('Figure 0'); };
const card = (name: string | RegExp) => screen.getByRole('heading', { name }).closest('article')!;

beforeEach(() => { vi.clearAllMocks(); erp.lang = 'en'; erp.role = 'Manager'; vi.mocked(apiJson).mockResolvedValue({}); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the manager', () => {
  it('starts with the decisions, then the team, then the figures', async () => {
    await show(MANAGER);
    expect(document.querySelectorAll('[data-kpi]')).toHaveLength(7);
    const order = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent);
    expect(order.slice(0, 2)).toEqual(['Needs your decision', 'Quick actions']);
    expect(order.indexOf('Late in the unit')).toBeLessThan(order.findIndex(name => name!.startsWith('IT figures')));
    expect(order.indexOf('Away today')).toBe(order.indexOf('Late in the unit') - 1);
    expect(order.filter(name => name === 'Needs your decision')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Team' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(card('Late in the unit')).getAllByRole('button').map(b => b.textContent)).toEqual(['Open', 'Assign']);
  });
  it('shows one number for what waits, and starts with the first of the list', async () => {
    await show(MANAGER);
    const box = screen.getByText('Waiting for your decision').closest('div')!;
    expect(within(box).getByText('1')).toBeInTheDocument();
    expect(within(card('Needs your decision')).getByText('1 open')).toBeInTheDocument();
    expect(within(box).getByRole('button', { name: 'Start reviewing' })).toBeEnabled();
  });
  it('names who is away until when, never why', async () => {
    const body = structuredClone(MANAGER); body.work!.unit!.away = [{ id: 'LV1', name: 'Omar Test', to: '2027-01-02' }]; body.decided = { week: 6, back: 1, last: 5 };
    await show(body);
    expect(card('Away today')).toHaveTextContent('1 personOmar TestOn leave until 2 Jan');
    expect(screen.getByText('Decided this week').textContent).toBe('6 Decided this week');
  });
  it('keeps the panels without records in one line until asked', async () => {
    await show({ ...MANAGER, panels: [{ kind: 'list', key: 'p', title: L('New joiners'), sub: L(''), empty: L('Nobody joined yet.'), items: [] }] } as DeptData);
    expect(screen.getByRole('heading', { name: '1 panel has no records yet' })).toBeInTheDocument();
    expect(screen.queryByText('Nobody joined yet.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByText('Nobody joined yet.')).toBeInTheDocument();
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
  it('switches to the own work in the same place, and the figures stay', async () => {
    await show(MANAGER);
    fireEvent.click(screen.getByRole('button', { name: 'My work' }));
    expect(card('My jobs, in order')).toBeInTheDocument();
    expect(screen.queryByText('Team workload')).toBeNull();
    expect(screen.getByText('Figure 0')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(screen.getByRole('button', { name: /^My jobs/ })).toBeInTheDocument();
  });
});

describe('the officer', () => {
  it('opens on the own jobs, before the figures, and sees nobody else\'s', async () => {
    erp.role = 'Employee';
    await show(OFFICER);
    expect(screen.getByText('Figure 0')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent).slice(0, 6)).toEqual(['My jobs, in order', 'Quick actions', 'Not assigned yet', 'Waiting for others', 'Coming up', expect.stringContaining('The unit today')]);
    expect(within(screen.getByText('My work today').closest('div')!).getByText('1')).toBeInTheDocument();
    expect(screen.queryByText('Needs your decision')).toBeNull();
    expect(within(card('My jobs, in order')).getByRole('button', { name: 'Continue: My ticket' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Team' })).toBeNull();
    expect(screen.queryByText('Team workload')).toBeNull();
  });
  it('still sees a decision that waits for them', async () => {
    await show(data({ manages: false }));
    expect(within(card('Needs your decision')).getByText('Purchase request')).toBeInTheDocument();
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

describe('help from IT', () => {
  const guide = (id: string, title: string, more = {}) => ({ id, title, category: 'Printer', body: `Steps of ${id}`, tags: '', status: 'Published', yes: 14, votes: 16, voted: false, ...more });
  const body: DeptMine = {
    dept: 'it', name: 'IT', today: '2026-12-27', open: 0, answered: 0, needs: 0, doneMonth: 0, requests: [], ask: [{ id: 'S1', name: L('Password reset') }, { id: 'S2', name: L('Technical support') }], notes: [],
    help: {
      services: [{ id: '1', name: 'Internet', state: 'Slow', note: 'Main office', since: '2026-12-27T05:10:00.000Z' }, { id: '2', name: 'Files', state: 'Planned', note: '', since: '', from: '2027-01-02T18:00', to: '2027-01-02T20:00' }, { id: '3', name: 'Email', state: 'Working', note: '', since: '' }],
      guides: [guide('K1', 'The printer does not print'), guide('K2', 'Join the meeting screen', { category: 'Meetings' })],
    },
  } as DeptMine;
  const sent = () => vi.mocked(apiJson).mock.calls.filter(call => call[0] === '/api/it/guides').map(call => JSON.parse(String(call[1]!.body)));
  beforeEach(() => { erp.role = 'Employee'; vi.mocked(apiJson).mockImplementation(async url => (String(url).endsWith('/mine') ? body : {}) as never); });
  it('comes under the cards that were there, with the state of each service in words', async () => {
    render(<DeptStaff dept="it" />);
    await screen.findByText('Internet');
    expect(screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)).toEqual(['Where my requests are', 'Ask IT', 'Good to know', 'Is it working now?', 'Solve it yourself']);
    expect(within(card('Is it working now?')).getAllByRole('listitem').map(row => row.textContent)).toEqual(['InternetMain office · since 09:10Slow', 'FilesPlanned work on 2 Jan, 18:00 to 20:00Planned', 'EmailNo problem knownWorking']);
    expect(screen.getByText('1 slow')).toBeInTheDocument();
  });
  it('finds a guide, takes the answer, and names the guide in the request', async () => {
    render(<DeptStaff dept="it" />);
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'printer' } });
    expect(within(card('Solve it yourself')).getAllByRole('listitem')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Read: The printer does not print' }));
    expect(screen.getByText('Steps of K1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'No' }));
    await waitFor(() => expect(sent()).toMatchObject([{ action: 'open', id: 'K1' }, { action: 'vote', id: 'K1', solved: false }]));
    fireEvent.click(within(card('Solve it yourself')).getByRole('button', { name: 'Ask IT' }));
    expect(navigateTo).toHaveBeenCalledWith('/requests?mine=1&service=S2&tried=The%20printer%20does%20not%20print');
  });
  it('says what is missing when IT wrote nothing yet', async () => {
    vi.mocked(apiJson).mockResolvedValue({ ...body, help: { services: [], guides: [] } });
    render(<DeptStaff dept="it" />);
    expect(await screen.findByText('IT has not listed its services yet.')).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });
});
