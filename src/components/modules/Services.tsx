'use client';
import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import ProtoDashboard from '@/components/proto/ProtoDashboard';
import { USE_PROTO_DASHBOARD } from '@/components/proto/registry';
import EnterpriseDashboard, { type DashboardAction, type PendingItem } from '@/components/ui/EnterpriseDashboard';
import { Plus, ClipboardList, CalendarDays, FileText, ChartNoAxesColumn } from 'lucide-react';
import { useState, useMemo, useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useERP } from '@/context/ERPContext';
import { SERVICE_VIEWS, serviceViewFromPath, serviceViewHref, type ServiceView } from '@/data/services-navigation';
import { navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import { DataTable, type DataTableColumn } from '@/components/ui/DataTable';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { useAdminDeptNames } from '@/hooks/useAdminDepts';
import CertificateDocument from './docs/CertificateDocument';
import InvoiceDocument from './docs/InvoiceDocument';
import { PermitApplication, LETTERHEAD, today } from './docs/types';
import CalendarView from '@/components/ui/CalendarView';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';
import type { CalEventType } from '@/components/ui/CalendarView';
import { DashboardMetric, DashboardMetricGrid, DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";
import { Button, IconButton, ExportButton } from '@/components/ui/FAC360Buttons';


/* ─── Types ─── */
type PermitAppStatus = 'Draft' | 'Submitted' | 'Docs Verified' | 'Manager Approved' | 'Payment Pending' | 'Issued' | 'Rejected' | 'Expired';
type EventStatus = 'Draft' | 'Submitted' | 'Under Review' | 'Approved' | 'Issued' | 'Rejected';
type GuideStatus = 'Pending' | 'Approved' | 'Rejected' | 'Expired';
type GovStatus = 'Open' | 'In Review' | 'Responded' | 'Completed';
type ComplaintStatus = 'Open' | 'Assigned' | 'Investigation' | 'Resolved' | 'Closed';
type ComplaintCat = 'Trail Complaint' | 'Guide Complaint' | 'Company Complaint' | 'Safety Issue' | 'Suggestion';

interface EventPermit {
  id: string;
  eventName: string;
  eventDate: string;
  location: string;
  organizer: string;
  participants: number;
  emergencyContact: string;
  attachments: string[];
  status: EventStatus;
  submittedDate: string;
  issuedDate: string;
  notes: string;
}

interface GuideRegistration {
  id: string;
  name: string;
  emiratesId: string;
  nationality: string;
  mobile: string;
  specialization: string;
  experience: number;
  attachments: string[];
  status: GuideStatus;
  registeredDate: string;
  expiryDate: string;
  notes: string;
}

interface TourismCompany {
  id: string;
  name: string;
  licenseNo: string;
  contact: string;
  email: string;
  status: 'Active' | 'Inactive' | 'Suspended';
  registeredDate: string;
  permits: number;
  guides: number;
}

interface GovRequest {
  id: string;
  entity: string;
  contactPerson: string;
  email: string;
  requestType: 'Event Coordination' | 'Trail Access Request' | 'Data Request' | 'Inspection Request' | 'Permit Verification';
  description: string;
  status: GovStatus;
  submittedDate: string;
  completedDate: string;
  assignedTo: string;
  response: string;
}

interface Complaint {
  id: string;
  name: string;
  mobile: string;
  email: string;
  category: ComplaintCat;
  description: string;
  location: string;
  attachment: string;
  status: ComplaintStatus;
  assignedDept: string;
  investigation: string;
  response: string;
  submittedDate: string;
  closedDate: string;
}

const getServicePathname = () => window.location.pathname;

const ACT_CATS = [
  'Rock Climbing', 'Hiking', 'Mountain Biking', 'Camping', 'Zip Lining',
  'Canyoning', 'Scrambling', 'Trail Running', 'Kayaking', 'Via Ferrata',
];

const STATIC_DEPARTMENTS = ['Permits', 'Rangers', 'Safety', 'Operations', 'Management'];
const SPECIALIZATIONS = ['Rock Climbing', 'Hiking', 'Mountain Biking', 'Canyoning', 'Trail Running', 'Via Ferrata', 'General Adventure'];
const COMPLAINT_CATS: ComplaintCat[] = ['Trail Complaint', 'Guide Complaint', 'Company Complaint', 'Safety Issue', 'Suggestion'];
const GVT_TYPES: GovRequest['requestType'][] = ['Event Coordination', 'Trail Access Request', 'Data Request', 'Inspection Request', 'Permit Verification'];

/* ─── Seed Data ─── */
const SEED_PERMITS: PermitApplication[] = [
  { id: 'PERM-001', type: 'new', category: 'One Year', company: 'Darb', tradeLicense: '', permitNo: '', contact: 'Mohammed Abd Al Bari', email: 'info@darbadventures.com', mobile: '504343996', activities: 'Adventure Tourism', expiryDate: '2026-10-01', attachments: [], status: 'Issued', submittedDate: '2025-10-02', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-002', type: 'new', category: 'One Year', company: '7 Hikers', tradeLicense: '', permitNo: '', contact: 'Manal', email: 'seven7hikers@gmail.com', mobile: '504568576', activities: 'Hiking', expiryDate: '2026-12-14', attachments: [], status: 'Issued', submittedDate: '2025-12-15', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-003', type: 'new', category: 'One Year', company: 'ECC Adventures', tradeLicense: '', permitNo: '', contact: 'Chriss', email: 'info@eccadventures.com', mobile: '582549995', activities: 'Adventure Tourism', expiryDate: '2026-09-30', attachments: [], status: 'Issued', submittedDate: '2025-10-01', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-004', type: 'new', category: 'One Year', company: 'ATC Adventures', tradeLicense: '', permitNo: '', contact: 'Khalid Al Suwaidi', email: 'info@atcadventures.ae', mobile: '501555599', activities: 'Adventure Tourism', expiryDate: '2026-12-22', attachments: [], status: 'Issued', submittedDate: '2025-12-23', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-005', type: 'new', category: 'One Year', company: 'UAE Trekkers', tradeLicense: '', permitNo: '', contact: 'Amy', email: 'uaetrekkers@gmail.com', mobile: '556162327', activities: 'Hiking, Trekking', expiryDate: '2026-11-20', attachments: [], status: 'Issued', submittedDate: '2025-11-21', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-006', type: 'new', category: 'One Year', company: 'Trekaline', tradeLicense: '', permitNo: '', contact: 'Nicola', email: 'join@trekaline.com', mobile: '505209820', activities: 'Trekking', expiryDate: '2026-11-20', attachments: [], status: 'Issued', submittedDate: '2025-11-21', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-007', type: 'new', category: 'One Year', company: 'Checkin Adventures', tradeLicense: '', permitNo: '', contact: 'Ahmed Al Yafei', email: 'checkinadventures7@gmail.com', mobile: '524346669', activities: 'Adventure Tourism', expiryDate: '2027-01-27', attachments: [], status: 'Issued', submittedDate: '2026-01-28', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-008', type: 'new', category: 'One Year', company: 'Alpine Trekkers', tradeLicense: '', permitNo: '', contact: 'Siddiq', email: 'info@alpinetrekkersae.com', mobile: '555936448', activities: 'Trekking', expiryDate: '2027-01-26', attachments: [], status: 'Issued', submittedDate: '2026-01-27', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-009', type: 'new', category: 'One Year', company: 'Wide Go Adventures', tradeLicense: '', permitNo: '', contact: 'Faisal Al Bidwawe', email: 'info@widegoadv.com', mobile: '505595911', activities: 'Adventure Tourism', expiryDate: '2027-01-07', attachments: [], status: 'Issued', submittedDate: '2026-01-08', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-010', type: 'new', category: 'One Year', company: 'Absolute Adventure', tradeLicense: '', permitNo: '', contact: 'Paul', email: 'info@absolute-adventure.com', mobile: '506259165', activities: 'Adventure Tourism', expiryDate: '2026-11-26', attachments: [], status: 'Issued', submittedDate: '2025-11-27', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-011', type: 'new', category: 'One Year', company: 'Adventures For Life Events Organizing', tradeLicense: '', permitNo: '', contact: 'Thaer', email: 'adventures.uae.a@gmail.com', mobile: '559399968', activities: 'Events, Adventure', expiryDate: '2027-01-27', attachments: [], status: 'Issued', submittedDate: '2026-01-28', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-012', type: 'new', category: 'One Year', company: 'The Hike & Co.', tradeLicense: '', permitNo: '', contact: 'Adel', email: 'adel.masri@live.com', mobile: '562026056', activities: 'Hiking', expiryDate: '2026-12-24', attachments: [], status: 'Issued', submittedDate: '2025-12-25', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-013', type: 'new', category: 'One Year', company: 'Mountain Eagles', tradeLicense: '', permitNo: '', contact: 'Ali Al Hammadi', email: 'akalh37@gmail.com', mobile: '508906777', activities: 'Adventure Tourism', expiryDate: '2026-11-18', attachments: [], status: 'Issued', submittedDate: '2025-11-19', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-014', type: 'new', category: 'One Year', company: 'AFT Adventures', tradeLicense: '', permitNo: '', contact: 'Faisal', email: 'faisi@aftadventures.com', mobile: '555571108', activities: 'Adventure Tourism', expiryDate: '2026-10-01', attachments: [], status: 'Issued', submittedDate: '2025-10-02', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-015', type: 'new', category: 'One Year', company: 'North Star', tradeLicense: '', permitNo: '', contact: 'Jan', email: 'norstar@emirates.net.ae', mobile: '501611657', activities: 'Adventure Tourism', expiryDate: '2026-11-18', attachments: [], status: 'Issued', submittedDate: '2025-11-19', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-016', type: 'new', category: 'One Year', company: 'Navy Land Adventures', tradeLicense: '', permitNo: '', contact: 'Verna Romera', email: 'navy_dxb@hotmail.com', mobile: '529606660', activities: 'Adventure Tourism', expiryDate: '2027-04-08', attachments: [], status: 'Issued', submittedDate: '2026-04-09', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-017', type: 'new', category: 'One Year', company: 'Outscape (Hike and Bites)', tradeLicense: '', permitNo: '', contact: 'Ala', email: 'ala.jaghbeer@gmail.com', mobile: '555537092', activities: 'Hiking', expiryDate: '2026-11-19', attachments: [], status: 'Issued', submittedDate: '2025-11-20', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-018', type: 'new', category: 'One Year', company: 'Rafeeg Tourism', tradeLicense: '', permitNo: '', contact: 'Khamis', email: 'khamis@rafeeg.ae', mobile: '+971 50 733 3331', activities: 'Tourism', expiryDate: '2026-12-24', attachments: [], status: 'Issued', submittedDate: '2025-12-25', issuedDate: '', paymentDate: '', notes: '', revenue: 0, invoice: '' },
  { id: 'PERM-019', type: 'new', category: 'One Day', company: 'Al Hajar Treks', tradeLicense: 'FL-2025-0052', permitNo: '', contact: 'Hind Al Dhaheri', email: 'hind@hajar.ae', mobile: '+971 56 789 0123', activities: 'Hiking, Trail Running', expiryDate: '2027-10-01', attachments: ['Trade License', 'Insurance', 'Guide Certifications'], status: 'Submitted', submittedDate: '2026-05-20', issuedDate: '', paymentDate: '', notes: '', revenue: 2500, invoice: '' },
  { id: 'PERM-020', type: 'new', category: 'One Day', company: 'Dibba Dive & Climb', tradeLicense: 'FL-2024-0411', permitNo: '', contact: 'Rashid Al Balushi', email: 'rashid@dibba.ae', mobile: '+971 54 234 5678', activities: 'Rock Climbing, Kayaking', expiryDate: '2026-12-15', attachments: ['Safety Plan', 'Risk Assessment'], status: 'Draft', submittedDate: '2026-06-01', issuedDate: '', paymentDate: '', notes: 'Missing insurance certificate', revenue: 2000, invoice: '' },
];

const SEED_EVENTS: EventPermit[] = [
  { id: 'EVT-001', eventName: 'Fujairah Trail Run 2026', eventDate: '2026-09-15', location: 'Wadi al Wurayah', organizer: 'Trailblazers UAE', participants: 120, emergencyContact: '+971 50 111 2222', attachments: ['Event Plan', 'Safety Plan', 'Insurance'], status: 'Approved', submittedDate: '2026-05-01', issuedDate: '2026-06-10', notes: '' },
  { id: 'EVT-002', eventName: 'Rock Climbing Competition', eventDate: '2026-08-20', location: 'Jebel Jais Climbing Wall', organizer: 'UAEClimb', participants: 45, emergencyContact: '+971 55 333 4444', attachments: ['Event Plan', 'Safety Plan'], status: 'Under Review', submittedDate: '2026-06-15', issuedDate: '', notes: 'Need updated insurance' },
  { id: 'EVT-003', eventName: 'Mountain Bike Weekend', eventDate: '2026-11-05', location: 'Dibba Mountain Bike Trail', organizer: 'Cycle Fujairah', participants: 75, emergencyContact: '+971 52 555 6666', attachments: ['Event Plan', 'Location Map'], status: 'Issued', submittedDate: '2026-04-20', issuedDate: '2026-05-20', notes: '' },
];

const SEED_GUIDES: GuideRegistration[] = [
  { id: 'GUIDE-001', name: 'Omar Al Khatib', emiratesId: '784-1985-1234567-1', nationality: 'UAE', mobile: '+971 50 777 8888', specialization: 'Rock Climbing', experience: 8, attachments: ['Emirates ID', 'First Aid Certificate', 'Guide Certificate', 'CV'], status: 'Approved', registeredDate: '2025-01-15', expiryDate: '2026-07-15', notes: '' },
  { id: 'GUIDE-002', name: 'Layla Al Neyadi', emiratesId: '784-1990-2345678-2', nationality: 'UAE', mobile: '+971 55 999 0000', specialization: 'Hiking', experience: 5, attachments: ['Emirates ID', 'First Aid Certificate'], status: 'Approved', registeredDate: '2025-06-20', expiryDate: '2026-09-20', notes: '' },
  { id: 'GUIDE-003', name: 'Khalid Al Zaabi', emiratesId: '784-1988-3456789-3', nationality: 'UAE', mobile: '+971 52 444 5555', specialization: 'Mountain Biking', experience: 10, attachments: ['Emirates ID', 'Guide Certificate', 'CV'], status: 'Pending', registeredDate: '2026-04-10', expiryDate: '', notes: 'Awaiting first aid cert' },
  { id: 'GUIDE-004', name: 'Fatima Al Mazroui', emiratesId: '784-1992-4567890-4', nationality: 'UAE', mobile: '+971 54 666 7777', specialization: 'Canyoning', experience: 6, attachments: ['Emirates ID', 'First Aid Certificate', 'Guide Certificate'], status: 'Expired', registeredDate: '2023-03-01', expiryDate: '2025-03-01', notes: 'Renewal not submitted' },
];

const SEED_TOURISM: TourismCompany[] = [
  { id: 'TC-001', name: 'Darb', licenseNo: '', contact: 'Mohammed Abd Al Bari', email: 'info@darbadventures.com', status: 'Active', registeredDate: '2025-10-02', permits: 1, guides: 0 },
  { id: 'TC-002', name: '7 Hikers', licenseNo: '', contact: 'Manal', email: 'seven7hikers@gmail.com', status: 'Active', registeredDate: '2025-12-15', permits: 1, guides: 0 },
  { id: 'TC-003', name: 'ECC Adventures', licenseNo: '', contact: 'Chriss', email: 'info@eccadventures.com', status: 'Active', registeredDate: '2025-10-01', permits: 1, guides: 0 },
  { id: 'TC-004', name: 'ATC Adventures', licenseNo: '', contact: 'Khalid Al Suwaidi', email: 'info@atcadventures.ae', status: 'Active', registeredDate: '2025-12-23', permits: 1, guides: 0 },
  { id: 'TC-005', name: 'UAE Trekkers', licenseNo: '', contact: 'Amy', email: 'uaetrekkers@gmail.com', status: 'Active', registeredDate: '2025-11-21', permits: 1, guides: 0 },
  { id: 'TC-006', name: 'Trekaline', licenseNo: '', contact: 'Nicola', email: 'join@trekaline.com', status: 'Active', registeredDate: '2025-11-21', permits: 1, guides: 0 },
  { id: 'TC-007', name: 'Checkin Adventures', licenseNo: '', contact: 'Ahmed Al Yafei', email: 'checkinadventures7@gmail.com', status: 'Active', registeredDate: '2026-01-28', permits: 1, guides: 0 },
  { id: 'TC-008', name: 'Alpine Trekkers', licenseNo: '', contact: 'Siddiq', email: 'info@alpinetrekkersae.com', status: 'Active', registeredDate: '2026-01-27', permits: 1, guides: 0 },
  { id: 'TC-009', name: 'Wide Go Adventures', licenseNo: '', contact: 'Faisal Al Bidwawe', email: 'info@widegoadv.com', status: 'Active', registeredDate: '2026-01-08', permits: 1, guides: 0 },
  { id: 'TC-010', name: 'Absolute Adventure', licenseNo: '', contact: 'Paul', email: 'info@absolute-adventure.com', status: 'Active', registeredDate: '2025-11-27', permits: 1, guides: 0 },
  { id: 'TC-011', name: 'Adventures For Life Events Organizing', licenseNo: '', contact: 'Thaer', email: 'adventures.uae.a@gmail.com', status: 'Active', registeredDate: '2026-01-28', permits: 1, guides: 0 },
  { id: 'TC-012', name: 'The Hike & Co.', licenseNo: '', contact: 'Adel', email: 'adel.masri@live.com', status: 'Active', registeredDate: '2025-12-25', permits: 1, guides: 0 },
  { id: 'TC-013', name: 'Mountain Eagles', licenseNo: '', contact: 'Ali Al Hammadi', email: 'akalh37@gmail.com', status: 'Active', registeredDate: '2025-11-19', permits: 1, guides: 0 },
  { id: 'TC-014', name: 'AFT Adventures', licenseNo: '', contact: 'Faisal', email: 'faisi@aftadventures.com', status: 'Active', registeredDate: '2025-10-02', permits: 1, guides: 0 },
  { id: 'TC-015', name: 'North Star', licenseNo: '', contact: 'Jan', email: 'norstar@emirates.net.ae', status: 'Active', registeredDate: '2025-11-19', permits: 1, guides: 0 },
  { id: 'TC-016', name: 'Navy Land Adventures', licenseNo: '', contact: 'Verna Romera', email: 'navy_dxb@hotmail.com', status: 'Active', registeredDate: '2026-04-09', permits: 1, guides: 0 },
  { id: 'TC-017', name: 'Outscape (Hike and Bites)', licenseNo: '', contact: 'Ala', email: 'ala.jaghbeer@gmail.com', status: 'Active', registeredDate: '2025-11-20', permits: 1, guides: 0 },
  { id: 'TC-018', name: 'Rafeeg Tourism', licenseNo: '', contact: 'Khamis', email: 'khamis@rafeeg.ae', status: 'Active', registeredDate: '2025-12-25', permits: 1, guides: 0 },
];

const SEED_GOV: GovRequest[] = [
  { id: 'GOV-001', entity: 'Fujairah Municipality', contactPerson: 'Hessa Al Shamsi', email: 'hessa@fm.gov.ae', requestType: 'Event Coordination', description: 'Coordination for National Day event at Heritage Village requiring trail access and climbing demos', status: 'In Review', submittedDate: '2026-05-10', completedDate: '', assignedTo: 'Permits Dept', response: '' },
  { id: 'GOV-002', entity: 'Fujairah Police', contactPerson: 'Capt. Salem Al Ketbi', email: 'salem@fujpolice.gov.ae', requestType: 'Inspection Request', description: 'Request safety inspection of all Via Ferrata routes before summer season', status: 'Open', submittedDate: '2026-06-01', completedDate: '', assignedTo: '', response: '' },
  { id: 'GOV-003', entity: 'Ministry of Tourism', contactPerson: 'Noura Al Hosani', email: 'noura@mot.gov.ae', requestType: 'Permit Verification', description: 'Verify validity of permits for 5 adventure companies operating in Fujairah', status: 'Completed', submittedDate: '2026-03-20', completedDate: '2026-04-05', assignedTo: 'Permits Dept', response: 'All permits verified and reported back to Ministry.' },
];

const SEED_COMPLAINTS: Complaint[] = [
  { id: 'CMP-001', name: 'John Smith', mobile: '+971 50 888 9999', email: 'john@example.com', category: 'Trail Complaint', description: 'Trail markers on Wadi al Wurayah trail are missing or damaged, hikers getting lost', location: 'Wadi al Wurayah Trail', attachment: '', status: 'Investigation', assignedDept: 'Rangers', investigation: 'Rangers dispatched to inspect and replace markers', response: '', submittedDate: '2026-05-25', closedDate: '' },
  { id: 'CMP-002', name: 'Sara Al Qubaisi', mobile: '+971 55 111 2222', email: 'sara@example.com', category: 'Safety Issue', description: 'Rusty bolts on climbing routes at Jebel Jais, dangerous for climbers', location: 'Jebel Jais Climbing Area', attachment: '', status: 'Assigned', assignedDept: 'Safety', investigation: '', response: '', submittedDate: '2026-06-10', closedDate: '' },
  { id: 'CMP-003', name: 'David Müller', mobile: '+971 52 333 4444', email: 'david@example.com', category: 'Suggestion', description: 'Suggest adding water stations along the long hiking trails', location: 'General', attachment: '', status: 'Closed', assignedDept: 'Operations', investigation: 'Reviewed and approved for budget in Q3', response: 'Thank you for the suggestion. Water stations will be installed by September.', submittedDate: '2026-04-01', closedDate: '2026-05-10' },
];

/* ─── Status Badge → shared ui/Badge (single status-color map) ─── */
import { Badge } from '@/components/ui/Badge';
function nextServiceId(prefix: string, rows: { id: string }[]) {
  const highest = rows.reduce((max, row) => {
    const number = row.id.startsWith(prefix + '-') ? Number(row.id.slice(prefix.length + 1)) : 0;
    return Number.isSafeInteger(number) ? Math.max(max, number) : max;
  }, 0);
  return prefix + '-' + String(highest + 1).padStart(3, '0');
}

function statusBadge(s: string) {
  return <Badge status={s} />;
}

/* ─── Helpers ─── */
function svcIcon(v: string) {
  const map: Record<string, string> = {
    'Event Coordination': '', 'Trail Access Request': '🥾', 'Data Request': '', 'Inspection Request': '🔍', 'Permit Verification': '',
    'Trail Complaint': '🥾', 'Guide Complaint': '', 'Company Complaint': '', 'Safety Issue': '🛡️', Suggestion: '💡',
    'Rock Climbing': '🧗', Hiking: '🥾', 'Mountain Biking': '🚵', Camping: '⛺', 'Zip Lining': '🪂', Canyoning: '🌊', Scrambling: '🪨',
    'Trail Running': '🏃', Kayaking: '🛶', 'Via Ferrata': '⛓️', 'General Adventure': '🏔️',
  };
  return map[v] || '';
}

function formatCurrency(n: number) {
  return new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED', minimumFractionDigits: 0 }).format(n);
}

export default function Services() {
  const { currentUser } = useERP();
  const DEPARTMENTS = useAdminDeptNames(STATIC_DEPARTMENTS);
  const pathname = useSyncExternalStore(subscribeToNavigation, getServicePathname, () => '/services');
  const view = serviceViewFromPath(pathname);


  /* ─── State for each service ─── */
  const [permits, setPermits] = useState<PermitApplication[]>(() => {
    if (typeof window === 'undefined') return SEED_PERMITS;
    const d = localStorage.getItem('svc_permits');
    if (d) try { return JSON.parse(d); } catch { /* ignore */ }
    localStorage.setItem('svc_permits', JSON.stringify(SEED_PERMITS));
    return SEED_PERMITS;
  });
  const [events, setEvents] = useState<EventPermit[]>(() => {
    if (typeof window === 'undefined') return SEED_EVENTS;
    const d = localStorage.getItem('svc_events');
    if (d) try { return JSON.parse(d); } catch { /* ignore */ }
    localStorage.setItem('svc_events', JSON.stringify(SEED_EVENTS));
    return SEED_EVENTS;
  });
  const [guides, setGuides] = useState<GuideRegistration[]>(() => {
    if (typeof window === 'undefined') return SEED_GUIDES;
    const d = localStorage.getItem('svc_guides');
    if (d) try { return JSON.parse(d); } catch { /* ignore */ }
    localStorage.setItem('svc_guides', JSON.stringify(SEED_GUIDES));
    return SEED_GUIDES;
  });
  const [tourism, setTourism] = useState<TourismCompany[]>(() => {
    if (typeof window === 'undefined') return SEED_TOURISM;
    const d = localStorage.getItem('svc_tourism');
    if (d) try { return JSON.parse(d); } catch { /* ignore */ }
    localStorage.setItem('svc_tourism', JSON.stringify(SEED_TOURISM));
    return SEED_TOURISM;
  });
  const [govReqs, setGovReqs] = useState<GovRequest[]>(() => {
    if (typeof window === 'undefined') return SEED_GOV;
    const d = localStorage.getItem('svc_gov');
    if (d) try { return JSON.parse(d); } catch { /* ignore */ }
    localStorage.setItem('svc_gov', JSON.stringify(SEED_GOV));
    return SEED_GOV;
  });
  const [complaints, setComplaints] = useState<Complaint[]>(() => {
    if (typeof window === 'undefined') return SEED_COMPLAINTS;
    const d = localStorage.getItem('svc_complaints');
    if (d) try { return JSON.parse(d); } catch { /* ignore */ }
    localStorage.setItem('svc_complaints', JSON.stringify(SEED_COMPLAINTS));
    return SEED_COMPLAINTS;
  });

  /* ─── Form state (shared) ─── */
  const [showForm, setShowForm] = useState<ServiceView | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [permitSub, setPermitSub] = useState<'applications' | 'management' | 'oneDay' | 'oneYear'>('applications');
  const [permitDetail, setPermitDetail] = useState<string | null>(null);
  const [formState, setFormState] = useState<any>(null);
  const [printDoc, setPrintDoc] = useState<{ type: 'cert' | 'inv'; permit: PermitApplication } | null>(null);

  /* ─── Auto-persist ─── */
  useEffect(() => { localStorage.setItem('svc_permits', JSON.stringify(permits)); }, [permits]);
  useEffect(() => { localStorage.setItem('svc_events', JSON.stringify(events)); }, [events]);
  useEffect(() => { localStorage.setItem('svc_guides', JSON.stringify(guides)); }, [guides]);
  useEffect(() => { localStorage.setItem('svc_tourism', JSON.stringify(tourism)); }, [tourism]);
  useEffect(() => { localStorage.setItem('svc_gov', JSON.stringify(govReqs)); }, [govReqs]);
  useEffect(() => { localStorage.setItem('svc_complaints', JSON.stringify(complaints)); }, [complaints]);

  /* ─── Dashboard metrics ─── */
  const metrics = useMemo(() => ({
    totalPermits: permits.length,
    pendingPermits: permits.filter(p => p.status === 'Submitted' || p.status === 'Draft' || p.status === 'Docs Verified').length,
    approvedPermits: permits.filter(p => p.status === 'Issued').length,
    expiredPermits: permits.filter(p => p.status === 'Expired').length,
    activeGuides: guides.filter(g => g.status === 'Approved').length,
    complaintsOpen: complaints.filter(c => c.status !== 'Closed').length,
    complaintsClosed: complaints.filter(c => c.status === 'Closed').length,
    activeCompanies: tourism.filter(t => t.status === 'Active').length,
    pendingEvents: events.filter(e => e.status === 'Submitted' || e.status === 'Under Review').length,
    openGovReqs: govReqs.filter(g => g.status !== 'Completed').length,
  }), [permits, guides, complaints, tourism, events, govReqs]);

  /* ─── Delete helper ─── */
  const delItem = useCallback((type: ServiceView, id: string) => {
    if (!confirm('Delete this item?')) return;
    if (type === 'permits') setPermits(p => p.filter(x => x.id !== id));
    else if (type === 'events') setEvents(p => p.filter(x => x.id !== id));
    else if (type === 'guides') setGuides(p => p.filter(x => x.id !== id));
    else if (type === 'tourism') setTourism(p => p.filter(x => x.id !== id));
    else if (type === 'government') setGovReqs(p => p.filter(x => x.id !== id));
    else if (type === 'complaints') setComplaints(p => p.filter(x => x.id !== id));
  }, []);

  function renderActions(id: string, type: ServiceView, extraBtns?: React.ReactNode) {
    return (
      <div style={{ display: 'flex', gap: 6, whiteSpace: 'nowrap' }}>
        <Button size="sm" onClick={() => { setEditId(id); setShowForm(type); }}>Edit</Button>
        {extraBtns}
        <Button size="sm" variant="danger" onClick={() => delItem(type, id)}>Delete</Button>
      </div>
    );
  }

  /* ─── Form modal renderer ─── */
  function renderForm() {
    /* All hooks unconditional — same order every render */
    const newPf = (): PermitApplication => ({id:nextServiceId('PERM', permits),type:'new',category:'One Year',company:'',tradeLicense:'',permitNo:'',contact:'',email:'',mobile:'',activities:'',expiryDate:'',attachments:[],status:'Draft',submittedDate:today(),issuedDate:'',paymentDate:'',notes:'',revenue:0,invoice:''});
    const [pf, setPf] = useState(newPf);
    const newEf = (): EventPermit => ({id:nextServiceId('EVT', events),eventName:'',eventDate:'',location:'',organizer:'',participants:0,emergencyContact:'',attachments:[],status:'Draft',submittedDate:today(),issuedDate:'',notes:''});
    const [ef, setEf] = useState(newEf);
    const newGf = (): GuideRegistration => ({id:nextServiceId('GUIDE', guides),name:'',emiratesId:'',nationality:'UAE',mobile:'',specialization:'',experience:0,attachments:[],status:'Pending',registeredDate:today(),expiryDate:'',notes:''});
    const [gf, setGf] = useState(newGf);
    const newTpf = (): TourismCompany => ({id:nextServiceId('TC', tourism),name:'',licenseNo:'',contact:'',email:'',status:'Active',registeredDate:today(),permits:0,guides:0});
    const [tpf, setTpf] = useState(newTpf);
    const newGvf = (): GovRequest => ({id:nextServiceId('GOV', govReqs),entity:'',contactPerson:'',email:'',requestType:'Event Coordination',description:'',status:'Open',submittedDate:today(),completedDate:'',assignedTo:'',response:''});
    const [gvf, setGvf] = useState(newGvf);
    const newCf = (): Complaint => ({id:nextServiceId('CMP', complaints),name:'',mobile:'',email:'',category:'Trail Complaint',description:'',location:'',attachment:'',status:'Open',assignedDept:'',investigation:'',response:'',submittedDate:today(),closedDate:''});
    const [cf, setCf] = useState(newCf);
    useEffect(() => {
      if (showForm === 'permits') setPf(permits.find(row => row.id === editId) ?? newPf());
    }, [showForm, editId]);
    useEffect(() => {
      if (showForm === 'events') setEf(events.find(row => row.id === editId) ?? newEf());
    }, [showForm, editId]);
    useEffect(() => {
      if (showForm === 'guides') setGf(guides.find(row => row.id === editId) ?? newGf());
    }, [showForm, editId]);
    useEffect(() => {
      if (showForm === 'tourism') setTpf(tourism.find(row => row.id === editId) ?? newTpf());
    }, [showForm, editId]);
    useEffect(() => {
      if (showForm === 'government') setGvf(govReqs.find(row => row.id === editId) ?? newGvf());
    }, [showForm, editId]);
    useEffect(() => {
      if (showForm === 'complaints') setCf(complaints.find(row => row.id === editId) ?? newCf());
    }, [showForm, editId]);
    if (!showForm) return null;
    const close = () => { setShowForm(null); setEditId(null); };

    if (showForm === 'permits') return (
      <div className="modal-overlay" onClick={close}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 600, background: '#DAD7CB', borderRadius: 14, border: '1px solid #C4C0B2', boxShadow: '0 24px 64px rgba(0,0,0,.4)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div className="modal-header" style={{ padding: '16px 20px', borderBottom: '1px solid #C4C0B2', display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#2A2510' }}>
          <span style={{ fontWeight: 700, fontSize: 14 }}> {editId ? 'Edit' : 'New'} Permit Application</span>
          <button onClick={close} style={{ background: 'rgba(42,37,16,0.08)', border: 'none', borderRadius: 10, padding: '4px 10px', cursor: 'pointer', fontSize: 16, color: '#2A2510', fontWeight: 600 }}>✕</button>
        </div>
        <div className="modal-body" style={{ padding: 20, display:'flex', flexDirection:'column', gap:12, fontSize:12, color: '#2A2510', maxHeight: '65vh', overflowY: 'auto' }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Company Name</label><input className="form-input" value={pf.company} onChange={e => setPf(p => ({...p, company:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Trade License No.</label><input className="form-input" value={pf.tradeLicense} onChange={e => setPf(p => ({...p, tradeLicense:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Contact Person</label><input className="form-input" value={pf.contact} onChange={e => setPf(p => ({...p, contact:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Mobile</label><input className="form-input" value={pf.mobile} onChange={e => setPf(p => ({...p, mobile:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Email</label><input className="form-input" value={pf.email} onChange={e => setPf(p => ({...p, email:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Permit No. (renewal)</label><input className="form-input" value={pf.permitNo} onChange={e => setPf(p => ({...p, permitNo:e.target.value}))} /></div>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Permit Category</label><div style={{ display:'flex', gap:6 }}>{['One Year','One Day'].map(c => (
            <button key={c} onClick={() => setPf(p => ({...p, category: c as 'One Year' | 'One Day'}))}
              style={{ padding:'3px 16px', borderRadius:14, fontSize:12, border:`1px solid ${pf.category===c?'#005172':'#C4C0B2'}`, background:pf.category===c?'#005172':'transparent', color:pf.category===c?'#fff':'#4D5F64', cursor:'pointer', fontWeight:pf.category===c?700:400 }}>{c==='One Year'?' One Year Permit':' One Day Permit'}</button>
          ))}</div></div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Activity Types</label>
            <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>{ACT_CATS.map(a => (
              <button key={a} onClick={() => setPf(p => ({...p, activities: p.activities.includes(a) ? p.activities.replace(a,'').replace(', ,',',').replace(/^,|,$/g,'') : (p.activities ? `${p.activities}, ${a}` : a) }))}
                style={{ padding:'2px 8px', borderRadius:14, fontSize:12, border:`1px solid ${pf.activities.includes(a)?'#005172':'#C4C0B2'}`, background:pf.activities.includes(a)?'#005172':'transparent', color:pf.activities.includes(a)?'#fff':'#4D5F64', cursor:'pointer' }}>{svcIcon(a)} {a}</button>
            ))}</div>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Expiry Date</label><input className="form-input" type="date" value={pf.expiryDate} onChange={e => setPf(p => ({...p, expiryDate:e.target.value}))} /></div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Revenue (AED)</label><input className="form-input" type="number" value={pf.revenue||''} onChange={e => setPf(p => ({...p, revenue:+e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Invoice No.</label><input className="form-input" value={pf.invoice} onChange={e => setPf(p => ({...p, invoice:e.target.value}))} /></div>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Status</label>
            <select className="form-select" value={pf.status} onChange={e => setPf(p => ({...p, status:e.target.value as PermitAppStatus}))}>
              {['Draft','Submitted','Docs Verified','Manager Approved','Payment Pending','Issued','Rejected','Expired'].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:3, color: '#2A2510' }}>Notes</label><textarea className="form-input" rows={2} value={pf.notes} onChange={e => setPf(p => ({...p, notes:e.target.value}))} /></div>
        </div>
        <div className="modal-footer" style={{ padding: '14px 20px', borderTop: '1px solid #C4C0B2', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button onClick={close} style={{ padding:'8px 18px', borderRadius:10, border: '1px solid var(--fac-primary)', background:'transparent', color: 'var(--fac-primary)', cursor:'pointer', fontSize:12, fontWeight:600, fontFamily:'inherit' }}>Cancel</button>
          <Button variant="primary" onClick={() => { if (editId) setPermits(p => p.map(x => x.id === editId ? pf : x)); else setPermits(p => [pf, ...p]); close(); }}>{editId ? 'Update' : 'Create'}</Button>
        </div>
      </div></div>
    );

    if (showForm === 'events') return (
      <div className="modal-overlay" onClick={close}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth:500 }}>
        <div className="modal-header"><span> {editId ? 'Edit' : 'New'} Event Permit</span><button className="btn-close" onClick={close}>✕</button></div>
        <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:10, fontSize:12 }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Event Name</label><input className="form-input" value={ef.eventName} onChange={e => setEf(p => ({...p, eventName:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Event Date</label><input className="form-input" type="date" value={ef.eventDate} onChange={e => setEf(p => ({...p, eventDate:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Location</label><input className="form-input" value={ef.location} onChange={e => setEf(p => ({...p, location:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Organizer</label><input className="form-input" value={ef.organizer} onChange={e => setEf(p => ({...p, organizer:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Participants</label><input className="form-input" type="number" value={ef.participants||''} onChange={e => setEf(p => ({...p, participants:+e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Emergency Contact</label><input className="form-input" value={ef.emergencyContact} onChange={e => setEf(p => ({...p, emergencyContact:e.target.value}))} /></div>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Status</label>
            <select className="form-select" value={ef.status} onChange={e => setEf(p => ({...p, status:e.target.value as EventStatus}))}>
              {['Draft','Submitted','Under Review','Approved','Issued','Rejected'].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Notes</label><textarea className="form-input" rows={2} value={ef.notes} onChange={e => setEf(p => ({...p, notes:e.target.value}))} /></div>
        </div>
        <div className="modal-footer">
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={() => { if (editId) setEvents(p => p.map(x => x.id === editId ? ef : x)); else setEvents(p => [ef, ...p]); close(); }}>{editId ? 'Update' : 'Create'}</Button>
        </div>
      </div></div>
    );

    if (showForm === 'guides') return (
      <div className="modal-overlay" onClick={close}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth:500 }}>
        <div className="modal-header"><span> {editId ? 'Edit' : 'Register'} Guide</span><button className="btn-close" onClick={close}>✕</button></div>
        <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:10, fontSize:12 }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Full Name</label><input className="form-input" value={gf.name} onChange={e => setGf(p => ({...p, name:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Emirates ID</label><input className="form-input" value={gf.emiratesId} onChange={e => setGf(p => ({...p, emiratesId:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Nationality</label><input className="form-input" value={gf.nationality} onChange={e => setGf(p => ({...p, nationality:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Mobile</label><input className="form-input" value={gf.mobile} onChange={e => setGf(p => ({...p, mobile:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Experience (years)</label><input className="form-input" type="number" value={gf.experience||''} onChange={e => setGf(p => ({...p, experience:+e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Expiry Date</label><input className="form-input" type="date" value={gf.expiryDate} onChange={e => setGf(p => ({...p, expiryDate:e.target.value}))} /></div>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Specialization</label>
            <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>{SPECIALIZATIONS.map(s => (
              <button key={s} onClick={() => setGf(p => ({...p, specialization:s}))}
                style={{ padding:'2px 8px', borderRadius:14, fontSize:12, border:`1px solid ${gf.specialization===s?'#006B97':'var(--border)'}`, background:gf.specialization===s?'rgba(13,148,136,0.1)':'transparent', color:gf.specialization===s?'#006B97':'var(--text-sub)', cursor:'pointer' }}>{svcIcon(s)} {s}</button>
            ))}</div>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Status</label>
            <select className="form-select" value={gf.status} onChange={e => setGf(p => ({...p, status:e.target.value as GuideStatus}))}>
              {['Pending','Approved','Rejected','Expired'].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Notes</label><textarea className="form-input" rows={2} value={gf.notes} onChange={e => setGf(p => ({...p, notes:e.target.value}))} /></div>
        </div>
        <div className="modal-footer">
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={() => { if (editId) setGuides(p => p.map(x => x.id === editId ? gf : x)); else setGuides(p => [gf, ...p]); close(); }}>{editId ? 'Update' : 'Register'}</Button>
        </div>
      </div></div>
    );

    if (showForm === 'tourism') return (
      <div className="modal-overlay" onClick={close}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth:500 }}>
        <div className="modal-header"><span> {editId ? 'Edit' : 'New'} Tourism Company</span><button className="btn-close" onClick={close}>✕</button></div>
        <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:10, fontSize:12 }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Company Name</label><input className="form-input" value={tpf.name} onChange={e => setTpf(p => ({...p, name:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>License No.</label><input className="form-input" value={tpf.licenseNo} onChange={e => setTpf(p => ({...p, licenseNo:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Contact</label><input className="form-input" value={tpf.contact} onChange={e => setTpf(p => ({...p, contact:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Email</label><input className="form-input" value={tpf.email} onChange={e => setTpf(p => ({...p, email:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Active Permits</label><input className="form-input" type="number" value={tpf.permits||''} onChange={e => setTpf(p => ({...p, permits:+e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Registered Guides</label><input className="form-input" type="number" value={tpf.guides||''} onChange={e => setTpf(p => ({...p, guides:+e.target.value}))} /></div>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Status</label>
            <select className="form-select" value={tpf.status} onChange={e => setTpf(p => ({...p, status:e.target.value as TourismCompany['status']}))}>
              {['Active','Inactive','Suspended'].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
        </div>
        <div className="modal-footer">
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={() => { if (editId) setTourism(p => p.map(x => x.id === editId ? tpf : x)); else setTourism(p => [tpf, ...p]); close(); }}>{editId ? 'Update' : 'Register'}</Button>
        </div>
      </div></div>
    );

    if (showForm === 'government') return (
      <div className="modal-overlay" onClick={close}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth:500 }}>
        <div className="modal-header"><span> {editId ? 'Edit' : 'New'} Government Request</span><button className="btn-close" onClick={close}>✕</button></div>
        <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:10, fontSize:12 }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Entity</label><input className="form-input" value={gvf.entity} onChange={e => setGvf(p => ({...p, entity:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Contact Person</label><input className="form-input" value={gvf.contactPerson} onChange={e => setGvf(p => ({...p, contactPerson:e.target.value}))} /></div>
            <div style={{ gridColumn:'1/-1' }}><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Email</label><input className="form-input" value={gvf.email} onChange={e => setGvf(p => ({...p, email:e.target.value}))} /></div>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Request Type</label>
            <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>{GVT_TYPES.map(t => (
              <button key={t} onClick={() => setGvf(p => ({...p, requestType:t}))}
                style={{ padding:'2px 8px', borderRadius:14, fontSize:12, border:`1px solid ${gvf.requestType===t?'#006B97':'var(--border)'}`, background:gvf.requestType===t?'rgba(13,148,136,0.1)':'transparent', color:gvf.requestType===t?'#006B97':'var(--text-sub)', cursor:'pointer' }}>{svcIcon(t)} {t}</button>
            ))}</div>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Description</label><textarea className="form-input" rows={3} value={gvf.description} onChange={e => setGvf(p => ({...p, description:e.target.value}))} /></div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Status</label>
            <select className="form-select" value={gvf.status} onChange={e => setGvf(p => ({...p, status:e.target.value as GovStatus}))}>
              {['Open','In Review','Responded','Completed'].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Assigned To</label>
            <select className="form-select" value={gvf.assignedTo} onChange={e => setGvf(p => ({...p, assignedTo:e.target.value}))}>
              <option value="">Unassigned</option>
              {DEPARTMENTS.map(d => <option key={d}>{d}</option>)}
            </select>
          </div>
          {gvf.status==='Completed' && <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Completed Date</label><input className="form-input" type="date" value={gvf.completedDate} onChange={e => setGvf(p => ({...p, completedDate:e.target.value}))} /></div>}
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Response</label><textarea className="form-input" rows={2} value={gvf.response} onChange={e => setGvf(p => ({...p, response:e.target.value}))} /></div>
        </div>
        <div className="modal-footer">
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={() => { if (editId) setGovReqs(p => p.map(x => x.id === editId ? gvf : x)); else setGovReqs(p => [gvf, ...p]); close(); }}>{editId ? 'Update' : 'Submit'}</Button>
        </div>
      </div></div>
    );

    if (showForm === 'complaints') return (
      <div className="modal-overlay" onClick={close}><div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth:500 }}>
        <div className="modal-header"><span> {editId ? 'Edit' : 'New'} Complaint</span><button className="btn-close" onClick={close}>✕</button></div>
        <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:10, fontSize:12 }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Name</label><input className="form-input" value={cf.name} onChange={e => setCf(p => ({...p, name:e.target.value}))} /></div>
            <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Mobile</label><input className="form-input" value={cf.mobile} onChange={e => setCf(p => ({...p, mobile:e.target.value}))} /></div>
            <div style={{ gridColumn:'1/-1' }}><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Email</label><input className="form-input" value={cf.email} onChange={e => setCf(p => ({...p, email:e.target.value}))} /></div>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Category</label>
            <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>{COMPLAINT_CATS.map(c => (
              <button key={c} onClick={() => setCf(p => ({...p, category: c}))}
                style={{ padding:'2px 8px', borderRadius:14, fontSize:12, border:`1px solid ${cf.category===c?'#006B97':'var(--border)'}`, background:cf.category===c?'rgba(13,148,136,0.1)':'transparent', color:cf.category===c?'#006B97':'var(--text-sub)', cursor:'pointer' }}>{svcIcon(c)} {c}</button>
            ))}</div>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Location</label><input className="form-input" value={cf.location} onChange={e => setCf(p => ({...p, location:e.target.value}))} /></div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Description</label><textarea className="form-input" rows={3} value={cf.description} onChange={e => setCf(p => ({...p, description:e.target.value}))} /></div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Status</label>
            <select className="form-select" value={cf.status} onChange={e => setCf(p => ({...p, status:e.target.value as ComplaintStatus}))}>
              {['Open','Assigned','Investigation','Resolved','Closed'].map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Assigned Dept</label>
            <select className="form-select" value={cf.assignedDept} onChange={e => setCf(p => ({...p, assignedDept:e.target.value}))}>
              <option value="">Unassigned</option>
              {DEPARTMENTS.map(d => <option key={d}>{d}</option>)}
            </select>
          </div>
          {cf.status!=='Open' && <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Investigation Notes</label><textarea className="form-input" rows={2} value={cf.investigation} onChange={e => setCf(p => ({...p, investigation:e.target.value}))} /></div>}
          <div><label style={{ fontWeight:600, display:'block', marginBottom:2 }}>Response</label><textarea className="form-input" rows={2} value={cf.response} onChange={e => setCf(p => ({...p, response:e.target.value}))} /></div>
        </div>
        <div className="modal-footer">
          <Button variant="secondary" onClick={close}>Cancel</Button>
          <Button variant="primary" onClick={() => { if (editId) setComplaints(p => p.map(x => x.id === editId ? cf : x)); else setComplaints(p => [cf, ...p]); close(); }}>{editId ? 'Update' : 'Submit'}</Button>
        </div>
      </div></div>
    );

    return null;
  }

  /* ─── Render Views ─── */
  function renderDashboard() {
    const kpiColors = ['#005172', '#C46A35', '#2E6B4F', '#A32A22', '#006B97', '#2563EB', '#7A3B15', '#A32A22'];
    const kpiIconBg = ['#DFEEF3', '#F3E3DC', '#E4F2EA', '#FEE2E2', '#E4F2EA', '#DFEEF3', '#F7EFDD', '#FEE2E2'];
    const statusLabels = ['Draft', 'Submitted', 'Docs Verified', 'Issued', 'Expired', 'Rejected'];
    const statusValues = statusLabels.map(s => permits.filter(p => p.status === s).length);
    const maxVal = Math.max(...statusValues, 1);
    const upcomingEvents = events.filter(e => e.eventDate >= today()).sort((a, b) => a.eventDate.localeCompare(b.eventDate)).slice(0, 3);
    const recentComplaints = [...complaints].sort((a, b) => b.submittedDate.localeCompare(a.submittedDate)).slice(0, 3);
    const activeGuidesList = guides.filter(g => g.status === 'Approved').slice(0, 4);
    const openGovReqs = govReqs.filter(g => g.status !== 'Completed').slice(0, 4);
    const kpis = [
      { label: 'Total Applications', value: metrics.totalPermits },
      { label: 'Pending', value: metrics.pendingPermits },
      { label: 'Approved', value: metrics.approvedPermits },
      { label: 'Expired', value: metrics.expiredPermits },
      { label: 'Active Guides', value: metrics.activeGuides },
      { label: 'Active Companies', value: metrics.activeCompanies },
      { label: 'Pending Events', value: metrics.pendingEvents },
      { label: 'Open Complaints', value: metrics.complaintsOpen },
    ];
    const kpiIcons = [
      <svg key="1" viewBox="0 0 24 24" fill="none"><rect x="5" y="3" width="14" height="18" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M9 9h6M9 13h6M9 17h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>,
      <svg key="2" viewBox="0 0 24 24" fill="none"><path d="M6 4h12v3c0 2-3 5-3 5s3 3 3 5v3H6v-3c0-2 3-5 3-5s-3-3-3-5V4z" stroke="currentColor" strokeWidth="1.8"/></svg>,
      <svg key="3" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8"/><path d="M8 12l3 3 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>,
      <svg key="4" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8"/><path d="M12 7v5l3.5 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>,
      <svg key="5" viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" strokeWidth="1.8"/><circle cx="16" cy="8" r="3" stroke="currentColor" strokeWidth="1.8"/><path d="M15 20c0-2.5 1.5-4.5 3.5-5.5" stroke="currentColor" strokeWidth="1.8"/></svg>,
      <svg key="6" viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="16" height="16" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M8 8h3v3H8zM13 8h3v3h-3zM8 13h8v7H8z" stroke="currentColor" strokeWidth="1.8"/></svg>,
      <svg key="7" viewBox="0 0 24 24" fill="none"><rect x="4" y="6" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M8 4v4M16 4v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M8 12h8M8 16h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>,
      <svg key="8" viewBox="0 0 24 24" fill="none"><path d="M18 8c0 0 3 1.5 3 4s-3 4-3 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M4 14a2 2 0 01-2-2v0a2 2 0 012-2h2l6-4v12l-6-4H4z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M15 12h3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>,
    ];
    const barColors = ['#6B7280', '#C46A35', '#2563EB', '#2E6B4F', '#A32A22', '#A32A22'];
    const notifications: { msg: string; color: string }[] = [];
    permits.filter(p => p.status === 'Payment Pending').slice(0, 2).forEach(p => notifications.push({ msg: `💳 Payment pending: ${p.company} (${p.id})`, color: '#C46A35' }));
    permits.filter(p => p.status === 'Draft').slice(0, 2).forEach(p => notifications.push({ msg: `📝 Draft: ${p.company} (${p.id})`, color: '#6B7280' }));
    complaints.filter(c => c.status === 'Open').slice(0, 2).forEach(c => notifications.push({ msg: `📢 Open ${c.category.toLowerCase()}: ${c.name}`, color: '#A32A22' }));
    guides.filter(g => g.status === 'Pending').slice(0, 2).forEach(g => notifications.push({ msg: `🧑‍🏫 Pending guide: ${g.name}`, color: '#2563EB' }));

    const servicesPending: PendingItem[] = [
      ...permits.filter(p => p.status === 'Submitted' || p.status === 'Payment Pending').slice(0, 2).map(p => ({
        id: `permit-${p.id}`,
        title: `${p.company} permit application`,
        refNo: p.id,
        owner: p.contact,
        submitted: p.submittedDate,
        status: p.status,
        onClick: () => { setPermitSub('applications'); navigateTo(serviceViewHref('permits')); },
      })),
      ...complaints.filter(c => c.status === 'Open' || c.status === 'Assigned').slice(0, 2).map(c => ({
        id: `complaint-${c.id}`,
        title: `${c.category} — ${c.name}`,
        refNo: c.id,
        owner: c.assignedDept || undefined,
        submitted: c.submittedDate,
        status: c.status,
        onClick: () => navigateTo(serviceViewHref('complaints')),
      })),
      ...govReqs.filter(g => g.status !== 'Completed').slice(0, 1).map(g => ({
        id: `gov-${g.id}`,
        title: `${g.requestType} — ${g.entity}`,
        refNo: g.id,
        owner: g.assignedTo || undefined,
        submitted: g.submittedDate,
        status: g.status,
        onClick: () => navigateTo(serviceViewHref('government')),
      })),
    ].slice(0, 5);

    const servicesActions: DashboardAction[] = [
      { label: 'New Permit', icon: <Plus size={16} />, primary: true, tone: 'teal', onClick: () => { setEditId(null); setShowForm('permits'); } },
      { label: 'New Event Permit', icon: <CalendarDays size={16} />, tone: 'orange', onClick: () => { setEditId(null); setShowForm('events'); } },
      { label: 'Register Guide', icon: <ClipboardList size={16} />, tone: 'green', onClick: () => { setEditId(null); setShowForm('guides'); } },
      { label: 'Log Complaint', icon: <FileText size={16} />, tone: 'red', onClick: () => { setEditId(null); setShowForm('complaints'); } },
      { label: 'Permit Register', icon: <FileText size={16} />, tone: 'teal', onClick: () => navigateTo(serviceViewHref('permits')) },
      { label: 'Gov Requests', icon: <ChartNoAxesColumn size={16} />, tone: 'ghost', onClick: () => navigateTo(serviceViewHref('government')) },
    ];

    if (USE_PROTO_DASHBOARD) return <ProtoDashboard module="services" />;

    return (
      <DashboardSurface><>
        <EnterpriseDashboard
          department="Services"
          sources={{permits,events,complaints,guides,governmentRequests:govReqs,companies:tourism}}
          scope="Current module records"
          description="Manage adventure permits, event approvals, guide registrations, tourism companies, government requests and public complaints, with items awaiting a decision listed below."
          pending={servicesPending}
          quickActions={servicesActions}
        />
        {(upcomingEvents.length > 0 || recentComplaints.length > 0 || openGovReqs.length > 0) && (
          <MoreAnalysis>
            <div style={{ display: 'grid', gap: 12 }}>
              {recentComplaints.length > 0 && <DataTable title="Recent Complaints" rows={recentComplaints}
                columns={[{ key: 'name', label: 'Complainant' }, { key: 'category', label: 'Category' },
                  { key: 'submittedDate', label: 'Submitted' }, { key: 'status', label: 'Status', render: value => statusBadge(String(value)) }]}
                pageSize={0} toolbar={false} defaultDense exportSection="Services Portal" />}
              {openGovReqs.length > 0 && <DataTable title="Open Government Requests" rows={openGovReqs}
                columns={[{ key: 'entity', label: 'Entity' }, { key: 'requestType', label: 'Request Type' },
                  { key: 'submittedDate', label: 'Submitted' }, { key: 'status', label: 'Status', render: value => statusBadge(String(value)) }]}
                pageSize={0} toolbar={false} defaultDense exportSection="Services Portal" />}
              {upcomingEvents.length > 0 && <DataTable title="Upcoming Events" rows={upcomingEvents}
                columns={[{ key: 'eventName', label: 'Event' }, { key: 'location', label: 'Location' },
                  { key: 'eventDate', label: 'Event Date' }, { key: 'status', label: 'Status', render: value => statusBadge(String(value)) }]}
                pageSize={0} toolbar={false} defaultDense exportSection="Services Portal" />}
            </div>
          </MoreAnalysis>
        )}
      </></DashboardSurface>
    );
  }

  function renderRegister<T extends { id: string; status: string }>(
    items: T[],
    type: ServiceView,
    columns: DataTableColumn<T>[],
    actions: (item: T) => React.ReactNode,
    emptyMessage: string,
    options?: { title?: string; showNew?: boolean },
  ) {
    const title = options?.title ?? SERVICE_VIEWS.find(tab => tab.id === type)?.label;
    return (
      <DataTable
        key={type + (type === 'permits' ? permitSub : '')}
        title={title}
        rows={items}
        columns={[
          ...columns,
          { key: 'status', label: 'Status', render: value => statusBadge(String(value)) },
          { key: 'actions', label: 'Actions', sortable: false, render: (_, row) => actions(row) },
        ]}
        defaultDense
        exportSection="Services Portal"
        emptyMessage={emptyMessage}
        toolbarExtra={options?.showNew !== false && (
          <Button variant="primary" size="sm" onClick={() => { setEditId(null); setShowForm(type); }}>+ New</Button>
        )}
      />
    );
  }

  function permitRegister(rows: PermitApplication[], title: string, emptyMessage: string) {
    return renderRegister(rows, 'permits', [
      { key: 'id', label: 'Permit ID', render: (_, row) => (
        <Button size="sm" variant="ghost" onClick={() => setPermitDetail(row.id)}>{row.id}</Button>
      ) },
      { key: 'company', label: 'Company' },
      { key: 'type', label: 'Type', value: row => row.type === 'new' ? 'New' : 'Renewal' },
      { key: 'category', label: 'Category' },
      { key: 'expiryDate', label: 'Expiry' },
      { key: 'revenue', label: 'Revenue (AED)', numeric: true, align: 'right', value: row => row.revenue || 0 },
      { key: 'invoice', label: 'Invoice' },
    ], row => renderActions(row.id, 'permits', row.status === 'Submitted' && (
      <Button size="sm" onClick={() => setPermits(items => items.map(item => item.id === row.id ? { ...item, status: 'Docs Verified' } : item))}>Verify Documents</Button>
    )), emptyMessage, { title, showNew: false });
  }

  const pendingPermits = permits.filter(p => p.status === 'Submitted' || p.status === 'Draft' || p.status === 'Docs Verified').length;
  const activeGuides = guides.filter(g => g.status === 'Approved').length;
  const openComp = complaints.filter(c => c.status !== 'Closed').length;
  const pendingEvents = events.filter(e => e.status === 'Submitted' || e.status === 'Under Review').length;

  return (
    <div className="module-content">
      <ModuleHeader moduleId="services" title={view === 'dashboard' ? undefined : (SERVICE_VIEWS.find(v => v.id === view)?.label)} />

        <div style={{ flex: 1, minWidth: 0 }}>
        
        {/* ─── DASHBOARD ─── */}
        {view === 'dashboard' && renderDashboard()}

        {/* ─── PERMIT ─── */}
        {view === 'permits' && <>
          {/* Permit sub-tabs */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            {[
              { id: 'management', label: 'Permit Management', icon: '' },
              { id: 'applications', label: 'Applications', icon: '' },
              { id: 'oneYear', label: 'One Year', icon: '' },
              { id: 'oneDay', label: 'One Day', icon: '' },
            ].map(t => (
              <button key={t.id} onClick={() => setPermitSub(t.id as typeof permitSub)}
                style={{ padding: '6px 16px', borderRadius: 20, fontSize: 12, border: 'none', cursor: 'pointer',
                  background: permitSub === t.id ? 'var(--burnt)' : 'var(--card)',
                  color: permitSub === t.id ? '#fff' : 'var(--text)', fontWeight: 600,
                  boxShadow: permitSub === t.id ? '0 2px 8px rgba(0,0,0,0.15)' : 'none' }}>
                {t.icon} {t.label}
              </button>
            ))}
            <div style={{ flex: 1 }} />
            <button onClick={() => { setEditId(null); setShowForm('permits'); }}
              style={{ padding: '6px 18px', borderRadius: 20, fontSize: 12, border: '1px solid var(--card-border)', cursor: 'pointer',
                background: 'var(--bg)', color: 'var(--text-main)', fontWeight: 600 }}>
              ➕ Add Permit
            </button>
          </div>

          {permitSub === 'management' && (() => {
            const oneYear = permits.filter(p => p.category === 'One Year');
            const oneDay = permits.filter(p => p.category === 'One Day');
            const issued = permits.filter(p => p.status === 'Issued');
            const expired = permits.filter(p => p.status === 'Expired');
            const expiryLimit = new Date();
            expiryLimit.setDate(expiryLimit.getDate() + 30);
            const expiring = permits.filter(row => row.expiryDate >= today() && row.expiryDate <= expiryLimit.toISOString().slice(0, 10));
            const pending = permits.filter(p => p.status === 'Submitted' || p.status === 'Docs Verified' || p.status === 'Manager Approved' || p.status === 'Payment Pending');
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Stats grid */}
                <DashboardMetricGrid className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))' }}>
                  {[
                    { label: 'Total Permits', value: permits.length, color: '#006B97', icon: <svg viewBox="0 0 24 24" fill="none"><rect x="5" y="3" width="14" height="18" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M9 9h6M9 13h6M9 17h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg> },
                    { label: 'Issued', value: issued.length, color: '#2E6B4F', icon: <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8"/><path d="M8 12l3 3 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg> },
                    { label: 'Pending Review', value: pending.length, color: '#C46A35', icon: <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8"/><path d="M12 7v5l3.5 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg> },
                    { label: 'Expired', value: expired.length, color: '#A32A22', icon: <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8"/><path d="M12 7v5l3.5 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M16 6l2 2M18 6l-2 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg> },
                    { label: 'One Year Permits', value: oneYear.length, color: '#2563EB', icon: <svg viewBox="0 0 24 24" fill="none"><rect x="4" y="6" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M8 4v4M16 4v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M8 12h8M8 16h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg> },
                    { label: 'One Day Permits', value: oneDay.length, color: '#7A3B15', icon: <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8"/><path d="M12 7v5l2 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg> },
                  ].map((m, idx) => (
                    <DashboardMetric key={m.label} className="kpi-card" style={{ borderTop: `3px solid ${m.color}` }}>
                      <div className="kpi-top"><div data-metric-icon className="kpi-icon" style={{ background: `${m.color}18`, color: m.color }}>{m.icon}</div></div>
                      <div data-metric-label className="kpi-label">{m.label}</div>
                      <div data-metric-value className="kpi-value" style={{ color: m.color }}>{m.value}</div>
                    </DashboardMetric>
                  ))}
                </DashboardMetricGrid>

                {permitRegister(permits, 'Permit Register', 'No permit applications')}
                {expiring.length > 0 && <DataTable title="Permits Expiring in 30 Days" rows={expiring}
                  columns={[{ key: 'company', label: 'Company' }, { key: 'category', label: 'Category' },
                    { key: 'expiryDate', label: 'Expiry' }, { key: 'status', label: 'Status', render: value => statusBadge(String(value)) }]}
                  initialSort={{ key: 'expiryDate', dir: 'asc' }} pageSize={0} toolbar={false} defaultDense exportSection="Services Portal" />}
              </div>
            );
          })()}

          {permitSub === 'applications' && permitRegister(permits, 'Applications', 'No permit applications')}
          {permitSub === 'oneYear' && permitRegister(permits.filter(row => row.category === 'One Year'), 'One Year Permits', 'No one-year permits')}
          {permitSub === 'oneDay' && permitRegister(permits.filter(row => row.category === 'One Day'), 'One Day Permits', 'No one-day permits')}

          {/* Permit Detail Modal */}
          {permitDetail && (() => {
            const p = permits.find(x => x.id === permitDetail);
            if (!p) return null;
            const close = () => setPermitDetail(null);
            return (
              <div className="modal-overlay" onClick={close} style={{ backdropFilter: 'blur(4px)', background: 'rgba(42,37,16,0.5)' }}>
                <div className="modal" onClick={e => e.stopPropagation()} style={{
                  maxWidth: 720, background: '#DAD7CB', borderRadius: 14,
                  border: '1px solid #C4C0B2', boxShadow: '0 24px 64px rgba(0,0,0,.4)',
                  display: 'flex', flexDirection: 'column', overflow: 'hidden',
                }}>
                  {/* Header */}
                  <div style={{
                    padding: '16px 20px', borderBottom: '1px solid #C4C0B2',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    background: 'var(--fac-primary)', color: '#fff',
                  }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>📄 {p.id} — {p.company}</span>
                    <button onClick={close} style={{
                      background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: 10,
                      padding: '4px 10px', cursor: 'pointer', fontSize: 16, color: '#fff', fontWeight: 600,
                    }}>✕</button>
                  </div>
                  {/* Body — no scroll */}
                  <div style={{
                    padding: '14px 16px', fontSize: 12, color: '#2A2510',
                    display: 'flex', flexDirection: 'column', gap: 10,
                  }}>
                    {/* Info grid — glass card, condensed */}
                    <div style={{
                      background: 'rgba(255,255,255,0.6)', backdropFilter: 'blur(8px)',
                      borderRadius: 10, padding: '10px 14px', border: '1px solid rgba(255,255,255,0.8)',
                    }}>
                      <div style={{ fontWeight: 700, fontSize: 12, color: 'var(--fac-primary)', marginBottom: 6 }}> Permit Information</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px 14px' }}>
                        {[
                          ['Permit ID', p.id],
                          ['Company', p.company],
                          ['Trade License', p.tradeLicense || '—'],
                          ['Contact', p.contact || '—'],
                          ['Email', p.email || '—'],
                          ['Mobile', p.mobile || '—'],
                          ['Type', p.type === 'new' ? 'New' : 'Renewal' + (p.permitNo ? ` · ${p.permitNo}` : '')],
                          ['Category', p.category === 'One Year' ? ' 1 Year' : ' 1 Day'],
                          ['Activities', p.activities || '—'],
                        ].map(([label, val], i) => (
                          <div key={i} style={{ padding: '3px 0', borderBottom: '1px solid rgba(0,81,114,0.06)' }}>
                            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-accent)', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
                            <div style={{ fontWeight: 600, color: '#2A2510', fontSize: 12 }}>{val}</div>
                          </div>
                        ))}
                        <div style={{ gridColumn: '1/-1', display: 'flex', gap: 8, padding: '4px 0', flexWrap: 'wrap' }}>
                          {[
                            ['Submitted', p.submittedDate || '—'],
                            ['Issued', p.issuedDate || '—'],
                            ['Expiry', p.expiryDate || '—'],
                            ['Payment', p.paymentDate || '—'],
                          ].map(([label, val]) => (
                            <div key={label} style={{ fontSize: 12, background: 'rgba(0,81,114,0.06)', borderRadius: 6, padding: '2px 8px' }}>
                              <span style={{ fontWeight: 600, color: 'var(--fac-accent)' }}>{label}:</span> {val}
                            </div>
                          ))}
                          <div style={{ fontSize: 12, background: 'rgba(0,81,114,0.06)', borderRadius: 6, padding: '2px 8px' }}>
                            <span style={{ fontWeight: 600, color: 'var(--fac-accent)' }}>Status:</span> {statusBadge(p.status)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Invoice + Certificate side by side */}
                    <div style={{ display: 'flex', gap: 10 }}>
                      {/* Invoice */}
                      <div style={{
                        flex: 1, background: 'rgba(255,255,255,0.6)', backdropFilter: 'blur(8px)',
                        borderRadius: 10, padding: 10, border: '1px solid rgba(255,255,255,0.8)',
                        borderLeft: '3px solid #006B97',
                      }}>
                        <div style={{ fontWeight: 700, fontSize: 12, color: '#006B97', marginBottom: 4 }}>🧾 Invoice</div>
                        {p.status === 'Issued' ? (
                          <div style={{ fontSize: 12 }}>
                            <div><strong>No:</strong> {p.invoice || `INV-${p.id}`} <strong>|</strong> <strong>Amount:</strong> {(p.revenue || 0).toLocaleString()} AED</div>
                            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                              <button style={{ padding: '3px 10px', borderRadius: 6, border: 'none', background: 'var(--fac-primary)', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}
                                onClick={() => setPrintDoc({ type: 'inv', permit: p })}>👁️ View</button>
                              <button style={{ padding: '3px 10px', borderRadius: 6, border: '1px solid var(--fac-primary)', background: 'transparent', color: 'var(--fac-primary)', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}
                                onClick={() => { setPrintDoc({ type: 'inv', permit: p }); setTimeout(() => window.print(), 100); }}>⬇ PDF</button>
                            </div>
                          </div>
                        ) : (
                          <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Issued on approval</div>
                        )}
                      </div>
                      {/* Certificate */}
                      <div style={{
                        flex: 1, background: 'rgba(255,255,255,0.6)', backdropFilter: 'blur(8px)',
                        borderRadius: 10, padding: 10, border: '1px solid rgba(255,255,255,0.8)',
                        borderLeft: '3px solid var(--fac-accent)',
                      }}>
                        <div style={{ fontWeight: 700, fontSize: 12, color: 'var(--fac-accent)', marginBottom: 4 }}>🪪 Certificate</div>
                        {p.status === 'Issued' ? (
                          <div style={{ fontSize: 12 }}>
                            <div><strong>No:</strong> CERT-{p.id} <strong>|</strong> <strong>Exp:</strong> {p.expiryDate}</div>
                            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                              <button style={{ padding: '3px 10px', borderRadius: 6, border: 'none', background: 'var(--fac-primary)', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}
                                onClick={() => setPrintDoc({ type: 'cert', permit: p })}>📄 View</button>
                              <button style={{ padding: '3px 10px', borderRadius: 6, border: '1px solid var(--fac-primary)', background: 'transparent', color: 'var(--fac-primary)', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}
                                onClick={() => { setPrintDoc({ type: 'cert', permit: p }); setTimeout(() => window.print(), 100); }}>⬇ PDF</button>
                            </div>
                          </div>
                        ) : (
                          <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Issued on approval</div>
                        )}
                      </div>
                    </div>

                    {/* Notes + Attachments inline */}
                    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                      {p.notes && (
                        <div style={{
                          flex: 1, background: 'rgba(255,255,255,0.5)', borderRadius: 10,
                          padding: '6px 10px', borderLeft: '3px solid #13262D', fontSize: 12,
                        }}>
                          <span style={{ fontWeight: 600, color: 'var(--fac-text)' }}>📌 Notes: </span>{p.notes}
                        </div>
                      )}
                      {p.attachments.length > 0 && (
                        <div>
                          <div style={{ fontWeight: 600, color: '#2A2510', fontSize: 12, marginBottom: 3 }}>📎 Docs</div>
                          <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                            {p.attachments.map(a => (
                              <span key={a} style={{ fontSize: 12, padding: '2px 8px', background: 'rgba(255,255,255,0.6)', borderRadius: 6, border: '1px solid rgba(0,81,114,0.12)' }}>{a}</span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                  {/* Footer */}
                  <div style={{
                    padding: '12px 20px', borderTop: '1px solid #C4C0B2',
                    display: 'flex', gap: 8, justifyContent: 'flex-end',
                  }}>
                    <button onClick={close} style={{
                      padding: '8px 18px', borderRadius: 10, border: '1px solid var(--fac-primary)',
                      background: 'transparent', color: 'var(--fac-primary)', cursor: 'pointer',
                      fontSize: 12, fontWeight: 600, fontFamily: 'inherit',
                    }}>Close</button>
                    <button style={{
                      padding: '8px 18px', borderRadius: 10, border: 'none',
                      background: 'var(--fac-primary)', color: '#fff', cursor: 'pointer',
                      fontSize: 12, fontWeight: 600, fontFamily: 'inherit',
                    }} onClick={() => { setEditId(p.id); setShowForm('permits'); setPermitDetail(null); }}>✎ Edit Permit</button>
                  </div>
                </div>
              </div>
            );
          })()}
        </>}

        {view === 'events' && renderRegister(events, 'events', [
          { key: 'id', label: 'Reference' },
          { key: 'eventName', label: 'Event' },
          { key: 'organizer', label: 'Organizer' },
          { key: 'location', label: 'Location' },
          { key: 'eventDate', label: 'Event Date' },
          { key: 'participants', label: 'Participants', numeric: true, align: 'right' },
          { key: 'submittedDate', label: 'Submitted' },
          { key: 'emergencyContact', label: 'Emergency Contact', hidden: true },
          { key: 'notes', label: 'Notes', hidden: true },
          { key: 'attachments', label: 'Attachments', hidden: true, value: row => row.attachments?.join(', ') },
        ], row => renderActions(row.id, 'events', row.status === 'Under Review' && <>
          <Button size="sm" onClick={() => setEvents(items => items.map(item => item.id === row.id ? { ...item, status: 'Approved' } : item))}>Approve</Button>
          <Button size="sm" onClick={() => setEvents(items => items.map(item => item.id === row.id ? { ...item, status: 'Rejected' } : item))}>Reject</Button>
        </>), 'No event permits')}

        {view === 'guides' && renderRegister(guides, 'guides', [
          { key: 'id', label: 'Reference' },
          { key: 'name', label: 'Guide' },
          { key: 'nationality', label: 'Nationality' },
          { key: 'specialization', label: 'Specialization' },
          { key: 'experience', label: 'Experience (years)', numeric: true, align: 'right' },
          { key: 'registeredDate', label: 'Registered' },
          { key: 'expiryDate', label: 'Expiry' },
          { key: 'mobile', label: 'Mobile', hidden: true },
          { key: 'notes', label: 'Notes', hidden: true },
          { key: 'attachments', label: 'Attachments', hidden: true, value: row => row.attachments?.join(', ') },
        ], row => renderActions(row.id, 'guides', row.status === 'Pending' && <>
          <Button size="sm" onClick={() => setGuides(items => items.map(item => item.id === row.id ? { ...item, status: 'Approved' } : item))}>Approve</Button>
          <Button size="sm" onClick={() => setGuides(items => items.map(item => item.id === row.id ? { ...item, status: 'Rejected' } : item))}>Reject</Button>
        </>), 'No guides registered')}

        {view === 'tourism' && renderRegister(tourism, 'tourism', [
          { key: 'id', label: 'Reference' },
          { key: 'name', label: 'Company' },
          { key: 'licenseNo', label: 'Licence No.' },
          { key: 'contact', label: 'Contact' },
          { key: 'email', label: 'Email' },
          { key: 'registeredDate', label: 'Registered' },
          { key: 'permits', label: 'Permits', numeric: true, align: 'right' },
          { key: 'guides', label: 'Guides', numeric: true, align: 'right' },
        ], row => renderActions(row.id, 'tourism'), 'No tourism companies')}

        {view === 'government' && renderRegister(govReqs, 'government', [
          { key: 'id', label: 'Reference' },
          { key: 'entity', label: 'Entity' },
          { key: 'requestType', label: 'Request Type' },
          { key: 'assignedTo', label: 'Assigned To' },
          { key: 'submittedDate', label: 'Submitted' },
          { key: 'completedDate', label: 'Completed' },
          { key: 'contactPerson', label: 'Contact', hidden: true },
          { key: 'email', label: 'Email', hidden: true },
          { key: 'description', label: 'Description', hidden: true },
          { key: 'response', label: 'Response', hidden: true },
        ], row => renderActions(row.id, 'government', row.status !== 'Completed' && <>
          <Button size="sm" onClick={() => setGovReqs(items => items.map(item => item.id === row.id ? { ...item, status: 'In Review' } : item))}>Start Review</Button>
          <Button size="sm" onClick={() => {
            const response = prompt('Response to entity:');
            if (response) setGovReqs(items => items.map(item => item.id === row.id ? { ...item, status: 'Completed', completedDate: today(), response } : item));
          }}>Complete</Button>
        </>), 'No government requests')}

        {view === 'complaints' && renderRegister(complaints, 'complaints', [
          { key: 'id', label: 'Reference' },
          { key: 'name', label: 'Complainant' },
          { key: 'category', label: 'Category' },
          { key: 'location', label: 'Location' },
          { key: 'assignedDept', label: 'Assigned Department' },
          { key: 'submittedDate', label: 'Submitted' },
          { key: 'closedDate', label: 'Closed' },
          { key: 'mobile', label: 'Mobile', hidden: true },
          { key: 'email', label: 'Email', hidden: true },
          { key: 'description', label: 'Description', hidden: true },
          { key: 'investigation', label: 'Investigation', hidden: true },
          { key: 'response', label: 'Response', hidden: true },
          { key: 'attachment', label: 'Attachment', hidden: true },
        ], row => renderActions(row.id, 'complaints', row.status === 'Open' && (
          <Button size="sm" onClick={() => setComplaints(items => items.map(item => item.id === row.id ? { ...item, status: 'Assigned' } : item))}>Assign</Button>
        )), 'No complaints')}

        {/* ─── CALENDAR ─── */}
        {view === 'calendar' && (
          <CalendarView
            moduleName="Services"
            agendaTable
            lsKey="svc_calendar"
            eventTypes={[
              { type: 'Permit', color: '#005172', icon: '' },
              { type: 'Inspection', color: '#A85622', icon: '' },
              { type: 'Renewal', color: '#C53030', icon: '' },
              { type: 'Follow-up', color: '#2E6B4F', icon: '' },
            ]}
          />
        )}
        {view === 'my-budget' && <EnterpriseBudgetModule noHeader department="Services" listTable />}
      </div>

      {/* ─── Print Overlay ─── */}
      {printDoc && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 10000, background: '#fff',
          overflow: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center',
        }} className="print-overlay">
          <div style={{ position: 'sticky', top: 0, width: '100%', background: 'var(--fac-primary)', padding: '8px 16px', display: 'flex', gap: 8, zIndex: 10, alignItems: 'center' }}>
            <span style={{ color: '#fff', fontWeight: 700, flex: 1, fontSize: 13 }}>
              {printDoc.type === 'cert' ? '📄 Certificate Preview' : '🧾 Invoice Preview'}
            </span>
            <button onClick={() => window.print()} style={{ padding: '5px 14px', borderRadius: 6, border: 'none', background: 'var(--fac-accent)', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>🖨️ Print / PDF</button>
            <button onClick={() => setPrintDoc(null)} style={{ padding: '5px 14px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.4)', background: 'transparent', color: '#fff', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>✕ Close</button>
          </div>
          <div style={{ padding: '20px 0', flex: 1 }}>
            {printDoc.type === 'cert' ? (
              <CertificateDocument p={printDoc.permit} />
            ) : (
              <InvoiceDocument p={printDoc.permit} />
            )}
          </div>
        </div>
      )}

      {renderForm()}
    </div>
  );
}
