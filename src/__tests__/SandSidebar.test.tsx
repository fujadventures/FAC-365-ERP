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

  it('staff without approvals get a Requests tile', async () => {
    mockApi({ waitingOnMe: 3 });
    const ctx = renderAs(hrStaff, '/hr');
    const tile = screen.getByRole('button', { name: 'Requests' });
    expect(screen.queryByRole('button', { name: /^Approvals/ })).not.toBeInTheDocument();
    expect((apiFetch as any).mock.calls.some(([url]: [string]) => url.startsWith('/api/approvals/inbox'))).toBe(false);
    fireEvent.click(tile);
    expect(ctx.setActiveModule).toHaveBeenCalledWith('requests');
  });

  it('a failed count still renders the tile', async () => {
    mockApi('fail');
    renderAs(mockSuperAdminUser);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole('button', { name: 'Approvals' })).toBeInTheDocument();
  });

  it('alerts shows the unread count', () => {
    mockApi();
    const notifications = [
      { id: 'a', type: 'info', message: 'x', user: 'admin1', read: false, date: '2026-12-01', requestId: '' },
      { id: 'b', type: 'info', message: 'y', user: 'admin1', read: false, date: '2026-12-02', requestId: '' },
      { id: 'c', type: 'info', message: 'z', user: 'someone', read: false, date: '2026-12-02', requestId: '' },
    ];
    renderAs(mockSuperAdminUser, '/', { notifications });
    expect(screen.getByRole('button', { name: 'Alerts, 2 unread' })).toBeInTheDocument();
  });

  it('alerts tile asks the header to open notifications', () => {
    mockApi();
    const heard = vi.fn();
    window.addEventListener('erp:open-notifications', heard);
    renderAs(mockSuperAdminUser);
    fireEvent.click(screen.getByRole('button', { name: /^Alerts/ }));
    window.removeEventListener('erp:open-notifications', heard);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('tasks tile falls back to the planner without My tasks', () => {
    mockApi();
    const allowed = getAllowedModules(hrStaff.dept, hrStaff.role);
    const ctx = renderAs(hrStaff, '/hr');
    fireEvent.click(screen.getByRole('button', { name: /^Tasks/ }));
    expect(ctx.setActiveModule).toHaveBeenCalledWith(allowed.includes('projects-mytasks') ? 'projects-mytasks' : 'planner');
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

  it('organization users see the department grid on Home', () => {
    mockApi();
    renderAs(mockSuperAdminUser, '/');
    const toggle = rail().getByRole('button', { name: /All departments/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(toggle).getByText('Admin')).toBeInTheDocument();
    expect(rail().getByRole('button', { name: 'Finance & Accounts workspace' })).toBeInTheDocument();
    expect(rail().getByRole('button', { name: 'IT & System Admin workspace' })).toBeInTheDocument();
  });

  it('inside a department the grid folds so the page list keeps its room', () => {
    mockApi();
    renderAs(mockSuperAdminUser, '/hr');
    const toggle = rail().getByRole('button', { name: /All departments/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(rail().queryByRole('button', { name: 'Finance & Accounts workspace' })).not.toBeInTheDocument();
    expect(within(toggle).getByText('HR')).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(rail().getByRole('button', { name: 'Finance & Accounts workspace' })).toBeInTheDocument();
  });

  it('unmapped department still shows a card', () => {
    mockApi();
    renderAs({ ...hrStaff, dept: 'Designers', role: 'Staff' }, '/');
    expect(rail().getByText('Designers')).toBeInTheDocument();
  });

  it('assistant button opens the assistant', () => {
    mockApi();
    const ctx = renderAs(hrStaff, '/hr');
    fireEvent.click(screen.getByRole('button', { name: 'Ask FAC assistant' }));
    expect(ctx.openAIModal).toHaveBeenCalled();
  });

  it('collapsed rail keeps every department reachable', () => {
    mockApi();
    renderAs(mockSuperAdminUser, '/hr', { sidebarOpen: false });
    expect(rail().getByRole('button', { name: 'Finance & Accounts workspace' })).toBeInTheDocument();
    expect(screen.getByRole('complementary')).toHaveClass('collapsed');
  });
});

describe('sand sidebar everyone section and user card', () => {
  it('everyone tiles show only allowed pages', () => {
    mockApi();
    renderAs(hrStaff, '/hr');
    const allowed = getAllowedModules(hrStaff.dept, hrStaff.role);
    const everyone = within(screen.getByRole('region', { name: 'Everyone' }));
    expect(everyone.getByRole('button', { name: 'My workspace' })).toBeInTheDocument();
    expect(everyone.getByRole('button', { name: 'My requests' })).toBeInTheDocument();
    expect(everyone.getByRole('button', { name: 'Tools & Services' })).toBeInTheDocument();
    expect(everyone.queryByRole('button', { name: 'Requests & Workflow' })).not.toBeInTheDocument();
    expect(everyone.getByRole('button', { name: 'My tasks' })).toBeInTheDocument();
    expect(Boolean(everyone.queryByRole('button', { name: 'Letters' }))).toBe(allowed.includes('official-letters'));
  });

  it('everyone tiles open their module', () => {
    mockApi();
    const ctx = renderAs(hrStaff, '/hr');
    fireEvent.click(within(screen.getByRole('region', { name: 'Everyone' })).getByRole('button', { name: 'My tasks' }));
    expect(ctx.setActiveModule).toHaveBeenCalledWith('planner');
  });

  it('more tools opens the tools list', () => {
    mockApi();
    renderAs(mockSuperAdminUser, '/hr');
    fireEvent.click(screen.getByRole('button', { name: 'Tools & Services' }));
    expect(screen.getByRole('navigation', { name: 'Tools & Services menu' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Requests & Workflow' })).toBeInTheDocument();
  });

  it('account menu signs out and shows the role', () => {
    mockApi();
    const ctx = renderAs(hrStaff, '/hr');
    expect(screen.getByText('HA')).toBeInTheDocument();
    const menuButton = screen.getByRole('button', { name: 'Account menu' });
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(menuButton);
    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    expect(ctx.logout).toHaveBeenCalled();
  });

  it('account menu toggles dark mode and language, and Escape closes it', () => {
    mockApi();
    const ctx = renderAs(hrStaff, '/hr');
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Dark mode' }));
    expect(ctx.toggleDark).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'العربية' }));
    expect(ctx.toggleLang).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
