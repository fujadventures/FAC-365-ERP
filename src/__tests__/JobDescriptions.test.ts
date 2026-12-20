import { describe, expect, it } from 'vitest';
import { buildOrgTree, groupByUnit, kpisByDocument, matchDocuments, statsOf, treeDepth, type JobDocument } from '@/lib/job-description-tree';

/* Pure helpers behind the HR job-description cards and org chart. */

function doc(overrides: Partial<JobDocument> & { title: string }): JobDocument {
  return {
    code: 'JD-' + overrides.title,
    unit: 'Unit A',
    section: 'Section A',
    reportsTo: '',
    subordinates: '',
    supervisory: 'لا',
    jobFamily: 'Family',
    jobSubfamily: 'Sub',
    grade: 'Grade',
    summary: 'Summary of ' + overrides.title,
    responsibilities: ['Duty one', 'Duty two'],
    authorities: { finalApproval: '', preparation: '', limits: '', financialLimit: '', reference: '' },
    qualifications: { degree: '', preferred: '', certificates: '' },
    experience: {},
    competencies: { behavioral: [], technical: [], leadership: [] },
    kpis: ['KPI shared', 'KPI ' + overrides.title],
    workConditions: {},
    relationships: { internal: [], external: [] },
    ...overrides,
  };
}

const docs = [
  doc({ title: 'Director', unit: 'Management', reportsTo: 'Higher Authority', kpis: ['KPI shared'] }),
  doc({ title: 'HR Head', unit: 'Support', reportsTo: 'Director', kpis: ['KPI shared', 'KPI HR'] }),
  doc({ title: 'HR Executive', unit: 'Support', reportsTo: 'HR Head' }),
  doc({ title: 'Explorer', unit: 'Infrastructure', reportsTo: 'Director' }),
];

describe('job description helpers', () => {
  it('groups cards by unit and keeps every role', () => {
    const groups = groupByUnit(docs);
    expect(groups.map(group => group.unit)).toEqual(['Support', 'Infrastructure', 'Management']);
    expect(groups[0].docs.map(entry => entry.title)).toEqual(['HR Executive', 'HR Head']);
    expect(groups.reduce((sum, group) => sum + group.docs.length, 0)).toBe(4);
  });

  it('searches title, code, unit and summary', () => {
    expect(matchDocuments(docs, 'explorer').map(entry => entry.title)).toEqual(['Explorer']);
    expect(matchDocuments(docs, 'summary of hr').map(entry => entry.title)).toEqual(['HR Head', 'HR Executive']);
    expect(matchDocuments(docs, '', 'Support')).toHaveLength(2);
    expect(matchDocuments(docs, 'nothing')).toHaveLength(0);
  });

  it('builds the reporting tree from reportsTo', () => {
    const tree = buildOrgTree(docs);
    expect(tree).toHaveLength(1);
    expect(tree[0].doc.title).toBe('Director');
    expect(tree[0].children.map(child => child.doc.title)).toEqual(['Explorer', 'HR Head']);
    expect(tree[0].children[1].children[0].doc.title).toBe('HR Executive');
    expect(treeDepth(tree)).toBe(3);
  });

  it('still shows a card caught in a reporting cycle', () => {
    const cycle = [doc({ title: 'A', reportsTo: 'B' }), doc({ title: 'B', reportsTo: 'A' })];
    const tree = buildOrgTree(cycle);
    expect(tree).toHaveLength(1);
    const titles = tree.flatMap(node => [node.doc.title, ...node.children.map(child => child.doc.title)]);
    expect(titles).toContain('A');
    expect(titles).toContain('B');
  });

  it('counts roles, units, duties, KPIs and competencies', () => {
    const stats = statsOf(docs);
    expect(stats.roles).toBe(4);
    expect(stats.units).toBe(3);
    expect(stats.responsibilities).toBe(8);
    expect(stats.kpis).toBe(7);
    expect(stats.sections).toBe(1);
  });

  it('lists each KPI with every role that carries it', () => {
    const shared = kpisByDocument(docs).find(entry => entry.kpi === 'KPI shared');
    expect(shared?.roles).toEqual(['Director', 'HR Head', 'HR Executive', 'Explorer']);
  });
});
