import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const erp: any = {
  currentUser: { username: 'admin', name: 'Super Admin', role: 'Super Admin', dept: 'Management' },
  lang: 'en', setActiveModule: vi.fn(), erpSettings: { fiscalYear: '2026' },
  requests: [
    { id: 'REQ-1', title: 'Letter Approval: {{subjectLine}}', status: 'Pending', category: 'Letter Approval', targetDept: 'finance', date: '2026-07-14', history: [] },
    { id: 'REQ-2', title: 'test', status: 'In Progress', targetDept: 'administration', date: '2026-11-11', dueDate: '2026-11-20', submittedBy: 'admin', history: [] },
  ],
};
vi.mock('@/context/ERPContext', () => ({ useERP: () => erp }));
import HomeDashboard from '@/components/ui/HomeDashboard';

const home = {
  today: '2026-12-19', fiscalYear: 2026,
  budget: { total: 61040000, spent: 100, lines: 8, byDept: [{ dept: 'Finance', allocated: 60000000, spent: 0 }] },
  pos: { count: 3, amount: 123000, depts: ['Events'], monthly: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 123000, 0] },
  deadlines: [{ date: '2026-12-20', days: 1, title: 'Post-event report', source: 'Adventure Connect', dept: 'Events' }],
  calendar: [], approvals: [{ id: 'L1', kind: 'leave-manager', module: 'hr', title: 'Annual', by: 'A', dept: 'HR', date: '2026-12-01' }],
  projects: { active: 0, draft: 1 }, letters: { total: 48, approved: 46 },
};

const line = (id: string, more: object = {}) => ({ id, title: id, from: 'HR', ref: id, due: '', priority: '', state: 'To do', doneOn: '', url: '/approvals-inbox', own: false, task: false, notes: '', asked: 'A', ...more });
const work = { today: '2026-12-19', meetings: [], items: [line('approval:1', { title: 'Annual leave of A', approval: true, more: 'Leave request' }), line('approval:2', { approval: true }), line('more-time:T1', { approval: true }), line('My task', { due: '2026-12-18' }), line('Decided one', { approval: true, state: 'Done', doneOn: '2026-12-19' })] };

describe('HomeDashboard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T13:00:00+04:00'));
    globalThis.fetch = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('/api/workspace/pages') ? work : home), { status: 200 })) as any;
  });

  it('greets with the full name, not just the first word', () => {
    render(<HomeDashboard canSeeCentre={false} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome back, Super Admin');
  });

  it('shows budget figures from the server and counts one list of approvals everywhere', async () => {
    render(<HomeDashboard canSeeCentre />);
    await waitFor(() => expect(screen.getAllByText('61.0M', { exact: false }).length).toBeGreaterThan(0));
    expect(screen.getByText('8 budget lines · FY 2026')).toBeTruthy();
    expect(screen.getByText('2 waiting')).toBeTruthy();
    expect(screen.getByText('2 items wait for your decision.', { exact: false })).toBeTruthy();
    const figure = (label: string) => (screen.getByText(label).querySelector('b') || screen.getByText(label).parentElement!.querySelector('b'))!.textContent;
    expect([figure('My approvals'), figure('Waiting for your action'), figure('Decided today'), figure('Overdue tasks')]).toEqual(['2', '2', '1', '1']);
    // A request for more time is not in Approvals, so it is named on its own.
    expect(screen.getByRole('button', { name: /^1 more in My tasks/ })).toBeTruthy();
    // A request that waits for somebody else is not this person's decision.
    expect(screen.queryByRole('button', { name: /^Review: Letter/ })).toBeNull();
  });

  it('never shows an unfilled template field', async () => {
    render(<HomeDashboard canSeeCentre />);
    await waitFor(() => expect(screen.getByText('Post-event report')).toBeTruthy());
    expect(document.body.textContent).not.toContain('{{');
  });

  it('hides centre-wide department tiles from a unit head', async () => {
    render(<HomeDashboard canSeeCentre={false} />);
    await waitFor(() => expect(screen.getByText('Post-event report')).toBeTruthy());
    expect(screen.queryByText('Departments at a glance')).toBeNull();
  });

  describe('for the General Manager', () => {
    const L = (en: string) => ({ en, ar: en });
    const unit = (id: string, state: string, pill: string) => ({ id, name: L(id), state, pill: L(pill), line: L(`${id} line`), go: `/${id}`, figures: [{ value: '3', label: L('Open') }], graph: { kind: 'none', add: L(`Enter ${id}`), go: `/${id}/add` }, panels: [], lastAt: '2026-12-18T08:00:00Z', now: [], late: [{ key: 'l', tone: 'red', title: L('Late thing'), meta: L('26 Dec') }], lateCount: 7, next: [], waits: [], waitCount: 0, last: '2026-12-18' });
    const centre = {
      at: '2026-12-19T09:00:00Z', today: '2026-12-19', headline: L('5 of 6 sites are open.'), chips: [{ key: 'visitors', value: null, label: L('visitors') }], kpis: {}, names: [], feed: [], meetings: { list: [{ id: 'M1', title: 'Budget review', date: '2026-12-19', start: '14:00', end: '15:00', assumed: false, place: 'Main office', people: ['Noor'], agenda: '', mine: false, held: false, go: '/administration/meetings?open=M1' }], lateActions: 2, noMinutes: 0 }, deadlines: [], charts: Object.fromEntries(['visitors', 'bySite', 'heat', 'cash', 'budgets', 'projects', 'incidents'].map(key => [key, { kind: 'none', add: L(`Add ${key}`), go: '/finance' }])), week: Array.from({ length: 6 }, (_, i) => ({ key: `w${i}`, tone: 'gry', title: L(`Date ${i}`), meta: L('x') })),
      urgent: [{ key: 'u', tone: 'red', title: L('Medical'), meta: L('since 10:00'), go: '/destination/incidents' }], figures: [{ key: 'visitors', label: L('Visitors today'), value: null, meta: L('Not entered today'), color: '#005172', go: '/destination/sites' }],
      depts: [unit('it', 'act', 'Act now'), unit('hr', 'ok', 'On track')],
    };
    beforeEach(() => { globalThis.fetch = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('/centre') ? centre : url.includes('/api/workspace/pages') ? work : home), { status: 200 })) as any; });

    it('opens with the centre and every department, and keeps the older page under Show', async () => {
      render(<HomeDashboard canSeeCentre />);
      await waitFor(() => expect(screen.getByText('5 of 6 sites are open.')).toBeTruthy());
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Fujairah Adventures today');
      expect(screen.getByText('Not entered today').closest('button')!.textContent).toContain('—');
      await waitFor(() => expect(screen.getByText('2 open')).toBeTruthy());
      expect(screen.queryByText('Open work runway')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Show' }));
      expect(screen.getByText('Open work runway')).toBeTruthy();
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    });
    it('filters the departments and opens one in place', async () => {
      render(<HomeDashboard canSeeCentre />);
      const it = await screen.findByRole('button', { name: 'IT, Act now' });
      fireEvent.click(it);
      const box = screen.getByRole('region', { name: 'it' });
      expect(within(box).getByText('Problem (7)')).toBeTruthy();
      expect(within(box).getByText('Last entry 18 Dec')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'On track 1' }));
      expect(screen.queryByText('it line')).toBeNull();
      expect(screen.getByRole('button', { name: 'People, On track' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Next 7 days' }));
      expect(screen.getByText('Date 5')).toBeTruthy();
    });
    it('shows the meetings, and only the own ones under Mine', async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-19T09:00:00Z') });
      try {
        render(<HomeDashboard canSeeCentre />);
        expect(await screen.findByText('in 1 h')).toBeTruthy();
        expect(screen.getByText('Actions are late')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Mine' }));
        expect(screen.getByText('No meeting of yours on this day.')).toBeTruthy();
        expect(screen.queryByText('Budget review')).toBeNull();
      } finally { vi.useRealTimers(); }
    });
    it('a missing graph says what to enter and its button does not open the card', async () => {
      render(<HomeDashboard canSeeCentre />);
      fireEvent.click(await screen.findByRole('button', { name: 'Open: Enter it' }));
      expect(screen.queryByRole('region', { name: 'it' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Open: Add cash' })).toBeTruthy();
    });
  });
});
