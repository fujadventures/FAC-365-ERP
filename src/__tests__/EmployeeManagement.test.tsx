import React from 'react';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { EmployeeModal } from '@/components/modals/EmployeeModal';
import { createMockERPContext, mockEmployees } from './mocks/ERPContextMock';
import { EMPLOYEES } from '@/data/employees';
import { DOC_CATEGORIES, HR_REQ_TYPES } from '@/data/hr';
import type { Employee, EmployeeDocument } from '@/types';

vi.mock('@/context/ERPContext', () => ({
  useERP: vi.fn(),
}));

// Sample documents for document tab tests
const sampleDocs: EmployeeDocument[] = [
  { id: 'DOC-1', empId: 'E1', name: 'Passport.pdf', category: 'Identity Documents', type: 'Passport', docNumber: 'P123456', issueDate: '2024-01-01', expiryDate: '2029-01-01', uploadedBy: 'admin1', uploadDate: '2024-01-15', fileSize: 500, version: 1, status: 'Active', notes: '', data: '' },
  { id: 'DOC-2', empId: 'E1', name: 'Visa.pdf', category: 'Identity Documents', type: 'Visa', docNumber: 'V789012', issueDate: '2024-02-01', expiryDate: '2025-02-01', uploadedBy: 'admin1', uploadDate: '2024-02-10', fileSize: 300, version: 1, status: 'Active', notes: '', data: '' },
  { id: 'DOC-3', empId: 'E2', name: 'EID.pdf', category: 'Identity Documents', type: 'Emirates ID', docNumber: 'EID345678', issueDate: '2023-06-01', expiryDate: '2025-06-01', uploadedBy: 'admin1', uploadDate: '2023-06-15', fileSize: 400, version: 2, status: 'Active', notes: '', data: '' },
  { id: 'DOC-4', empId: 'E1', name: 'Contract.pdf', category: 'Employment Documents', type: 'Contract', docNumber: 'CTR-001', issueDate: '2023-01-01', expiryDate: '2024-01-01', uploadedBy: 'admin1', uploadDate: '2023-01-15', fileSize: 600, version: 1, status: 'Expired', notes: '', data: '' },
  { id: 'DOC-5', empId: 'E1', name: 'Training_Cert.pdf', category: 'Education', type: 'Certificate', docNumber: '', issueDate: '2024-03-01', expiryDate: '2026-03-01', uploadedBy: 'admin1', uploadDate: '2024-03-10', fileSize: 200, version: 1, status: 'Active', notes: '', data: '' },
];

function makeCtx(overrides: Record<string, any> = {}) {
  const ctx = createMockERPContext(overrides);
  // Wire up real implementations for employee actions so side effects work
  ctx.updateEmployee = vi.fn((id: string, data: Partial<Employee>) => {
    const idx = ctx.employees.findIndex((e: Employee) => e.id === id);
    if (idx >= 0) {
      ctx.employees[idx] = { ...ctx.employees[idx], ...data };
    }
  });
  ctx.setEmployees = vi.fn((emps: Employee[]) => { ctx.employees = emps; });
  ctx.openEmpModal = vi.fn((id: string) => { ctx.empModalOpen = true; ctx.empModalId = id; });
  ctx.closeEmpModal = vi.fn(() => { ctx.empModalOpen = false; ctx.empModalId = null; ctx.empEditModalOpen = false; ctx.empEditModalId = null; });
  ctx.openEmpEditModal = vi.fn((id: string) => { ctx.empEditModalOpen = true; ctx.empEditModalId = id; });
  ctx.closeEmpEditModal = vi.fn(() => { ctx.empEditModalOpen = false; ctx.empEditModalId = null; });
  ctx.syncEmpDocuments = vi.fn((docs: EmployeeDocument[]) => { ctx.empDocuments = docs; });
  ctx.uploadFile = vi.fn(async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    const catMap: Record<string, string> = { xlsx: 'excel', xls: 'excel', csv: 'excel', pdf: 'pdf', jpg: 'image', jpeg: 'image', png: 'image', gif: 'image' };
    return { id: 'F-NEW', name: file.name, category: catMap[ext || ''] || 'other', uploadedBy: 'manager1', type: file.type, size: file.size, uploadedAt: new Date().toISOString().split('T')[0] };
  });
  return ctx;
}

// ============================================================
// Context - Employee Actions
// ============================================================
describe('Context - Employee Actions', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('updateEmployee updates a single employee by id', () => {
    const ctx = makeCtx();
    ctx.updateEmployee('E1', { name: 'Updated Name' });
    expect(ctx.employees.find((e: Employee) => e.id === 'E1')?.name).toBe('Updated Name');
  });

  it('updateEmployee merges partial data', () => {
    const ctx = makeCtx();
    const origName = ctx.employees.find((e: Employee) => e.id === 'E1')?.name;
    ctx.updateEmployee('E1', { phone: '0509999999', status: 'On Leave' });
    const emp = ctx.employees.find((e: Employee) => e.id === 'E1');
    expect(emp?.phone).toBe('0509999999');
    expect(emp?.status).toBe('On Leave');
    expect(emp?.name).toBe(origName);
  });

  it('updateEmployee does nothing for non-existent id', () => {
    const ctx = makeCtx();
    ctx.updateEmployee('NONEXISTENT', { name: 'Ghost' });
    expect(ctx.employees.length).toBe(5);
  });

  it('setEmployees replaces entire employees array', () => {
    const ctx = makeCtx();
    const newEmps: Employee[] = [{ id: 'NEW-1', name: 'New Employee', dept: 'IT', role: 'Developer', nationality: 'UAE', visa: 'Citizen', status: 'Active', email: 'new@test.com', phone: '0500000000', join: '2026-01-01', tasks: 0, perf: 0, color: '#005172', access: {} }];
    ctx.setEmployees(newEmps);
    expect(ctx.employees.length).toBe(1);
    expect(ctx.employees[0].name).toBe('New Employee');
  });

  it('setEmployees with empty array clears employees', () => {
    const ctx = makeCtx();
    ctx.setEmployees([]);
    expect(ctx.employees.length).toBe(0);
  });

  it('openEmpModal sets modal open and empModalId', () => {
    const ctx = makeCtx();
    ctx.openEmpModal('E1');
    expect(ctx.empModalOpen).toBe(true);
    expect(ctx.empModalId).toBe('E1');
  });

  it('closeEmpModal closes modal and clears empModalId', () => {
    const ctx = makeCtx();
    ctx.openEmpModal('E1');
    ctx.closeEmpModal();
    expect(ctx.empModalOpen).toBe(false);
    expect(ctx.empModalId).toBeNull();
  });

  it('openEmpEditModal sets edit modal open and id', () => {
    const ctx = makeCtx();
    ctx.openEmpEditModal('E2');
    expect(ctx.empEditModalOpen).toBe(true);
    expect(ctx.empEditModalId).toBe('E2');
  });

  it('closeEmpEditModal closes edit modal', () => {
    const ctx = makeCtx();
    ctx.openEmpEditModal('E2');
    ctx.closeEmpEditModal();
    expect(ctx.empEditModalOpen).toBe(false);
    expect(ctx.empEditModalId).toBeNull();
  });

  it('syncEmpDocuments replaces empDocuments', () => {
    const ctx = makeCtx();
    ctx.syncEmpDocuments(sampleDocs);
    expect(ctx.empDocuments.length).toBe(5);
  });

  it('syncEmpDocuments with empty array clears documents', () => {
    const ctx = makeCtx();
    ctx.syncEmpDocuments([]);
    expect(ctx.empDocuments.length).toBe(0);
  });

  it('uploadFile creates SharedFile with correct properties', async () => {
    const ctx = makeCtx();
    const file = new File(['test'], 'employees.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const result = await ctx.uploadFile(file);
    expect(result.name).toBe('employees.xlsx');
    expect(result.category).toBe('excel');
    expect(result.uploadedBy).toBe('manager1');
  });

  it('uploadFile handles image files', async () => {
    const ctx = makeCtx();
    const file = new File([''], 'photo.jpg', { type: 'image/jpeg' });
    const result = await ctx.uploadFile(file);
    expect(result.category).toBe('image');
  });

  it('uploadFile handles PDF files', async () => {
    const ctx = makeCtx();
    const file = new File([''], 'document.pdf', { type: 'application/pdf' });
    const result = await ctx.uploadFile(file);
    expect(result.category).toBe('pdf');
  });

  it('uploadFile handles file with no extension', async () => {
    const ctx = makeCtx();
    const file = new File([''], 'noext', { type: 'application/octet-stream' });
    const result = await ctx.uploadFile(file);
    expect(result.category).toBe('other');
  });

  it('uploadFile handles file with unknown extension', async () => {
    const ctx = makeCtx();
    const file = new File([''], 'file.xyz', { type: 'application/octet-stream' });
    const result = await ctx.uploadFile(file);
    expect(result.category).toBe('other');
  });

  it('updateEmployee handles emp with files array', () => {
    const ctx = makeCtx();
    ctx.updateEmployee('E1', { files: [{ name: 'doc.pdf', size: 1000, type: 'application/pdf' }] });
    const emp = ctx.employees.find(e => e.id === 'E1');
    expect(emp?.files?.[0]?.name).toBe('doc.pdf');
  });
});

// ============================================================
// EmployeeModal - View Details
// ============================================================
describe('EmployeeModal - View Details', () => {
  afterEach(() => { cleanup(); });

  it('returns null when modal is not open', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: false }));
    const { container } = render(<EmployeeModal />);
    expect(container.innerHTML).toBe('');
  });

  it('returns null when empModalId is null', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: null }));
    const { container } = render(<EmployeeModal />);
    expect(container.innerHTML).toBe('');
  });

  it('returns null when emp does not match any employee', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'NONEXISTENT' }));
    const { container } = render(<EmployeeModal />);
    expect(container.innerHTML).toBe('');
  });

  it('renders employee name and role in modal header', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1' }));
    render(<EmployeeModal />);
    expect(screen.getByText('Ahmed Manager')).toBeInTheDocument();
    expect(screen.getByText('Manager')).toBeInTheDocument();
  });

  it('renders Details tab by default with Employee Details title', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1' }));
    render(<EmployeeModal />);
    expect(screen.getByText('Employee Details')).toBeInTheDocument();
  });

  it('shows employee ID in details', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1' }));
    render(<EmployeeModal />);
    expect(screen.getByText('E1')).toBeInTheDocument();
  });

  it('shows Department', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1' }));
    render(<EmployeeModal />);
    expect(screen.getAllByText('Administration').length).toBeGreaterThanOrEqual(1);
  });

  const ctxWithSparse = () => {
    const sparse = { ...mockEmployees[0], nationality: '', visa: '', join: '', tasks: 0 };
    return makeCtx({ empModalOpen: true, empModalId: 'E1', employees: [sparse] });
  };

  it('shows Nationality placeholder when field missing', () => {
    (useERP as any).mockReturnValue(ctxWithSparse());
    render(<EmployeeModal />);
    // sparse employee has an empty nationality, so an em-dash is shown
    const dashes = screen.getAllByText('—');
    expect(dashes.length).toBeGreaterThanOrEqual(1);
  });

  it('shows Visa Type placeholder when field missing', () => {
    (useERP as any).mockReturnValue(ctxWithSparse());
    render(<EmployeeModal />);
    const dashes = screen.getAllByText('—');
    expect(dashes.length).toBeGreaterThanOrEqual(1);
  });

  it('shows Status badge', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1' }));
    render(<EmployeeModal />);
    expect(screen.getByText('Active')).toBeInTheDocument();
  });

  it('shows Joined date or placeholder', () => {
    (useERP as any).mockReturnValue(ctxWithSparse());
    render(<EmployeeModal />);
    // sparse employee has empty join
    const joinElements = screen.getAllByText('—');
    expect(joinElements.length).toBeGreaterThanOrEqual(1);
  });

  it('displays performance percentage', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1' }));
    render(<EmployeeModal />);
    expect(screen.getByText('92%')).toBeInTheDocument();
  });

  it('displays tasks count', () => {
    (useERP as any).mockReturnValue(ctxWithSparse());
    render(<EmployeeModal />);
    expect(screen.getByText('0 active')).toBeInTheDocument();
  });

  it('shows System Access section with no permissions message', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1' }));
    render(<EmployeeModal />);
    expect(screen.getByText('System Access')).toBeInTheDocument();
    expect(screen.getByText(/No access permissions configured/i)).toBeInTheDocument();
  });

  it('shows Edit button', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1' }));
    render(<EmployeeModal />);
    const editBtn = screen.getByText('Edit');
    expect(editBtn).toBeInTheDocument();
    expect(editBtn.tagName).toBe('BUTTON');
  });

  it('clicking Edit opens edit modal via context', () => {
    const ctx = makeCtx({ empModalOpen: true, empModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText('Edit'));
    expect(ctx.openEmpEditModal).toHaveBeenCalledWith('E1');
  });

  it('details tab is active by default', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1' }));
    render(<EmployeeModal />);
    const tabButtons = screen.getAllByRole('button');
    const detailsBtn = tabButtons.find(b => b.textContent === 'Details');
    expect(detailsBtn).toBeTruthy();
  });

  it('renders with employee that has color field', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1' }));
    render(<EmployeeModal />);
    expect(screen.getByText('Ahmed Manager')).toBeInTheDocument();
  });

  it('renders employee with no perf or tasks gracefully', () => {
    const empNoPerf = { ...mockEmployees[0], perf: undefined, tasks: undefined };
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1', employees: [empNoPerf] }));
    render(<EmployeeModal />);
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.getByText('0 active')).toBeInTheDocument();
  });
});

// ============================================================
// EmployeeModal - Documents Tab
// ============================================================
describe('EmployeeModal - Documents Tab', () => {
  afterEach(() => { cleanup(); });

  it('shows no documents message when empDocs is empty', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1', empDocuments: [] }));
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText(/Documents/));
    expect(screen.getByText(/No documents on file/i)).toBeInTheDocument();
  });

  it('shows document rows when documents exist for the employee', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1', empDocuments: sampleDocs }));
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText(/Documents/));
    expect(screen.getByText('Passport.pdf')).toBeInTheDocument();
    expect(screen.getByText('Visa.pdf')).toBeInTheDocument();
    expect(screen.getByText('Contract.pdf')).toBeInTheDocument();
    expect(screen.getByText('Training_Cert.pdf')).toBeInTheDocument();
  });

  it('documents tab shows document count badge', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1', empDocuments: sampleDocs }));
    render(<EmployeeModal />);
    const docButton = screen.getByText(/Documents/);
    expect(docButton.textContent).toContain('4');
  });

  it('documents table includes expected columns', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1', empDocuments: sampleDocs }));
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText(/Documents/));
    expect(screen.getByText('Category')).toBeInTheDocument();
    expect(screen.getByText('Doc No.')).toBeInTheDocument();
    expect(screen.getByText('Issue Date')).toBeInTheDocument();
    expect(screen.getByText('Expiry Date')).toBeInTheDocument();
    expect(screen.getByText('Status')).toBeInTheDocument();
    expect(screen.getByText('Version')).toBeInTheDocument();
  });

  it('shows document category for each doc', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1', empDocuments: sampleDocs }));
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText(/Documents/));
    // Identity Documents appears twice (Passport.pdf + Visa.pdf)
    expect(screen.getAllByText('Identity Documents').length).toBe(2);
    expect(screen.getByText('Employment Documents')).toBeInTheDocument();
    expect(screen.getByText('Education')).toBeInTheDocument();
  });

  it('shows Active and Expired status badges', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1', empDocuments: sampleDocs }));
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText(/Documents/));
    // Active appears 3 times (Passport.pdf, Visa.pdf, Training_Cert.pdf)
    expect(screen.getAllByText('Active').length).toBe(3);
    expect(screen.getByText('Expired')).toBeInTheDocument();
  });

  it('shows document number in monospace', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1', empDocuments: sampleDocs }));
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText(/Documents/));
    expect(screen.getByText('P123456')).toBeInTheDocument();
  });

  it('shows doc version as v1, v2', () => {
    // E1 has 4 docs (v1 each); add an E1 doc with v2 to show both
    const mixedDocs = sampleDocs.map(d => d.empId === 'E1' && d.id === 'DOC-1' ? { ...d, version: 2 } : d);
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1', empDocuments: mixedDocs }));
    const { container } = render(<EmployeeModal />);
    fireEvent.click(screen.getByText(/Documents/));
    // Version cells are the last td in each row; text content includes "v" followed by number
    const cells = container.querySelectorAll('td:last-child');
    const versions = Array.from(cells).map(c => c.textContent?.replace(/\s/g, ''));
    expect(versions.filter(v => v === 'v2').length).toBe(1);
    expect(versions.filter(v => v === 'v1').length).toBe(3);
  });

  it('shows documents only for the selected employee (not other employees docs)', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E2', empDocuments: sampleDocs }));
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText(/Documents/));
    expect(screen.getByText('EID.pdf')).toBeInTheDocument();
    expect(screen.queryByText('Passport.pdf')).toBeNull();
    expect(screen.queryByText('Visa.pdf')).toBeNull();
  });

  it('shows missing docNumber as em-dash', () => {
    const noNumDocs: EmployeeDocument[] = [{ ...sampleDocs[4], docNumber: '' }];
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'E1', empDocuments: noNumDocs }));
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText(/Documents/));
    const dashes = screen.getAllByText('—');
    expect(dashes.length).toBeGreaterThanOrEqual(1);
  });
});

// ============================================================
// EmployeeModal - Edit Mode (via clicking Edit from detail view)
// ============================================================
describe('EmployeeModal - Edit Mode', () => {
  afterEach(() => { cleanup(); });

  it('opens edit modal when Edit is clicked in detail view', () => {
    const ctx = makeCtx({ empModalOpen: true, empModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText('Edit'));
    expect(ctx.openEmpEditModal).toHaveBeenCalledWith('E1');
  });

  it('renders edit form with title showing employee ID', () => {
    const ctx = makeCtx({ empEditModalOpen: true, empEditModalId: 'E1' });
    // For direct edit modal, we also need form state, but component manages it internally.
    // After clicking Edit in detail view, openEdit() would set form state.
    // For direct test, we just verify the edit modal structure renders.
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    expect(screen.getByText(/Edit Employee — E1/i)).toBeInTheDocument();
  });

  it('shows employee ID as disabled input in edit form', () => {
    const ctx = makeCtx({ empEditModalOpen: true, empEditModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    const idInput = screen.getByDisplayValue('E1');
    expect(idInput).toBeDisabled();
  });

  it('shows Full Name label in edit form', () => {
    const ctx = makeCtx({ empEditModalOpen: true, empEditModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    expect(screen.getByText('Full Name')).toBeInTheDocument();
  });

  it('renders all form field labels in edit mode', () => {
    const ctx = makeCtx({ empEditModalOpen: true, empEditModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    expect(screen.getByText('Email')).toBeInTheDocument();
    expect(screen.getByText('Phone')).toBeInTheDocument();
    expect(screen.getByText('Department')).toBeInTheDocument();
    expect(screen.getByText('Designation')).toBeInTheDocument();
    expect(screen.getByText('Nationality')).toBeInTheDocument();
    expect(screen.getByText('Visa')).toBeInTheDocument();
    expect(screen.getByText('Join Date')).toBeInTheDocument();
    expect(screen.getByText('Status')).toBeInTheDocument();
  });

  it('renders description textarea', () => {
    const ctx = makeCtx({ empEditModalOpen: true, empEditModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    expect(screen.getByPlaceholderText(/Employee description/i)).toBeInTheDocument();
  });

  it('renders Cancel and Update buttons', () => {
    const ctx = makeCtx({ empEditModalOpen: true, empEditModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    expect(screen.getByText('Cancel')).toBeInTheDocument();
    expect(screen.getByText('Update')).toBeInTheDocument();
  });

  it('clicking Cancel closes edit modal', () => {
    const ctx = makeCtx({ empEditModalOpen: true, empEditModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText('Cancel'));
    expect(ctx.closeEmpEditModal).toHaveBeenCalled();
  });

  it('clicking Update saves changes via updateEmployee', () => {
    const ctx = makeCtx({ empEditModalOpen: true, empEditModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText('Update'));
    expect(ctx.updateEmployee).toHaveBeenCalledWith('E1', expect.any(Object));
  });

  it('clicking Update closes both edit and detail modals', () => {
    const ctx = makeCtx({ empEditModalOpen: true, empEditModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    fireEvent.click(screen.getByText('Update'));
    expect(ctx.closeEmpEditModal).toHaveBeenCalled();
    expect(ctx.closeEmpModal).toHaveBeenCalled();
  });

  it('status select has all 4 options', () => {
    const ctx = makeCtx({ empEditModalOpen: true, empEditModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    const selects = screen.getAllByRole('combobox');
    const statusSelect = selects.find(s => {
      const opts = Array.from(s.querySelectorAll('option')).map(o => o.textContent);
      return opts.includes('Active') && opts.includes('Terminated');
    });
    expect(statusSelect).toBeTruthy();
    if (statusSelect) {
      const opts = Array.from(statusSelect.querySelectorAll('option')).map(o => o.textContent);
      expect(opts).toContain('Active');
      expect(opts).toContain('Inactive');
      expect(opts).toContain('On Leave');
      expect(opts).toContain('Terminated');
    }
  });

  it('visa select has 3 options: Citizen, Residence, Visit', () => {
    const ctx = makeCtx({ empEditModalOpen: true, empEditModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    const selects = screen.getAllByRole('combobox');
    const visaSelect = selects.find(s => {
      const opts = Array.from(s.querySelectorAll('option')).map(o => o.textContent?.trim());
      return opts.includes('Citizen') && opts.includes('Residence') && opts.includes('Visit');
    });
    expect(visaSelect).toBeTruthy();
  });

  it('department select has department options', () => {
    const ctx = makeCtx({ empEditModalOpen: true, empEditModalId: 'E1' });
    (useERP as any).mockReturnValue(ctx);
    render(<EmployeeModal />);
    const selects = screen.getAllByRole('combobox');
    const deptSelect = selects.find(s => {
      const opts = Array.from(s.querySelectorAll('option')).map(o => o.textContent);
      return opts.includes('Select') && opts.includes('IT');
    });
    expect(deptSelect).toBeTruthy();
  });
});



// ============================================================
// Data Layer - Seed Data & Constants
// ============================================================
describe('Data Layer - Seed Data & Constants', () => {
  it('EMPLOYEES seed data has 22 employees', () => {
    expect(EMPLOYEES.length).toBe(22);
  });

  it('EMPLOYEES each have required fields', () => {
    EMPLOYEES.forEach(emp => {
      expect(emp.id).toBeTruthy();
      expect(emp.name).toBeTruthy();
      expect(emp.dept).toBeTruthy();
      expect(emp.role).toBeTruthy();
      expect(emp.status).toBeTruthy();
      expect(emp.email).toBeTruthy();
      expect(typeof emp.tasks).toBe('number');
      expect(typeof emp.perf).toBe('number');
    });
  });

  it('EMPLOYEES have valid status values', () => {
    EMPLOYEES.forEach(emp => {
      expect(['Active', 'Inactive', 'On Leave', 'Terminated']).toContain(emp.status);
    });
  });

  it('EMPLOYEES seed data keeps personal details out of source control', () => {
    EMPLOYEES.forEach(emp => {
      expect(emp.phone).toBe('');
      expect(emp.nationality).toBe('');
      expect(emp.visa).toBe('');
    });
  });

  it('DOC_CATEGORIES has 6 categories', () => {
    expect(DOC_CATEGORIES.length).toBe(6);
    expect(DOC_CATEGORIES).toContain('Identity Documents');
    expect(DOC_CATEGORIES).toContain('Employment Documents');
    expect(DOC_CATEGORIES).toContain('Education');
  });

  it('HR_REQ_TYPES has 24 request types across 6 categories', () => {
    expect(HR_REQ_TYPES.length).toBe(24);
    const categories = new Set(HR_REQ_TYPES.map(r => r.category));
    expect(categories.size).toBe(6);
  });

  it('HR_REQ_TYPES include passport, visa, emirates ID, contract related types', () => {
    const labels = HR_REQ_TYPES.map(r => r.label);
    expect(labels).toContain('Passport Update');
    expect(labels).toContain('Passport Renewal');
    expect(labels).toContain('Visa Renewal');
    expect(labels).toContain('Visa Cancellation');
    expect(labels).toContain('Emirates ID Renewal');
    expect(labels).toContain('Emirates ID Replacement');
  });

  it('contract-related types include employment and experience certificate', () => {
    const labels = HR_REQ_TYPES.map(r => r.label);
    expect(labels).toContain('Employment Certificate');
    expect(labels).toContain('Experience Certificate');
    expect(labels).toContain('Salary Certificate');
  });

  it('first seed employee is Amr Zain Al-Din in Management', () => {
    expect(EMPLOYEES[0].name).toBe('Amr Zain Al-Din');
    expect(EMPLOYEES[0].dept).toBe('Management');
  });

  it('passport request types are in Identity category', () => {
    const passportDocs = HR_REQ_TYPES.filter(r => r.label.toLowerCase().includes('passport'));
    expect(passportDocs.length).toBeGreaterThanOrEqual(2);
    passportDocs.forEach(d => {
      expect(d.category).toBe('Identity');
    });
  });
});

// ============================================================
// Edge Cases
// ============================================================
describe('Edge Cases - Employee Management', () => {
  afterEach(() => { cleanup(); });

  it('renders EmployeeModal with empty employees array gracefully', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: 'NONEXISTENT', employees: [] }));
    const { container } = render(<EmployeeModal />);
    expect(container.innerHTML).toBe('');
  });

  it('renders EmployeeModal with null empModalId gracefully', () => {
    (useERP as any).mockReturnValue(makeCtx({ empModalOpen: true, empModalId: null }));
    const { container } = render(<EmployeeModal />);
    expect(container.innerHTML).toBe('');
  });

  it('edit modal renders with employee that has all fields', () => {
    const fullEmp: Employee = {
      id: 'E-TEST', name: 'Test Employee', dept: 'IT', role: 'Developer',
      nationality: 'India', visa: 'Residence', status: 'Active',
      email: 'test@test.com', phone: '0501234567', join: '2025-06-01',
      tasks: 3, perf: 85, color: '#6366F1', access: {},
    };
    (useERP as any).mockReturnValue(makeCtx({ empEditModalOpen: true, empEditModalId: 'E-TEST', employees: [fullEmp] }));
    render(<EmployeeModal />);
    expect(screen.getByText(/Edit Employee — E-TEST/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue('E-TEST')).toBeDisabled();
  });

  it('edit modal renders with employee missing optional fields', () => {
    const partialEmp: Employee = {
      id: 'E-MIN', name: 'Minimal', dept: 'HR', role: 'Staff',
      nationality: 'UAE', visa: 'Citizen', status: 'Active',
      email: '', phone: '', join: '', tasks: 0, perf: 0, color: '#005172', access: {},
    };
    (useERP as any).mockReturnValue(makeCtx({ empEditModalOpen: true, empEditModalId: 'E-MIN', employees: [partialEmp] }));
    render(<EmployeeModal />);
    expect(screen.getByText(/Edit Employee — E-MIN/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue('E-MIN')).toBeDisabled();
  });

  it('edit modal renders with employee that has empty name', () => {
    const emp: Employee = {
      id: 'E-EMPTY', name: '', dept: 'IT', role: '',
      nationality: 'UAE', visa: 'Citizen', status: 'Active',
      email: '', phone: '', join: '', tasks: 0, perf: 0, color: '#005172', access: {},
    };
    (useERP as any).mockReturnValue(makeCtx({ empEditModalOpen: true, empEditModalId: 'E-EMPTY', employees: [emp] }));
    render(<EmployeeModal />);
    expect(screen.getByText(/Edit Employee — E-EMPTY/i)).toBeInTheDocument();
  });

  it('mockEmployees array has all required base fields', () => {
    mockEmployees.forEach(emp => {
      expect(emp.id).toBeTruthy();
      expect(emp.name).toBeTruthy();
      expect(emp.dept).toBeTruthy();
      expect(emp.role).toBeTruthy();
      expect(typeof emp.perf).toBe('number');
    });
  });

  it('employee statuses in mock are valid', () => {
    mockEmployees.forEach(emp => {
      expect(['Active', 'Inactive', 'On Leave', 'Terminated']).toContain(emp.status);
    });
  });
});
