import { describe, it, expect } from 'vitest';
import { computeStatus, keepCorrection, mapRecord } from '@/lib/biocloud-sync';

const MAP = { "1": "E012", "12": "E021" };

describe('biocloud attendance mapping', () => {
  it('maps a badge through the employee map', () => {
    const rec = mapRecord({
      BadgeNumber: '12',
      AttendanceDate: '2026-10-27T00:00:00',
      ActualCheckIn: '07:55',
      ActualCheckOut: '16:05',
      ActualDuration: '8.2',
      TotalLate: 0,
      EarlyOut: 0,
      TotalOvertime: '0.2',
    }, MAP);
    expect(rec?.unmapped).toBeNull();
    expect(rec?.record).toMatchObject({
      id: 'ATT-E021-2026-10-27',
      empId: 'E021',
      date: '2026-10-27',
      checkIn: '07:55',
      totalHours: 8.2,
      overtime: 0.2,
    });
  });

  it('flags unmapped badges instead of guessing an employee', () => {
    const rec = mapRecord({ BadgeNumber: '99', AttendanceDate: '2026-10-27' }, MAP);
    expect(rec?.unmapped).toBe('99');
    expect(rec?.record).toBeNull();
  });

  it('drops rows without a valid date', () => {
    expect(mapRecord({ BadgeNumber: '1', AttendanceDate: '' }, MAP)).toBeNull();
    expect(mapRecord({ BadgeNumber: '1', AttendanceDate: 'not-a-date' }, MAP)).toBeNull();
  });
});

describe('biocloud attendance status rules', () => {
  it('no check-in means absent', () => {
    expect(computeStatus({ checkIn: '' })).toBe('Absent');
  });
  it('late check-in is late', () => {
    expect(computeStatus({ checkIn: '08:25', late: true })).toBe('Late');
  });
  it('on-time with check-in is present', () => {
    expect(computeStatus({ checkIn: '07:55' })).toBe('Present');
  });
  it('explicit status wins', () => {
    expect(computeStatus({ status: 'Half Day', checkIn: '' })).toBe('Half Day');
  });
});

describe('a correction made by a person', () => {
  const punch = { id: 'ATT-E1-2026-01-05', empId: 'E1', date: '2026-01-05', checkIn: '08:40', checkOut: '16:00', totalHours: 7.33, status: 'Late' };
  const manual = { ...punch, checkIn: '08:00', checkOut: '16:30', status: 'Present', source: 'manual' };

  it('is not overwritten by a later sync', () => {
    expect(keepCorrection(manual, punch)).toBeNull();
    expect(keepCorrection({ ...manual, checkIn: '', checkOut: '', status: 'Absent' }, punch)).toBeNull();
  });

  it('takes only a missing check-out, after the day is over', () => {
    expect(keepCorrection({ ...manual, checkOut: '' }, punch)).toEqual({ id: punch.id, empId: 'E1', date: punch.date, checkOut: '16:00', totalHours: 8 });
    expect(keepCorrection({ ...manual, checkOut: '' }, { ...punch, date: '2999-01-05' })).toBeNull();
  });

  it('leaves device records to the device', () => {
    expect(keepCorrection({ ...punch, source: 'zk-direct' }, punch)).toBe(punch);
    expect(keepCorrection(undefined, punch)).toBe(punch);
  });
});
