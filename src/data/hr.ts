import type {
  AttendanceRecord, LeaveRequest, HRServiceRequest, JobPosting, Candidate,
  MonthlyPayroll, PerformanceReview, HRActivity, HRCalendarEvent, EmpLeaveBalance,
} from '@/types';

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);

export const DEPARTMENTS = ['Management', 'Finance', 'HR', 'Marketing', 'Permits', 'Rangers', 'Projects', 'Strategy', 'IT', 'Support'];

export const INITIAL_ATTENDANCE: AttendanceRecord[] = [
  { id: 'ATT-001', empId: 'E001', date: '2026-06-17', checkIn: '07:50', checkOut: '16:10', totalHours: 8.3, late: false, early: false, overtime: 0.3, status: 'Present' },
  { id: 'ATT-002', empId: 'E002', date: '2026-06-17', checkIn: '08:15', checkOut: '16:00', totalHours: 7.8, late: true, early: false, overtime: 0, status: 'Late' },
  { id: 'ATT-003', empId: 'E005', date: '2026-06-17', checkIn: '07:55', checkOut: '16:05', totalHours: 8.2, late: false, early: false, overtime: 0.2, status: 'Present' },
  { id: 'ATT-004', empId: 'E009', date: '2026-06-17', checkIn: '08:00', checkOut: '16:00', totalHours: 8, late: false, early: false, overtime: 0, status: 'Present' },
  { id: 'ATT-005', empId: 'E012', date: '2026-06-17', checkIn: '07:45', checkOut: '16:30', totalHours: 8.75, late: false, early: false, overtime: 0.75, status: 'Present' },
  { id: 'ATT-006', empId: 'E003', date: '2026-06-16', checkIn: '08:10', checkOut: '15:50', totalHours: 7.7, late: true, early: true, overtime: 0, status: 'Half Day' },
  { id: 'ATT-007', empId: 'E001', date: '2026-06-16', checkIn: '07:55', checkOut: '16:15', totalHours: 8.3, late: false, early: false, overtime: 0.3, status: 'Present' },
  { id: 'ATT-008', empId: 'E016', date: '2026-06-17', checkIn: '08:30', checkOut: '16:00', totalHours: 7.5, late: true, early: false, overtime: 0, status: 'Late' },
];

export const INITIAL_LEAVE_BALANCES: Record<string, EmpLeaveBalance> = {
  E001: { annual: { total: 30, used: 12, pending: 3 }, sick: { total: 15, used: 2, pending: 0 }, emergency: { total: 5, used: 1, pending: 0 }, unpaid: { total: 10, used: 0, pending: 0 } },
  E002: { annual: { total: 30, used: 8, pending: 5 }, sick: { total: 15, used: 1, pending: 0 }, emergency: { total: 5, used: 0, pending: 0 }, unpaid: { total: 10, used: 0, pending: 0 } },
  E005: { annual: { total: 30, used: 15, pending: 2 }, sick: { total: 15, used: 3, pending: 1 }, emergency: { total: 5, used: 0, pending: 0 }, unpaid: { total: 10, used: 0, pending: 0 } },
  E009: { annual: { total: 30, used: 10, pending: 4 }, sick: { total: 15, used: 0, pending: 0 }, emergency: { total: 5, used: 0, pending: 0 }, unpaid: { total: 10, used: 0, pending: 0 } },
  E012: { annual: { total: 30, used: 18, pending: 0 }, sick: { total: 15, used: 4, pending: 0 }, emergency: { total: 5, used: 0, pending: 0 }, unpaid: { total: 10, used: 0, pending: 0 } },
};

export const INITIAL_LEAVE_REQUESTS: LeaveRequest[] = [
  { id: 'LV-001', empId: 'E001', empName: 'Omar Zain Al-Din', dept: 'Management', type: 'Annual Leave', from: '2026-07-01', to: '2026-07-05', days: 5, reason: 'Family vacation', status: 'Pending', managerApproval: null, hrReview: null, submittedBy: 'Omar Zain Al-Din', submittedDate: '2026-06-15' },
  { id: 'LV-002', empId: 'E005', empName: 'Ghayah Mohammed Ahmed Al Bulghouni', dept: 'Marketing', type: 'Annual Leave', from: '2026-06-25', to: '2026-06-26', days: 2, reason: 'Personal', status: 'Manager Approved', managerApproval: { by: 'Mozoun Mohammed Al-Kaabi', date: '2026-06-16' }, hrReview: null, submittedBy: 'Ghayah Mohammed Ahmed Al Bulghouni', submittedDate: '2026-06-14' },
  { id: 'LV-003', empId: 'E009', empName: 'Halima Al-Kindi', dept: 'Finance', type: 'Sick Leave', from: '2026-06-20', to: '2026-06-21', days: 2, reason: 'Medical appointment', status: 'Approved', managerApproval: { by: 'Omar Zain Al-Din', date: '2026-06-16' }, hrReview: { by: 'Shorouq Al Zeyoudi', date: '2026-06-17' }, submittedBy: 'Halima Al-Kindi', submittedDate: '2026-06-13' },
  { id: 'LV-004', empId: 'E012', empName: 'Mohammed Arshed Udayaburath Majid', dept: 'IT', type: 'Emergency Leave', from: '2026-06-18', to: '2026-06-18', days: 1, reason: 'Family emergency', status: 'Pending', managerApproval: null, hrReview: null, submittedBy: 'Mohammed Arshed Udayaburath Majid', submittedDate: '2026-06-17' },
  { id: 'LV-005', empId: 'E002', empName: 'Mozoun Mohammed Al-Kaabi', dept: 'Management', type: 'Annual Leave', from: '2026-07-10', to: '2026-07-14', days: 5, reason: 'Travel', status: 'HR Reviewed', managerApproval: { by: 'Omar Zain Al-Din', date: '2026-06-12' }, hrReview: { by: 'Shorouq Al Zeyoudi', date: '2026-06-14' }, submittedBy: 'Mozoun Mohammed Al-Kaabi', submittedDate: '2026-06-10' },
];

export const INITIAL_SERVICE_REQUESTS: HRServiceRequest[] = [
  { id: 'SR-001', empId: 'E012', empName: 'Mohammed Arshed Udayaburath Majid', dept: 'IT', type: 'Salary Certificate', details: 'Required for bank loan application', status: 'Completed', requiresManager: false, managerApproval: null, hrApproval: { by: 'Shorouq Al Zeyoudi', date: '2026-06-10' }, submittedBy: 'Mohammed Arshed Udayaburath Majid', submittedDate: '2026-06-08', completedDate: '2026-06-10' },
  { id: 'SR-002', empId: 'E005', empName: 'Ghayah Mohammed Ahmed Al Bulghouni', dept: 'Marketing', type: 'Experience Letter', details: 'Requesting experience letter for new opportunity', status: 'Pending', requiresManager: false, managerApproval: null, hrApproval: null, submittedBy: 'Ghayah Mohammed Ahmed Al Bulghouni', submittedDate: '2026-06-16', completedDate: '' },
  { id: 'SR-003', empId: 'E016', empName: 'Mohammed Abu Bakr Mohammed', dept: 'Permits', type: 'Attendance Correction', details: 'Check-in on 2026-06-15 was 07:55 but recorded as 08:20', status: 'Manager Approved', requiresManager: true, managerApproval: { by: 'Omar Zain Al-Din', date: '2026-06-16' }, hrApproval: null, submittedBy: 'Mohammed Abu Bakr Mohammed', submittedDate: '2026-06-15', completedDate: '' },
  { id: 'SR-004', empId: 'E003', empName: 'Shorouq Al Zeyoudi', dept: 'Strategy', type: 'Data Update', details: 'Please update phone number to +971 50 111 1135', status: 'Completed', requiresManager: false, managerApproval: null, hrApproval: { by: 'Shorouq Al Zeyoudi', date: '2026-06-12' }, submittedBy: 'Shorouq Al Zeyoudi', submittedDate: '2026-06-11', completedDate: '2026-06-12' },
  { id: 'SR-005', empId: 'E013', empName: 'Abdulbaset Mohammed Keilani', dept: 'Support', type: 'Resignation', details: 'Submitting resignation effective 2026-07-15', status: 'Pending', requiresManager: true, managerApproval: null, hrApproval: null, submittedBy: 'Abdulbaset Mohammed Keilani', submittedDate: '2026-06-17', completedDate: '' },
];

export const INITIAL_JOBS: JobPosting[] = [
  { id: 'JOB-001', title: 'Senior Marketing Executive', department: 'Marketing', requiredSkills: ['Digital Marketing', 'Content Creation', 'Analytics'], experience: '3-5 years', type: 'Full-time', openings: 1, salaryRange: 'AED 12,000 - 18,000', status: 'Open', postedBy: 'Shorouq Al Zeyoudi', postedDate: '2026-06-01', description: 'Looking for an experienced marketing professional to lead our digital campaigns.' },
  { id: 'JOB-002', title: 'IT Support Specialist', department: 'IT', requiredSkills: ['Network Administration', 'Help Desk', 'Windows Server'], experience: '2-4 years', type: 'Full-time', openings: 1, salaryRange: 'AED 8,000 - 12,000', status: 'Open', postedBy: 'Shorouq Al Zeyoudi', postedDate: '2026-06-05', description: 'Provide technical support to staff and maintain IT infrastructure.' },
  { id: 'JOB-003', title: 'Administrative Assistant', department: 'Management', requiredSkills: ['MS Office', 'Organization', 'Communication'], experience: '1-2 years', type: 'Full-time', openings: 2, salaryRange: 'AED 5,000 - 7,000', status: 'Closed', postedBy: 'Shorouq Al Zeyoudi', postedDate: '2026-05-15', description: 'Support daily administrative operations.' },
];

export const INITIAL_CANDIDATES: Candidate[] = [
  { id: 'CAN-001', jobId: 'JOB-001', name: 'Sara Ahmed', email: 'sara.ahmed@email.com', phone: '+971 50 222 1111', cvName: 'sara_cv.pdf', cvData: '', interviewDate: '2026-06-20', interviewStatus: 'Shortlisted', feedback: 'Strong portfolio', rating: 4, appliedDate: '2026-06-08' },
  { id: 'CAN-002', jobId: 'JOB-001', name: 'Noor Hassan', email: 'noor.h@email.com', phone: '+971 50 222 1112', cvName: 'noor_cv.pdf', cvData: '', interviewDate: '2026-06-22', interviewStatus: 'New', feedback: '', rating: 0, appliedDate: '2026-06-10' },
  { id: 'CAN-003', jobId: 'JOB-002', name: 'Khalid Ali', email: 'khalid.a@email.com', phone: '+971 50 222 1113', cvName: 'khalid_cv.pdf', cvData: '', interviewDate: '2026-06-18', interviewStatus: 'Interviewed', feedback: 'Good technical skills', rating: 3, appliedDate: '2026-06-07' },
  { id: 'CAN-004', jobId: 'JOB-002', name: 'Fatima Al Zaabi', email: 'fatima.z@email.com', phone: '+971 50 222 1114', cvName: 'fatima_cv.pdf', cvData: '', interviewDate: '2026-06-25', interviewStatus: 'Offer Made', feedback: 'Excellent candidate', rating: 5, appliedDate: '2026-06-06' },
];

export const INITIAL_PAYROLL: MonthlyPayroll[] = [
  { id: 'PAY-001', empId: 'E001', empName: 'Omar Zain Al-Din', dept: 'Management', month: 6, year: 2026, basic: 25000, allowances: 8500, overtime: 500, bonus: 2000, deductions: 1200, netPay: 34800, status: 'Paid', paymentDate: '2026-06-01', slipData: '' },
  { id: 'PAY-002', empId: 'E002', empName: 'Mozoun Mohammed Al-Kaabi', dept: 'Management', month: 6, year: 2026, basic: 18000, allowances: 5500, overtime: 200, bonus: 1000, deductions: 900, netPay: 23600, status: 'Paid', paymentDate: '2026-06-01', slipData: '' },
  { id: 'PAY-003', empId: 'E005', empName: 'Ghayah Mohammed Ahmed Al Bulghouni', dept: 'Marketing', month: 6, year: 2026, basic: 15000, allowances: 4500, overtime: 300, bonus: 1500, deductions: 750, netPay: 20550, status: 'Paid', paymentDate: '2026-06-01', slipData: '' },
  { id: 'PAY-004', empId: 'E009', empName: 'Halima Al-Kindi', dept: 'Finance', month: 6, year: 2026, basic: 14000, allowances: 4000, overtime: 0, bonus: 0, deductions: 700, netPay: 17300, status: 'Processed', paymentDate: '', slipData: '' },
  { id: 'PAY-005', empId: 'E012', empName: 'Mohammed Arshed Udayaburath Majid', dept: 'IT', month: 6, year: 2026, basic: 16000, allowances: 5000, overtime: 800, bonus: 2500, deductions: 800, netPay: 23500, status: 'Processed', paymentDate: '', slipData: '' },
  { id: 'PAY-006', empId: 'E012', empName: 'Mohammed Arshed Udayaburath Majid', dept: 'IT', month: 5, year: 2026, basic: 16000, allowances: 5000, overtime: 600, bonus: 0, deductions: 800, netPay: 20800, status: 'Paid', paymentDate: '2026-05-01', slipData: '' },
];

export const INITIAL_PERFORMANCES: PerformanceReview[] = [
  { id: 'PRF-001', empId: 'E001', empName: 'Omar Zain Al-Din', dept: 'Management', month: 6, year: 2026, kpiScore: 96, managerFeedback: 'Excellent leadership and strategic direction.', rating: 'Excellent', targetsAchieved: 14, targetsTotal: 15, reviewedBy: 'Board', reviewDate: '2026-06-15' },
  { id: 'PRF-002', empId: 'E005', empName: 'Ghayah Mohammed Ahmed Al Bulghouni', dept: 'Marketing', month: 6, year: 2026, kpiScore: 91, managerFeedback: 'Strong campaign performance and team management.', rating: 'Excellent', targetsAchieved: 11, targetsTotal: 12, reviewedBy: 'Omar Zain Al-Din', reviewDate: '2026-06-14' },
  { id: 'PRF-003', empId: 'E009', empName: 'Halima Al-Kindi', dept: 'Finance', month: 6, year: 2026, kpiScore: 86, managerFeedback: 'Consistent and reliable. Good audit performance.', rating: 'Good', targetsAchieved: 7, targetsTotal: 8, reviewedBy: 'Omar Zain Al-Din', reviewDate: '2026-06-13' },
  { id: 'PRF-004', empId: 'E012', empName: 'Mohammed Arshed Udayaburath Majid', dept: 'IT', month: 6, year: 2026, kpiScore: 95, managerFeedback: 'Exceptional system improvements and support.', rating: 'Excellent', targetsAchieved: 17, targetsTotal: 18, reviewedBy: 'Omar Zain Al-Din', reviewDate: '2026-06-15' },
  { id: 'PRF-005', empId: 'E016', empName: 'Mohammed Abu Bakr Mohammed', dept: 'Permits', month: 6, year: 2026, kpiScore: 87, managerFeedback: 'Good performance on permit processing.', rating: 'Good', targetsAchieved: 10, targetsTotal: 11, reviewedBy: 'Omar Zain Al-Din', reviewDate: '2026-06-12' },
  { id: 'PRF-006', empId: 'E003', empName: 'Shorouq Al Zeyoudi', dept: 'Strategy', month: 5, year: 2026, kpiScore: 90, managerFeedback: 'Excellent strategic planning execution.', rating: 'Excellent', targetsAchieved: 9, targetsTotal: 10, reviewedBy: 'Omar Zain Al-Din', reviewDate: '2026-05-15' },
];

export const INITIAL_HR_ACTIVITIES: HRActivity[] = [
  { id: 'HA-001', date: '2026-06-17 09:30', type: 'Attendance', description: 'Attendance for June 17 recorded', user: 'System', details: '8 employees checked in' },
  { id: 'HA-002', date: '2026-06-17 10:15', type: 'Request', description: 'Resignation submitted: Abdulbaset Mohammed Keilani', user: 'Abdulbaset Mohammed Keilani', details: 'Support department' },
  { id: 'HA-003', date: '2026-06-17 08:45', type: 'Leave', description: 'Leave approved: Halima Al-Kindi (Sick Leave)', user: 'Shorouq Al Zeyoudi', details: 'HR review completed' },
  { id: 'HA-004', date: '2026-06-16 14:20', type: 'Leave', description: 'Manager approved: Ghayah leave request', user: 'Mozoun Mohammed Al-Kaabi', details: 'Annual Leave 2 days' },
  { id: 'HA-005', date: '2026-06-16 11:00', type: 'Employee', description: 'Employee data updated: Shorouq Al Zeyoudi phone number', user: 'System', details: 'Data Update request processed' },
  { id: 'HA-006', date: '2026-06-15 13:00', type: 'Payroll', description: 'Payroll processed for June 2026', user: 'Shorouq Al Zeyoudi', details: '6 salary records processed' },
  { id: 'HA-007', date: '2026-06-15 10:30', type: 'Recruitment', description: 'Interview scheduled: Sara Ahmed for Marketing', user: 'Shorouq Al Zeyoudi', details: 'JOB-001' },
  { id: 'HA-008', date: '2026-06-14 09:00', type: 'Document', description: 'Salary certificate issued: Mohammed Arshed', user: 'Shorouq Al Zeyoudi', details: 'SR-001 completed' },
];

export const INITIAL_HR_CALENDAR_EVENTS: HRCalendarEvent[] = [
  { id: 'HCE-001', title: 'Annual Leave — Omar Zain Al-Din', date: '2026-07-01', type: 'Leave', empId: 'E001', empName: 'Omar Zain Al-Din', details: 'Family vacation (5 days)' },
  { id: 'HCE-002', title: 'Contract Renewal — Halima Al-Kindi', date: '2026-08-20', type: 'Contract Renewal', empId: 'E009', empName: 'Halima Al-Kindi', details: 'Contract expires Aug 20, 2026' },
  { id: 'HCE-003', title: 'Birthday — Omar Zain Al-Din', date: '2026-09-15', type: 'Birthday', empId: 'E001', empName: 'Omar Zain Al-Din', details: 'Employee birthday' },
  { id: 'HCE-004', title: 'Marketing Interview', date: '2026-06-20', type: 'Interview', empId: '', empName: 'Sara Ahmed', details: 'Senior Marketing Executive position' },
  { id: 'HCE-005', title: 'IT Support Interview', date: '2026-06-18', type: 'Interview', empId: '', empName: 'Khalid Ali', details: 'IT Support Specialist position' },
  { id: 'HCE-006', title: 'Training Session', date: '2026-06-25', type: 'Training', empId: 'E012', empName: 'Mohammed Arshed', details: 'Cybersecurity awareness training' },
  { id: 'HCE-007', title: 'Leave — Mozoun Al-Kaabi', date: '2026-07-10', type: 'Leave', empId: 'E002', empName: 'Mozoun Mohammed Al-Kaabi', details: 'Annual leave (5 days)' },
  { id: 'HCE-008', title: 'Birthday — Mohd Arshed', date: '2026-08-10', type: 'Birthday', empId: 'E012', empName: 'Mohammed Arshed', details: 'Employee birthday' },
];
