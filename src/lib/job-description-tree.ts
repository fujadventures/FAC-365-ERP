/**
 * Pure helpers for the HR job-description cards.
 * The card data itself is served by /api/hr/job-descriptions.
 */

export interface JobCompetency {
  competency: string;
  level: string;
  definition: string;
}

export interface JobDocument {
  code: string;
  title: string;
  unit: string;
  section: string;
  reportsTo: string;
  subordinates: string;
  supervisory: string;
  jobFamily: string;
  jobSubfamily: string;
  grade: string;
  summary: string;
  responsibilities: string[];
  authorities: {
    finalApproval: string;
    preparation: string;
    limits: string;
    financialLimit: string;
    reference: string;
  };
  qualifications: { degree: string; preferred: string; certificates: string };
  experience: Record<string, string>;
  competencies: { behavioral: JobCompetency[]; technical: JobCompetency[]; leadership: JobCompetency[] };
  kpis: string[];
  workConditions: Record<string, string>;
  relationships: { internal: string[]; external: string[] };
}

export interface JobPayload {
  source: string;
  generatedAt: string;
  count: number;
  units: Record<string, number>;
  documents: JobDocument[];
}

export interface OrgNode {
  doc: JobDocument;
  children: OrgNode[];
}

export interface JobStats {
  roles: number;
  units: number;
  responsibilities: number;
  kpis: number;
  competencies: number;
  sections: number;
}

/** The 7 units, biggest first, each with its roles. */
export function groupByUnit(docs: JobDocument[]): { unit: string; docs: JobDocument[] }[] {
  const groups = new Map<string, JobDocument[]>();
  for (const doc of docs) {
    const key = doc.unit || 'Unassigned';
    groups.set(key, [...(groups.get(key) ?? []), doc]);
  }
  return [...groups.entries()]
    .map(([unit, list]) => ({ unit, docs: [...list].sort((a, b) => a.title.localeCompare(b.title)) }))
    .sort((a, b) => b.docs.length - a.docs.length || a.unit.localeCompare(b.unit));
}

/** Free-text search plus an optional unit filter. */
export function matchDocuments(docs: JobDocument[], query: string, unit = 'All'): JobDocument[] {
  const needle = query.trim().toLowerCase();
  return docs.filter(doc => {
    if (unit !== 'All' && doc.unit !== unit) return false;
    if (!needle) return true;
    const haystack = `${doc.title} ${doc.code} ${doc.unit} ${doc.section} ${doc.jobFamily} ${doc.summary}`;
    return haystack.toLowerCase().includes(needle);
  });
}

/** The reporting tree: roles whose manager is not on a card become roots. */
export function buildOrgTree(docs: JobDocument[]): OrgNode[] {
  const byTitle = new Map(docs.map(doc => [doc.title, doc]));
  const childrenOf = (title: string) => docs
    .filter(doc => doc.reportsTo === title)
    .sort((a, b) => a.title.localeCompare(b.title));
  const seen = new Set<string>();
  const build = (doc: JobDocument): OrgNode => {
    if (seen.has(doc.title)) return { doc, children: [] };
    seen.add(doc.title);
    return { doc, children: childrenOf(doc.title).map(build) };
  };
  const roots = docs
    .filter(doc => !byTitle.has(doc.reportsTo) || doc.reportsTo === doc.title)
    .sort((a, b) => a.reportsTo.localeCompare(b.reportsTo) || a.title.localeCompare(b.title));
  const tree = roots.map(build);
  // Any card left out (a cycle) is still shown, under its own root.
  for (const doc of docs) if (!seen.has(doc.title)) tree.push(build(doc));
  return tree;
}

/** Depth of the deepest reporting line, for the org-chart caption. */
export function treeDepth(nodes: OrgNode[]): number {
  return nodes.reduce((max, node) => Math.max(max, 1 + treeDepth(node.children)), 0);
}

/** The A/R paragraphs are lists of activities separated by Arabic commas. */
export function splitAuthority(text: string): string[] {
  return String(text || '')
    .split(/[،؛;]/)
    .map(item => item.trim().replace(/^[.·\s]+|[.·\s]+$/g, ''))
    .filter(item => item.length > 3);
}

export function statsOf(docs: JobDocument[]): JobStats {  return {
    roles: docs.length,
    units: new Set(docs.map(doc => doc.unit)).size,
    responsibilities: docs.reduce((sum, doc) => sum + doc.responsibilities.length, 0),
    kpis: docs.reduce((sum, doc) => sum + doc.kpis.length, 0),
    competencies: docs.reduce((sum, doc) => sum + doc.competencies.behavioral.length + doc.competencies.technical.length + doc.competencies.leadership.length, 0),
    sections: new Set(docs.map(doc => doc.section).filter(section => section && section !== 'لا ينطبق')).size,
  };
}

/** All KPIs with the roles that carry them, for the Strategy catalogue link. */
export function kpisByDocument(docs: JobDocument[]): { kpi: string; roles: string[] }[] {
  const map = new Map<string, string[]>();
  for (const doc of docs) {
    for (const kpi of doc.kpis) map.set(kpi, [...(map.get(kpi) ?? []), doc.title]);
  }
  return [...map.entries()].map(([kpi, roles]) => ({ kpi, roles }));
}
