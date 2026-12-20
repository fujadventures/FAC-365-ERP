/* ═════════════════════════════════════════════════════════════════════════════════
   DESTINATION ADMINISTRATION — domain types, option lists, helpers
   ═════════════════════════════════════════════════════════════════════════════════ */

export const uid = () => `DST-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
export const today = () => new Date().toISOString().slice(0, 10);
export const nowStr = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
export const nextRef = (rows: readonly unknown[], key: string, prefix: string): string => {
  let max = 0;
  for (const r of rows) {
    const v = String((r as Record<string, unknown>)[key] || '');
    if (v.startsWith(prefix)) {
      const n = parseInt(v.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
};

export const decodeRows = <T extends { id: string }>(rows: Record<string, unknown>[]): T[] =>
  rows.map(r => {
    const out: Record<string, unknown> = {};
    Object.entries(r).forEach(([k, v]) => {
      if (typeof v === 'string' && (v.startsWith('[') || v.startsWith('{'))) {
        try { out[k] = JSON.parse(v); } catch { out[k] = v; }
      } else out[k] = v;
    });
    return out as unknown as T;
  });

export const formatMoney = (n: number): string =>
  'AED ' + (Number.isFinite(n) ? n.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00');
export const shortMoney = (n: number): string => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1_000_000) return `AED ${(v / 1_000_000).toFixed(2)}M`;
  if (Math.abs(v) >= 1_000) return `AED ${(v / 1_000).toFixed(1)}K`;
  return `AED ${v.toFixed(0)}`;
};
export const daysUntil = (d: string | undefined): number | null => {
  if (!d) return null;
  /* today() and addDays() both work in UTC calendar days, so the countdown has
     to compare the same way — local midnight would drift by a day before 04:00. */
  const now = new Date(today());
  const target = new Date(d);
  return Math.round((target.getTime() - now.getTime()) / 86400000);
};
export const toNum = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
export const pct = (a: number, b: number): number => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
export const addDays = (d: string, days: number): string => {
  const t = new Date(d || today()); t.setDate(t.getDate() + days);
  return t.toISOString().slice(0, 10);
};

/* ─── Destination categories / hierarchy ─── */
export const DESTINATION_CATEGORIES = [
  'Hiking Trail', 'Mountain Trail', 'Climbing Area', 'Adventure Location',
  'Desert Destination', 'Camping Area', 'Outdoor Recreation Facility',
  'Visitor Facility', 'Rest Area', 'Office Building', 'Administrative Building',
  'Storage Facility', 'Equipment Area', 'Parking Area', 'Access Road', 'Pathway', 'Other',
];
export const DESTINATION_TYPES = ['Natural', 'Built', 'Mixed', 'Temporary', 'Seasonal'];
export const REGIONS = ['Northern', 'Eastern', 'Central', 'Western', 'Southern', 'Remote', 'Other'];
export const DESTINATION_STATUSES = [
  'Active', 'Temporarily Closed', 'Under Maintenance', 'Requires Attention',
  'Seasonal Closure', 'Decommissioned', 'Inactive',
];
export const CONDITIONS = ['Excellent', 'Good', 'Fair', 'Poor', 'Critical'];
export const ACCESS_STATUSES = ['Public', 'Restricted', 'Permit Required', 'Closed'];
export const ZONE_TYPES = ['Trail Section', 'Climbing Route', 'Camping Area', 'Parking Zone', 'Rest Area', 'Facility Block', 'Storage Zone', 'Access Point', 'Other'];
export const FACILITY_TYPES = ['Restroom', 'Shade Structure', 'Water Point', 'Signage', 'Barrier', 'Shelter', 'Office', 'Store', 'Workshop', 'Parking', 'Waste Collection', 'Electrical Room', 'Other'];

/* ─── Maintenance ─── */
export const MAINTENANCE_CATEGORIES = [
  'Trail Repair', 'Erosion Control', 'Climbing Area Repair', 'Barriers', 'Signage',
  'Plumbing', 'Electrical', 'Air Conditioning', 'Waste Collection', 'Landscaping',
  'Desert Sand Removal', 'Access Roads', 'Buildings', 'Equipment', 'Emergency Repair', 'Other',
];
export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
export const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];
export const IMPACT_LEVELS = ['None', 'Low', 'Medium', 'High', 'Severe'];
export const REQUEST_STATUSES = [
  'Draft', 'Submitted', 'Review', 'Approved', 'Rejected', 'Converted', 'Cancelled',
];
export const WORK_ORDER_STATUSES = [
  'Draft', 'Submitted', 'Review', 'Approved', 'Scheduled', 'In Progress',
  'Awaiting Materials', 'On Hold', 'Completed', 'Quality Inspection',
  'Safety Verification', 'Cost Approval', 'Closed', 'Rejected', 'Cancelled',
  'Deferred', 'Emergency Work', 'Reopened',
];
export const WORK_ORDER_ACTIVE = WORK_ORDER_STATUSES.filter(s => !['Closed', 'Cancelled', 'Rejected'].includes(s));
export const FREQUENCIES = ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Annual', 'Seasonal', 'Usage-based', 'Inspection-based'];
export const MAINTENANCE_TYPES = ['Preventive', 'Corrective', 'Emergency'];

/* ─── Inspections ─── */
export const INSPECTION_TYPES = [
  'Routine Destination', 'Hiking Trail', 'Climbing Area', 'Desert Site',
  'Facility & Office', 'Equipment', 'Contractor Quality', 'Post-Maintenance',
  'Pre-Opening', 'Post-Incident', 'Environmental',
];
export const INSPECTION_RESULTS = ['Pass', 'Fail', 'Needs Attention', 'Not Applicable'];
export const INSPECTION_ITEM_RESULTS = ['Pass', 'Fail', 'Needs Attention', 'Not Applicable'];
export const INSPECTION_STATUSES = ['Draft', 'In Progress', 'Completed', 'Reviewed', 'Signed Off', 'Closed'];
export const CHECKLIST_TEMPLATES: Record<string, string[]> = {
  'Routine Destination': ['Access path clear and safe', 'Signage visible and legible', 'Waste bins emptied', 'Safety barriers intact', 'Emergency access unobstructed'],
  'Hiking Trail': ['Trail surface free of hazards', 'Route markers intact', 'Water crossings safe', 'Erosion controls functional', 'Emergency exits accessible'],
  'Climbing Area': ['Anchors inspected and certified', 'Ropes and fixed gear sound', 'Rockfall risk controlled', 'Access and descent routes safe', 'Rescue equipment available'],
  'Desert Site': ['Sand accumulation controlled', 'Shade structures sound', 'Water supply available', 'Access road passable', 'Campfire controls in place'],
  'Facility & Office': ['Electrical systems safe', 'Air conditioning operational', 'Plumbing free of leaks', 'Fire extinguishers in date', 'Structural condition sound'],
  'Equipment': ['Equipment operational', 'Safety guards in place', 'Service record current', 'Fuel and fluids correct', 'Operator certification valid'],
};

/* ─── Modifications ─── */
export const MODIFICATION_STATUSES = [
  'Draft', 'Submitted', 'Technical Review', 'Safety & Environmental Review',
  'Budget Approval', 'Authorized', 'Procurement', 'Implementation',
  'Inspection', 'Handover', 'Asset Update', 'Closed', 'Rejected', 'Cancelled',
];
export const MODIFICATION_TYPES = [
  'Trail Realignment', 'New Trail Construction', 'Climbing Area Improvement', 'Safety Barrier',
  'New Signage', 'Rest Area', 'Shade Structure', 'Parking Improvement', 'Office Renovation',
  'Access Road Improvement', 'Drainage System', 'Accessibility Improvement',
  'Water & Sanitation', 'Structural Repair', 'Environmental Improvement', 'Other',
];

/* ─── Finance ─── */
export const COST_CATEGORIES = [
  'Internal Labour', 'Contractor Labour', 'Materials', 'Spare Parts', 'Equipment Rental',
  'Transport & Fuel', 'Waste Disposal', 'Inspection Charges', 'Specialist Services',
  'Permits & Insurance', 'Emergency Repairs', 'Modification Projects', 'Other Approved Expenses',
];
export const BUDGET_STATUSES = ['Draft', 'Submitted', 'Approved', 'Rejected', 'Revised', 'Closed'];
export const PAYMENT_STATUSES = ['Pending', 'Partially Paid', 'Paid', 'Disputed', 'Written Off'];
export const INVOICE_STATUSES = ['Pending', 'Validated', 'Approved', 'Paid', 'Disputed', 'Rejected'];

/* ─── Contractors ─── */
export const CONTRACTOR_STATUSES = ['Active', 'Inactive', 'Pending Approval', 'Suspended', 'Blacklisted'];
export const ASSIGNMENT_STATUSES = ['Assigned', 'Accepted', 'In Progress', 'Completed', 'Cancelled', 'Rework Required'];
export const SERVICE_CATEGORIES = [
  'Trail Works', 'Construction', 'Electrical', 'Plumbing', 'HVAC', 'Landscaping',
  'Waste Management', 'Signage', 'Safety Systems', 'Cleaning', 'Equipment Servicing', 'Other',
];

/* ─── Warnings / Incidents / Fines ─── */
export const WARNING_TYPES = [
  'Unsafe Trail Condition', 'Loose Rocks / Rockfall', 'Damaged Climbing Anchor',
  'Unsafe Barrier', 'Damaged Steps / Handrail', 'Flooding / Erosion', 'Extreme Weather',
  'Fire Hazard', 'Electrical Hazard', 'Structural Damage', 'Unsafe Equipment',
  'Missing Signage', 'Environmental Hazard', 'Restricted Access', 'Other',
];
export const WARNING_STATUSES = ['Reported', 'Reviewed', 'Active', 'Corrective Action', 'Verification', 'Resolved', 'Closed', 'Rejected'];
export const INCIDENT_TYPES = [
  'Property Damage', 'Equipment Failure', 'Trail Hazard', 'Environmental Damage',
  'Near Miss', 'Injury', 'Security Incident', 'Other',
];
export const INCIDENT_STATUSES = ['Open', 'Under Investigation', 'Corrective Action', 'Verification', 'Closed'];
export const FINE_STATUSES = ['Draft', 'Review', 'Authorized', 'Issued', 'Disputed', 'Cancelled', 'Paid', 'Overdue', 'Closed'];
export const VIOLATION_CATEGORIES = [
  'Unauthorized Access', 'Damage to Property', 'Littering', 'Campfire Violation',
  'Off-Road Driving', 'Safety Rule Breach', 'Permit Violation', 'Other',
];
export const CURRENCIES = ['AED', 'USD', 'EUR', 'SAR', 'OMR'];

/* ─── Documents / calendar / notifications ─── */
export const DOCUMENT_CATEGORIES = [
  'Photograph', 'Maintenance Report', 'Before & After Evidence', 'Inspection Certificate',
  'Quotation', 'Contract', 'Purchase Order', 'Invoice', 'Permit', 'Insurance',
  'Technical Drawing', 'Risk Assessment', 'Safety Report', 'Modification Plan',
  'Handover Certificate', 'Incident Report', 'Other',
];
export const CALENDAR_TYPES = [
  'Maintenance Schedule', 'Preventive Maintenance', 'Inspection', 'Ranger Assignment',
  'Contractor Visit', 'Modification Milestone', 'Facility Closure', 'Permit Expiry',
  'Equipment Service', 'Budget Deadline', 'Corrective Action', 'Other',
];
export const NOTIFICATION_CATEGORIES = [
  'Maintenance', 'Inspection', 'Safety', 'Closure', 'Budget', 'Approvals',
  'Contractors', 'Finance', 'Inventory', 'Permits', 'Certifications', 'Incidents', 'System',
];

/* ─── Entities (mirror the destination_* tables) ─── */
export interface Destination {
  id: string; destNo: string; name: string; category: string; type: string;
  description: string; region: string; address: string; latitude: string; longitude: string;
  manager: string; rangerTeam: string; operatingHours: string; status: string;
  visitorCapacity: number; publicAccess: number; seasonalAvailability: string;
  accessInstructions: string; safetyRequirements: string; accessibilityInfo: string;
  emergencyContact: string; permits: string; insurance: string; photographs: string;
  condition: string; lastInspection: string; nextMaintenance: string; openRisks: number;
  operationalRestrictions: string; cumulativeCosts: number;
  createdBy: string; createdDate: string; updatedDate: string; updatedBy: string; softDeleted: number;
}
export interface Zone {
  id: string; zoneNo: string; destId: string; destName: string; name: string; type: string;
  description: string; capacity: number; status: string; accessInstructions: string;
  safetyRequirements: string; createdBy: string; createdDate: string; updatedDate: string;
}
export interface Facility {
  id: string; facilityNo: string; destId: string; destName: string; zoneId: string; zoneName: string;
  name: string; type: string; description: string; condition: string; status: string;
  installedDate: string; nextService: string; responsible: string;
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface DestinationAsset {
  id: string; assetNo: string; destId: string; destName: string; zoneId: string; facilityId: string;
  erpAssetId: string;
  name: string; category: string; subCategory: string; description: string; manufacturer: string;
  model: string; serialNumber: string; purchaseDate: string; installationDate: string;
  warrantyExpiry: string; expectedLifeYears: number; condition: string; status: string;
  replacementValue: number; maintenanceSchedule: string; lastMaintenance: string; nextMaintenance: string;
  responsiblePerson: string; photographs: string; documents: string;
  createdBy: string; createdDate: string; updatedDate: string; softDeleted: number;
}
export interface MaintenanceRequest {
  id: string; requestNo: string; destId: string; destName: string; zoneId: string;
  facilityId: string; assetId: string; requestDate: string; reportedBy: string;
  category: string; description: string; priority: string; severity: string;
  safetyImpact: string; operationalImpact: string; attachments: string;
  requestedCompletionDate: string; estimatedCost: number; suggestedAction: string;
  assignedManager: string; status: string; comments: string;
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface WorkOrder {
  id: string; workOrderNo: string; requestId: string; requestNo: string;
  destId: string; destName: string; zoneId: string; facilityId: string; assetId: string;
  scopeOfWork: string; assignedTo: string; assignedRole: string; priority: string; maintenanceType: string;
  scheduledStart: string; scheduledEnd: string; actualStart: string; actualEnd: string;
  labourHours: number; materials: string; equipment: string;
  contractorCharges: number; transportCosts: number;
  estimatedCost: number; approvedCost: number; actualCost: number;
  beforePhotos: string; afterPhotos: string; completionChecklist: string;
  technicalNotes: string; inspectionResults: string; supervisorApproval: string;
  safetyVerification: string; poRef: string; invoiceRef: string; completionReport: string;
  status: string; createdBy: string; createdDate: string; updatedDate: string;
  updatedBy: string; softDeleted: number;
}
export interface MaintenanceSchedule {
  id: string; scheduleNo: string; destId: string; destName: string; assetId: string;
  facilityId: string; zoneId: string; checklist: string; frequency: string;
  lastCompletion: string; nextDue: string; responsibleTeam: string; estimatedCost: number;
  requiredMaterials: string; overdue: number; completionEvidence: string; status: string;
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface Inspection {
  id: string; inspectionNo: string; destId: string; destName: string; zoneId: string;
  facilityId: string; assetId: string; inspectionType: string; inspector: string;
  inspectionDate: string; checklist: string; result: string; severity: string;
  observations: string; photographs: string; correctiveActions: string; linkedRequestId: string;
  reviewer: string; signoff: string; nextInspectionDate: string; status: string;
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface Modification {
  id: string; modNo: string; destId: string; destName: string; zoneId: string; facilityId: string;
  existingCondition: string; reasonForModification: string; proposedWork: string;
  expectedBenefits: string; technicalDrawings: string; beforePhotos: string;
  estimatedBudget: number; fundingSource: string; projectManager: string; contractor: string;
  projectSchedule: string; requiredPermits: string; safetyAssessment: string;
  environmentalAssessment: string; supportingDocuments: string; status: string;
  actualCost: number; progress: number; completionDate: string; handoverDate: string;
  assetUpdated: number; createdBy: string; createdDate: string; updatedDate: string;
  updatedBy: string; softDeleted: number;
}
export interface ModificationMilestone {
  id: string; modId: string; modNo: string; title: string; dueDate: string;
  status: string; owner: string; completionEvidence: string;
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface DestinationBudget {
  id: string; budgetNo: string; destId: string; destName: string; category: string;
  planned: number; revised: number; committed: number; actual: number; paid: number;
  outstanding: number; budgetOwner: string; status: string; approvedBy: string;
  approvedDate: string; costCenter: string; createdBy: string; createdDate: string;
  updatedDate: string;
}
export interface DestinationCost {
  id: string; costNo: string; destId: string; destName: string; workOrderId: string;
  workOrderNo: string; category: string; description: string; amount: number;
  vendorId: string; vendorName: string; invoiceRef: string; poRef: string;
  paymentStatus: string; paidAmount: number; paymentDate: string;
  approvedBy: string; approvedDate: string; createdBy: string; createdDate: string; updatedDate: string;
}
export interface DestinationInvoice {
  id: string; invoiceNo: string; destId: string; destName: string; vendor: string;
  amount: number; date: string; category: string; description: string; status: string;
  workOrderId: string; poRef: string; paidAmount: number; paymentDate: string;
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface ContractorAssignment {
  id: string; assignmentNo: string; destId: string; destName: string; workOrderId: string;
  workOrderNo: string; contractorId: string; contractorName: string; serviceCategory: string;
  assignedDate: string; startDate: string; endDate: string; agreedRate: number; status: string;
  completionTime: string; qualityRating: number; complianceStatus: string;
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface InventoryUsage {
  id: string; usageNo: string; destId: string; destName: string; workOrderId: string;
  workOrderNo: string; itemId: string; itemName: string; category: string;
  unitOfMeasure: string; quantity: number; unitCost: number; totalCost: number;
  storageLocation: string; issuedBy: string; issuedDate: string;
  status: string; returnedQty: number;
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface Warning {
  id: string; warningNo: string; destId: string; destName: string; zoneId: string;
  location: string; riskDescription: string; severity: string; dateIdentified: string;
  reportedBy: string; photographs: string; immediateControls: string;
  responsibleManager: string; linkedRequestId: string; accessRestriction: string;
  reviewDate: string; resolutionEvidence: string; closureApproval: string;
  status: string; createdBy: string; createdDate: string; updatedDate: string;
}
export interface Incident {
  id: string; incidentNo: string; destId: string; destName: string; zoneId: string;
  location: string; type: string; severity: string; description: string; dateTime: string;
  reportedBy: string; evidence: string; investigationFindings: string;
  correctiveActions: string; preventiveActions: string; linkedWorkOrderId: string;
  closureApproval: string; status: string; createdBy: string; createdDate: string; updatedDate: string;
}
export interface Fine {
  id: string; fineNo: string; destId: string; destName: string; incidentId: string;
  violationCategory: string; dateTime: string; evidence: string; policyReference: string;
  amount: number; currency: string; issuingOfficer: string; status: string;
  appealStatus: string; paymentStatus: string; paidAmount: number; paymentDate: string;
  resolutionDetails: string; documents: string; createdBy: string; createdDate: string; updatedDate: string;
}
export interface DestinationDocument {
  id: string; documentNo: string; destId: string; destName: string; name: string;
  category: string; filePath: string; fileSize: number; fileType: string; version: number;
  expiryDate: string; uploadedBy: string; uploadedDate: string;
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface DestinationApproval {
  id: string; approvalNo: string; destId: string; destName: string; approver: string;
  approverRole: string; decision: string; comments: string; timestamp: string;
  previousStatus: string; newStatus: string; createdBy: string; createdDate: string;
}
export interface DestinationAuditEntry {
  id: string; action: string; entity: string; entityId: string; user: string; date: string; details: string;
}
export interface DestinationNotification {
  id: string; dedupeKey: string; category: string; title: string; message: string;
  recordRef: string; recordType: string; priority: string; read: number; channel: string;
  createdDate: string; createdBy: string;
}
export interface DestinationRanger {
  id: string; rangerNo: string; empId: string; name: string; designation: string;
  qualifications: string; certificationExpiry: string; region: string; destinations: string;
  workSchedule: string; availability: string; assignedEquipment: string;
  trainingRecords: string; status: string; createdBy: string; createdDate: string; updatedDate: string;
}
export interface RangerAssignment {
  id: string; assignmentNo: string; rangerId: string; rangerName: string; destId: string;
  destName: string; type: string; refId: string; refType: string; scheduledDate: string;
  startTime: string; completionTime: string; status: string; findings: string;
  photographs: string; materials: string; labourHours: number; followUp: string;
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface DestinationSettings {
  id: string; key: string; value: string; updatedBy: string; updatedDate: string;
}

/* ─── Workflow guards ─── */
export interface WorkflowCheck { ok: boolean; missing: string[]; }

/** Closing a work order needs evidence, quality inspection and safety sign-off where required. */
export function canCloseWorkOrder(wo: WorkOrder, safetyRequired = true): WorkflowCheck {
  const missing: string[] = [];
  if (!wo.afterPhotos || String(wo.afterPhotos).trim() === '') missing.push('after-work photographs');
  if (!wo.completionChecklist || String(wo.completionChecklist).trim() === '') missing.push('completion checklist');
  if (!wo.inspectionResults || String(wo.inspectionResults).trim() === '') missing.push('quality inspection findings');
  if (!wo.supervisorApproval || String(wo.supervisorApproval).trim() === '') missing.push('supervisor approval');
  if (safetyRequired && (!wo.safetyVerification || String(wo.safetyVerification).trim() === '')) missing.push('safety verification');
  if (!wo.actualEnd) missing.push('actual completion date');
  if (toNum(wo.actualCost) < 0) missing.push('valid actual cost');
  return { ok: missing.length === 0, missing };
}

/** A warning may only be closed with verification evidence and an authorised closure approval. */
export function canCloseWarning(w: Warning): WorkflowCheck {
  const missing: string[] = [];
  if (!w.resolutionEvidence || String(w.resolutionEvidence).trim() === '') missing.push('resolution evidence');
  if (!w.closureApproval || String(w.closureApproval).trim() === '') missing.push('closure approval');
  if (['Critical', 'High'].includes(w.severity) && !w.reviewDate) missing.push('verification review date');
  return { ok: missing.length === 0, missing };
}

export const statusColor = (s: string): string => {
  const m: Record<string, string> = {
    Active: '#1F6E43', Approved: '#005172', Completed: '#A85622', Paid: '#4B471A', Closed: '#405866',
    Resolved: '#1F6E43', Pass: '#005172', 'Signed Off': '#A85622', Excellent: '#4B471A',
    Draft: '#8DA6B5', Submitted: '#FC965B', Review: '#005172', Pending: '#A85622',
    'Under Review': '#FC965B', 'Technical Review': '#FC965B', 'Budget Approval': '#FC965B',
    'Pending Approval': '#FC965B', 'Needs Attention': '#FC965B', Fair: '#FC965B',
    Scheduled: '#4190BA', 'In Progress': '#005172', Implementation: '#A85622', Issued: '#4B471A',
    'Under Investigation': '#4190BA', 'Quality Inspection': '#3585AE', 'Safety Verification': '#3585AE',
    'Cost Approval': '#3585AE', Procurement: '#3585AE', Authorized: '#3585AE',
    'Under Maintenance': '#D27033', 'Awaiting Materials': '#D27033', 'On Hold': '#D27033',
    'Requires Attention': '#D27033', Overdue: '#B83128', Failed: '#005172', Fail: '#A85622',
    Critical: '#B83128', Rejected: '#005172', Poor: '#A85622', 'Temporarily Closed': '#4B471A',
    'Seasonal Closure': '#A85622', Inactive: '#5C7787', Cancelled: '#005172', Decommissioned: '#4B471A',
  };
  return m[s] || '#405866';
};
export const priorityColor = (p: string): string => ({ Critical: '#B83128', High: '#D27033', Medium: '#005172', Low: '#1F6E43' }[p] || '#405866');
export const conditionColor = (c: string): string => ({ Excellent: '#1F6E43', Good: '#2B6E90', Fair: '#FC965B', Poor: '#D27033', Critical: '#B83128' }[c] || '#405866');
