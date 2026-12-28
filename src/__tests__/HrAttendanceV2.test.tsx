import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/proto-v2/ProtoV2', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/lib/api-client', () => ({ apiFetch: vi.fn(async () => ({ ok: false })) }));

import HrAttendanceV2 from '@/components/modules/hr/HrAttendanceV2';
import { DEFAULT_POLICY, evaluateDay } from '@/lib/attendance';
import { apiFetch } from '@/lib/api-client';
import type { AttendanceRecord, Employee } from '@/types';

const person = (id: string, name: string, join = '2020-01-01') => ({ id, name, dept: 'Marine Ops', role: 'Guide', status: 'Active', join }) as unknown as Employee;
const row = (id: string, empId: string, date: string, checkIn: string, checkOut: string, status = 'Present', more = {}) =>
  ({ id, empId, date, checkIn, checkOut, totalHours: 0, late: false, early: false, overtime: 0, status, ...more }) as AttendanceRecord;

/* Tuesday 15 December 2026, after the working day. */
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 15, 18, 0)); });
afterEach(() => { vi.useRealTimers(); });

const show = (more = {}) => render(<HrAttendanceV2 employees={[person('E1', 'Amna'), person('E2', 'Badr'), person('E3', 'New Joiner', '2026-12-15')]}
  rows={[row('A1', 'E1', '2026-12-14', '08:00', '16:00'), row('A2', 'E1', '2026-12-15', '08:40', '17:40'), row('A3', 'E2', '2026-12-15', '08:00', '08:00')]} {...more} />);
const cells = (table: HTMLElement, name: string) => [...within(table).getByRole('cell', { name }).closest('tr')!.querySelectorAll('td')].map(td => td.textContent);

describe('HrAttendanceV2', () => {
  it('shows everyone of the day, with the ones who have no record', () => {
    const onEdit = vi.fn();
    show({ onEdit });
    fireEvent.click(screen.getByRole('tab', { name: 'Daily' }));
    const table = screen.getByRole('table', { name: 'Daily Attendance' });
    expect(cells(table, 'Amna')).toEqual(expect.arrayContaining(['08:40', '17:40', '9 h', '1 h', 'Late']));
    expect(cells(table, 'Badr')).toContain('Pending Check-out');
    expect(cells(table, 'New Joiner')).toContain('Absent');
    fireEvent.click(screen.getByRole('button', { name: 'Correct: New Joiner' }));
    expect(onEdit).toHaveBeenCalledWith({ empId: 'E3', date: '2026-12-15', checkIn: '', checkOut: '', recorded: false });
  });

  it('counts no absence before the first record, before joining or after today', () => {
    show();
    for (const [tab, title] of [['Weekly', 'Weekly Attendance'], ['Monthly', 'Monthly Attendance'], ['Yearly', 'Yearly Attendance']]) {
      fireEvent.click(screen.getByRole('tab', { name: tab }));
      const table = screen.getByRole('table', { name: title });
      /* %, expected, present, late, absent, half day, leave, pending, hours, overtime */
      expect(cells(table, 'Amna').slice(2)).toEqual(['100%', '2', '1', '1', '0', '0', '0', '0', '17', '1']);
      expect(cells(table, 'Badr').slice(3, 7)).toEqual(['2', '0', '0', '1']);
      expect(cells(table, 'New Joiner').slice(3, 7)).toEqual(['1', '0', '0', '1']);
    }
  });

  it('opens the people of a day from the calendar', () => {
    show();
    fireEvent.click(screen.getByRole('tab', { name: 'Calendar' }));
    fireEvent.click(screen.getAllByRole('button', { name: '1 present' })[0]);
    expect(cells(screen.getByRole('table', { name: 'Daily Attendance' }), 'Amna')).toContain('Present');
  });

  it('keeps what HR corrected by hand', () => {
    const on = (status: string, checkIn = '08:00', checkOut = '16:00') => evaluateDay(person('E1', 'Amna'), '2026-12-14', row('A1', 'E1', '2026-12-14', checkIn, checkOut, status, { source: 'manual' }), DEFAULT_POLICY, [], '2026-12-15', 0);
    expect(on('Absent')).toMatchObject({ status: 'Absent', workedMinutes: 0 });
    expect(on('Half Day').status).toBe('Half Day');
    expect(on('Present', '', '').status).toBe('Present');
    expect(on('Present', '08:00', '').status).toBe('Pending Check-out');
  });

  const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as Response;
  const device = { ok: true, ranAt: '2026-12-15T10:00:00', inserted: 3, updated: 5, failed: null };

  it('offers the device sync to HR administration only', async () => {
    show();
    expect(screen.queryByRole('button', { name: 'Sync device' })).toBeNull();
    expect(vi.mocked(apiFetch).mock.calls.some(([url]) => String(url).includes('biocloud'))).toBe(false);
  });

  it('syncs the device, reloads the records and says what each source did', async () => {
    const onSynced = vi.fn();
    vi.mocked(apiFetch).mockImplementation(async (url, init) => String(url).includes('biocloud')
      ? answer(200, init?.method === 'POST' ? { last: { ok: false, ranAt: device.ranAt, inserted: 0, updated: 0, error: 'login failed' }, device } : { last: null, device: null }) : answer(500, null));
    show({ onSynced });
    expect(await screen.findByText(/no sync since the ERP was last started/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sync device' }));
    expect(await screen.findByText(/15 Dec 2026, 10:00 · Device: 3 new, 5 updated · BioCloud: failed \(login failed\)/)).toBeInTheDocument();
    expect(onSynced).toHaveBeenCalledTimes(1);
  });

  it('says why when nothing could be read', async () => {
    const onSynced = vi.fn();
    vi.mocked(apiFetch).mockImplementation(async (url, init) => init?.method === 'POST' ? answer(502, { last: { ok: false, ranAt: device.ranAt, inserted: 0, updated: 0, error: 'login failed' }, device: { ...device, ok: false, failed: 'python unavailable' } }) : answer(500, null));
    show({ onSynced });
    fireEvent.click(screen.getByRole('button', { name: 'Sync device' }));
    expect(await screen.findByText(/Device: failed \(python unavailable\) · BioCloud: failed \(login failed\)/)).toBeInTheDocument();
    expect(onSynced).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sync device' })).toBeEnabled();
  });
});
