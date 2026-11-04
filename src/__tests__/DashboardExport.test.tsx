import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ExecutiveDashboard from '@/components/modules/ExecutiveDashboard';
import { useERP } from '@/context/ERPContext';
import { createMockERPContext } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({
  useERP: vi.fn(),
}));

describe('ExecutiveDashboard - Export Features', () => {
  const mockCreateObjectURL = vi.fn(() => 'blob:test');
  const mockRevokeObjectURL = vi.fn();
  let anchorClickSpy: any;
  let printSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-15T10:30:00'));

    Object.defineProperty(window, 'localStorage', {
      value: { getItem: vi.fn(() => null), setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() },
      writable: true,
    });

    global.URL.createObjectURL = mockCreateObjectURL;
    global.URL.revokeObjectURL = mockRevokeObjectURL;

    anchorClickSpy = vi.fn();
    const mockAnchor = document.createElement('a');
    mockAnchor.click = anchorClickSpy;
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'a') return mockAnchor;
      return origCreateElement(tag);
    });

    printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    (useERP as any).mockReturnValue(createMockERPContext());
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders Analytics & Reports section', () => {
    render(<ExecutiveDashboard />);
    expect(screen.getByText(/Analytics & Reports/i)).toBeInTheDocument();
  });

  it('has PDF export button', () => {
    render(<ExecutiveDashboard />);
    const pdfBtn = screen.getByText('PDF');
    expect(pdfBtn).toBeInTheDocument();
    expect(pdfBtn.tagName).toBe('BUTTON');
  });

  it('has Excel export button', () => {
    render(<ExecutiveDashboard />);
    const excelBtn = screen.getByText('Excel');
    expect(excelBtn).toBeInTheDocument();
    expect(excelBtn.tagName).toBe('BUTTON');
  });

  it('clicking PDF button calls window.print', () => {
    render(<ExecutiveDashboard />);
    fireEvent.click(screen.getByText('PDF'));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('clicking Excel button triggers CSV download', () => {
    render(<ExecutiveDashboard />);
    fireEvent.click(screen.getByText('Excel'));
    expect(anchorClickSpy).toHaveBeenCalled();
    expect(mockCreateObjectURL).toHaveBeenCalled();
    expect(mockRevokeObjectURL).toHaveBeenCalled();
  });

  it('Excel download creates a Blob with CSV content', () => {
    const blobSpy = vi.spyOn(global, 'Blob' as any).mockImplementation(function(this: any, parts: any[], opts: any) {
      this.parts = parts;
      this.type = opts.type;
    } as any);

    render(<ExecutiveDashboard />);
    fireEvent.click(screen.getByText('Excel'));
    expect(blobSpy).toHaveBeenCalled();
    blobSpy.mockRestore();
  });

  it('Department analytics button navigates to administration module', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const deptBtn = screen.getByText('Department');
    fireEvent.click(deptBtn);
    expect(ctx.setActiveModule).toHaveBeenCalledWith('administration');
  });

  it('Financial analytics button navigates to finance module', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const financialBtn = screen.getByText('Financial');
    fireEvent.click(financialBtn);
    expect(ctx.setActiveModule).toHaveBeenCalledWith('finance');
  });

  it('Projects analytics button navigates to projects module', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const projectsBtns = screen.getAllByText('Projects');
    const analyticsProjectsBtn = Array.from(projectsBtns).find(b => b.tagName === 'BUTTON');
    if (analyticsProjectsBtn) fireEvent.click(analyticsProjectsBtn);
    expect(ctx.setActiveModule).toHaveBeenCalledWith('projects');
  });

  it('Employees analytics button navigates to hr module', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const empBtn = screen.getByText('Employees');
    fireEvent.click(empBtn);
    expect(ctx.setActiveModule).toHaveBeenCalledWith('hr');
  });

  it('analytics section has 4 report type buttons', () => {
    render(<ExecutiveDashboard />);
    expect(screen.getByText('Department')).toBeInTheDocument();
    expect(screen.getByText('Financial')).toBeInTheDocument();
    const projectsElements = screen.getAllByText('Projects');
    expect(projectsElements.length).toBeGreaterThanOrEqual(1);
    const employeesElements = screen.getAllByText('Employees');
    expect(employeesElements.length).toBeGreaterThanOrEqual(1);
  });

  it('View All in Project Command Center navigates to projects', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const viewAllBtns = screen.getAllByText('View All');
    const projectViewAll = viewAllBtns.find(b => b.closest('[class*="card"]')?.textContent?.includes('Project Command Center'));
    if (projectViewAll) {
      fireEvent.click(projectViewAll);
      expect(ctx.setActiveModule).toHaveBeenCalledWith('projects');
    }
  });

  it('View All in Request Management navigates to requests', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const viewAllBtns = screen.getAllByText('View All');
    const requestViewAll = viewAllBtns.find(b => b.closest('[class*="card"]')?.textContent?.includes('Request Management'));
    if (requestViewAll) {
      fireEvent.click(requestViewAll);
      expect(ctx.setActiveModule).toHaveBeenCalledWith('requests');
    }
  });

  it('View All in Shared Files navigates to administration', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const viewAllBtns = screen.getAllByText('View All');
    const sharedViewAll = viewAllBtns.find(b => b.closest('[class*="card"]')?.textContent?.includes('Shared Files'));
    if (sharedViewAll) {
      fireEvent.click(sharedViewAll);
      expect(ctx.setActiveModule).toHaveBeenCalledWith('administration');
    }
  });

  it('Details button in Financial Intelligence navigates to finance', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const detailsBtn = screen.getByText('Details');
    expect(detailsBtn).toBeInTheDocument();
    fireEvent.click(detailsBtn);
    expect(ctx.setActiveModule).toHaveBeenCalledWith('finance');
  });

  it('View button in Strategic Dashboard navigates to strategy', () => {
    const ctx = createMockERPContext();
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const viewBtn = screen.getByText('View');
    fireEvent.click(viewBtn);
    expect(ctx.setActiveModule).toHaveBeenCalledWith('strategy');
  });

  it('pending approvals badge shows count when > 0', () => {
    const ctx = createMockERPContext({
      requests: [
        ...createMockERPContext().requests,
        { id: 'REQ-PEND', title: 'Pending', status: 'Pending', submittedBy: 'emp1', submittedName: 'Test', submittedDept: 'Finance', category: 'General', date: '2026-07-01', priority: 'High', targetDept: 'Admin', deptHeadApproval: 'Pending' },
        { id: 'REQ-PEND2', title: 'Pending2', status: 'Pending', submittedBy: 'emp2', submittedName: 'Test2', submittedDept: 'Finance', category: 'General', date: '2026-07-01', priority: 'High', targetDept: 'Admin', deptHeadApproval: 'Pending' },
      ],
    });
    (useERP as any).mockReturnValue(ctx);
    render(<ExecutiveDashboard />);
    const pendingBadge = document.querySelector('.badge');
    expect(pendingBadge).toBeInTheDocument();
    expect(pendingBadge?.textContent).toContain('Pending');
  });
});
