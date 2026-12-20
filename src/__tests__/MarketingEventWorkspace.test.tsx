import { allMenuHrefs, showMenuLink, openDepartments } from './helpers/menuLinks';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { Sidebar } from '@/components/layout/Sidebar';
import { getAllowedModules } from '@/data/constants';
import { createMockERPContext } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/lib/api-client', () => ({
  apiFetch: vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, modules: [{ id: 'marketing' }, { id: 'events' }] }) })),
}));

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) || null,
  setItem: (k: string, v: string) => store.set(k, v),
  removeItem: (k: string) => store.delete(k),
});

const account = (username: string, name: string, role: string, dept: string) => ({
  id: 'U-' + username, username, name, role, dept,
  email: username + '@example.com', password: 'x', status: 'Active', lastLogin: null, avatar: '',
});
const marketingManager = account('ramy', 'Ramy Osama Mohammed', 'Manager', 'Marketing');
const eventEmployee = account('a.alkeilani', 'Abdulbaset Mohammed Keilani', 'Employee', 'Events');
const administrator = account('admin', 'Super Admin', 'Super Admin', 'Management');

function renderAt(path: string, user: ReturnType<typeof account>) {
  window.history.pushState({}, '', path);
  (useERP as ReturnType<typeof vi.fn>).mockReturnValue(createMockERPContext({ currentUser: user as never }));
  return render(<Sidebar />);
}

const rail = () => screen.getByRole('navigation', { name: 'Department rail' });
const door = (label: string) => { openDepartments(); return rail().querySelector(`[aria-label="${label} workspace"]`); };
const menu = () => screen.getByRole('navigation', { name: /menu$/ });
const menuHrefs = () => allMenuHrefs(menu());

/*
 * Two answers, one workspace. Marketing runs the events, so for Marketing and
 * for the administrators who see every department, Event Management is the
 * section it has always been - inside the Marketing door. The employee assigned
 * to events has no Marketing door at all and gets Event Management on its own.
 */
describe('Event Management under Marketing, and on its own for the event team', () => {
  afterEach(() => { cleanup(); store.clear(); window.history.pushState({}, '', '/'); });

  it('gives the event employee the event screens and no Marketing', () => {
    const ids = getAllowedModules('Events', 'Employee');
    expect(ids).toContain('events');
    expect(ids).toContain('events-approvals');
    expect(ids).not.toContain('marketing');
    expect(ids).not.toContain('marketing-campaigns');

    renderAt('/events', eventEmployee);
    expect(door('Event Management')).not.toBeNull();
    expect(door('Marketing Management')).toBeNull();
    expect(menuHrefs()).toContain('/events/all');
  });

  it('keeps Event Management inside the Marketing door', () => {
    renderAt('/marketing', marketingManager);
    expect(door('Marketing Management')).not.toBeNull();
    expect(door('Event Management')).toBeNull();
    expect(menu().textContent).toContain('Event Management');
    expect(menuHrefs()).toContain('/events/all');
    expect(menuHrefs()).toContain('/events/approvals');
  });

  it('shows the event screens to an administrator through Marketing', () => {
    renderAt('/marketing', administrator);
    expect(menu().textContent).toContain('Event Management');
    expect(menuHrefs()).toContain('/events');
    expect(door('Event Management')).toBeNull();
  });

  it('opens the event register from inside Marketing on an event route', () => {
    renderAt('/events/approvals', administrator);
    expect(menu().textContent).toContain('Event Management');
    const link = showMenuLink(menu(), '/events/approvals');
    expect(link).toBeTruthy();
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('leaves the marketing registers to Marketing and the event registers to the event chain', () => {
    /* The Marketing Manager still reaches the event screens because the event
       approval chain names that seat; a marketing employee does not. */
    expect(getAllowedModules('Marketing', 'Manager')).toContain('events');
    expect(getAllowedModules('Marketing', 'Employee')).not.toContain('events');
  });
});
