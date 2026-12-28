const BRAND = '#005172';
const BG = '#f7f6f2';
const CARD_BG = '#ffffff';
const TEXT = '#221c0c';
const MUTED = '#767266';
const BORDER = '#e8e7e3';
const LIGHT_BRAND = '#e8f0f4';

function wrap(body: string): string {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; background: ${BG}; padding: 0; }
  .outer { background: ${BG}; padding: 24px 12px; }
  .container { max-width: 600px; margin: 0 auto; }
  .header { background: linear-gradient(135deg, ${BRAND}, #023e58); padding: 28px 28px 20px; border-radius: 10px 10px 0 0; }
  .header .logo { display: flex; align-items: center; gap: 12px; }
  .header .logo-icon { width: 42px; height: 42px; background: rgba(255,255,255,0.15); border-radius: 8px; display: flex; align-items: center; justify-content: center; font-size: 20px; color: #fff; font-weight: 700; }
  .header .logo-text { color: #fff; font-size: 20px; font-weight: 700; letter-spacing: -0.3px; }
  .header .logo-sub { color: #8eb7cf; font-size: 12px; margin-top: 2px; text-transform: uppercase; letter-spacing: 1px; }
  .header .badge-wrapper { margin-top: 12px; }
  .body { background: ${CARD_BG}; padding: 28px; }
  .body h2 { font-size: 20px; color: ${TEXT}; margin-bottom: 16px; font-weight: 700; }
  .body p { font-size: 14px; color: ${TEXT}; line-height: 1.6; margin-bottom: 12px; }
  .details { background: ${BG}; border-radius: 8px; padding: 16px 20px; margin: 16px 0; }
  .details table { width: 100%; border-collapse: collapse; font-size: 14px; }
  .details td { padding: 8px 0; border-bottom: 1px solid ${BORDER}; }
  .details td:first-child { color: ${MUTED}; font-weight: 600; width: 120px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; }
  .details td:last-child { color: ${TEXT}; }
  .details tr:last-child td { border-bottom: none; }
  .badge { display: inline-block; padding: 3px 12px; border-radius: 12px; font-size: 12px; font-weight: 600; }
  .badge-green { background: #ddfce6; color: #1F6E43; }
  .badge-red { background: #fee3de; color: #b83128; }
  .badge-gold { background: #fcf4c7; color: #914103; }
  .badge-blue { background: #d5edfb; color: #005172; }
  .badge-gray { background: #f5f4f0; color: #465761; }
  .badge-purple { background: #fee8dd; color: #813b08; }
  .btn { display: inline-block; padding: 12px 28px; background: ${BRAND}; color: #fff; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 14px; margin: 16px 0; }
  .btn:hover { background: #023e58; }
  .btn-block { text-align: center; }
  .divider { border: none; border-top: 1px solid ${BORDER}; margin: 20px 0; }
  .card { background: ${LIGHT_BRAND}; border-radius: 8px; padding: 16px 20px; margin: 16px 0; border-left: 4px solid ${BRAND}; }
  .card p { font-size: 14px; margin-bottom: 0; }
  .footer { text-align: center; padding: 20px 28px; font-size: 12px; color: ${MUTED}; background: ${CARD_BG}; border-top: 1px solid ${BORDER}; border-radius: 0 0 10px 10px; }
  .footer a { color: ${BRAND}; text-decoration: none; }
  .category-label { font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: ${MUTED}; margin-bottom: 4px; }
</style></head><body><div class="outer"><div class="container">
  <div class="header">
    <div class="logo">
      <div class="logo-icon">FA</div>
      <div><div class="logo-text">Fujairah ERP</div><div class="logo-sub">Fujairah Adventures Centre</div></div>
    </div>
  </div>
  <div class="body">${body}</div>
  <div class="footer">
    <p>Fujairah Adventures Centre &mdash; Enterprise Resource Planning</p>
    <p style="margin-top:4px">P.O. Box 1234, Fujairah, United Arab Emirates</p>
    <p style="margin-top:4px">This is an automated message. Please do not reply directly.</p>
    ${footerLinks()}
  </div>
</div></div></body></html>`;
}

function statusBadge(status: string): string {
  const colors: Record<string, string> = {
    Approved: 'badge-green', Completed: 'badge-green', Active: 'badge-green', Resolved: 'badge-green', 'Ready for Collection': 'badge-green', Paid: 'badge-green', Processed: 'badge-green', Purchased: 'badge-green',
    Rejected: 'badge-red', Expired: 'badge-red', Cancelled: 'badge-red', Overdue: 'badge-red', Failed: 'badge-red',
    Pending: 'badge-gold', Submitted: 'badge-gold', 'HR Review': 'badge-gold', 'Manager Approval': 'badge-gold', 'Pending Department Approval': 'badge-gold', Processing: 'badge-gold', 'Finance Review': 'badge-gold', 'Procurement': 'badge-gold',
    'In Progress': 'badge-blue', Assigned: 'badge-blue', Booked: 'badge-blue', Scheduled: 'badge-blue',
    Info: 'badge-gray', Draft: 'badge-gray',
  };
  return `<span class="badge ${colors[status] || 'badge-gray'}">${status}</span>`;
}

function detailTable(rows: { label: string; value: string }[]): string {
  return `<div class="details"><table>${rows.map(r => `<tr><td>${r.label}</td><td>${r.value}</td></tr>`).join('')}</table></div>`;
}

/** The setting, or the address the person uses when the email is made in their browser. */
function serverAddress(): string | undefined {
  const set = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (set || typeof window === 'undefined') return set;
  return /^(localhost|127\.|\[::1\])/.test(window.location.hostname) ? undefined : window.location.origin;
}

/** The full address of an ERP page, or '' when the server address is not known. */
export function pageAddress(path: string): string {
  try {
    const url = new URL(path, serverAddress());
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch { return ''; }
}

/** The links under every email. IT help is asked for in the service catalogue. */
function footerLinks(): string {
  const links = [['ERP Portal', '/dashboard'], ['IT Support', '/services-catalogue'], ['HR Portal', '/hr/self-service']].map(([text, path]) => [text, pageAddress(path)]);
  return links.every(([, href]) => href) ? `<p style="margin-top:8px">${links.map(([text, href]) => `<a href="${href}">${text}</a>`).join(' &bull; ')}</p>` : '';
}

/**
 * A button that opens an ERP page. A mailbox needs the full address, so the
 * button is left out when the server address is not known (or is not a web address).
 * `path` must be a route of the app: see EmailButtonLinks.test.ts.
 * `openId` names one record; pages built on PageV2 open it, others ignore it.
 */
function btn(text: string, path: string, openId?: string): string {
  const page = pageAddress(path);
  if (!page) return '';
  const href = page + (openId ? `${page.includes('?') ? '&' : '?'}open=${encodeURIComponent(openId)}` : '');
  return `<div class="btn-block"><a class="btn" href="${href}">${text}</a></div>`;
}

function infoCard(text: string): string {
  return `<div class="card"><p>${text}</p></div>`;
}

// ──────────────────────────────────────────────────────────
// 1. Request Submitted
// ──────────────────────────────────────────────────────────
export function requestSubmitted(empName: string, reqId: string, reqType: string, dept: string, date: string, status: string): string {
  return wrap(`
    <p class="category-label">Request Workflow</p>
    <h2>Request Submitted Successfully</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your request has been submitted successfully and is now being reviewed by the relevant department.</p>
    ${detailTable([
      { label: 'Request ID', value: reqId },
      { label: 'Request Type', value: reqType },
      { label: 'Department', value: dept },
      { label: 'Submission Date', value: date },
      { label: 'Status', value: statusBadge(status) },
    ])}
    <p style="font-size:14px;color:${MUTED}">You will receive another notification once your request has been reviewed.</p>
    ${btn('View Request', '/requests?mine=1', reqId)}
  `);
}

// ──────────────────────────────────────────────────────────
// 2. Manager Approval Required
// ──────────────────────────────────────────────────────────
export function managerApprovalRequired(mgrName: string, empName: string, empDept: string, reqType: string, reqId: string, date: string): string {
  return wrap(`
    <p class="category-label">Approval Required</p>
    <h2>Approval Required</h2>
    <p>Dear <strong>${mgrName}</strong>,</p>
    <p>A new request from <strong>${empName}</strong> (${empDept}) requires your approval.</p>
    ${detailTable([
      { label: 'Employee', value: empName },
      { label: 'Department', value: empDept },
      { label: 'Request Type', value: reqType },
      { label: 'Request ID', value: reqId },
      { label: 'Submitted On', value: date },
      { label: 'Action Required', value: '<span style="color:#b83128;font-weight:600">Approve or Reject</span>' },
    ])}
    ${infoCard('Please log in to the ERP system to review the request details and approve or reject it.')}
    ${btn('Review & Approve', '/requests', reqId)}
  `);
}

// ──────────────────────────────────────────────────────────
// 3. Request Approved
// ──────────────────────────────────────────────────────────
export function requestApproved(empName: string, reqId: string, reqType: string, approvedBy: string, date: string): string {
  return wrap(`
    <p class="category-label">Request Update</p>
    <h2>Request Approved</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Good news! Your request has been <strong style="color:#1F6E43">approved</strong>.</p>
    ${detailTable([
      { label: 'Request ID', value: reqId },
      { label: 'Request Type', value: reqType },
      { label: 'Approved By', value: approvedBy },
      { label: 'Approval Date', value: date },
      { label: 'Status', value: statusBadge('Approved') },
    ])}
    ${infoCard('The next steps will be processed by the relevant department. You will be updated as your request progresses.')}
    ${btn('View Request', '/requests?mine=1', reqId)}
  `);
}

// ──────────────────────────────────────────────────────────
// 4. Request Rejected
// ──────────────────────────────────────────────────────────
export function requestRejected(empName: string, reqId: string, reqType: string, reviewedBy: string, reason: string): string {
  return wrap(`
    <p class="category-label">Request Update</p>
    <h2>Request Not Approved</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your request has been reviewed and was <strong style="color:#b83128">not approved</strong>.</p>
    ${detailTable([
      { label: 'Request ID', value: reqId },
      { label: 'Request Type', value: reqType },
      { label: 'Reviewed By', value: reviewedBy },
      { label: 'Status', value: statusBadge('Rejected') },
    ])}
    ${reason ? `<div class="details"><table><tr><td style="width:120px">REASON</td><td>${reason}</td></tr></table></div>` : ''}
    <p style="font-size:14px;color:${MUTED}">You may submit a new request after addressing the comments above, if applicable.</p>
    ${btn('View Details', '/requests?mine=1', reqId)}
  `);
}

// ──────────────────────────────────────────────────────────
// 5. Request Completed
// ──────────────────────────────────────────────────────────
export function requestCompleted(empName: string, reqId: string, reqType: string, completedBy: string, date: string): string {
  return wrap(`
    <p class="category-label">Request Update</p>
    <h2>Request Completed</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>The requested work has been marked as <strong style="color:#1F6E43">completed</strong>.</p>
    ${detailTable([
      { label: 'Request ID', value: reqId },
      { label: 'Request Type', value: reqType },
      { label: 'Completed By', value: completedBy },
      { label: 'Completion Date', value: date },
      { label: 'Status', value: statusBadge('Completed') },
    ])}
    <p style="font-size:14px;color:${MUTED}">If you have any questions about the completed work, please contact the relevant department.</p>
    ${btn('View Details', '/requests?mine=1', reqId)}
  `);
}

// ──────────────────────────────────────────────────────────
// 6. Asset Assigned
// ──────────────────────────────────────────────────────────
export function assetAssigned(empName: string, assetName: string, assetTag: string, serialNo: string, assignedDate: string, returnDate?: string): string {
  return wrap(`
    <p class="category-label">Asset Management</p>
    <h2>New Asset Assigned</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>The following asset has been assigned to you. Please ensure you acknowledge receipt.</p>
    ${detailTable([
      { label: 'Asset Name', value: assetName },
      { label: 'Asset Tag', value: assetTag },
      { label: 'Serial Number', value: serialNo },
      { label: 'Assigned Date', value: assignedDate },
      ...(returnDate ? [{ label: 'Return Date', value: returnDate }] : []),
    ])}
    ${infoCard('Please take care of the assigned asset. Report any damages or issues to the Asset Management team immediately.')}
    ${btn('View Asset Details', '/assets')}
  `);
}

// ──────────────────────────────────────────────────────────
// 7. IT Ticket Created
// ──────────────────────────────────────────────────────────
export function itTicketCreated(empName: string, ticketNo: string, priority: string, assignedEngineer: string, status: string): string {
  return wrap(`
    <p class="category-label">IT Support</p>
    <h2>IT Support Ticket Created</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your IT support ticket has been created and assigned to our technical team.</p>
    ${detailTable([
      { label: 'Ticket Number', value: ticketNo },
      { label: 'Priority', value: statusBadge(priority) },
      { label: 'Assigned Engineer', value: assignedEngineer || 'Unassigned' },
      { label: 'Status', value: statusBadge(status) },
    ])}
    <p style="font-size:14px;color:${MUTED}">The IT team will work on your ticket. You will receive updates as progress is made.</p>
    ${btn('View Ticket', '/it/tickets', ticketNo)}
  `);
}

// ──────────────────────────────────────────────────────────
// 8. IT Ticket Assigned
// ──────────────────────────────────────────────────────────
export function itTicketAssigned(empName: string, ticketNo: string, engineerName: string, priority: string): string {
  return wrap(`
    <p class="category-label">IT Support</p>
    <h2>Ticket Assigned to Engineer</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your IT support ticket has been assigned to a technical engineer and work is now in progress.</p>
    ${detailTable([
      { label: 'Ticket Number', value: ticketNo },
      { label: 'Assigned Engineer', value: engineerName },
      { label: 'Priority', value: statusBadge(priority) },
      { label: 'Status', value: statusBadge('In Progress') },
    ])}
    ${btn('Track Progress', '/it/tickets', ticketNo)}
  `);
}

// ──────────────────────────────────────────────────────────
// 9. IT Ticket Resolved
// ──────────────────────────────────────────────────────────
export function itTicketResolved(empName: string, ticketNo: string, resolution: string, resolvedBy: string): string {
  return wrap(`
    <p class="category-label">IT Support</p>
    <h2>Ticket Resolved</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your IT support ticket has been marked as <strong style="color:#1F6E43">resolved</strong>.</p>
    ${detailTable([
      { label: 'Ticket Number', value: ticketNo },
      { label: 'Resolved By', value: resolvedBy },
      { label: 'Status', value: statusBadge('Resolved') },
    ])}
    ${resolution ? infoCard(`Resolution: ${resolution}`) : ''}
    <p style="font-size:14px;color:${MUTED}">If your issue is not fully resolved, please reply to reopen the ticket.</p>
    ${btn('View Ticket', '/it/tickets', ticketNo)}
  `);
}

// ──────────────────────────────────────────────────────────
// 10. System Maintenance
// ──────────────────────────────────────────────────────────
export function systemMaintenance(empName: string, startTime: string, endTime: string, impact: string, details: string): string {
  return wrap(`
    <p class="category-label">IT Support</p>
    <h2>System Maintenance Notice</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Scheduled maintenance has been planned for the ERP system.</p>
    ${detailTable([
      { label: 'Start Time', value: startTime },
      { label: 'End Time', value: endTime },
      { label: 'Impact', value: impact },
    ])}
    ${details ? infoCard(details) : ''}
    <p style="font-size:14px;color:#b83128;font-weight:600">The ERP system may be unavailable during this period. Please save your work before the maintenance window.</p>
    ${btn('View Schedule', '/notifications')}
  `);
}

// ──────────────────────────────────────────────────────────
// 11. Leave Approved
// ──────────────────────────────────────────────────────────
export function leaveApproved(empName: string, leaveType: string, startDate: string, endDate: string, totalDays: number): string {
  return wrap(`
    <p class="category-label">HR &mdash; Leave</p>
    <h2>Leave Request Approved</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your leave request has been <strong style="color:#1F6E43">approved</strong>.</p>
    ${detailTable([
      { label: 'Leave Type', value: leaveType },
      { label: 'Start Date', value: startDate },
      { label: 'End Date', value: endDate },
      { label: 'Total Days', value: `${totalDays} day${totalDays !== 1 ? 's' : ''}` },
      { label: 'Status', value: statusBadge('Approved') },
    ])}
    ${infoCard('Please ensure a proper handover of your responsibilities before your leave starts.')}
    ${btn('View Leave Details', '/hr/self-service')}
  `);
}

// ──────────────────────────────────────────────────────────
// 12. Leave Cancelled
// ──────────────────────────────────────────────────────────
export function leaveCancelled(empName: string, leaveType: string, startDate: string, endDate: string): string {
  return wrap(`
    <p class="category-label">HR &mdash; Leave</p>
    <h2>Leave Request Cancelled</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your leave request has been <strong style="color:#b83128">cancelled</strong>.</p>
    ${detailTable([
      { label: 'Leave Type', value: leaveType },
      { label: 'Start Date', value: startDate },
      { label: 'End Date', value: endDate },
      { label: 'Status', value: statusBadge('Cancelled') },
    ])}
    <p style="font-size:14px;color:${MUTED}">If you believe this was done in error, please contact your manager or HR.</p>
    ${btn('View Details', '/hr/self-service')}
  `);
}

// ──────────────────────────────────────────────────────────
// 13. Attendance Notification
// ──────────────────────────────────────────────────────────
export function attendanceNotification(empName: string, notificationType: string, date: string, details: string): string {
  const icon = notificationType.toLowerCase().includes('late') ? 'Late Arrival' :
    notificationType.toLowerCase().includes('overtime') ? 'Overtime' :
    notificationType.toLowerCase().includes('missing') ? 'Missing Record' : 'Attendance';
  return wrap(`
    <p class="category-label">HR &mdash; Attendance</p>
    <h2>${icon}</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>${details}</p>
    ${detailTable([
      { label: 'Type', value: notificationType },
      { label: 'Date', value: date },
    ])}
    <p style="font-size:14px;color:${MUTED}">Please log in to the ERP system to view details or submit a justification.</p>
    ${btn('View Attendance', '/hr/self-service')}
  `);
}

// ──────────────────────────────────────────────────────────
// 14. Salary Slip Available
// ──────────────────────────────────────────────────────────
export function salarySlipAvailable(empName: string, month: string, year: number): string {
  return wrap(`
    <p class="category-label">HR &mdash; Payroll</p>
    <h2>Salary Slip Available</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your salary slip for <strong>${month} ${year}</strong> is now available in the ERP system.</p>
    ${detailTable([
      { label: 'Period', value: `${month} ${year}` },
      { label: 'Status', value: statusBadge('Processed') },
    ])}
    ${infoCard('You can download your salary slip from the My HR &amp; Pay page of the ERP.')}
    ${btn('Download Salary Slip', '/hr/self-service')}
  `);
}

// ──────────────────────────────────────────────────────────
// 15. Probation Confirmation
// ──────────────────────────────────────────────────────────
export function probationConfirmation(empName: string, dept: string, joinDate: string, probationEnd: string): string {
  return wrap(`
    <p class="category-label">HR &mdash; Employment</p>
    <h2>Probation Period Confirmation</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your probation period is approaching completion. Please find the details below.</p>
    ${detailTable([
      { label: 'Department', value: dept },
      { label: 'Join Date', value: joinDate },
      { label: 'Probation End', value: probationEnd },
      { label: 'Status', value: statusBadge('In Progress') },
    ])}
    ${infoCard('Your manager will be conducting a performance review to confirm your permanent employment status.')}
    ${btn('View Details', '/hr/self-service')}
  `);
}

// ──────────────────────────────────────────────────────────
// 16. Document Expiry
// ──────────────────────────────────────────────────────────
export function documentExpiry(empName: string, docName: string, expiryDate: string, daysLeft: number): string {
  const color = daysLeft <= 7 ? '#b83128' : daysLeft <= 30 ? '#914103' : '#005172';
  const urgency = daysLeft <= 7 ? 'Immediate action required' : daysLeft <= 30 ? 'Action needed soon' : 'Upcoming expiry';
  return wrap(`
    <p class="category-label">HR &mdash; Documents</p>
    <h2 style="color:${color}">Document Expiry Alert &mdash; ${urgency}</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>The following document is expiring soon. Please take the necessary action to renew or update it.</p>
    ${detailTable([
      { label: 'Document', value: docName },
      { label: 'Expiry Date', value: expiryDate },
      { label: 'Days Remaining', value: `<span style="color:${color};font-weight:700;font-size:16px">${daysLeft}</span>` },
      { label: 'Urgency', value: daysLeft <= 7 ? statusBadge('Overdue') : daysLeft <= 30 ? statusBadge('Pending') : statusBadge('Info') },
    ])}
    ${btn('View Documents', '/hr/self-service')}
  `);
}

// ──────────────────────────────────────────────────────────
// 17. Password Reset
// ──────────────────────────────────────────────────────────
export function passwordReset(empName: string, username: string, code: string, expiryMinutes: number): string {
  return wrap(`
    <p class="category-label">Account Security</p>
    <h2>Password Reset Request</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>A password reset has been requested for your ERP account (<strong>${username}</strong>).</p>
    <div style="text-align:center;margin:24px 0">
      <div style="display:inline-block;background:${LIGHT_BRAND};padding:16px 36px;border-radius:10px;font-size:28px;font-weight:700;letter-spacing:8px;color:${BRAND};font-family:monospace">${code}</div>
    </div>
    <p style="font-size:14px;color:${MUTED};text-align:center">Enter this verification code in the ERP system. It expires in <strong>${expiryMinutes} minutes</strong>.</p>
    <div class="divider"></div>
    <p style="font-size:14px;color:#b83128;font-weight:600">If you did not request a password reset, please contact IT immediately at it@fujairahadventures.ae.</p>
  `);
}

// ──────────────────────────────────────────────────────────
// 18. Announcement
// ──────────────────────────────────────────────────────────
export function announcement(title: string, bodyText: string, category: string, date: string, priority?: string): string {
  const priorityColor = priority === 'High' ? '#b83128' : priority === 'Medium' ? '#914103' : MUTED;
  return wrap(`
    <p class="category-label">${category}</p>
    <h2>${title}</h2>
    ${priority ? `<p style="margin-bottom:8px">${priorityBadge(priority)}</p>` : ''}
    <p>${bodyText}</p>
    ${detailTable([
      { label: 'Posted', value: date },
      { label: 'Category', value: category },
    ])}
    <p style="font-size:14px;color:${MUTED}">Please check the ERP portal for more information.</p>
    ${btn('View Full Announcement', '/notifications')}
  `);
}

function priorityBadge(p: string): string {
  return `<span class="badge ${p === 'High' ? 'badge-red' : p === 'Medium' ? 'badge-gold' : 'badge-blue'}">${p} Priority</span>`;
}

// ──────────────────────────────────────────────────────────
// 19. Purchase Request Stage
// ──────────────────────────────────────────────────────────
export function purchaseRequestStage(empName: string, reqId: string, stage: string, stageDescription: string, dept: string): string {
  const stageNum = ['Submitted', 'Manager Approved', 'Finance Approved', 'Procurement', 'Items Purchased', 'Ready for Collection', 'Closed'].indexOf(stage) + 1;
  return wrap(`
    <p class="category-label">Finance &mdash; Purchase</p>
    <h2>Purchase Request &mdash; ${stage}</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your purchase request has been updated.</p>
    ${detailTable([
      { label: 'Request ID', value: reqId },
      { label: 'Department', value: dept },
      { label: 'Current Stage', value: `Stage ${stageNum}: ${stage}` },
      { label: 'Status', value: statusBadge(stage) },
    ])}
    ${stageDescription ? infoCard(stageDescription) : ''}
    <p style="font-size:14px;color:${MUTED}">You will be notified at each stage of the procurement process.</p>
    ${btn('Track Purchase Request', '/finance/purchase-requests')}
  `);
}

// ──────────────────────────────────────────────────────────
// 20. Expense Claim Submitted
// ──────────────────────────────────────────────────────────
export function expenseClaimSubmitted(empName: string, claimId: string, amount: string, category: string, date: string): string {
  return wrap(`
    <p class="category-label">Finance &mdash; Expenses</p>
    <h2>Expense Claim Submitted</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your expense claim has been submitted successfully and is pending review.</p>
    ${detailTable([
      { label: 'Claim ID', value: claimId },
      { label: 'Amount', value: `<strong>AED ${amount}</strong>` },
      { label: 'Category', value: category },
      { label: 'Submitted On', value: date },
      { label: 'Status', value: statusBadge('Pending') },
    ])}
    ${btn('View Claim', '/finance/requests', claimId)}
  `);
}

// ──────────────────────────────────────────────────────────
// 21. Expense Claim Approved / Payment Approved
// ──────────────────────────────────────────────────────────
export function paymentApproved(empName: string, refId: string, refType: string, amount: string, approvedBy: string, date: string): string {
  return wrap(`
    <p class="category-label">Finance</p>
    <h2>Payment Approved</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your <strong>${refType}</strong> has been <strong style="color:#1F6E43">approved for payment</strong>.</p>
    ${detailTable([
      { label: 'Reference', value: refId },
      { label: 'Type', value: refType },
      { label: 'Amount', value: `<strong>AED ${amount}</strong>` },
      { label: 'Approved By', value: approvedBy },
      { label: 'Date', value: date },
      { label: 'Status', value: statusBadge('Approved') },
    ])}
    <p style="font-size:14px;color:${MUTED}">Payment will be processed according to the standard payment cycle.</p>
    ${btn('View Details', '/finance')}
  `);
}

// ──────────────────────────────────────────────────────────
// 22. Invoice Ready
// ──────────────────────────────────────────────────────────
export function invoiceReady(empName: string, invoiceNo: string, amount: string, dept: string, dueDate: string): string {
  return wrap(`
    <p class="category-label">Finance &mdash; Invoices</p>
    <h2>Invoice Ready</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>A new invoice is now available in the ERP system.</p>
    ${detailTable([
      { label: 'Invoice Number', value: invoiceNo },
      { label: 'Amount', value: `<strong>AED ${amount}</strong>` },
      { label: 'Department', value: dept },
      { label: 'Due Date', value: dueDate },
      { label: 'Status', value: statusBadge('Pending') },
    ])}
    ${btn('View Invoice', '/finance/receivables')}
  `);
}

// ──────────────────────────────────────────────────────────
// 23. Asset Request Submitted
// ──────────────────────────────────────────────────────────
export function assetRequestSubmitted(empName: string, requestId: string, assetCat: string, qty: number, purpose: string, date: string): string {
  return wrap(`
    <p class="category-label">Asset Management</p>
    <h2>Asset Request Submitted</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your asset request has been submitted successfully and is pending review.</p>
    ${detailTable([
      { label: 'Request ID', value: requestId },
      { label: 'Asset Category', value: assetCat },
      { label: 'Quantity', value: String(qty) },
      { label: 'Purpose', value: purpose },
      { label: 'Submitted On', value: date },
      { label: 'Status', value: statusBadge('Pending') },
    ])}
    ${btn('View Request', '/assets/requests', requestId)}
  `);
}

// ──────────────────────────────────────────────────────────
// 24. Asset Request Approved
// ──────────────────────────────────────────────────────────
export function assetRequestApproved(empName: string, requestId: string, assetCat: string, approvedBy: string): string {
  return wrap(`
    <p class="category-label">Asset Management</p>
    <h2>Asset Request Approved</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your asset request has been <strong style="color:#1F6E43">approved</strong>. The asset management team will process the issuance.</p>
    ${detailTable([
      { label: 'Request ID', value: requestId },
      { label: 'Asset Category', value: assetCat },
      { label: 'Approved By', value: approvedBy },
      { label: 'Status', value: statusBadge('Approved') },
    ])}
    ${btn('View Status', '/assets/requests', requestId)}
  `);
}

// ──────────────────────────────────────────────────────────
// 25. Asset Return Reminder
// ──────────────────────────────────────────────────────────
export function assetReturnReminder(empName: string, assetName: string, assetTag: string, dueDate: string): string {
  return wrap(`
    <p class="category-label">Asset Management</p>
    <h2>Asset Return Reminder</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>This is a reminder that the following asset is due for return.</p>
    ${detailTable([
      { label: 'Asset Name', value: assetName },
      { label: 'Asset Tag', value: assetTag },
      { label: 'Due Return Date', value: dueDate },
      { label: 'Status', value: statusBadge('Overdue') },
    ])}
    ${infoCard('Please return the asset to the Asset Management team by the due date to avoid any penalties.')}
    ${btn('View Asset Details', '/assets')}
  `);
}

// ──────────────────────────────────────────────────────────
// 26. Warranty Expiry
// ──────────────────────────────────────────────────────────
export function warrantyExpiry(empName: string, assetName: string, assetTag: string, expiryDate: string, daysLeft: number): string {
  const color = daysLeft <= 30 ? '#b83128' : '#914103';
  return wrap(`
    <p class="category-label">Asset Management</p>
    <h2 style="color:${color}">Warranty Expiry Alert</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>The warranty for the following asset is expiring soon.</p>
    ${detailTable([
      { label: 'Asset Name', value: assetName },
      { label: 'Asset Tag', value: assetTag },
      { label: 'Warranty Expiry', value: expiryDate },
      { label: 'Days Remaining', value: `<span style="color:${color};font-weight:700">${daysLeft}</span>` },
    ])}
    <p style="font-size:14px;color:${MUTED}">Please arrange for any warranty claims or service contracts before the expiry date.</p>
    ${btn('View Asset', '/assets')}
  `);
}

// ──────────────────────────────────────────────────────────
// 27. Vehicle Booking Confirmed
// ──────────────────────────────────────────────────────────
export function vehicleBookingConfirmed(empName: string, bookingId: string, vehicle: string, date: string, time: string, dept: string): string {
  return wrap(`
    <p class="category-label">Administration &mdash; Vehicles</p>
    <h2>Vehicle Booking Confirmed</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your vehicle booking has been <strong style="color:#1F6E43">confirmed</strong>.</p>
    ${detailTable([
      { label: 'Booking ID', value: bookingId },
      { label: 'Vehicle', value: vehicle },
      { label: 'Date', value: date },
      { label: 'Time', value: time },
      { label: 'Department', value: dept },
      { label: 'Status', value: statusBadge('Booked') },
    ])}
    ${infoCard('Please ensure the vehicle is returned on time and in good condition. Report any issues immediately.')}
    ${btn('View Booking', '/requests?mine=1')}
  `);
}

// ──────────────────────────────────────────────────────────
// 28. Meeting Room Booking Confirmed
// ──────────────────────────────────────────────────────────
export function meetingRoomConfirmed(empName: string, room: string, date: string, startTime: string, endTime: string, title: string): string {
  return wrap(`
    <p class="category-label">Administration &mdash; Meetings</p>
    <h2>Meeting Room Booking Confirmed</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your meeting room booking has been <strong style="color:#1F6E43">confirmed</strong>.</p>
    ${detailTable([
      { label: 'Meeting Title', value: title },
      { label: 'Room', value: room },
      { label: 'Date', value: date },
      { label: 'Time', value: `${startTime} &mdash; ${endTime}` },
      { label: 'Status', value: statusBadge('Booked') },
    ])}
    ${btn('View Booking', '/administration/meetings')}
  `);
}

// ──────────────────────────────────────────────────────────
// 29. Visitor Approved
// ──────────────────────────────────────────────────────────
export function visitorApproved(empName: string, visitorName: string, company: string, visitDate: string, purpose: string): string {
  return wrap(`
    <p class="category-label">Administration &mdash; Visitors</p>
    <h2>Visitor Access Approved</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your visitor access request has been <strong style="color:#1F6E43">approved</strong>.</p>
    ${detailTable([
      { label: 'Visitor Name', value: visitorName },
      { label: 'Company', value: company },
      { label: 'Visit Date', value: visitDate },
      { label: 'Purpose', value: purpose },
      { label: 'Status', value: statusBadge('Approved') },
    ])}
    ${infoCard('Please inform your visitor to bring a valid ID for registration at the reception.')}
    ${btn('Open Requests', '/requests?mine=1')}
  `);
}

// ──────────────────────────────────────────────────────────
// 30. Login Alert
// ──────────────────────────────────────────────────────────
export function loginAlert(name: string, username: string, time: string, dept: string, role: string, ip?: string, device?: string): string {
  return wrap(`
    <p class="category-label">Account Security</p>
    <h2>Login Alert</h2>
    <p>Dear <strong>${name}</strong>,</p>
    <p>A login was detected to your ERP account.</p>
    ${detailTable([
      { label: 'User', value: `${name} (${username})` },
      { label: 'Department', value: dept },
      { label: 'Role', value: role },
      { label: 'Time', value: time },
      ...(ip ? [{ label: 'IP Address', value: ip }] : []),
      ...(device ? [{ label: 'Device', value: device }] : []),
    ])}
    <div style="background:#fef2f0;border-radius:8px;padding:12px 16px;margin:16px 0;border-left:4px solid #b83128">
      <p style="font-size:14px;color:#b83128;font-weight:600">If this was not you, please contact IT immediately at it@fujairahadventures.ae.</p>
    </div>
    ${btn('Open the ERP', '/dashboard')}
  `);
}

// ──────────────────────────────────────────────────────────
// 31. New User Created
// ──────────────────────────────────────────────────────────
export function newUserCreated(adminName: string, newUsername: string, newName: string, role: string, dept: string, email: string): string {
  return wrap(`
    <p class="category-label">System Administration</p>
    <h2>New User Created</h2>
    <p>A new system user has been created by <strong>${adminName}</strong>.</p>
    ${detailTable([
      { label: 'Username', value: newUsername },
      { label: 'Name', value: newName },
      { label: 'Email', value: email },
      { label: 'Role', value: role },
      { label: 'Department', value: dept },
      { label: 'Status', value: statusBadge('Active') },
    ])}
    <p style="font-size:14px;color:${MUTED}">Please ensure the new user receives their login credentials securely through the standard onboarding process.</p>
    ${btn('View User Details', '/hr/users')}
  `);
}

// ──────────────────────────────────────────────────────────
// 32. Employee Documents Expiring (HR batch)
// ──────────────────────────────────────────────────────────
export function employeeDocumentsExpiring(empName: string, docs: { name: string; expiryDate: string; daysLeft: number }[]): string {
  const urgentCount = docs.filter(d => d.daysLeft <= 7).length;
  return wrap(`
    <p class="category-label">HR &mdash; Documents</p>
    <h2>Employee Documents Expiring</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>The following documents require renewal attention.</p>
    <div class="details"><table>
      <tr><td style="width:auto;font-size:12px;text-transform:uppercase;color:${MUTED};font-weight:600">Document</td><td style="width:auto;font-size:12px;text-transform:uppercase;color:${MUTED};font-weight:600">Expiry</td><td style="width:auto;font-size:12px;text-transform:uppercase;color:${MUTED};font-weight:600">Days Left</td></tr>
      ${docs.map(d => `<tr><td>${d.name}</td><td>${d.expiryDate}</td><td><span style="color:${d.daysLeft <= 7 ? '#b83128' : d.daysLeft <= 30 ? '#914103' : '#005172'};font-weight:700">${d.daysLeft}</span></td></tr>`).join('')}
    </table></div>
    ${urgentCount > 0 ? `<div style="background:#fef2f0;border-radius:8px;padding:12px 16px;margin:16px 0;border-left:4px solid #b83128"><p style="font-size:14px;color:#b83128;font-weight:600">${urgentCount} document(s) require immediate attention.</p></div>` : ''}
    ${btn('View All Documents', '/hr/self-service')}
  `);
}

// ──────────────────────────────────────────────────────────
// 33. Office Announcement (general broadcast)
// ──────────────────────────────────────────────────────────
export function officeAnnouncement(title: string, bodyText: string, date: string, category: string): string {
  return wrap(`
    <p class="category-label">${category}</p>
    <h2>${title}</h2>
    <p>${bodyText}</p>
    ${detailTable([
      { label: 'Date', value: date },
      { label: 'Department', value: category },
    ])}
    ${btn('View Details', '/notifications')}
  `);
}

// ──────────────────────────────────────────────────────────
// 34. IT Ticket Update (status change)
// ──────────────────────────────────────────────────────────
export function itTicketUpdate(empName: string, ticketNo: string, newStatus: string, updateMsg: string): string {
  return wrap(`
    <p class="category-label">IT Support</p>
    <h2>Ticket Status Update</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your IT support ticket has been updated.</p>
    ${detailTable([
      { label: 'Ticket Number', value: ticketNo },
      { label: 'New Status', value: statusBadge(newStatus) },
    ])}
    ${updateMsg ? infoCard(updateMsg) : ''}
    ${btn('View Ticket', '/it/tickets', ticketNo)}
  `);
}

// ──────────────────────────────────────────────────────────
// ──────────────────────────────────────────────────────────
// Employee Work Reports (My Work Reports)
// ──────────────────────────────────────────────────────────
export function workReportSubmitted(empName: string, reportNo: string, periodType: string, period: string, date: string): string {
  return wrap(`
    <p class="category-label">Work Reports</p>
    <h2>New ${periodType === 'weekly' ? 'Weekly' : 'Monthly'} Report Submitted</h2>
    <p><strong>${empName}</strong> submitted a ${periodType} work report.</p>
    ${detailTable([
      { label: 'Report No', value: reportNo },
      { label: 'Reporting Period', value: period },
      { label: 'Submitted At', value: date },
      { label: 'Status', value: statusBadge('Pending Administration Review') },
    ])}
    <p style="font-size:14px;color:${MUTED}">The report is awaiting review by the Administration Department. Please verify the content and forward it to the assigned Manager.</p>
    ${btn('Review the report', '/my-work-reports?legacy=1')}
  `);
}

export function workReportReturned(empName: string, reportNo: string, period: string, reason: string, returnedBy: string): string {
  return wrap(`
    <p class="category-label">Work Reports</p>
    <h2>Report Returned for Correction</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your work report was returned by the Administration Department (${returnedBy}) and requires corrections.</p>
    ${detailTable([
      { label: 'Report No', value: reportNo },
      { label: 'Reporting Period', value: period },
      { label: 'Status', value: statusBadge('Returned to Employee') },
    ])}
    ${reason ? `<div class="details"><table><tr><td style="width:120px">REASON</td><td>${reason}</td></tr></table></div>` : ''}
    <p style="font-size:14px;color:${MUTED}">Please update the report and resubmit it. Previous review history is preserved.</p>
    ${btn('Open My Work Reports', '/my-work-reports')}
  `);
}

export function workReportForwarded(mgrName: string, empName: string, reportNo: string, periodType: string, period: string): string {
  return wrap(`
    <p class="category-label">Work Reports</p>
    <h2>Report Awaiting Your Approval</h2>
    <p>Dear <strong>${mgrName}</strong>,</p>
    <p>A ${periodType} work report from <strong>${empName}</strong> has been verified by the Administration Department and forwarded to you for final approval.</p>
    ${detailTable([
      { label: 'Report No', value: reportNo },
      { label: 'Reporting Period', value: period },
      { label: 'Status', value: statusBadge('Pending Manager Approval') },
    ])}
    <p style="font-size:14px;color:${MUTED}">Please review the report and approve, reject, or return it for revision.</p>
    ${btn('Review the report', '/my-work-reports?legacy=1')}
  `);
}

export function workReportApproved(empName: string, reportNo: string, period: string, approvedBy: string, date: string): string {
  return wrap(`
    <p class="category-label">Work Reports</p>
    <h2>Work Report Approved</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your work report has been approved by your Manager.</p>
    ${detailTable([
      { label: 'Report No', value: reportNo },
      { label: 'Reporting Period', value: period },
      { label: 'Approved By', value: approvedBy },
      { label: 'Decision Date', value: date },
      { label: 'Status', value: statusBadge('Approved') },
    ])}
    ${btn('Open My Work Reports', '/my-work-reports')}
  `);
}

export function workReportRejected(empName: string, reportNo: string, period: string, rejectedBy: string, reason: string): string {
  return wrap(`
    <p class="category-label">Work Reports</p>
    <h2>Work Report Not Approved</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your work report was reviewed and rejected by your Manager.</p>
    ${detailTable([
      { label: 'Report No', value: reportNo },
      { label: 'Reporting Period', value: period },
      { label: 'Rejected By', value: rejectedBy },
      { label: 'Status', value: statusBadge('Rejected') },
    ])}
    ${reason ? `<div class="details"><table><tr><td style="width:120px">REASON</td><td>${reason}</td></tr></table></div>` : ''}
    <p style="font-size:14px;color:${MUTED}">Please contact your Manager or the Administration Department if you believe this was a mistake.</p>
    ${btn('Open My Work Reports', '/my-work-reports')}
  `);
}

export function workReportManagerReturned(empName: string, reportNo: string, period: string, returnedBy: string, reason: string): string {
  return wrap(`
    <p class="category-label">Work Reports</p>
    <h2>Report Returned for Revision</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>Your work report was returned by your Manager (${returnedBy}) for revision.</p>
    ${detailTable([
      { label: 'Report No', value: reportNo },
      { label: 'Reporting Period', value: period },
      { label: 'Status', value: statusBadge('Returned by Manager') },
    ])}
    ${reason ? `<div class="details"><table><tr><td style="width:120px">REASON</td><td>${reason}</td></tr></table></div>` : ''}
    <p style="font-size:14px;color:${MUTED}">Please revise the report and resubmit it. Your previous submission history remains attached.</p>
    ${btn('Open My Work Reports', '/my-work-reports')}
  `);
}

export function workReportDeadlineReminder(empName: string, periodType: string, period: string, deadline: string, kind: 'approaching' | 'overdue'): string {
  return wrap(`
    <p class="category-label">Work Reports</p>
    <h2>${kind === 'overdue' ? 'Report Overdue' : 'Reporting Deadline Approaching'}</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    ${kind === 'overdue'
      ? `<p>Your ${periodType} work report for <strong>${period}</strong> is <strong style="color:#b83128">overdue</strong>. Please submit it as soon as possible.</p>`
      : `<p>This is a reminder that your ${periodType} work report for <strong>${period}</strong> is due on <strong>${deadline}</strong>.</p>`}
    ${detailTable([
      { label: 'Report Type', value: periodType === 'weekly' ? 'Weekly Report' : 'Monthly Report' },
      { label: 'Reporting Period', value: period },
      { label: 'Deadline', value: kind === 'overdue' ? 'Overdue — submit now' : deadline },
    ])}
    ${btn('Open My Work Reports', '/my-work-reports')}
  `);
}

// My Tasks & Daily Work
// ──────────────────────────────────────────────────────────

export function taskAssigned(empName: string, taskTitle: string, givenBy: string, dueDate: string, priority: string, description: string, taskId = ''): string {
  return wrap(`
    <p class="category-label">My Tasks &amp; Daily Work</p>
    <h2>New Task Assigned</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p><strong>${givenBy}</strong> gave you a new task.</p>
    ${detailTable([
      { label: 'Task', value: taskTitle },
      { label: 'Given By', value: givenBy },
      { label: 'Due Date', value: dueDate || 'No date' },
      { label: 'Priority', value: priority },
    ])}
    ${description ? `<div class="details"><p style="font-size:13px">${description}</p></div>` : ''}
    ${btn('Open My Tasks', '/planner', taskId)}
  `);
}

export function taskDueSoon(empName: string, taskTitle: string, dueDate: string, taskId = ''): string {
  return wrap(`
    <p class="category-label">My Tasks &amp; Daily Work</p>
    <h2>Task Due Soon</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>One of your tasks is due soon.</p>
    ${detailTable([
      { label: 'Task', value: taskTitle },
      { label: 'Due Date', value: dueDate },
    ])}
    ${btn('Open My Tasks', '/planner', taskId)}
  `);
}

export function taskOverdue(empName: string, taskTitle: string, dueDate: string, taskId = ''): string {
  return wrap(`
    <p class="category-label">My Tasks &amp; Daily Work</p>
    <h2>Task Overdue</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>This task is <strong style="color:#b83030">overdue</strong>. Please finish it, or ask your manager for more time.</p>
    ${detailTable([
      { label: 'Task', value: taskTitle },
      { label: 'Due Date', value: dueDate },
      { label: 'Status', value: 'Overdue' },
    ])}
    ${btn('Open My Tasks', '/planner', taskId)}
  `);
}

export function dailyReportMissing(empName: string, date: string): string {
  return wrap(`
    <p class="category-label">My Tasks &amp; Daily Work</p>
    <h2>Daily Work Report Missing</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>You did not submit your daily work report for <strong>${date}</strong> yet. The report is due by 23:00.</p>
    ${detailTable([
      { label: 'Date', value: date },
      { label: 'Deadline', value: '23:00 same day' },
    ])}
    ${btn('Write the daily report', '/planner?legacy=1')}
  `);
}

export function taskComment(empName: string, fromName: string, taskTitle: string, text: string, date: string, taskId = ''): string {
  return wrap(`
    <p class="category-label">My Tasks &amp; Daily Work</p>
    <h2>New Comment on Your Task</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>There is a new comment on <strong>${taskTitle}</strong>.</p>
    <div class="card"><p>${text}</p></div>
    ${detailTable([
      { label: 'Task', value: taskTitle },
      { label: 'Written By', value: fromName },
      { label: 'Date', value: date },
    ])}
    ${btn('Open My Tasks', '/planner', taskId)}
  `);
}

export function dailyReportDecision(empName: string, period: string, decision: 'approved' | 'rejected' | 'returned', decidedBy: string, comment: string): string {
  const title = decision === 'approved' ? 'Daily Report Approved' : decision === 'rejected' ? 'Daily Report Not Approved' : 'Daily Report Returned for Changes';
  return wrap(`
    <p class="category-label">My Tasks &amp; Daily Work</p>
    <h2>${title}</h2>
    <p>Dear <strong>${empName}</strong>,</p>
    <p>${decision === 'approved'
      ? `Your daily work report for <strong>${period}</strong> was approved.`
      : `Your daily work report for <strong>${period}</strong> was ${decision === 'rejected' ? 'not approved' : 'returned for changes'}. Please read the comment and make the corrections.`}</p>
    ${detailTable([
      { label: 'Period', value: period },
      { label: 'Decision', value: decision === 'approved' ? 'Approved' : decision === 'rejected' ? 'Rejected' : 'Returned' },
      { label: 'Decided By', value: decidedBy },
    ])}
    ${comment ? `<div class="details"><table><tr><td style="width:120px">COMMENT</td><td>${comment}</td></tr></table></div>` : ''}
    ${btn('Open my daily reports', '/planner?legacy=1')}
  `);
}

// EXPORT
// ──────────────────────────────────────────────────────────
export const TEMPLATES = {
  requestSubmitted,
  managerApprovalRequired,
  requestApproved,
  requestRejected,
  requestCompleted,
  assetAssigned,
  itTicketCreated,
  itTicketAssigned,
  itTicketResolved,
  itTicketUpdate,
  systemMaintenance,
  leaveApproved,
  leaveCancelled,
  attendanceNotification,
  salarySlipAvailable,
  probationConfirmation,
  documentExpiry,
  employeeDocumentsExpiring,
  passwordReset,
  announcement,
  officeAnnouncement,
  purchaseRequestStage,
  expenseClaimSubmitted,
  paymentApproved,
  invoiceReady,
  assetRequestSubmitted,
  assetRequestApproved,
  assetReturnReminder,
  warrantyExpiry,
  vehicleBookingConfirmed,
  meetingRoomConfirmed,
  visitorApproved,
  loginAlert,
  newUserCreated,
  workReportSubmitted,
  workReportReturned,
  workReportForwarded,
  workReportApproved,
  workReportRejected,
  workReportManagerReturned,
  workReportDeadlineReminder,
  taskAssigned,
  taskDueSoon,
  taskOverdue,
  dailyReportMissing,
  taskComment,
  dailyReportDecision,
};

// ──────────────────────────────────────────────────────────
// My workspace: the daily summary a person turned on
// ──────────────────────────────────────────────────────────
const plainHtml = (value: string) => value.replace(/[&<>"']/g, mark => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[mark]!);

export function dailyUpdates(name: string, rows: { from: string; title: string; confirm: boolean }[], more: number): string {
  return wrap(`
    <p class="category-label">Announcements &amp; Alerts</p>
    <h2>Your updates today</h2>
    <p>Dear <strong>${plainHtml(name)}</strong>,</p>
    <p>These wait for you in the ERP.</p>
    ${detailTable(rows.map(row => ({ label: plainHtml(row.from), value: plainHtml(row.title) + (row.confirm ? ' <strong>(confirm as read)</strong>' : '') })))}
    ${more > 0 ? `<p>And ${more} more.</p>` : ''}
    ${btn('Open my updates', '/notifications')}
    <p>You find them in the ERP under Announcements &amp; Alerts. You can turn this email off on the same page.</p>
  `);
}
