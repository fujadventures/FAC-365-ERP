import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import DepartmentWorkCharts from '@/components/ui/DepartmentWorkCharts';

afterEach(cleanup);
describe('Department work analytics', () => {
  it('plots one source without adding overlapping sources and excludes archived records', () => {
    const row = { id: 'T-1', title: 'Fix printer', status: 'Open', assignee: 'Alex', password: 'private-secret' };
    render(<DepartmentWorkCharts department="IT" sources={{ tickets: [row, { id: 'old', status: 'Closed', archived: true }], openTickets: [row] }}/>);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Open: 1');
    fireEvent.click(screen.getByRole('button', { name: /Open/ }));
    expect(screen.getByText('Fix printer')).toBeTruthy();
    expect(screen.queryByText('private-secret')).toBeNull();
    fireEvent.change(screen.getByLabelText('IT chart record source'), { target: { value: 'openTickets' } });
    expect(screen.queryByRole('region', { name: 'Chart record details' })).toBeNull();
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Open: 1');
  });
  it('renders nothing when every source is empty or unavailable', () => {
    const { container } = render(<DepartmentWorkCharts department="Finance" sources={{ budgets: undefined, purchases: [] }}/>);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByText('No records in the current module view.')).toBeNull();
  });
  it('hides the charts instead of drawing blank panels for an empty selected source', () => {
    render(<DepartmentWorkCharts department="Finance" sources={{ budgets: undefined, purchases: [{ id: 'P-1', status: 'Open' }], journals: [] }}/>);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Open: 1');
    fireEvent.change(screen.getByLabelText('Finance chart record source'), { target: { value: 'journals' } });
    expect(screen.getByText('No records in the current module view.')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByText('Deadline health')).toBeNull();
    fireEvent.change(screen.getByLabelText('Finance chart record source'), { target: { value: 'budgets' } });
    expect(screen.getByText('This record source is unavailable for your access.')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
  });
  it('keeps records with missing status visible instead of claiming completion', () => {
    render(<DepartmentWorkCharts department="Projects" sources={{ projects: [{ id: 'P-1' }, { id: 'P-2', status: 'In Progress' }] }}/>);
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('Not recorded: 1');
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('In Progress: 1');
  });
  it('never treats creation or submission dates as deadlines', () => {
    render(<DepartmentWorkCharts department="HR" sources={{ leaves: [{ id: 'L-1', status: 'Pending', submittedDate: '2020-01-01', createdDate: '2020-01-01' }] }}/>);
    expect(screen.queryByText('Deadline health')).toBeNull();
    expect(screen.getByText(/deadline field: none recorded/)).toBeTruthy();
  });
  it('buckets only open records by their true deadline and hides the panel when all are closed', () => {
    const { unmount } = render(<DepartmentWorkCharts department="Assets" sources={{ assets: [
      { id: 'A-1', status: 'Active', dueDate: '2020-01-01' },
      { id: 'A-2', status: 'Closed', dueDate: '2020-01-01' },
      { id: 'A-3', status: 'Active', dueDate: '2999-01-01' },
    ] }}/>);
    expect(screen.getByText('Deadline health')).toBeTruthy();
    expect(screen.getByText('1 overdue record needs attention.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Overdue/ }).textContent).toContain('1');
    unmount();
    render(<DepartmentWorkCharts department="Assets" sources={{ assets: [{ id: 'A-1', status: 'Closed', dueDate: '2020-01-01' }] }}/>);
    expect(screen.queryByText('Deadline health')).toBeNull();
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Closed: 1');
  });
});
