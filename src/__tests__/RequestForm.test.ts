import { describe, expect, it } from 'vitest';
import { alike, fieldsText, missingAnswers, outlineFor, questionsOf, routeOf, sameRequest, STARTERS, topServices } from '@/lib/request-form';

const vehicle = { id: 'S1', name: 'Vehicle Request', dept: 'Administration', seeded: true, fields: 'Details', approval: 'Manager → department head' };

describe('the questions of a service', () => {
  it('come from the starter list until the department writes its own', () => {
    const list = questionsOf(vehicle);
    expect(list.find(q => q.name === 'Destination')).toMatchObject({ required: true, kind: 'text' });
    expect(list.find(q => q.name === 'Trip date')?.kind).toBe('date');
    expect(list.some(q => q.name === 'Details')).toBe(false);
    expect(fieldsText(vehicle)).toContain('Destination*');
    expect(questionsOf({ ...vehicle, fieldsSet: true })).toEqual([]);
    expect(questionsOf({ ...vehicle, fields: 'Size, Text*, Details' })).toEqual([{ name: 'Size', required: false, kind: 'text' }, { name: 'Text', required: true, kind: 'text' }]);
    expect(questionsOf({ ...vehicle, name: 'Office Support' })).toEqual([]);
    expect(questionsOf({ ...vehicle, dept: 'Assets' })).toEqual([]);
    expect(questionsOf({ ...vehicle, link: '/hr/leave' })).toEqual([]);
  });
  it('have at least one that must be answered in every starter, and no name twice', () => {
    expect(Object.keys(STARTERS).length).toBeGreaterThanOrEqual(10);
    for (const [key, fields] of Object.entries(STARTERS)) {
      const [dept, name] = key.split('|');
      const list = questionsOf({ dept, name, seeded: true, fields: 'Details' });
      expect(list.some(q => q.required), key).toBe(true);
      expect(list.length, key).toBe(fields.split(',').length);
    }
  });
  it('name what is still empty', () => {
    expect(missingAnswers({ ...vehicle, fields: 'Size*, Text' }, { Size: ' ' })).toEqual(['Size']);
    expect(missingAnswers({ ...vehicle, fields: 'Size*, Text' }, { Size: '2 m' })).toEqual([]);
  });
});

describe('the same request twice', () => {
  const open = { id: 'RQ-1', serviceId: 'S1', title: 'Car to carry trail signs', submittedBy: 'ali', status: 'Submitted' };
  const next = { id: '', serviceId: 'S1', title: 'car to carry the trail signs.' };
  it('is found by service and nearly the same title', () => {
    expect(alike('Car to carry trail signs', 'car, to carry the trail signs')).toBe(true);
    expect(alike('Banner for the trail', 'By the head')).toBe(false);
    expect(alike('طلب سيارة للموقع', 'طلب سيارة للموقع')).toBe(true);
    expect(alike('', '')).toBe(false);
    expect(sameRequest([open], next)?.id).toBe('RQ-1');
  });
  it('is not a closed one, a draft, another service or the request itself', () => {
    for (const other of [{ ...open, status: 'Completed' }, { ...open, status: 'Draft' }, { ...open, status: 'Withdrawn' }, { ...open, serviceId: 'S2' }]) expect(sameRequest([other], next)).toBeUndefined();
    expect(sameRequest([open], { ...next, id: 'RQ-1' })).toBeUndefined();
  });
});

describe('the approval route', () => {
  const who = { manager: [{ name: 'Mona' }], heads: { Administration: [{ name: 'Adam', standIn: 'Sara', until: '2027-01-05' }] } };
  it('names the people and the stand-in', () => {
    expect(routeOf(vehicle, who).map(s => [s.kind, s.people.map(p => p.name)])).toEqual([['send', []], ['manager', ['Mona']], ['head', ['Adam']], ['work', []], ['rate', []]]);
    expect(routeOf(vehicle, who)[2].people[0]).toMatchObject({ standIn: 'Sara', until: '2027-01-05' });
  });
  it('asks a person once when they hold both steps', () => {
    expect(routeOf(vehicle, { manager: [{ name: 'Adam' }], heads: who.heads }).map(s => s.kind)).toEqual(['send', 'manager', 'work', 'rate']);
  });
  it('is short when no approval is needed, and names who always does it', () => {
    expect(routeOf({ ...vehicle, approval: 'None', doneBy: 'sara' }, who).map(s => s.kind)).toEqual(['send', 'work', 'rate']);
  });
});

it('puts the services somebody uses most first', () => {
  const asked = [{ serviceId: 'B' }, { serviceId: 'A' }, { serviceId: 'B' }, { serviceId: 'gone' }];
  expect(topServices([{ id: 'A' }, { id: 'B' }, { id: 'C' }], asked).map(s => s.id)).toEqual(['B', 'A']);
});
it('writes an outline in the language of the page', () => {
  expect(outlineFor(vehicle, false)).toMatch(/:\n/);
  expect(outlineFor(vehicle, true)).toMatch(/[\u0600-\u06FF]/);
});
