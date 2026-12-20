/* ═════════════════════════════════════════════════════════════════════════════════
   EVENT MANAGEMENT — domain types, option lists, helpers
   ═════════════════════════════════════════════════════════════════════════════════ */

export const uid = () => `EV-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
export const today = () => new Date().toISOString().slice(0, 10);
export const nowStr = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
export const nextRef = (rows: Record<string, unknown>[], key: string, prefix: string): string => {
  let max = 0;
  for (const r of rows) {
    const v = String(r[key] || '');
    if (v.startsWith(prefix)) {
      const n = parseInt(v.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
};

/* ─── Event Types & Categories ─── */
export const EVENT_TYPES = [
  'Conference', 'Exhibition', 'Workshop', 'Training', 'Corporate Meeting',
  'Government Event', 'Festival', 'Adventure Activity', 'VIP Event',
  'Public Event', 'Internal Meeting', 'Seminar', 'Networking', 'Launch Event',
  'Community Event', 'Other',
];
export const EVENT_CATEGORIES = ['Corporate', 'Government', 'Public', 'Internal', 'Training', 'Social', 'Sports', 'Cultural', 'Other'];
export const EVENT_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
export const EVENT_CONFIDENTIALITY = ['Public', 'Internal', 'Confidential', 'Restricted'];
export const EVENT_STATUSES = [
  'Draft', 'Proposal in Preparation', 'Submitted for Approval', 'Planning',
  'Registration Open', 'Ready for Execution', 'In Progress', 'Completed',
  'Post-Event Review', 'Closed', 'Postponed', 'Cancelled',
];
export const EVENT_APPROVAL_STATUSES = [
  'Not Submitted', 'Pending Review', 'Returned for Revision',
  'Approved', 'Rejected', 'Cancelled',
];

/* ─── Event entity ─── */
export interface EventRecord {
  id: string;
  eventNo: string;
  title: string;
  code: string;
  type: string;
  category: string;
  description: string;
  objectives: string;
  organizer: string;
  owner: string;
  dept: string;
  priority: string;
  confidentiality: string;
  tags: string;
  template: string;
  status: string;
  approvalStatus: string;
  /** Where the event stands in the Marketing → Finance → General Manager chain. */
  approvalStage?: string;
  /** Field work finished, recorded apart from financial closure. */
  operationalStatus?: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  timezone: string;
  venue: string;
  venueBooking: string;
  indoorOutdoor: string;
  format: string; // Physical / Virtual / Hybrid
  expectedCapacity: number;
  maxCapacity: number;
  setupPeriod: string;
  dismantlingPeriod: string;
  backupVenue: string;
  eventManager: string;
  coordinators: string[];
  responsibleTeams: string[];
  milestones: EventMilestone[];
  agenda: string;
  operationalSchedule: string;
  dependencies: string[];
  budget: number;
  budgetCategory: string;
  costCenter: string;
  fundingSource: string;
  sponsorshipIncome: number;
  expectedRevenue: number;
  budgetOwner: string;
  staffRequirements: string;
  equipment: string[];
  furniture: string;
  avEquipment: string;
  transport: string;
  catering: string;
  accommodation: string;
  security: string;
  medicalSupport: string;
  vendors: string[];
  requiredPermits: string[];
  safetyPlan: string;
  riskAssessment: string;
  insuranceRequirements: string;
  accessibilityRequirements: string;
  securityRequirements: string;
  requiredApprovals: string[];
  supportingDocuments: string[];
  recurrence: string;
  multiDay: boolean;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
  updatedBy: string;
  softDeleted: number;
}

/* ─── Event intake request (converted into an event when approved) ─── */
export const REQUEST_STATUSES = ['Submitted', 'Under Review', 'Approved', 'Rejected', 'Converted', 'Cancelled'];

export interface EventRequest {
  id: string;
  requestNo: string;
  title: string;
  description: string;
  type: string;
  category: string;
  requestedBy: string;
  requesterEmail: string;
  dept: string;
  preferredDate: string;
  expectedAttendees: number;
  estimatedBudget: number;
  priority: string;
  status: string;
  reviewedBy: string;
  reviewedDate: string;
  decision: string;
  comments: string;
  convertedEventId: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface EventMilestone {
  id: string;
  eventId: string;
  title: string;
  dueDate: string;
  status: string;
  owner: string;
  notes: string;
}

export interface EventTask {
  id: string;
  eventId: string;
  title: string;
  description: string;
  assignee: string;
  team: string;
  priority: string;
  status: string;
  startDate: string;
  dueDate: string;
  estimatedHrs: number;
  actualHrs: number;
  progress: number;
  dependencies: string[];
  attachments: string[];
  comments: string[];
  checklist: string[];
  createdBy: string;
  createdDate: string;
}

export interface EventRunSheet {
  id: string;
  eventId: string;
  date: string;
  startTime: string;
  endTime: string;
  activity: string;
  location: string;
  responsible: string;
  supportingTeam: string;
  requiredEquipment: string;
  preparationInstructions: string;
  notes: string;
  status: string;
  emergencyContact: string;
  version: number;
  updatedBy: string;
  updatedDate: string;
}

/* ─── Venue ─── */
export const VENUE_TYPES = ['Indoor', 'Outdoor', 'Hybrid', 'Virtual'];
export const VENUE_STATUSES = ['Active', 'Inactive', 'Under Maintenance', 'Blackout'];

export interface Venue {
  id: string;
  venueNo: string;
  name: string;
  address: string;
  type: string;
  indoorOutdoor: string;
  maxCapacity: number;
  facilities: string[];
  accessibility: string;
  parking: string;
  powerAvailability: string;
  avFacilities: string;
  setupRequirements: string;
  contactPerson: string;
  internalExternal: string;
  rentalCost: number;
  bookingConditions: string;
  requiredPermits: string[];
  maintenanceDates: string;
  blackoutDates: string;
  documents: string[];
  status: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface VenueBooking {
  id: string;
  bookingNo: string;
  venueId: string;
  venueName: string;
  eventId: string;
  eventTitle: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  setupStart: string;
  dismantlingEnd: string;
  status: string; // Requested, Approved, Confirmed, Cancelled, Completed
  approvedBy: string;
  notes: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

/* ─── Attendees & Registrations ─── */
export const REGISTRATION_STATUSES = ['Registered', 'Confirmed', 'Waitlisted', 'Cancelled', 'No Show'];
export const ATTENDEE_CATEGORIES = ['VIP', 'Speaker', 'Guest', 'Staff', 'Media', 'Sponsor', 'General'];

export interface Attendee {
  id: string;
  registrationNo: string;
  eventId: string;
  fullName: string;
  organization: string;
  email: string;
  contactNumber: string;
  category: string;
  registrationStatus: string;
  dietaryRequirements: string;
  accessibilityRequirements: string;
  invitationStatus: string;
  attendanceStatus: string;
  checkInTime: string;
  checkOutTime: string;
  badgeId: string;
  ticketId: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface EventTicket {
  id: string;
  ticketNo: string;
  eventId: string;
  attendeeId: string;
  category: string;
  type: string; // Complimentary, Paid
  price: number;
  qrCode: string;
  status: string;
  issuedDate: string;
  usedDate: string;
}

export interface CheckInRecord {
  id: string;
  eventId: string;
  attendeeId: string;
  timestamp: string;
  method: string; // QR, Manual
  checkedBy: string;
  duplicate: number;
}

/* ─── Event Vendors & Contracts ─── */
export const EVENT_VENDOR_STATUSES = ['Active', 'Inactive', 'Blacklisted'];
export const CONTRACT_STATUSES = ['Draft', 'Active', 'Expired', 'Terminated', 'Renewed'];

export interface EventVendor {
  id: string;
  vendorNo: string;
  name: string;
  serviceCategory: string;
  contactPerson: string;
  email: string;
  phone: string;
  status: string;
  approvedVendor: number;
  serviceHistory: string;
  performanceRating: number;
  contractDocuments: string[];
  insuranceExpiry: string;
  complianceDocuments: string[];
  documentExpiry: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface EventContract {
  id: string;
  contractNo: string;
  vendorId: string;
  vendorName: string;
  eventId: string;
  eventTitle: string;
  deliverables: string;
  startDate: string;
  endDate: string;
  renewalDate: string;
  paymentMilestones: string;
  value: number;
  status: string;
  documents: string[];
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface EventQuotation {
  id: string;
  quotationNo: string;
  vendorId: string;
  vendorName: string;
  eventId: string;
  eventTitle: string;
  description: string;
  amount: number;
  validUntil: string;
  status: string; // Pending, Accepted, Rejected, Expired
  createdBy: string;
  createdDate: string;
}

/* ─── Resources & Equipment ─── */
export const RESOURCE_CATEGORIES = [
  'AV Equipment', 'Screens & Projectors', 'Sound Systems', 'Cameras',
  'Furniture', 'Staging', 'Adventure Equipment', 'Vehicles', 'IT Equipment',
  'Signage', 'Exhibition Equipment', 'Consumables', 'Other',
];
export const RESOURCE_STATUSES = ['Available', 'Reserved', 'In Use', 'Maintenance', 'Retired'];
export const RESOURCE_TYPES = ['Owned', 'Rented', 'Consumable', 'External Service'];

export interface EventResource {
  id: string;
  resourceNo: string;
  name: string;
  category: string;
  type: string;
  status: string;
  condition: string;
  quantity: number;
  availableQuantity: number;
  location: string;
  assetRef: string;
  notes: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface ResourceAllocation {
  id: string;
  allocationNo: string;
  eventId: string;
  eventTitle: string;
  resourceId: string;
  resourceName: string;
  quantity: number;
  startDate: string;
  endDate: string;
  status: string; // Requested, Approved, Allocated, Issued, Returned, Cancelled
  approvedBy: string;
  issuedBy: string;
  issuedDate: string;
  returnedBy: string;
  returnedDate: string;
  conditionOnReturn: string;
  notes: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface LogisticsEntry {
  id: string;
  logisticsNo: string;
  eventId: string;
  eventTitle: string;
  type: string; // Delivery, Pickup, Transport, Setup, Dismantling, Catering, Accommodation, Access
  description: string;
  scheduledDate: string;
  scheduledTime: string;
  contactPerson: string;
  contactPhone: string;
  status: string;
  notes: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

/* ─── Budget & Finance ─── */
export const BUDGET_CATEGORIES = [
  'Venue', 'Catering', 'Equipment Rental', 'Production & Staging',
  'Travel & Transport', 'Accommodation', 'Marketing & Communications',
  'Printing & Signage', 'Staffing', 'Security', 'Medical Support',
  'Permits & Insurance', 'Vendors & Contractors', 'Sponsorship Expenses',
  'Contingency', 'Miscellaneous',
];

export interface EventBudget {
  id: string;
  budgetNo: string;
  eventId: string;
  eventTitle: string;
  category: string;
  planned: number;
  revised: number;
  committed: number;
  actual: number;
  paid: number;
  outstanding: number;
  budgetOwner: string;
  status: string; // Draft, Submitted, Approved, Rejected, Revised
  approvedBy: string;
  approvedDate: string;
  revisionReason: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface EventExpense {
  id: string;
  expenseNo: string;
  eventId: string;
  eventTitle: string;
  category: string;
  description: string;
  amount: number;
  vendorId: string;
  vendorName: string;
  invoiceRef: string;
  paymentStatus: string; // Pending, Paid, Partially Paid
  paidAmount: number;
  paymentDate: string;
  approvedBy: string;
  approvedDate: string;
  attachments: string[];
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface EventPurchaseRequest {
  id: string;
  prNo: string;
  eventId: string;
  eventTitle: string;
  description: string;
  category: string;
  estimatedCost: number;
  budgetAvailable: number;
  status: string; // Draft, Submitted, Approved, Rejected, PO Created
  requestedBy: string;
  requestedDate: string;
  approvedBy: string;
  approvedDate: string;
  poRef: string;
  notes: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

/* ─── Sponsorships ─── */
export const SPONSORSHIP_STATUSES = ['Prospect', 'Proposal', 'Negotiation', 'Agreement', 'Delivery', 'Closed', 'Declined'];
export const SPONSORSHIP_TIERS = ['Platinum', 'Gold', 'Silver', 'Bronze', 'Supporting', 'Custom'];

export interface EventSponsor {
  id: string;
  sponsorNo: string;
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  tier: string;
  status: string;
  proposedContribution: number;
  cashContribution: number;
  inKindContribution: number;
  agreementStatus: string;
  contractDocuments: string[];
  deliverables: string;
  brandingCommitments: string;
  exhibitionSpace: string;
  logoPlacement: string;
  paymentMilestones: string;
  outstandingContributions: number;
  fulfillmentStatus: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface EventSponsorship {
  id: string;
  sponsorshipNo: string;
  eventId: string;
  eventTitle: string;
  sponsorId: string;
  sponsorName: string;
  tier: string;
  proposedContribution: number;
  cashContribution: number;
  inKindContribution: number;
  agreementStatus: string;
  status: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

/* ─── Risk, Safety, Permits ─── */
export const RISK_CATEGORIES = ['Safety', 'Financial', 'Operational', 'Weather', 'Security', 'Health', 'Legal', 'Reputational', 'Other'];
export const RISK_LIKELIHOOD = ['Rare', 'Unlikely', 'Possible', 'Likely', 'Almost Certain'];
export const RISK_IMPACT = ['Insignificant', 'Minor', 'Moderate', 'Major', 'Severe'];
export const RISK_STATUSES = ['Open', 'Mitigated', 'Accepted', 'Closed'];
export const PERMIT_STATUSES = ['Not Applied', 'Applied', 'Approved', 'Rejected', 'Expired', 'Renewed'];
export const INCIDENT_SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];

export interface EventRisk {
  id: string;
  riskNo: string;
  eventId: string;
  eventTitle: string;
  category: string;
  description: string;
  likelihood: string;
  impact: string;
  riskScore: number;
  severity: string;
  preventiveControls: string;
  mitigationActions: string;
  owner: string;
  targetDate: string;
  status: string;
  residualRisk: string;
  reviewHistory: string[];
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface EventPermit {
  id: string;
  permitNo: string;
  eventId: string;
  eventTitle: string;
  permitType: string;
  issuingAuthority: string;
  applicationRef: string;
  applicationDate: string;
  submissionStatus: string;
  approvalStatus: string;
  expiryDate: string;
  renewalDate: string;
  responsibleEmployee: string;
  conditions: string;
  documents: string[];
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface EventIncident {
  id: string;
  incidentNo: string;
  eventId: string;
  eventTitle: string;
  type: string;
  severity: string;
  description: string;
  reportedBy: string;
  reportedDate: string;
  correctiveActions: string;
  responsiblePerson: string;
  closureEvidence: string;
  status: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

export interface SafetyChecklist {
  id: string;
  eventId: string;
  eventTitle: string;
  category: string;
  items: { label: string; checked: boolean; checkedBy: string; checkedDate: string }[];
  status: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

/* ─── Documents ─── */
export const DOCUMENT_CATEGORIES = [
  'Proposal', 'Budget', 'Contract', 'Quotation', 'Purchase Order',
  'Permit', 'Insurance', 'Risk Assessment', 'Safety Plan',
  'Run Sheet', 'Agenda', 'Attendee List', 'Venue Layout',
  'Event Photos', 'Marketing Assets', 'Invoice', 'Completion Report',
  'Feedback Report', 'Other',
];

export interface EventDocument {
  id: string;
  documentNo: string;
  eventId: string;
  eventTitle: string;
  name: string;
  category: string;
  filePath: string;
  fileSize: number;
  fileType: string;
  version: number;
  approvalStatus: string;
  expiryDate: string;
  uploadedBy: string;
  uploadedDate: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

/* ─── Feedback & Evaluation ─── */
export interface EventFeedback {
  id: string;
  feedbackNo: string;
  eventId: string;
  eventTitle: string;
  type: string; // Attendee, Staff, Vendor, Sponsor
  respondentName: string;
  respondentEmail: string;
  rating: number;
  comments: string;
  surveyResponses: Record<string, unknown>;
  createdBy: string;
  createdDate: string;
}

export interface EventEvaluation {
  id: string;
  evaluationNo: string;
  eventId: string;
  eventTitle: string;
  attendanceVsRegistration: number;
  plannedVsActualBudget: number;
  objectivesAchieved: number;
  operationalIssues: string;
  incidents: string;
  lessonsLearned: string;
  recommendations: string;
  finalReport: string;
  status: string; // Draft, Submitted, Approved
  approvedBy: string;
  approvedDate: string;
  createdBy: string;
  createdDate: string;
  updatedDate: string;
}

/* ─── Event Approval ─── */
export interface EventApproval {
  id: string;
  approvalNo: string;
  eventId: string;
  eventTitle: string;
  approver: string;
  approverRole: string;
  decision: string; // Pending, Approved, Rejected, Returned for Revision
  comments: string;
  timestamp: string;
  previousStatus: string;
  newStatus: string;
  createdBy: string;
  createdDate: string;
}

/* ─── Audit ─── */
export interface EventAuditEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string;
  user: string;
  date: string;
  details: string;
}

/* ─── Notification ─── */
export interface EventNotification {
  id: string;
  dedupeKey: string;
  category: string;
  title: string;
  message: string;
  recordRef: string;
  recordType: string;
  priority: string;
  read: number;
  channel: string;
  createdDate: string;
  createdBy: string;
  /** Event finance alerts name the account that must act next. */
  recipient?: string;
  recipientRole?: string;
}

/* ─── color helpers ─── */
export const eventStatusColor = (s: string): string => {
  const m: Record<string, string> = {
    'Draft': '#8DA6B5',
    'Proposal in Preparation': '#8DA6B5',
    'Submitted for Approval': '#FC965B',
    'Planning': '#4190BA',
    'Registration Open': '#59B37D',
    'Ready for Execution': '#3585AE',
    'In Progress': '#D27033',
    'Completed': '#1F6E43',
    'Post-Event Review': '#3C8BB4',
    'Closed': '#405866',
    'Postponed': '#A85622',
    'Cancelled': '#B83128',
  };
  return m[s] || '#405866';
};

export const riskSeverityColor = (s: string): string => {
  const m: Record<string, string> = {
    'Low': '#1F6E43',
    'Medium': '#005172',
    'High': '#D27033',
    'Critical': '#B83128',
  };
  return m[s] || '#405866';
};

export const approvalStatusColor = (s: string): string => {
  const m: Record<string, string> = {
    'Not Submitted': '#8DA6B5',
    'Pending Review': '#FC965B',
    'Returned for Revision': '#D27033',
    'Approved': '#1F6E43',
    'Rejected': '#B83128',
    'Cancelled': '#5C7787',
  };
  return m[s] || '#405866';
};

export const sponsorTierColor = (t: string): string => {
  const m: Record<string, string> = {
    'Platinum': '#A7A296',
    'Gold': '#D97639',
    'Silver': '#767266',
    'Bronze': '#914103',
    'Supporting': '#2779A2',
    'Custom': '#4B471A',
  };
  return m[t] || '#405866';
};

export const formatMoney = (n: number): string =>
  'AED ' + (Number.isFinite(n) ? n.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00');

export const daysUntil = (d: string | undefined): number | null => {
  if (!d) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 86400000);
};

export const decodeRows = <T extends { id: string }>(rows: Record<string, unknown>[]): T[] => {
  return rows.map(r => {
    const out: Record<string, unknown> = {};
    Object.entries(r).forEach(([k, v]) => {
      if (typeof v === 'string' && (v.startsWith('[') || v.startsWith('{'))) {
        try { out[k] = JSON.parse(v); } catch { out[k] = v; }
      } else out[k] = v;
    });
    return out as unknown as T;
  });
};
