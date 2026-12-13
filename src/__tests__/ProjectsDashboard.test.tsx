import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import ProjectsDashboard from '@/components/modules/projects/ProjectsDashboard';

vi.mock('@/components/ui/ViewExport', () => ({ default: () => null }));

const TODAY = '2026-12-12';
const projects = [
  { id: 'P1', name: 'Wadi trail', status: 'In Progress', startDate: '2026-10-01', endDate: '2027-02-28', completion: 40, budget: 1000, spent: 600 },
  { id: 'P2', name: 'Car park', status: 'Delayed', startDate: '2026-11-01', endDate: '2027-01-31', completion: 20, budget: 1000, spent: 100 },
];
const tasks = [
  { id: 'T1', projectId: 'P1', task: 'Survey', status: 'Completed', dueDate: '2026-12-08' },
  { id: 'T2', projectId: 'P2', task: 'Permit', status: 'In Progress', dueDate: '2026-12-09' },
  { id: 'T3', projectId: 'P1', task: 'Signage', status: 'Assigned', dueDate: '2026-12-15' },
];
const milestones = [{ id: 'M1', projectId: 'P1', name: 'Phase 2', dueDate: '2026-12-20', status: 'Pending', progress: 30 }];

const setup = (over: Partial<React.ComponentProps<typeof ProjectsDashboard>> = {}) => {
  const onOpen = vi.fn(), onOpenProject = vi.fn();
  render(<ProjectsDashboard projects={projects} tasks={tasks} milestones={milestones} budgets={[]} actions={[]} today={TODAY}
    onOpen={onOpen} onOpenProject={onOpenProject} onRefresh={vi.fn()} {...over} />);
  return { onOpen, onOpenProject };
};

describe('ProjectsDashboard', () => {
  it('shows the six indicators from the records', () => {
    setup();
    const kpis = within(screen.getByRole('region', { name: 'Key indicators' }));
    expect(kpis.getByText('Active projects').previousSibling?.textContent).toBe('2');
    expect(kpis.getByText('Tasks done').previousSibling?.textContent).toBe('1');
    expect(kpis.getByText('Overdue tasks').previousSibling?.textContent).toBe('1');
    expect(kpis.getByText('Budget used').previousSibling?.textContent).toBe('35%');
    expect(kpis.getByText('In 1 project')).toBeInTheDocument();
  });

  it('lays the panels out in the prototype order', () => {
    setup();
    expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual([
      'Project timeline', 'Tasks due vs done', 'Next milestones', 'Upcoming deadlines', 'Budget snapshot',
    ]);
  });

  it('puts the delayed project first on the timeline and opens it', () => {
    const { onOpenProject } = setup();
    const names = screen.getAllByRole('button', { name: /Wadi trail|Car park/ });
    expect(names.map(b => b.textContent)).toEqual(['Car park', 'Wadi trail']);
    expect(screen.getByText('Delayed')).toBeInTheDocument();
    fireEvent.click(names[0]);
    expect(onOpenProject).toHaveBeenCalledWith('P2');
  });

  it('lists the milestone and the deadline, and switches to the board', () => {
    const { onOpen } = setup();
    expect(screen.getByText('Phase 2 · Wadi trail')).toBeInTheDocument();
    expect(screen.getByText('Signage')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Board' }));
    expect(onOpen).toHaveBeenCalledWith('board');
  });

  it('says so when there is nothing to show', () => {
    setup({ projects: [], tasks: [], milestones: [] });
    expect(screen.getByText(/No open projects with dates/)).toBeInTheDocument();
    expect(screen.getByText('No milestones due in the next 3 weeks.')).toBeInTheDocument();
    expect(screen.getByText(/No Projects budget set for 2026/)).toBeInTheDocument();
    expect(screen.queryByText('Needs my action')).not.toBeInTheDocument();
  });
});
