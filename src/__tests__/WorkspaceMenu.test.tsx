import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { Sidebar } from '@/components/layout/Sidebar';
import GlobalSearch from '@/components/ui/GlobalSearch';
import { NAV_ITEMS } from '@/data/constants';
import { MY_WORK, WORKSPACE_OLD_PATHS, WORKSPACE_SIDEBAR_VIEWS } from '@/data/workspace-navigation';
import { shellAr } from '@/i18n/shell-ar';
import { apiFetch } from '@/lib/api-client';
import { moduleFromLocation } from '@/lib/erp-routes';
import { createMockERPContext, mockEmployeeUser, mockSuperAdminUser } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiFetch: vi.fn() }));

const hr = { ...mockEmployeeUser, dept: 'HR', role: 'Employee' };
const people: [string, typeof hr][] = [['HR staff', hr], ['Services staff', { ...hr, dept: 'Services' }], ['Administration staff', { ...hr, dept: 'Administration' }], ['Finance manager', { ...hr, dept: 'Finance', role: 'Manager' }], ['administrator', mockSuperAdminUser as typeof hr]];
const at = (user: typeof hr, path: string, node: React.ReactNode) => {
  window.history.pushState({}, '', path);
  vi.mocked(useERP).mockReturnValue(createMockERPContext({ currentUser: user }) as never);
  render(<>{node}</>);
};
beforeEach(() => { vi.mocked(apiFetch).mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => url.startsWith('/api/search') ? { results: [{ id: 'task:T1', title: 'Leave plan', module: 'My Tasks', type: 'task', url: '/planner?open=T1' }] } : { ok: true, items: [], modules: NAV_ITEMS.map(item => ({ id: item.id })) } }) as Response); });
afterEach(() => { cleanup(); vi.clearAllMocks(); window.history.pushState({}, '', '/'); });

describe('My workspace in the menu', () => {
  it.each(people)('has the same eight pages for %s', (_, user) => {
    at(user, '/planner', <Sidebar />);
    const menu = within(screen.getByRole('navigation', { name: 'My workspace menu' }));
    expect(menu.getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(WORKSPACE_SIDEBAR_VIEWS.map(view => view.href));
    expect(menu.getByRole('link', { name: 'My Tasks' })).toHaveAttribute('aria-current', 'page');
  });
  it('tells My Requests and the Requests of the organization apart', () => {
    at(mockSuperAdminUser as typeof hr, '/requests?mine=1', <Sidebar />);
    expect(screen.getByRole('link', { name: 'My Requests' })).toHaveAttribute('aria-current', 'page');
    cleanup();
    at(mockSuperAdminUser as typeof hr, '/requests', <Sidebar />);
    expect(within(screen.getByRole('navigation', { name: 'Home menu' })).getByRole('link', { name: 'Requests' })).toHaveAttribute('aria-current', 'page');
  });
  it('has an Arabic word and a vector icon for every page', () => {
    for (const view of WORKSPACE_SIDEBAR_VIEWS) { expect(shellAr(view.label), view.label).toMatch(/[\u0600-\u06ff]/); expect(view.icon).toContain('<svg'); }
  });
  it('sends the older addresses to a page that exists', () => {
    for (const [from, to] of Object.entries(WORKSPACE_OLD_PATHS)) {
      const [pathname, search] = to.split('?');
      expect(moduleFromLocation({ pathname, search: search ?? '' }), from).not.toBe('dashboard');
      expect(moduleFromLocation({ pathname: from, search: '' }), from).toBe('dashboard'); // No page of its own is hidden.
    }
    expect(moduleFromLocation({ pathname: MY_WORK, search: '' })).toBe('dashboard');
  });
});

describe('Search window', () => {
  it('finds pages in English and Arabic, and the arrows and Enter open a result', async () => {
    at(hr, '/', <GlobalSearch />);
    fireEvent.click(screen.getByRole('button', { name: /Open global search/ }));
    const box = screen.getByRole('combobox');
    fireEvent.change(box, { target: { value: 'مهامي' } });
    expect(screen.getAllByRole('option')[0]).toHaveTextContent('My Tasks');
    fireEvent.change(box, { target: { value: 'leave' } });
    await waitFor(() => expect(screen.getByRole('option', { name: /Leave plan/ })).toBeInTheDocument());
    expect(screen.getByRole('option', { name: /Leave Management/ })).toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'ArrowUp' }); // From the first round to the last.
    expect(screen.getByRole('option', { name: /Leave plan/ })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(window.location.pathname + window.location.search).toBe('/planner?open=T1');
  });
  it('shows a person no page of another department', () => {
    at({ ...hr, dept: 'Services' }, '/', <GlobalSearch />);
    fireEvent.click(screen.getByRole('button', { name: /Open global search/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'payroll' } });
    expect(screen.queryByRole('option', { name: /payroll/i })).not.toBeInTheDocument();
  });
});
