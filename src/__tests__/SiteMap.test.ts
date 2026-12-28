import { describe, expect, it } from 'vitest';
import { attention, frameOf, kmBetween, mapPins, placeLabels, siteCard, type MapInput } from '@/lib/site-map';

const today = '2026-12-28';
const now = Date.parse('2026-12-28T10:51:00+04:00');
const at = (time: string) => new Date(`${today}T${time}:00+04:00`).toISOString();
const site = (id: string, name: string, latitude: string, longitude: string, more = {}) => ({ id, name, latitude, longitude, visitorCapacity: 200, ...more });
const input = (more: Partial<MapInput> = {}): MapInput => ({
  today, now,
  sites: [site('W', 'Wadi site', '25.20', '56.20'), site('C', 'Coast site', '25.30', '56.20'), site('N', 'New site', '', '')],
  shifts: [
    { id: 'a', destId: 'C', rangerId: 'E1', rangerName: 'Ranger One', status: 'On patrol', scheduledDate: today, startTime: '06:00', endTime: '14:00', lastSeen: at('10:40') },
    { id: 'b', destId: 'W', rangerId: 'E2', rangerName: 'Ranger Two', status: 'Completed', scheduledDate: today, startTime: '06:00', endTime: '08:00' },
  ],
  incidents: [{ id: 'i1', destId: 'W', type: 'Medical', severity: 'High', status: 'Reported', dateTime: at('09:40') }, { id: 'i2', destId: 'W', type: 'Fire', severity: 'High', status: 'Closed', dateTime: at('08:00') }],
  warnings: [{ id: 'w1', destId: 'W', type: 'Flash flood', accessRestriction: 'Limited access', status: 'Active', dateIdentified: today, reviewDate: '2026-12-30' }],
  counts: [{ destId: 'W', date: today, in: 40, out: 4 }],
  teams: [{ id: 't', name: 'Main team', latitude: 25.2, longitude: 56.28, dueAt: at('11:30'), stage: 'On time' }],
  ...more,
});

describe('the map of the sites', () => {
  it('measures a distance in kilometres', () => {
    expect(kmBetween({ lat: 25.2, lng: 56.2 }, { lat: 25.3, lng: 56.2 })).toBeCloseTo(11.1, 1);
  });
  it('shows running shifts, open incidents, warnings in force and teams that are out', () => {
    const { pins, missing } = mapPins(input());
    expect(pins.map(p => [p.layer, p.label, p.note, p.tone])).toEqual([
      ['sites', 'Wadi site', 'Limited access, 36 now', 'at'], ['sites', 'Coast site', 'Open, 0 now', 'ok'],
      ['rangers', 'Ranger One', 'on patrol', 'in'],
      ['incidents', 'Medical, High', 'since 09:40', 'cr'],
      ['warnings', 'Flash flood', 'until 30 Dec', 'at'],
      ['teams', 'Main team', 'check-in due 11:30', 'nu'],
    ]);
    expect(missing).toEqual(['New site']);
  });
  it('turns a ranger or a team that did not check in red', () => {
    const late = input({ teams: [{ id: 't', name: 'Main team', latitude: 25.2, longitude: 56.28, dueAt: at('10:00'), stage: 'Overdue' }] });
    late.shifts[0].lastSeen = at('09:50');
    const { pins } = mapPins(late);
    expect(pins.filter(p => p.layer === 'rangers' || p.layer === 'teams').map(p => [p.note, p.tone])).toEqual([['missed check-in', 'cr'], ['check-in late since 10:00', 'cr']]);
  });
  it('says for one site who is there and who is nearest', () => {
    expect(siteCard(input(), 'W')).toMatchObject({
      stage: 'Limited access', now: 36, room: 200, rangers: [], nearestRanger: { name: 'Ranger One', km: 11 }, incidents: ['Medical, High · 09:40'], warnings: ['Flash flood until 30 Dec'], nearestTeam: { name: 'Main team', km: 8 },
    });
    expect(siteCard(input(), 'C')).toMatchObject({ rangers: ['Ranger One'], nearestRanger: null, incidents: [], warnings: [] });
    expect(siteCard(input(), 'N')).toMatchObject({ nearestRanger: null, nearestTeam: null });
  });
  it('opens on the site that needs somebody first', () => {
    expect(attention(input())).toBe('W');
    expect(attention(input({ incidents: [], warnings: [] }))).toBe('W');
    expect(attention(input({ sites: [] }))).toBe('');
  });
  it('draws north and east to the same scale and names the distance between the lines', () => {
    const { at: place, km, gap } = frameOf([{ lat: 25.2, lng: 56.2 }, { lat: 25.3, lng: 56.2 }], 600, 460);
    const [a, b] = [place({ lat: 25.2, lng: 56.2 }), place({ lat: 25.3, lng: 56.2 })];
    expect(a.y).toBeGreaterThan(b.y);
    expect((a.y - b.y) / gap * km).toBeCloseTo(11.1, 1);
    const east = place({ lat: 25.25, lng: 56.25 }).x - place({ lat: 25.25, lng: 56.2 }).x;
    expect(east / gap * km).toBeCloseTo(kmBetween({ lat: 25.25, lng: 56.2 }, { lat: 25.25, lng: 56.25 }), 1);
    expect(gap).toBeGreaterThanOrEqual(45);
    for (const n of [frameOf([{ lat: 25, lng: 56 }], 600, 460), frameOf([], 0, 0)]) expect([n.km, n.gap].every(Number.isFinite)).toBe(true);
  });
  it('keeps the names inside the map and off each other', () => {
    const boxes = placeLabels(Array.from({ length: 6 }, (_, i) => ({ id: String(i), x: 300 + i, y: 440, width: 150, height: 34 })), 600, 460);
    boxes.forEach((a, i) => {
      expect(a.left >= 0 && a.left + 150 <= 600 && a.top >= 0 && a.top + 34 <= 460).toBe(true);
      boxes.slice(i + 1).forEach(b => expect(a.left + 150 <= b.left || b.left + 150 <= a.left || a.top + 34 <= b.top || b.top + 34 <= a.top).toBe(true));
    });
  });
});
