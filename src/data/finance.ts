import type { LPO, BudgetItem, FinanceBudget, BudgetHistoryEntry, FinanceActivity, FinanceCalendarEvent, LPOAttachment, PurchaseRequest } from '@/types';

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);

export const INITIAL_LPO_DATA: LPO[] = [
  { id: 'LPO-118', supplier: 'Al Futtaim Electronics', description: 'Network switches and cabling for IT upgrade', amount: 28500, status: 'Manager Approval', date: '2026-06-01', dept: 'IT', category: 'IT Equipment', invoiceNo: 'INV-2026-118', priority: 'High', attachments: [{ name: 'Quotation_AlFuttaim.pdf', size: 245000, category: 'Quotation', dataUrl: '' }, { name: 'IT_Approval.pdf', size: 120000, category: 'Approval', dataUrl: '' }], createdBy: 'Ahmed Al Mansouri', approvedByManager: 'Khalid Al Falasi', approvedByFinance: '', managerApproval: 'Approved', financeApproval: 'Pending', paymentStatus: 'Pending', closedDate: '' },
  { id: 'LPO-119', supplier: 'Adventure Supply Co.', description: 'Climbing gear restock — ropes and harnesses', amount: 15200, status: 'Manager Approval', date: '2026-06-08', dept: 'Rangers', category: 'Hiking & Climbing', invoiceNo: '', priority: 'Medium', attachments: [{ name: 'Rangers_Quotation.pdf', size: 89000, category: 'Quotation', dataUrl: '' }, { name: 'Rangers_Approval.pdf', size: 45000, category: 'Approval', dataUrl: '' }], createdBy: 'Saeed Al Ketbi', approvedByManager: '', approvedByFinance: '', managerApproval: 'Pending', financeApproval: 'Pending', paymentStatus: 'Pending', closedDate: '' },
  { id: 'LPO-120', supplier: 'National Safety LLC', description: 'AED units maintenance and consumables', amount: 8400, status: 'Finance Approval', date: '2026-06-10', dept: 'Medical', category: 'Safety & Medical', invoiceNo: '', priority: 'Urgent', attachments: [{ name: 'Safety_Quotation.pdf', size: 56000, category: 'Quotation', dataUrl: '' }, { name: 'Safety_Approval.pdf', size: 32000, category: 'Approval', dataUrl: '' }, { name: 'Safety_Certificate.pdf', size: 120000, category: 'Supporting', dataUrl: '' }], createdBy: 'Mariam Al Zahmi', approvedByManager: 'Khalid Al Falasi', approvedByFinance: '', managerApproval: 'Approved', financeApproval: 'Pending', paymentStatus: 'Pending', closedDate: '' },
  { id: 'LPO-121', supplier: 'Gulf Tech Solutions', description: 'Server room air conditioning unit', amount: 42000, status: 'Paid', date: '2026-05-28', dept: 'IT', category: 'IT Equipment', invoiceNo: 'INV-2026-115', priority: 'High', attachments: [{ name: 'GTS_Quotation.pdf', size: 310000, category: 'Quotation', dataUrl: '' }, { name: 'GTS_Approval.pdf', size: 95000, category: 'Approval', dataUrl: '' }, { name: 'GTS_Invoice.pdf', size: 280000, category: 'Supporting', dataUrl: '' }], createdBy: 'Ahmed Al Mansouri', approvedByManager: 'Khalid Al Falasi', approvedByFinance: 'Noura Al Suwaidi', managerApproval: 'Approved', financeApproval: 'Approved', paymentStatus: 'Paid', closedDate: '2026-06-12' },
];

export const INITIAL_BUDGET_DATA: BudgetItem[] = [
  { dept: 'Management', budget: 500000, spent: 285000, color: '#A85622' },
  { dept: 'Finance', budget: 200000, spent: 142000, color: '#1A6B4A' },
  { dept: 'HR', budget: 180000, spent: 95000, color: '#005172' },
  { dept: 'Marketing', budget: 350000, spent: 198000, color: '#6E6A28' },
  { dept: 'Rangers', budget: 420000, spent: 312000, color: '#4B471A' },
  { dept: 'Training', budget: 280000, spent: 156000, color: '#005172' },
  { dept: 'Permits', budget: 120000, spent: 68000, color: '#EA580C' },
  { dept: 'IT', budget: 380000, spent: 338000, color: '#4B471A' },
  { dept: 'Projects', budget: 2100000, spent: 1381000, color: '#DC2626' },
  { dept: 'Assets', budget: 650000, spent: 420000, color: '#0D9488' },
  { dept: 'Strategy', budget: 150000, spent: 72000, color: '#6366F1' },
  { dept: 'Administration', budget: 200000, spent: 118000, color: '#5A5640' },
  { dept: 'Exploration', budget: 180000, spent: 95000, color: '#C46A35' },
  { dept: 'Destination', budget: 320000, spent: 210000, color: '#4B471A' },
];

export const INITIAL_FINANCE_BUDGETS: FinanceBudget[] = [
  { id: 'BGT-001', department: 'IT', fiscalYear: 2026, fiscalMonth: 1, totalAllocated: 380000, usedAmount: 338000, remainingAmount: 42000, pendingAmount: 28500, status: 'Active', description: 'IT annual budget for equipment and infrastructure', attachmentName: '', attachmentData: '', createdBy: 'Noura Al Suwaidi', createdAt: '2026-01-05', approvedBy: 'Khalid Al Falasi', approvedAt: '2026-01-10' },
  { id: 'BGT-002', department: 'Rangers', fiscalYear: 2026, fiscalMonth: 1, totalAllocated: 420000, usedAmount: 312000, remainingAmount: 108000, pendingAmount: 15200, status: 'Active', description: 'Rangers operational budget including gear and safety equipment', attachmentName: '', attachmentData: '', createdBy: 'Noura Al Suwaidi', createdAt: '2026-01-05', approvedBy: 'Khalid Al Falasi', approvedAt: '2026-01-10' },
  { id: 'BGT-003', department: 'Marketing', fiscalYear: 2026, fiscalMonth: 1, totalAllocated: 350000, usedAmount: 198000, remainingAmount: 152000, pendingAmount: 0, status: 'Active', description: 'Marketing campaigns and social media budget', attachmentName: '', attachmentData: '', createdBy: 'Noura Al Suwaidi', createdAt: '2026-01-05', approvedBy: 'Khalid Al Falasi', approvedAt: '2026-01-10' },
  { id: 'BGT-004', department: 'Projects', fiscalYear: 2026, fiscalMonth: 1, totalAllocated: 2100000, usedAmount: 1381000, remainingAmount: 719000, pendingAmount: 0, status: 'Active', description: 'Capital projects budget for 2026', attachmentName: '', attachmentData: '', createdBy: 'Noura Al Suwaidi', createdAt: '2026-01-05', approvedBy: 'Khalid Al Falasi', approvedAt: '2026-01-12' },
];

export const INITIAL_BUDGET_HISTORY: BudgetHistoryEntry[] = [
  { id: 'BH-001', budgetId: 'BGT-001', date: '2026-02-15', requestId: 'LPO-118', amount: 28500, department: 'IT', action: 'Deduction', description: 'Network switches purchase', approvedBy: 'Noura Al Suwaidi' },
  { id: 'BH-002', budgetId: 'BGT-001', date: '2026-05-28', requestId: 'LPO-121', amount: 42000, department: 'IT', action: 'Deduction', description: 'Server room AC unit', approvedBy: 'Noura Al Suwaidi' },
  { id: 'BH-003', budgetId: 'BGT-002', date: '2026-03-10', requestId: 'LPO-115', amount: 18000, department: 'Rangers', action: 'Deduction', description: 'Trail maintenance equipment', approvedBy: 'Noura Al Suwaidi' },
  { id: 'BH-004', budgetId: 'BGT-003', date: '2026-01-15', requestId: 'ALLOC-001', amount: 350000, department: 'Marketing', action: 'Allocation', description: 'Annual budget allocation', approvedBy: 'Khalid Al Falasi' },
  { id: 'BH-005', budgetId: 'BGT-002', date: '2026-01-15', requestId: 'ALLOC-002', amount: 420000, department: 'Rangers', action: 'Allocation', description: 'Annual budget allocation', approvedBy: 'Khalid Al Falasi' },
];

export const INITIAL_FINANCE_ACTIVITIES: FinanceActivity[] = [
  { id: 'FA-001', date: '2026-06-01', type: 'LPO', description: 'LPO Created for IT network equipment', department: 'IT', amount: 28500, user: 'Ahmed Al Mansouri', details: 'LPO-118 created for Al Futtaim Electronics' },
  { id: 'FA-002', date: '2026-06-02', type: 'LPO', description: 'LPO approved by Manager', department: 'IT', amount: 28500, user: 'Khalid Al Falasi', details: 'LPO-118 approved for network equipment purchase' },
  { id: 'FA-003', date: '2026-06-03', type: 'Budget', description: 'Budget deduction for IT network equipment', department: 'IT', amount: 28500, user: 'Noura Al Suwaidi', details: 'AED 28,500 deducted from IT budget' },
  { id: 'FA-004', date: '2026-05-28', type: 'Payment', description: 'Payment completed for server AC unit', department: 'IT', amount: 42000, user: 'Noura Al Suwaidi', details: 'LPO-121 paid in full to Gulf Tech Solutions' },
  { id: 'FA-005', date: '2026-06-10', type: 'LPO', description: 'LPO Created for AED maintenance', department: 'Medical', amount: 8400, user: 'Mariam Al Zahmi', details: 'LPO-120 for National Safety LLC' },
  { id: 'FA-006', date: '2026-06-08', type: 'LPO', description: 'LPO Created for climbing gear', department: 'Rangers', amount: 15200, user: 'Saeed Al Ketbi', details: 'LPO-119 for Adventure Supply Co.' },
];

export const INITIAL_FINANCE_CALENDAR_EVENTS: FinanceCalendarEvent[] = [
  { id: 'FCE-001', title: 'LPO-120 Approval Deadline', date: '2026-06-17', type: 'LPO Deadline', department: 'Medical', amount: 8400, status: 'Pending' },
  { id: 'FCE-002', title: 'IT Budget Review', date: '2026-06-20', type: 'Budget Review', department: 'IT', amount: 0, status: 'Pending' },
  { id: 'FCE-003', title: 'Invoice Submission — LPO-119', date: '2026-06-22', type: 'Invoice Submission', department: 'Rangers', amount: 15200, status: 'Pending' },
  { id: 'FCE-004', title: 'Payment Due — LPO-118', date: '2026-06-30', type: 'Payment Due', department: 'IT', amount: 28500, status: 'Pending' },
  { id: 'FCE-005', title: 'Adobe Suite Renewal', date: '2026-07-01', type: 'Subscription Renewal', department: 'Marketing', amount: 24000, status: 'Pending' },
  { id: 'FCE-006', title: 'Microsoft 365 Renewal', date: '2026-07-15', type: 'Subscription Renewal', department: 'IT', amount: 36000, status: 'Pending' },
  { id: 'FCE-007', title: 'Q3 Budget Planning Meeting', date: '2026-07-10', type: 'Budget Review', department: 'All', amount: 0, status: 'Pending' },
];

export const SUPPLIERS = [
  'Al Futtaim Electronics', 'Adventure Supply Co.', 'National Safety LLC', 'Gulf Tech Solutions',
  'Dubai Petroleum Supplies', 'Ajman General Trading', 'Ras Al Khaimah Chemicals',
  'Abu Dhabi Office Supplies', 'Sharjah Logistics', 'Fujairah Transport Services',
];

export const ORG_DEPARTMENTS_FINANCE = [
  'Management', 'Finance', 'HR', 'Marketing', 'Rangers', 'Training', 'Permits',
  'IT', 'Projects', 'Assets', 'Strategy', 'Administration', 'Exploration', 'Destination', 'Medical',
];

export const INITIAL_PURCHASE_REQUESTS: PurchaseRequest[] = [
  { id: 'PR-001', itemName: 'Office Chairs (Ergonomic)', description: 'Replace worn-out chairs in Admin wing — 10 units', quantity: 10, estimatedCost: 850, totalCost: 8500, department: 'Administration', priority: 'Medium', status: 'Pending Manager Approval', requestedBy: 'Hessa Al Suwaidi', requestedDate: '2026-06-10', approvedBy: '', approvedDate: '', attachments: [{ name: 'Chair_Specs.pdf', dataUrl: '' }], notes: '' },
  { id: 'PR-002', itemName: 'Printer Toner Cartridges', description: 'HP LaserJet toner for Finance dept printer', quantity: 6, estimatedCost: 320, totalCost: 1920, department: 'Finance', priority: 'Low', status: 'Approved', requestedBy: 'Noura Al Suwaidi', requestedDate: '2026-06-05', approvedBy: 'Khalid Al Falasi', approvedDate: '2026-06-07', attachments: [], notes: '' },
  { id: 'PR-003', itemName: 'First Aid Kits (Advanced)', description: 'Advanced trauma kits for ranger stations — 5 packs', quantity: 5, estimatedCost: 1200, totalCost: 6000, department: 'Rangers', priority: 'Urgent', status: 'Draft', requestedBy: 'Saeed Al Ketbi', requestedDate: '2026-06-12', approvedBy: '', approvedDate: '', attachments: [{ name: 'FirstAid_Catalog.pdf', dataUrl: '' }, { name: 'Rangers_Justification.pdf', dataUrl: '' }], notes: 'Urgent — current kits expire this month' },
  { id: 'PR-004', itemName: 'Outdoor Benches', description: '6-seater aluminium benches for visitor areas — 4 units', quantity: 4, estimatedCost: 2500, totalCost: 10000, department: 'Destination', priority: 'Medium', status: 'Received', requestedBy: 'Mariam Al Zahmi', requestedDate: '2026-05-20', approvedBy: 'Khalid Al Falasi', approvedDate: '2026-05-25', attachments: [{ name: 'Bench_Quote.pdf', dataUrl: '' }], notes: 'Delivered and installed 2026-06-10' },
];
