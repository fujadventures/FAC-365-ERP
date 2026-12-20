/*
 * Suggests the approved job card (CFA-HR-JD) for an employee from the English
 * job title already on the employee record. Only a suggestion: HR confirms it.
 * Rules are checked in order; the first match wins.
 */

const RULES: { code: string; all: string[]; any?: string[] }[] = [
  { code: 'CFA-HR-JD-001', all: [], any: ['director of fujairah adventures', 'centre manager', 'center manager', 'centre director', 'center director'] },
  { code: 'CFA-HR-JD-002', all: ['coordinator'], any: ['director office', "director's office", 'manager office', "manager's office"] },
  { code: 'CFA-HR-JD-003', all: ['strategic planning'], any: ['head', 'manager', 'director'] },
  { code: 'CFA-HR-JD-004', all: ['strategic planning'] },
  { code: 'CFA-HR-JD-005', all: ['quality'] },
  { code: 'CFA-HR-JD-006', all: ['marketing'], any: ['director', 'manager', 'head'] },
  { code: 'CFA-HR-JD-007', all: ['senior marketing'] },
  { code: 'CFA-HR-JD-008', all: ['events'], any: ['coordinator'] },
  { code: 'CFA-HR-JD-009', all: ['graphic'] },
  { code: 'CFA-HR-JD-010', all: ['photographer'] },
  { code: 'CFA-HR-JD-011', all: ['government communication'] },
  { code: 'CFA-HR-JD-012', all: ['support services'], any: ['head', 'manager'] },
  { code: 'CFA-HR-JD-015', all: [], any: ['auditor', 'accounts controller', 'account controller'] },
  { code: 'CFA-HR-JD-016', all: ['asset'] },
  { code: 'CFA-HR-JD-017', all: [], any: ['archive', 'records and documents'] },
  { code: 'CFA-HR-JD-013', all: ['financial'], any: ['unit', 'head', 'officer', 'manager'] },
  { code: 'CFA-HR-JD-014', all: ['financial'] },
  { code: 'CFA-HR-JD-018', all: ['human resources'], any: ['head', 'officer', 'manager'] },
  { code: 'CFA-HR-JD-019', all: [], any: ['human resources executive', 'hr executive'] },
  { code: 'CFA-HR-JD-022', all: [], any: ['network', 'information security', 'cyber'] },
  { code: 'CFA-HR-JD-020', all: [], any: ['it executive', 'it officer', 'it head', 'information technology'] },
  { code: 'CFA-HR-JD-023', all: ['driver'] },
  { code: 'CFA-HR-JD-024', all: [], any: ['support worker', 'office boy', 'messenger'] },
  { code: 'CFA-HR-JD-025', all: ['infrastructure'] },
  { code: 'CFA-HR-JD-029', all: ['senior projects executive'] },
  { code: 'CFA-HR-JD-026', all: ['exploration'], any: ['head', 'manager', 'officer'] },
  { code: 'CFA-HR-JD-027', all: ['explorer'] },
  { code: 'CFA-HR-JD-028', all: ['project'], any: ['head', 'manager', 'officer'] },
  { code: 'CFA-HR-JD-031', all: ['maintenance', 'supervisor'] },
  { code: 'CFA-HR-JD-032', all: ['maintenance'], any: ['technician'] },
  { code: 'CFA-HR-JD-030', all: ['maintenance'] },
  { code: 'CFA-HR-JD-033', all: ['control'], any: ['head', 'manager'] },
  { code: 'CFA-HR-JD-034', all: ['inspection'], any: ['head', 'officer', 'manager'] },
  { code: 'CFA-HR-JD-035', all: ['inspector'] },
  { code: 'CFA-HR-JD-037', all: ['senior permits'] },
  { code: 'CFA-HR-JD-036', all: ['permit'] },
  { code: 'CFA-HR-JD-039', all: ['trainer'] },
  { code: 'CFA-HR-JD-038', all: [], any: ['training', 'development unit head'] },
];

/** The card code suggested for an English job title, or '' when none fits. */
export function suggestJobCode(role: unknown): string {
  const text = String(role ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const has = (word: string) => new RegExp(`(^|[^a-z])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text);
  for (const rule of RULES) {
    if (!rule.all.every(has)) continue;
    if (rule.any && !rule.any.some(has)) continue;
    return rule.code;
  }
  return '';
}
