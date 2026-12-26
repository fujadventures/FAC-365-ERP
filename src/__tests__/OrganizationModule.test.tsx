import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { Sidebar } from '@/components/layout/Sidebar';
import { DepartmentArea } from '@/components/layout/sidebar/DepartmentArea';
import { MovedTo } from '@/components/modules/Organization';
import { NAV_ITEMS, getAllowedModules } from '@/data/constants';
import { ORGANIZATION_EVERYBODY, ORGANIZATION_MANAGERS, ORGANIZATION_SIDEBAR_VIEWS } from '@/data/organization-navigation';
import { openOutOfOffice } from '@/lib/approval-ui';
import { moduleFromLocation, modulePath } from '@/lib/erp-routes';
import { createMockERPContext, mockEmployeeUser, mockSuperAdminUser } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/lib/api-client', () => ({ apiJson: vi.fn(), apiFetch: vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, modules: NAV_ITEMS.map(n => ({ id: n.id })), waitingOnMe: 0 }) })) }));

const pages = ORGANIZATION_SIDEBAR_VIEWS.map(page => page.id);
const show = (user: object, path: string) => { window.history.pushState({}, '', path); (useERP as any).mockReturnValue(createMockERPContext({ currentUser: user as any })); render(<Sidebar />); };
afterEach(() => { cleanup(); window.history.pushState({}, '', '/'); });

describe('Organization pages', () => {
  it('have the approved order, a vector icon and their own address', () => {
    expect(pages).toEqual(['approvals-inbox', 'delegations', 'services-catalogue', 'requests', 'budget-management', 'department-status', 'reports']);
    for (const page of ORGANIZATION_SIDEBAR_VIEWS) {
      expect(page.icon).toContain('<svg');
      expect(modulePath(page.id)).toBe('/' + page.id);
      expect(moduleFromLocation({ pathname: '/' + page.id, search: '' })).toBe(page.id);
    }
  });
  it('are open to everybody, except the numbers, which are for managers', () => {
    for (const page of ORGANIZATION_EVERYBODY) for (const [dept, role] of [['HR', 'Employee'], ['IT', 'Manager'], ['Finance', 'Manager'], ['Management', 'Manager']]) expect(getAllowedModules(dept, role)).toContain(page);
    for (const page of ORGANIZATION_MANAGERS) {
      expect(getAllowedModules('HR', 'Employee')).not.toContain(page);
      for (const dept of ['HR', 'Finance', 'Management']) expect(getAllowedModules(dept, 'Manager')).toContain(page);
    }
  });
  it('are under Home for the organization, with the open page marked and the departments kept', () => {
    show(mockSuperAdminUser, '/department-status');
    const menu = within(screen.getByRole('navigation', { name: 'Home menu' }));
    for (const page of ORGANIZATION_SIDEBAR_VIEWS) expect(menu.getAllByRole('link', { name: page.label })).toHaveLength(1);
    expect(menu.getByRole('link', { name: 'Department Status' })).toHaveAttribute('aria-current', 'page');
    expect(menu.getByText('Departments')).toBeInTheDocument();
  });
  it('are in the tools of a department manager', () => {
    show({ ...mockEmployeeUser, dept: 'HR', role: 'Manager' }, '/budget-management');
    expect(screen.getByRole('link', { name: 'Budget Control' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByRole('button', { name: 'Tools & Services' }));
    fireEvent.click(screen.getByRole('button', { name: 'Requests & Workflow' }));
    expect(screen.getByRole('link', { name: 'Delegations' })).toHaveAttribute('href', '/delegations');
  });
  it('show many departments as the icon grid to somebody who covers for the organization', () => {
    const doors = ['hr', 'finance', 'it', 'assets', 'marketing'].map(id => ({ id, label: id, icon: '' }));
    const area = (list: typeof doors) => <DepartmentArea departments={list} selected="hr" org={false} tag="Covering" ownDept="HR" compact={false} onChoose={() => {}} onHome={() => {}} />;
    const { rerender } = render(area(doors));
    expect(screen.queryByText('Your department')).not.toBeInTheDocument();
    expect(screen.getByText('Covering')).toBeInTheDocument();
    rerender(area(doors.slice(0, 2)));
    expect(screen.getByText('Your department')).toBeInTheDocument();
  });
  it('take over the older addresses', async () => {
    openOutOfOffice();
    expect(window.location.pathname + window.location.search).toBe('/delegations?new=1');
    render(<MovedTo path="/department-status" />);
    await waitFor(() => expect(window.location.pathname).toBe('/department-status'));
  });
});
