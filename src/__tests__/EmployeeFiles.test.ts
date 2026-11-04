import { describe, it, expect } from 'vitest';
import {
  ALL_DOC_CATEGORIES,
  EMP_DOC_CATEGORIES,
  LEGACY_DOC_CATEGORIES,
  EXPIRING_SOON_DAYS,
  REQUIRED_DOC_CATEGORIES,
  SENSITIVE_DOC_CATEGORIES,
  canManageEmployeeDocs,
  canViewEmployeeDoc,
  completenessFor,
  daysToExpiry,
  docStatus,
  fileExtension,
  isSensitiveCategory,
  type DocViewer,
} from '@/lib/employee-docs';

const hrAdmin: DocViewer = { username: 'admin', role: 'Super Admin', dept: 'Management' };
const hrOfficer: DocViewer = { username: 'halima', role: 'HR', dept: 'HR' };
const manager: DocViewer = { username: 'omar.zain', role: 'Manager', dept: 'Management' };
const finance: DocViewer = { username: 'asma', role: 'Finance', dept: 'Finance' };
const employee: DocViewer = { username: 'arshed', role: 'Employee', dept: 'IT' };

const scope = { ownEmpIds: ['E012'], teamEmpIds: ['E002', 'E003'] };

describe('employee document categories', () => {
  it('exposes the 10-category employee-file taxonomy', () => {
    expect(EMP_DOC_CATEGORIES).toHaveLength(10);
    expect(EMP_DOC_CATEGORIES).toContain('Medical and Occupational Documents');
    expect(EMP_DOC_CATEGORIES).toContain('Warnings and Disciplinary Records');
  });

  it('keeps the legacy categories readable without duplicating them', () => {
    expect(LEGACY_DOC_CATEGORIES).toHaveLength(4);
    expect(ALL_DOC_CATEGORIES.length).toBe(10 + LEGACY_DOC_CATEGORIES.length);
    expect(new Set(ALL_DOC_CATEGORIES).size).toBe(ALL_DOC_CATEGORIES.length);
  });

  it('marks medical, disciplinary, personal and salary documents sensitive', () => {
    expect(isSensitiveCategory('Medical and Occupational Documents')).toBe(true);
    expect(isSensitiveCategory('Warnings and Disciplinary Records')).toBe(true);
    expect(isSensitiveCategory('Personal Documents')).toBe(true);
    expect(isSensitiveCategory('Salary and Finance Documents')).toBe(true);
    expect(isSensitiveCategory('HR and Official Documents')).toBe(false);
    expect(SENSITIVE_DOC_CATEGORIES).toHaveLength(4);
  });

  it('requires the three core file categories for completeness', () => {
    expect(REQUIRED_DOC_CATEGORIES.every(c => (EMP_DOC_CATEGORIES as readonly string[]).includes(c))).toBe(true);
  });
});

describe('employee document expiry status', () => {
  const today = '2026-10-27';

  it('computes whole days to expiry and returns null without a date', () => {
    expect(daysToExpiry('2026-11-26', today)).toBe(30);
    expect(daysToExpiry('', today)).toBeNull();
    expect(daysToExpiry(undefined, today)).toBeNull();
    expect(daysToExpiry('not-a-date', today)).toBeNull();
  });

  it('classifies valid, expiring, expired and no-expiry documents', () => {
    expect(docStatus('2027-10-27', today)).toBe('Valid');
    expect(docStatus('2026-12-01', today)).toBe('Expiring Soon');
    expect(docStatus('2026-10-01', today)).toBe('Expired');
    expect(docStatus('', today)).toBe('No Expiry');
    expect(docStatus('2026-10-27', today)).toBe('Expiring Soon');
    expect(EXPIRING_SOON_DAYS).toBe(60);
  });
});

describe('employee document permissions', () => {
  it('lets Super Admin and HR department manage documents', () => {
    expect(canManageEmployeeDocs(hrAdmin)).toBe(true);
    expect(canManageEmployeeDocs(hrOfficer)).toBe(true);
    expect(canManageEmployeeDocs({ role: 'Employee', dept: 'Human Resources' })).toBe(true);
    expect(canManageEmployeeDocs(manager)).toBe(false);
    expect(canManageEmployeeDocs(finance)).toBe(false);
    expect(canManageEmployeeDocs(employee)).toBe(false);
    expect(canManageEmployeeDocs(null)).toBe(false);
  });

  it('gives finance salary documents only, and never sensitive categories', () => {
    const salary = { empId: 'E002', category: 'Salary and Finance Documents' };
    const contract = { empId: 'E002', category: 'HR and Official Documents' };
    expect(canViewEmployeeDoc(finance, salary, scope)).toBe(true);
    expect(canViewEmployeeDoc(finance, contract, scope)).toBe(false);
    expect(canViewEmployeeDoc(finance, { empId: 'E002', category: 'Medical and Occupational Documents' }, scope)).toBe(false);
  });

  it("scopes managers to their own team's non-sensitive documents", () => {
    expect(canViewEmployeeDoc(manager, { empId: 'E002', category: 'HR and Official Documents' }, scope)).toBe(true);
    expect(canViewEmployeeDoc(manager, { empId: 'E999', category: 'HR and Official Documents' }, scope)).toBe(false);
    expect(canViewEmployeeDoc(manager, { empId: 'E002', category: 'Medical and Occupational Documents' }, scope)).toBe(false);
  });

  it('scopes employees to their own non-sensitive documents', () => {
    expect(canViewEmployeeDoc(employee, { empId: 'E012', category: 'HR and Official Documents' }, scope)).toBe(true);
    expect(canViewEmployeeDoc(employee, { empId: 'E002', category: 'HR and Official Documents' }, scope)).toBe(false);
    expect(canViewEmployeeDoc(employee, { empId: 'E012', category: 'Personal Documents' }, scope)).toBe(false);
  });

  it('gives HR unrestricted read access and denies anonymous viewers', () => {
    expect(canViewEmployeeDoc(hrAdmin, { empId: 'E002', category: 'Medical and Occupational Documents' })).toBe(true);
    expect(canViewEmployeeDoc(hrOfficer, { empId: 'E002', category: 'Warnings and Disciplinary Records' })).toBe(true);
    expect(canViewEmployeeDoc(null, { empId: 'E002', category: 'HR and Official Documents' }, scope)).toBe(false);
  });
});

describe('employee file completeness', () => {
  it('counts required categories present and lists the gaps', () => {
    const emp = { id: 'E002', name: 'Mozoun', dept: 'Administration' };
    const docs = [
      { empId: 'E002', category: 'Personal Documents' },
      { empId: 'E002', category: 'HR and Official Documents' },
      { empId: 'E002', category: 'Other Documents' },
      { empId: 'E003', category: 'Personal Documents' },
    ];
    const row = completenessFor(emp, docs);
    expect(row.total).toBe(3);
    expect(row.requiredPresent).toBe(2);
    expect(row.requiredTotal).toBe(3);
    expect(row.pct).toBe(67);
    expect(row.missing).toEqual(['Employment Contracts and Appointment Letters']);
  });

  it('reports 0% for an employee with no documents on file', () => {
    const row = completenessFor({ id: 'E099', name: 'Nobody', dept: 'IT' }, []);
    expect(row.pct).toBe(0);
    expect(row.missing).toHaveLength(3);
  });
});

describe('uploaded file names', () => {
  it('reads the real extension case-insensitively', () => {
    expect(fileExtension('Contract.PDF')).toBe('pdf');
    expect(fileExtension('scan.final.jpeg')).toBe('jpeg');
    expect(fileExtension('no-extension')).toBe('');
    expect(fileExtension('trailing.')).toBe('');
  });
});
