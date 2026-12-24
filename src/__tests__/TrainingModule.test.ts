import { describe, expect, it } from 'vitest';
import { VIEW_MAP } from '@/components/modules/Training';
import { getAllowedModules } from '@/data/constants';
import { TRAINING_OLD_VIEWS, TRAINING_SIDEBAR_VIEWS, trainingSidebarSection } from '@/data/training-navigation';
import { departmentApiDenial } from '@/lib/access-policy';
import { TRAINING_DATA_TABLES, TRAINING_READ_ONLY } from '@/lib/table-access';

describe('Training navigation', () => {
  it('has the pages of the approved design, in its order, each with a vector icon', () => {
    expect(TRAINING_SIDEBAR_VIEWS.map(view => view.id)).toEqual(['courses', 'batches', 'enrollments', 'students', 'trainers', 'assessments', 'certificates', 'competencies', 'budget', 'reports', 'settings']);
    for (const view of TRAINING_SIDEBAR_VIEWS) { expect(view.icon).toContain('<svg'); expect(VIEW_MAP['training-' + view.id]).toBe(view.id); }
    expect(VIEW_MAP.training).toBe('dashboard');
  });
  it('opens the matching new page for every older address', () => {
    for (const [old, page] of Object.entries(TRAINING_OLD_VIEWS)) { expect(VIEW_MAP['training-' + old]).toBe(page); expect(trainingSidebarSection(old)).toBe(page); }
    expect(trainingSidebarSection('nothing')).toBe('dashboard');
  });
});

describe('Training access', () => {
  const staff = { role: 'Employee', dept: 'IT', username: 'x' };
  it('gives everybody My training, and Finance the budget page only', () => {
    expect(getAllowedModules('IT', 'Employee')).toContain('my-training');
    expect(getAllowedModules('IT', 'Employee')).not.toContain('training');
    expect(getAllowedModules('Finance', 'Manager')).toEqual(expect.arrayContaining(['my-training', 'training-budget']));
    expect(getAllowedModules('Finance', 'Manager')).not.toContain('training');
  });
  it('keeps the office routes for Training and opens the ones that check the person', () => {
    for (const route of ['pages', 'enrolments', 'sessions', 'assessments', 'evaluation', 'verify']) expect(departmentApiDenial(staff, '/api/training/' + route), route).toBeNull();
    for (const route of ['courses', 'trainers', 'certificates', 'settings']) expect(departmentApiDenial(staff, '/api/training/' + route), route).toBeTruthy();
    expect(departmentApiDenial({ ...staff, dept: 'Training' }, '/api/training/courses')).toBeNull();
  });
  it('lets the shared table route read the registers but never write them', () => { expect(TRAINING_READ_ONLY).toEqual(TRAINING_DATA_TABLES); });
});
