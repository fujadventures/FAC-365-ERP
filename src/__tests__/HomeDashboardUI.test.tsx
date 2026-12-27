import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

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
    render(<HomeDashboard canSeeCentre />);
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
});
