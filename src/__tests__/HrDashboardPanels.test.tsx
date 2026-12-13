import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import HrDashboardPanels from '@/components/modules/hr/HrDashboardPanels';
import { DEPARTMENT_KPI_RULES } from '@/lib/department-kpis';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';

const TODAY = '2026-12-10'; // Thursday
const emp = (id: string, name: string, dept = 'HR', join = '2025-01-05'): Employee => ({ id, name, dept, role: 'Officer', nationality: 'UAE', visa: 'Valid', status: 'Active', join } as Employee);
const att = (empId: string, date: string, status: AttendanceRecord['status']): AttendanceRecord => ({ id: empId + date, empId, date, checkIn: '08:00', checkOut: '16:00', totalHours: 8, late: 0, early: 0, overtime: 0, status } as unknown as AttendanceRecord);
const leave = (id: string, empId: string, empName: string, from: string, to: string, status: LeaveRequest['status'] = 'Approved'): LeaveRequest =>
  ({ id, empId, empName, dept: 'HR', type: 'Annual Leave', from, to, days: 3, reason: '', status } as LeaveRequest);

const empty = { employees: [], attendance: [], leaves: [], documents: [], today: TODAY };

describe('HrDashboardPanels', () => {
  it('renders every panel heading in prototype order', () => {
    render(<HrDashboardPanels {...empty} />);
    const titles = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent);
    expect(titles).toEqual(['Attendance by day', 'Headcount', 'Workforce', 'Leave taken this year', 'Leave requests', 'Upcoming deadlines', 'Team on duty today']);
  });

  it('shows each empty message when there is no data', () => {
    render(<HrDashboardPanels {...empty} />);
    for (const text of ['No attendance recorded in the last 6 weeks.', 'No join dates recorded.', 'No employees.', 'No approved leave this year.', 'No leave requests.', 'Nothing due in the next 14 days.', 'No attendance recorded today.'])
      expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('shows heatmap percentages as text', () => {
    render(<HrDashboardPanels {...empty} employees={[emp('E1', 'Amal Khan'), emp('E2', 'Badr Ali')]}
      attendance={[att('E1', '2026-12-08', 'Present'), att('E2', '2026-12-08', 'Absent')]} />);
    const panel = screen.getByRole('region', { name: 'Attendance by day' });
    expect(within(panel).getByText('50%')).toBeInTheDocument();
  });

  it('lists at most 4 leave requests and View all opens the leave view', () => {
    const onOpenLeave = vi.fn();
    const leaves = Array.from({ length: 6 }, (_, i) => leave('L' + i, 'E1', 'Person ' + i, '2026-12-20', '2026-12-22', 'Pending'));
    render(<HrDashboardPanels {...empty} employees={[emp('E1', 'Amal Khan')]} leaves={leaves} onOpenLeave={onOpenLeave} />);
    const panel = screen.getByRole('region', { name: 'Leave requests' });
    expect(within(panel).getAllByRole('listitem')).toHaveLength(4);
    fireEvent.click(within(panel).getByRole('button', { name: /view all/i }));
    expect(onOpenLeave).toHaveBeenCalledTimes(1);
  });

  it('team on duty only names the people it was given', () => {
    render(<HrDashboardPanels {...empty} employees={[emp('E1', 'Amal Khan')]} attendance={[att('E1', TODAY, 'Present')]} />);
    const panel = screen.getByRole('region', { name: 'Team on duty today' });
    expect(within(panel).getByText('In office')).toBeInTheDocument();
    expect(within(panel).getByTitle('Amal Khan')).toBeInTheDocument();
  });
});

describe('HR KPI order', () => {
  it('puts the prototype six first and keeps ten indicators', () => {
    const titles = DEPARTMENT_KPI_RULES.HR.map(r => r.title);
    expect(titles.slice(0, 6)).toEqual(['Active employees', 'Present today', 'On leave today', 'Open vacancies', 'Requests waiting', 'Visas expiring — 30 days']);
    expect(titles).toHaveLength(10);
    expect(titles).toContain('Leave awaiting approval');
  });
});
