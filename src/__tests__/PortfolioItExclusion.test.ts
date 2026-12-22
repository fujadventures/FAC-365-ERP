import { describe, expect, it } from 'vitest';
import { isItProject } from '@/lib/it-workflow';

/* The Projects pages show the shared register without IT's own projects. */
describe('Portfolio IT exclusion', () => {
  it('excludes IT projects by department or category', () => {
    for (const row of [{ dept: 'IT' }, { dept: 'it' }, { dept: 'ICT' }, { dept: 'Projects', category: 'IT' }]) expect(isItProject(row)).toBe(true);
  });

  it('keeps every other project', () => {
    for (const row of [{ dept: 'Projects' }, { dept: 'Marketing', category: 'Digital' }, {}]) expect(isItProject(row)).toBe(false);
  });
});
