import React from 'react';
import { render, screen, fireEvent, cleanup, within, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { Sidebar } from '@/components/layout/Sidebar';
import { apiFetch } from '@/lib/api-client';
import { NAV_ITEMS, getAllowedModules } from '@/data/constants';
import { createMockERPContext, mockSuperAdminUser, mockEmployeeUser } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiFetch: vi.fn() }));

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) || null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });

type Inbox = { waitingOnMe: number } | 'fail';
function mockApi(inbox: Inbox = { waitingOnMe: 0 }) {
  (apiFetch as any).mockImplementation(async (url: string) => {
    if (url.startsWith('/api/approvals/inbox')) {
      if (inbox === 'fail') throw new Error('down');
      return { ok: true, status: 200, json: async () => ({ items: [], total: inbox.waitingOnMe, waitingOnMe: inbox.waitingOnMe }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, modules: NAV_ITEMS.map(n => ({ id: n.id })) }) };
  });
}

const hrStaff = { ...mockEmployeeUser, username: 'hk1', name: 'Halima Al-Kindi', dept: 'HR', role: 'Employee' };

function renderAs(user: any, path = '/', overrides: Record<string, any> = {}) {
  window.history.pushState({}, '', path);
  const ctx = createMockERPContext({ currentUser: user, ...overrides });
  (useERP as any).mockReturnValue(ctx);
  render(<Sidebar />);
  return ctx;
}

afterEach(() => { cleanup(); store.clear(); vi.clearAllMocks(); window.history.pushState({}, '', '/'); });

describe('sand sidebar count tiles', () => {
  it('shows the approvals count for an approver', async () => {
    mockApi({ waitingOnMe: 5 });
    renderAs(mockSuperAdminUser);
    expect(await screen.findByRole('button', { name: 'Approvals, 5 waiting' })).toBeInTheDocument();
  });

  it('staff without approvals get no Approvals button, and My requests opens requests', async () => {
    mockApi({ waitingOnMe: 3 });
    const ctx = renderAs(hrStaff, '/hr');
    expect(screen.queryByRole('button', { name: /^Approvals/ })).not.toBeInTheDocument();
    expect((apiFetch as any).mock.calls.some(([url]: [string]) => url.startsWith('/api/approvals/inbox'))).toBe(false);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Quick access' })).getByRole('button', { name: 'My requests' }));
    expect(ctx.setActiveModule).toHaveBeenCalledWith('requests');
  });

  it('a failed count still renders the tile', async () => {
    mockApi('fail');
    renderAs(mockSuperAdminUser);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole('button', { name: 'Approvals' })).toBeInTheDocument();
  });

  it('my tasks opens the one list of all departments', () => {
    mockApi();
    const allowed = getAllowedModules(hrStaff.dept, hrStaff.role);
    const ctx = renderAs(hrStaff, '/hr');
    fireEvent.click(screen.getByRole('button', { name: 'My tasks' }));
    expect(ctx.setActiveModule).toHaveBeenCalledWith(allowed.includes('planner') ? 'planner' : 'projects-mytasks');
  });

  it('has a TV screen in the tools', async () => {
    mockApi();
    renderAs(hrStaff, '/hr');
    fireEvent.click(screen.getAllByRole('button', { name: 'Tools & Services' })[0]);
    expect(await screen.findByText('TV screen')).toBeInTheDocument();
    cleanup();
    renderAs({ ...hrStaff, dept: 'Projects' }, '/projects');
    fireEvent.click(screen.getAllByRole('button', { name: 'Tools & Services' })[0]);
    expect(await screen.findByText('TV screen')).toBeInTheDocument();
  });

  it('alerts are left to the header bell, not repeated in the sidebar', () => {
    mockApi();
    renderAs(mockSuperAdminUser);
    expect(screen.queryByRole('button', { name: /^Alerts/ })).not.toBeInTheDocument();
  });
});

describe('sand sidebar department area', () => {
  const rail = () => within(screen.getByRole('navigation', { name: 'Department rail' }));

  it('staff see their own department card and no grid', () => {
    mockApi();
    renderAs(hrStaff, '/hr');
    const doors = rail().getAllByRole('button').filter(b => / workspace$/.test(b.getAttribute('aria-label') || '') && b.getAttribute('aria-label') !== 'Home workspace');
    expect(doors.map(b => b.getAttribute('aria-label'))).toEqual(['Human Resources workspace']);
    expect(rail().queryByText('Departments')).not.toBeInTheDocument();
    expect(rail().getByText('Your department')).toBeInTheDocument();
  });

  it('staff on Home see their department pages directly, with Home first', () => {
    mockApi();
    renderAs(hrStaff, '/');
    const menu = within(screen.getByRole('navigation', { name: /menu$/ }));
    const links = menu.getAllByRole('link').map(a => a.getAttribute('aria-label'));
    expect(links[0]).toBe('Home');
    expect(links.length).toBeGreaterThan(3);
    const hrefs = menu.getAllByRole('link').map(a => a.getAttribute('href') || '');
    expect(['/', '/dashboard']).toContain(hrefs[0]);
    expect(hrefs.filter(h => h.startsWith('/hr/')).length).toBeGreaterThan(2);
  });

  it('organization users see the department grid on Home', () => {
    mockApi();
    renderAs(mockSuperAdminUser, '/');
    expect(rail().getByText('All departments')).toBeInTheDocument();
    expect(rail().getByText('All departments').parentElement).toHaveTextContent('Admin');
    expect(rail().getByRole('button', { name: 'Finance & Accounts workspace' })).toBeInTheDocument();
    expect(rail().getByRole('button', { name: 'IT & System Admin workspace' })).toBeInTheDocument();
  });

  it('inside a department one card shows it, and Change opens every department with the current one marked', () => {
    mockApi();
    renderAs(mockSuperAdminUser, '/hr');
    const card = screen.getByRole('button', { name: /Human Resources.*Change department/ });
    expect(card).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Department rail' })).not.toBeInTheDocument();
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-expanded', 'true');
    expect(rail().queryByRole('button', { name: /All departments/ })).not.toBeInTheDocument();
    expect(rail().getByRole('button', { name: 'Finance & Accounts workspace' })).toBeInTheDocument();
    expect(rail().getByRole('button', { name: 'Human Resources workspace' })).toHaveAttribute('aria-current', 'page');
    expect(rail().getByRole('button', { name: 'Finance & Accounts workspace' })).not.toHaveAttribute('aria-current');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(card).toHaveAttribute('aria-expanded', 'false');
  });

  it('unmapped department still shows a card', () => {
    mockApi();
    renderAs({ ...hrStaff, dept: 'Designers', role: 'Staff' }, '/');
    expect(rail().getByText('Designers')).toBeInTheDocument();
  });

  it('assistant button opens the assistant', () => {
    mockApi();
    const ctx = renderAs(hrStaff, '/hr');
    fireEvent.click(screen.getByRole('button', { name: 'Ask AI' }));
    expect(ctx.openAIModal).toHaveBeenCalled();
  });

  it('collapsed rail keeps every department reachable', () => {
    mockApi();
    renderAs(mockSuperAdminUser, '/hr', { sidebarOpen: false });
    expect(rail().getByRole('button', { name: 'Finance & Accounts workspace' })).toBeInTheDocument();
    expect(screen.getByRole('complementary')).toHaveClass('collapsed');
  });
});

describe('sand sidebar quick access and switch tabs', () => {
  it('quick access shows only pages the user may open', () => {
    mockApi();
    renderAs(hrStaff, '/hr');
    const allowed = getAllowedModules(hrStaff.dept, hrStaff.role);
    const quick = within(screen.getByRole('navigation', { name: 'Quick access' }));
    expect(quick.getByRole('button', { name: 'Ask AI' })).toBeInTheDocument();
    expect(quick.getByRole('button', { name: 'My requests' })).toBeInTheDocument();
    expect(Boolean(quick.queryByRole('button', { name: 'Letters' }))).toBe(allowed.includes('official-letters'));
    expect(quick.queryByRole('button', { name: /^Approvals/ })).not.toBeInTheDocument();
  });

  it('tools opens the tools list', () => {
    mockApi();
    renderAs(mockSuperAdminUser, '/hr');
    fireEvent.click(screen.getByRole('button', { name: 'Tools & Services' }));
    expect(screen.getByRole('navigation', { name: 'Tools & Services menu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Requests & Workflow' })).toBeInTheDocument();
  });

  it('splits the department pages into Daily work, Requests and Manage', () => {
    mockApi();
    renderAs(mockSuperAdminUser, '/hr/leave');
    const menu = screen.getByRole('navigation', { name: /menu$/ });
    const tab = (name: RegExp) => screen.getByRole('tab', { name });
    expect(tab(/^Daily work/)).toHaveAttribute('aria-selected', 'true');
    expect(within(menu).getByRole('link', { name: 'Leave Management' })).toHaveAttribute('aria-current', 'page');
    expect(within(menu).queryByRole('link', { name: 'Employee Grievances' })).not.toBeInTheDocument();
    fireEvent.click(tab(/^Requests/));
    expect(within(menu).getByRole('link', { name: 'Employee Grievances' })).toBeInTheDocument();
    expect(within(menu).queryByRole('link', { name: 'Leave Management' })).not.toBeInTheDocument();
    fireEvent.click(tab(/^Manage/));
    expect(within(menu).getByRole('link', { name: 'Settings' })).toBeInTheDocument();
    expect(within(menu).getAllByRole('link')[0]).toHaveAttribute('href', '/hr');
  });

  it('search looks across all three tabs', () => {
    mockApi();
    renderAs(mockSuperAdminUser, '/hr/leave');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search workspace menu' }), { target: { value: 'griev' } });
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Employee Grievances' })).toBeInTheDocument();
  });

  it('the profile card is left to the top bar', () => {
    mockApi();
    renderAs(hrStaff, '/hr');
    expect(screen.queryByRole('button', { name: 'Account menu' })).not.toBeInTheDocument();
  });
});
