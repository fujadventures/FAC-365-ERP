import { daysToExpiry, EXPIRING_SOON_DAYS } from '@/lib/employee-docs';

/*
 * What the employee profile page and its route share: which fields exist, who
 * they belong to, when a paper needs attention and how complete a file is.
 * Pure functions only.
 */

export type Rec = Record<string, unknown>;
export const text = (value: unknown) => String(value ?? '').trim();

/** Kept in the shared `employees` register. */
export const REGISTER_FIELDS = ['name', 'dept', 'role', 'email', 'phone', 'nationality', 'visa', 'join', 'probationEnd', 'status', 'jobCode', 'description'] as const;
/** Kept in the private profile; shown to HR, the employee and their manager. */
export const WORK_FIELDS = ['managerId', 'workLocation', 'contractType', 'contractEnd', 'grade', 'schedule', 'skills', 'languages', 'education'] as const;
/** Shown to HR and the employee only. */
export const PRIVATE_FIELDS = [
  'nameAr', 'birthDate', 'gender', 'maritalStatus', 'dependants', 'address', 'personalEmail', 'personalPhone',
  'emergencyName', 'emergencyRelation', 'emergencyPhone',
  'emiratesId', 'emiratesIdExpiry', 'passportNo', 'passportExpiry', 'visaNo', 'visaExpiry', 'labourCardNo', 'labourCardExpiry', 'insuranceNo', 'insuranceExpiry',
] as const;

export const GENDERS = ['Female', 'Male'];
export const MARITAL = ['Single', 'Married', 'Divorced', 'Widowed'];
export const RELATIONS = ['Spouse', 'Father', 'Mother', 'Brother', 'Sister', 'Son', 'Daughter', 'Friend', 'Other'];
export const CONTRACTS = ['Full time', 'Part time', 'Fixed term', 'Temporary', 'Secondment', 'Internship'];
export const STATUSES = ['Active', 'On Leave', 'Inactive'];
export const VISAS = ['Citizen', 'Residence', 'Visit'];
export const LETTERS = ['Salary Certificate', 'Experience Letter', 'Attendance Correction', 'Data Update'];

export const LEAVE_TYPES = ['Annual Leave', 'Sick Leave', 'Emergency Leave', 'Unpaid Leave'];

/** What an employee may ask HR to correct, with its name on the page. HR approves every one; the record changes only then. */
export const CHANGE_FIELDS: Record<string, string> = {
  phone: 'Work phone', personalPhone: 'Personal phone', personalEmail: 'Personal email', address: 'Home address', maritalStatus: 'Marital status', dependants: 'Dependants',
  emergencyName: 'Emergency contact name', emergencyRelation: 'Emergency contact relation', emergencyPhone: 'Emergency contact phone',
  emiratesId: 'Emirates ID', emiratesIdExpiry: 'Emirates ID expiry', passportNo: 'Passport number', passportExpiry: 'Passport expiry', visaNo: 'Visa number', visaExpiry: 'Visa expiry',
  labourCardNo: 'Labour card number', labourCardExpiry: 'Labour card expiry', insuranceNo: 'Insurance number', insuranceExpiry: 'Insurance expiry',
  bankName: 'Bank name', iban: 'UAE IBAN',
};
export const BANK_FIELDS = ['bankName', 'iban'];
/** One asked change as HR and the employee see it. */
export interface DetailChange { id: string; requestId: string; by: string; at: string; fields: { key: string; label: string; was: string; now: string }[] }

export const listOf = (value: unknown) => text(value).split(',').map(item => item.trim()).filter(Boolean);
export const isCitizen = (employee: Rec) => /^(uae|emirati|united arab emirates)$/i.test(text(employee.nationality)) || text(employee.visa) === 'Citizen';

export type PaperState = 'Expired' | 'Expiring' | 'Valid' | 'No date' | 'Missing';
export interface Paper { key: string; label: string; number: string; expiry: string; state: PaperState; days: number | null; docId?: string }

export function paperState(expiry: unknown, held: boolean, today: string): { state: PaperState; days: number | null } {
  const days = daysToExpiry(text(expiry), today);
  if (days === null) return { state: held ? 'No date' : 'Missing', days: null };
  return { state: days < 0 ? 'Expired' : days <= EXPIRING_SOON_DAYS ? 'Expiring' : 'Valid', days };
}

const PAPERS = [
  { key: 'emiratesId', label: 'Emirates ID' },
  { key: 'passport', label: 'Passport', number: 'passportNo' },
  { key: 'visa', label: 'Residence visa', number: 'visaNo', expat: true },
  { key: 'labourCard', label: 'Labour card', number: 'labourCardNo', expat: true },
  { key: 'insurance', label: 'Health insurance', number: 'insuranceNo' },
];

/** The papers this person needs; UAE nationals need no visa or labour card. */
export function papersOf(employee: Rec, profile: Rec, today: string): Paper[] {
  return PAPERS.flatMap(paper => {
    const number = text(profile[paper.number ?? paper.key]);
    const expiry = text(profile[paper.key + 'Expiry']);
    if (paper.expat && isCitizen(employee) && !number && !expiry) return [];
    return [{ key: paper.key, label: paper.label, number, expiry, ...paperState(expiry, !!number, today) }];
  });
}

const RANK: Record<PaperState, number> = { Expired: 0, Expiring: 1, Missing: 2, 'No date': 3, Valid: 4 };
export const bySoonest = (a: Paper, b: Paper) => RANK[a.state] - RANK[b.state] || (a.days ?? 1e6) - (b.days ?? 1e6) || a.label.localeCompare(b.label);
export const needsAction = (paper: Pick<Paper, 'state'>) => paper.state === 'Expired' || paper.state === 'Expiring';

/** How much of the file is filled in, and what is still missing. `iban` null: this reader may not know. */
export function completeness(employee: Rec, profile: Rec, iban: boolean | null): { percent: number; missing: string[] } {
  const checks: [string, unknown][] = [
    ['Photo', employee.avatar], ['Work email', employee.email], ['Phone', employee.phone], ['Joining date', employee.join], ['Nationality', employee.nationality],
    ['Date of birth', profile.birthDate], ['Gender', profile.gender], ['Home address', profile.address],
    ['Emergency contact', text(profile.emergencyName) && text(profile.emergencyPhone)],
    ['Emirates ID', text(profile.emiratesId) && text(profile.emiratesIdExpiry)],
    ['Passport', text(profile.passportNo) && text(profile.passportExpiry)],
    ...(isCitizen(employee) ? [] : [
      ['Residence visa', text(profile.visaNo) && text(profile.visaExpiry)],
      ['Labour card', text(profile.labourCardNo) && text(profile.labourCardExpiry)],
    ] as [string, unknown][]),
    ['Health insurance', text(profile.insuranceNo) && text(profile.insuranceExpiry)],
    ['Contract type', profile.contractType], ['Work location', profile.workLocation], ['Job card', employee.jobCode],
    ['Education', profile.education], ['Skills', profile.skills],
    ...(iban === null ? [] : [['Bank IBAN', iban]] as [string, unknown][]),
  ];
  const missing = checks.filter(([, value]) => !value).map(([label]) => label);
  return { percent: Math.round((checks.length - missing.length) / checks.length * 100), missing };
}

/** "3 yrs 4 mo" between two days. */
export function serviceLength(from: unknown, to: string): string {
  const [y, m, d] = text(from).slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  if (!y || !m || !d) return '';
  const months = (ty - y) * 12 + tm - m - (td < d ? 1 : 0);
  if (months < 0) return 'Not started yet';
  const years = Math.floor(months / 12);
  return [years ? `${years} yr${years === 1 ? '' : 's'}` : '', months % 12 || !years ? `${months % 12} mo` : ''].filter(Boolean).join(' ');
}

/** Shows only the end of a number: •••• 4567. */
export const masked = (value: unknown) => { const raw = text(value).replace(/[\s-]/g, ''); return raw ? `•••• ${raw.slice(-4)}` : ''; };
export const cleanEmiratesId = (value: unknown) => {
  const digits = text(value).replace(/\D/g, '');
  return /^784\d{12}$/.test(digits) ? `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7, 14)}-${digits.slice(14)}` : null;
};
/** Arabic names are typed with different spaces; compare them without those. */
export const sameName = (a: unknown, b: unknown) => { const n = (v: unknown) => text(v).replace(/\s+/g, ' ').toLowerCase(); return !!n(a) && n(a) === n(b); };
