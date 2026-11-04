import { TEMPLATES } from './email-templates';
import { sendEmail, isEmailConfigured } from './email';
import { USERS } from '@/data/users';

async function notify(emails: string[], subject: string, html: string) {
  if (!emails.length || !isEmailConfigured()) return;
  const unique = [...new Set(emails.filter(Boolean))] as string[];
  if (unique.length) await sendEmail({ to: unique, subject, html });
}

function emailOf(username: string): string | undefined {
  return USERS.find(u => u.username === username)?.email;
}

function deptManagerEmail(deptId: string): string | undefined {
  const mgr = USERS.find(u => u.dept === deptId && u.role === 'Manager');
  return mgr?.email || USERS.find(u => u.dept === deptId && u.role === 'Super Admin')?.email;
}

function adminEmails(): string[] {
  return USERS.filter(u => u.role === 'Super Admin' || u.role === 'Manager').map(u => u.email).filter(Boolean) as string[];
}

function hrEmails(): string[] {
  return USERS.filter(u => u.dept === 'HR' && u.email).map(u => u.email).filter(Boolean) as string[];
}

function financeEmails(): string[] {
  return USERS.filter(u => u.dept === 'Finance' && u.email).map(u => u.email).filter(Boolean) as string[];
}

function getDeptUsers(dept: string): string[] {
  return USERS.filter(u => u.dept === dept && u.email).map(u => u.email).filter(Boolean) as string[];
}

// ──────────────────────────────────────────────────────────
// HR — General Request Workflow
// ──────────────────────────────────────────────────────────

// 1. Request Submitted
export async function triggerRequestSubmitted(empName: string, reqId: string, reqType: string, dept: string, date: string, status: string, submitterUsername: string) {
  const subEmail = emailOf(submitterUsername);
  if (!subEmail) return;
  const html = TEMPLATES.requestSubmitted(empName, reqId, reqType, dept, date, status);
  await notify([subEmail], `Request Submitted Successfully - ${reqId}`, html);
}

// 2. Manager Approval Required
export async function triggerManagerApprovalRequired(empName: string, empDept: string, reqType: string, reqId: string, date: string, targetDept: string) {
  const mgrEmail = deptManagerEmail(targetDept);
  if (!mgrEmail) return;
  const mgrName = USERS.find(u => u.email === mgrEmail)?.name || 'Manager';
  const html = TEMPLATES.managerApprovalRequired(mgrName, empName, empDept, reqType, reqId, date);
  await notify([mgrEmail], `Approval Required - New Request - ${reqId}`, html);
}

// 3. Request Approved
export async function triggerRequestApproved(empName: string, reqId: string, reqType: string, approvedBy: string, date: string, submitterUsername: string) {
  const subEmail = emailOf(submitterUsername);
  if (!subEmail) return;
  const html = TEMPLATES.requestApproved(empName, reqId, reqType, approvedBy, date);
  await notify([subEmail], `Your Request Has Been Approved - ${reqId}`, html);
}

// 4. Request Rejected
export async function triggerRequestRejected(empName: string, reqId: string, reqType: string, reviewedBy: string, reason: string, submitterUsername: string) {
  const subEmail = emailOf(submitterUsername);
  if (!subEmail) return;
  const html = TEMPLATES.requestRejected(empName, reqId, reqType, reviewedBy, reason);
  await notify([subEmail], `Request Not Approved - ${reqId}`, html);
}

// 5. Request Completed
export async function triggerRequestCompleted(empName: string, reqId: string, reqType: string, completedBy: string, date: string, submitterUsername: string) {
  const subEmail = emailOf(submitterUsername);
  if (!subEmail) return;
  const html = TEMPLATES.requestCompleted(empName, reqId, reqType, completedBy, date);
  await notify([subEmail], `Request Completed - ${reqId}`, html);
}

// ──────────────────────────────────────────────────────────
// HR — Leave
// ──────────────────────────────────────────────────────────

// 6. Leave Approved
export async function triggerLeaveApproved(empName: string, leaveType: string, startDate: string, endDate: string, totalDays: number, empEmail: string) {
  const html = TEMPLATES.leaveApproved(empName, leaveType, startDate, endDate, totalDays);
  await notify([empEmail], `Leave Request Approved - ${leaveType}`, html);
}

// 7. Leave Cancelled
export async function triggerLeaveCancelled(empName: string, leaveType: string, startDate: string, endDate: string, empEmail: string) {
  const html = TEMPLATES.leaveCancelled(empName, leaveType, startDate, endDate);
  await notify([empEmail], `Leave Request Cancelled - ${leaveType}`, html);
}

// ──────────────────────────────────────────────────────────
// HR — Attendance
// ──────────────────────────────────────────────────────────

// 8. Attendance Notification
export async function triggerAttendanceNotification(empName: string, notificationType: string, date: string, details: string, empEmail: string) {
  const html = TEMPLATES.attendanceNotification(empName, notificationType, date, details);
  await notify([empEmail], `Attendance Notification - ${notificationType}`, html);
}

// ──────────────────────────────────────────────────────────
// HR — Payroll
// ──────────────────────────────────────────────────────────

// 9. Salary Slip Available
export async function triggerSalarySlipAvailable(empName: string, month: string, year: number, empEmail: string) {
  const html = TEMPLATES.salarySlipAvailable(empName, month, year);
  await notify([empEmail], `Salary Slip Available - ${month} ${year}`, html);
}

// ──────────────────────────────────────────────────────────
// HR — Employment
// ──────────────────────────────────────────────────────────

// 10. Probation Confirmation
export async function triggerProbationConfirmation(empName: string, dept: string, joinDate: string, probationEnd: string, empEmail: string) {
  const html = TEMPLATES.probationConfirmation(empName, dept, joinDate, probationEnd);
  await notify([empEmail], `Probation Period Confirmation`, html);
}

// ──────────────────────────────────────────────────────────
// HR — Documents
// ──────────────────────────────────────────────────────────

// 11. Document Expiry
export async function triggerDocumentExpiry(empName: string, docName: string, expiryDate: string, daysLeft: number, empEmail?: string) {
  const html = TEMPLATES.documentExpiry(empName, docName, expiryDate, daysLeft);
  const recipients: string[] = [];
  if (empEmail) recipients.push(empEmail);
  recipients.push(...hrEmails());
  await notify(recipients, `Document Expiry Alert - ${docName}`, html);
}

// 12. Employee Documents Expiring (batch)
export async function triggerEmployeeDocumentsExpiring(empName: string, docs: { name: string; expiryDate: string; daysLeft: number }[], empEmail: string) {
  const html = TEMPLATES.employeeDocumentsExpiring(empName, docs);
  await notify([empEmail, ...hrEmails()], `Document Renewal Reminder - ${docs.length} Document(s)`, html);
}

// ──────────────────────────────────────────────────────────
// Account Security
// ──────────────────────────────────────────────────────────

// 13. Password Reset
export async function triggerPasswordReset(empName: string, username: string, code: string, expiryMinutes: number, userEmail: string) {
  const html = TEMPLATES.passwordReset(empName, username, code, expiryMinutes);
  await notify([userEmail], `Password Reset Request`, html);
}

// 14. Login Alert
export async function triggerLoginAlert(name: string, username: string, time: string, dept: string, role: string, ip?: string, device?: string) {
  const userEmail = emailOf(username);
  if (!userEmail) return;
  const html = TEMPLATES.loginAlert(name, username, time, dept, role, ip, device);
  await notify([userEmail], `Login Alert - ${name}`, html);
}

// ──────────────────────────────────────────────────────────
// System Administration
// ──────────────────────────────────────────────────────────

// 15. New User Created
export async function triggerNewUserCreated(adminName: string, newUsername: string, newName: string, role: string, dept: string, email: string) {
  const html = TEMPLATES.newUserCreated(adminName, newUsername, newName, role, dept, email);
  await notify(adminEmails(), `New User Created - ${newName}`, html);
}

// ──────────────────────────────────────────────────────────
// Announcements
// ──────────────────────────────────────────────────────────

// 16. Announcement (to all users)
export async function triggerAnnouncement(title: string, bodyText: string, category: string, date: string, priority?: string) {
  const html = TEMPLATES.announcement(title, bodyText, category, date, priority);
  const allEmails = USERS.filter(u => u.email).map(u => u.email).filter(Boolean) as string[];
  await notify(allEmails, `[ERP] ${title}`, html);
}

// 17. Office Announcement (department-specific)
export async function triggerOfficeAnnouncement(title: string, bodyText: string, date: string, category: string, targetDept?: string) {
  const html = TEMPLATES.officeAnnouncement(title, bodyText, date, category);
  const emails = targetDept ? getDeptUsers(targetDept) : USERS.filter(u => u.email).map(u => u.email).filter(Boolean) as string[];
  await notify(emails, `${title}`, html);
}

// ──────────────────────────────────────────────────────────
// IT Support
// ──────────────────────────────────────────────────────────

// 18. IT Ticket Created
export async function triggerITTicketCreated(empName: string, ticketNo: string, priority: string, assignedEngineer: string, status: string, submitterUsername: string) {
  const subEmail = emailOf(submitterUsername);
  const recipients = subEmail ? [subEmail] : [];
  const engEmail = assignedEngineer ? emailOf(assignedEngineer) : undefined;
  if (engEmail) recipients.push(engEmail);
  if (!recipients.length) return;
  const html = TEMPLATES.itTicketCreated(empName, ticketNo, priority, assignedEngineer || 'Unassigned', status);
  await notify(recipients, `IT Support Ticket Created - ${ticketNo}`, html);
}

// 19. IT Ticket Assigned
export async function triggerITTicketAssigned(empName: string, ticketNo: string, engineerName: string, priority: string, submitterUsername: string) {
  const subEmail = emailOf(submitterUsername);
  if (!subEmail) return;
  const html = TEMPLATES.itTicketAssigned(empName, ticketNo, engineerName, priority);
  await notify([subEmail], `Ticket Assigned - ${ticketNo}`, html);
}

// 20. IT Ticket Resolved
export async function triggerITTicketResolved(empName: string, ticketNo: string, resolution: string, resolvedBy: string, submitterUsername: string) {
  const subEmail = emailOf(submitterUsername);
  const recipients = subEmail ? [subEmail] : [];
  const itUsers = getDeptUsers('IT');
  recipients.push(...itUsers);
  const html = TEMPLATES.itTicketResolved(empName, ticketNo, resolution, resolvedBy);
  await notify(recipients, `Ticket Resolved - ${ticketNo}`, html);
}

// 21. IT Ticket Update
export async function triggerITTicketUpdate(empName: string, ticketNo: string, newStatus: string, updateMsg: string, submitterUsername: string) {
  const subEmail = emailOf(submitterUsername);
  if (!subEmail) return;
  const html = TEMPLATES.itTicketUpdate(empName, ticketNo, newStatus, updateMsg);
  await notify([subEmail], `Ticket Update - ${ticketNo}`, html);
}

// 22. System Maintenance
export async function triggerSystemMaintenance(empName: string, startTime: string, endTime: string, impact: string, details: string, empEmail?: string) {
  const html = TEMPLATES.systemMaintenance(empName, startTime, endTime, impact, details);
  const recipients = empEmail ? [empEmail] : adminEmails();
  await notify(recipients, `System Maintenance Notice`, html);
}

// ──────────────────────────────────────────────────────────
// Finance
// ──────────────────────────────────────────────────────────

// 23. Purchase Request Stage
export async function triggerPurchaseStage(empName: string, reqId: string, stage: string, stageDescription: string, dept: string, submitterUsername: string) {
  const subEmail = emailOf(submitterUsername);
  if (!subEmail) return;
  const html = TEMPLATES.purchaseRequestStage(empName, reqId, stage, stageDescription, dept);
  const cc: string[] = stage === 'Finance Approved' ? financeEmails() : stage === 'Manager Approved' ? deptManagerEmail(dept) ? [deptManagerEmail(dept)!] : [] : [];
  const allRecipients = [subEmail, ...cc];
  await notify(allRecipients, `Purchase Request - ${stage} - ${reqId}`, html);
}

// 24. Expense Claim Submitted
export async function triggerExpenseClaimSubmitted(empName: string, claimId: string, amount: string, category: string, date: string, submitterUsername: string) {
  const subEmail = emailOf(submitterUsername);
  if (!subEmail) return;
  const html = TEMPLATES.expenseClaimSubmitted(empName, claimId, amount, category, date);
  await notify([subEmail, ...financeEmails()], `Expense Claim Submitted - ${claimId}`, html);
}

// 25. Payment Approved
export async function triggerPaymentApproved(empName: string, refId: string, refType: string, amount: string, approvedBy: string, date: string, empEmail: string) {
  const html = TEMPLATES.paymentApproved(empName, refId, refType, amount, approvedBy, date);
  await notify([empEmail], `Payment Approved - ${refType}`, html);
}

// 26. Invoice Ready
export async function triggerInvoiceReady(empName: string, invoiceNo: string, amount: string, dept: string, dueDate: string, empEmail: string) {
  const html = TEMPLATES.invoiceReady(empName, invoiceNo, amount, dept, dueDate);
  await notify([empEmail], `Invoice Ready - ${invoiceNo}`, html);
}

// ──────────────────────────────────────────────────────────
// Asset Management
// ──────────────────────────────────────────────────────────

// 27. Asset Assigned
export async function triggerAssetAssigned(empName: string, assetName: string, assetTag: string, serialNo: string, assignedDate: string, returnDate: string | undefined, empEmail: string) {
  const html = TEMPLATES.assetAssigned(empName, assetName, assetTag, serialNo, assignedDate, returnDate);
  await notify([empEmail], `New Asset Assigned - ${assetName}`, html);
}

// 28. Asset Request Submitted
export async function triggerAssetRequestSubmitted(empName: string, requestId: string, assetCat: string, qty: number, purpose: string, date: string, submitterUsername: string) {
  const subEmail = emailOf(submitterUsername);
  if (!subEmail) return;
  const html = TEMPLATES.assetRequestSubmitted(empName, requestId, assetCat, qty, purpose, date);
  await notify([subEmail, ...getDeptUsers('Asset Management')], `Asset Request Submitted - ${requestId}`, html);
}

// 29. Asset Request Approved
export async function triggerAssetRequestApproved(empName: string, requestId: string, assetCat: string, approvedBy: string, empEmail: string) {
  const html = TEMPLATES.assetRequestApproved(empName, requestId, assetCat, approvedBy);
  await notify([empEmail], `Asset Request Approved - ${requestId}`, html);
}

// 30. Asset Return Reminder
export async function triggerAssetReturnReminder(empName: string, assetName: string, assetTag: string, dueDate: string, empEmail: string) {
  const html = TEMPLATES.assetReturnReminder(empName, assetName, assetTag, dueDate);
  await notify([empEmail], `Asset Return Reminder - ${assetName}`, html);
}

// 31. Warranty Expiry
export async function triggerWarrantyExpiry(empName: string, assetName: string, assetTag: string, expiryDate: string, daysLeft: number, empEmail: string) {
  const html = TEMPLATES.warrantyExpiry(empName, assetName, assetTag, expiryDate, daysLeft);
  await notify([empEmail], `Warranty Expiry Alert - ${assetName}`, html);
}

// ──────────────────────────────────────────────────────────
// Administration
// ──────────────────────────────────────────────────────────

// 32. Vehicle Booking Confirmed
export async function triggerVehicleBookingConfirmed(empName: string, bookingId: string, vehicle: string, date: string, time: string, dept: string, empEmail: string) {
  const html = TEMPLATES.vehicleBookingConfirmed(empName, bookingId, vehicle, date, time, dept);
  await notify([empEmail], `Vehicle Booking Confirmed - ${bookingId}`, html);
}

// 33. Meeting Room Booking Confirmed
export async function triggerMeetingRoomConfirmed(empName: string, room: string, date: string, startTime: string, endTime: string, title: string, empEmail: string) {
  const html = TEMPLATES.meetingRoomConfirmed(empName, room, date, startTime, endTime, title);
  await notify([empEmail], `Meeting Room Booked - ${room}`, html);
}

// 34. Visitor Approved
export async function triggerVisitorApproved(empName: string, visitorName: string, company: string, visitDate: string, purpose: string, empEmail: string) {
  const html = TEMPLATES.visitorApproved(empName, visitorName, company, visitDate, purpose);
  await notify([empEmail], `Visitor Access Approved - ${visitorName}`, html);
}

// ──────────────────────────────────────────────────────────
// Employee Work Reports (My Work Reports)
// ──────────────────────────────────────────────────────────
// All triggers are fail-safe: transient email failures must never break the
// workflow action that emitted them.

// 35. Report Submitted (→ Administration + Super Admins)
export async function triggerWorkReportSubmitted(empName: string, empDept: string, reportNo: string, periodType: string, period: string, date: string) {
  const reviewers = USERS.filter(u => u.dept === 'Administration' || u.role === 'Super Admin').map(u => u.email).filter(Boolean) as string[];
  const html = TEMPLATES.workReportSubmitted(empName, reportNo, periodType, period, date);
  await notify(reviewers, `Work Report Submitted - ${reportNo} - ${empName}`, html);
}

// 36. Report Returned to Employee (by Administration)
export async function triggerWorkReportReturned(empName: string, reportNo: string, period: string, reason: string, returnedBy: string, empUsername: string) {
  const empEmail = emailOf(empUsername);
  if (!empEmail) return;
  const html = TEMPLATES.workReportReturned(empName, reportNo, period, reason, returnedBy);
  await notify([empEmail], `Work Report Returned for Correction - ${reportNo}`, html);
}

// 37. Report Forwarded to Manager
export async function triggerWorkReportForwarded(reportNo: string, periodType: string, period: string, empName: string, managerUsername: string) {
  const mgrEmail = emailOf(managerUsername);
  if (!mgrEmail) return;
  const mgrName = USERS.find(u => u.username === managerUsername)?.name || 'Manager';
  const html = TEMPLATES.workReportForwarded(mgrName, empName, reportNo, periodType, period);
  await notify([mgrEmail], `Work Report Awaiting Your Approval - ${reportNo}`, html);
}

// 38. Manager Decision: approved / rejected / returned-for-revision
export async function triggerWorkReportDecision(decision: 'approved' | 'rejected' | 'returned', empName: string, reportNo: string, period: string, decidedBy: string, reason: string, empUsername: string, date: string) {
  const empEmail = emailOf(empUsername);
  if (!empEmail) return;
  const subject = decision === 'approved' ? `Work Report Approved - ${reportNo}` : decision === 'rejected' ? `Work Report Not Approved - ${reportNo}` : `Work Report Returned for Revision - ${reportNo}`;
  const html = decision === 'approved'
    ? TEMPLATES.workReportApproved(empName, reportNo, period, decidedBy, date)
    : decision === 'rejected'
      ? TEMPLATES.workReportRejected(empName, reportNo, period, decidedBy, reason)
      : TEMPLATES.workReportManagerReturned(empName, reportNo, period, decidedBy, reason);
  // Administration is kept in the loop on every decision.
  const reviewers = USERS.filter(u => u.dept === 'Administration' || u.role === 'Super Admin').map(u => u.email).filter(Boolean) as string[];
  await notify([empEmail, ...reviewers], subject, html);
}

// 39. Deadline / Overdue Reminder
export async function triggerWorkReportDeadlineReminder(empName: string, empUsername: string, periodType: string, period: string, deadline: string, kind: 'approaching' | 'overdue') {
  const empEmail = emailOf(empUsername);
  if (!empEmail) return;
  const subject = kind === 'overdue' ? `Work Report Overdue - ${period}` : `Reminder: ${periodType === 'weekly' ? 'Weekly' : 'Monthly'} Report Due - ${period}`;
  const html = TEMPLATES.workReportDeadlineReminder(empName, periodType, period, deadline, kind);
  await notify([empEmail], subject, html);
}
