// Public references only. Primary keys and cross-table IDs stay stable.
type NumberField = readonly [series: string, column?: string];
export const operationalNumbers: Record<string, NumberField> = {
  finance_budgets: ['BGT'], purchase_requests: ['PR'], event_finance_advances: ['ECA'], event_finance_bills: ['EBL'],
  projects: ['PRJ', 'projectNumber'], project_tasks: ['TSK'], project_change_requests: ['PCR'],
  events: ['EVT', 'eventNo'], event_requests: ['ER', 'requestNo'], event_budgets: ['EBG', 'budgetNo'],
  event_purchase_requests: ['EPR', 'prNo'], event_expenses: ['EEX', 'expenseNo'],
  event_documents: ['EDOC', 'documentNo'], event_tickets: ['ETKT', 'ticketNo'],
  event_attendees: ['EREG', 'registrationNo'], event_contracts: ['ECT', 'contractNo'],
  event_quotations: ['EQT', 'quotationNo'], event_permits: ['EPM', 'permitNo'],
  event_incidents: ['EINC', 'incidentNo'], event_risks: ['ERSK', 'riskNo'],
  event_bookings: ['EVB', 'bookingNo'], venue_bookings: ['EVB', 'bookingNo'],
  event_logistics: ['ELG', 'logisticsNo'], event_vendors: ['EVND', 'vendorNo'],
  event_approvals: ['EAP', 'approvalNo'], event_sponsors: ['ESPN', 'sponsorNo'],
  event_sponsorships: ['ESPO', 'sponsorshipNo'], event_evaluations: ['EEV', 'evaluationNo'],
  event_feedback: ['EFB', 'feedbackNo'], event_resource_allocations: ['ERA', 'allocationNo'],
  event_resources: ['ERS', 'resourceNo'], venues: ['VEN', 'venueNo'],
  leave_requests: ['HRL'], hr_service_requests: ['HRS'], hr_doc_requests: ['HRD', 'reqNo'],
  hr_grievance_cases: ['HRG'], hr_announcements: ['HRN'], candidates: ['CAN'], job_postings: ['JOB'],
  payroll_runs: ['PAYROLL', 'runNo'], employee_documents: ['EMPD', 'docNumber'],
  tickets: ['ITTK', 'ticketNo'], it_requests: ['ITREQ', 'requestNo'],
  it_change_requests: ['ITCHG', 'changeNo'], it_problems: ['ITPRB', 'problemNo'],
  it_applications: ['ITAPP', 'appNo'], it_releases: ['ITREL', 'releaseNo'],
  it_security_incidents: ['ITSEC', 'incidentNo'], it_vulnerabilities: ['ITVUL', 'vulnNo'],
  it_access_requests: ['ITACC', 'requestNo'], it_access_reviews: ['ITREV', 'reviewNo'],
  it_kb_articles: ['ITKB', 'articleNo'], it_service_items: ['ITCAT', 'catalogueNo'], it_cmdb_items: ['ITCI', 'ciNo'],
  assets: ['AST'], fixed_assets: ['FA', 'assetNo'], asset_requests: ['ASR'],
  asset_transactions: ['ASTX'], work_orders: ['WO', 'woNo'],
  permits: ['PERM'], destinations: ['DEST', 'destNo'], destination_assets: ['DAST', 'assetNo'],
  destination_facilities: ['DFAC', 'facilityNo'], destination_zones: ['ZONE', 'zoneNo'],
  destination_documents: ['DDOC', 'documentNo'], destination_budgets: ['DBGT', 'budgetNo'],
  destination_costs: ['DCOST', 'costNo'], destination_work_orders: ['DWO', 'workOrderNo'],
  contractor_assignments: ['CONA', 'assignmentNo'], inventory_usage: ['INVU', 'usageNo'],
  maintenance_requests: ['MR', 'requestNo'], maintenance_schedules: ['MS', 'scheduleNo'],
  inspections: ['INS', 'inspectionNo'], incidents: ['INC', 'incidentNo'],
  warnings: ['WARN', 'warningNo'], fines: ['FINE', 'fineNo'],
  // Training certificates and invoices carry the numbers of their approved design (FAC-C-26-0001, TINV-26-001).
  training_enrollments: ['TREN'], training_payments: ['TRPAY'],
  admin_letters: ['LTR', 'letterNo'], admin_meetings: ['MOM', 'refNo'], admin_documents: ['ADOC'],
  work_reports: ['WR', 'reportNo'], crm_leads: ['LEAD', 'leadNo'],
  crm_opportunities: ['OPP', 'oppNo'], crm_quotes: ['QTE', 'quoteNo'],
  marketing_requests: ['MKR'], marketing_budgets: ['MKB'], marketing_expenses: ['MKE'],
  surveys: ['SUR'], survey_responses: ['SURR', 'responseNo'],
};

export function operationalSeries(table: string, series: string, row: Record<string, unknown>) {
  if (table === 'admin_letters') {
    // The table has no direction column: the whole letter travels as JSON in `data`.
    let direction = row.direction || row.type;
    try { direction = row.direction || JSON.parse(String(row.data || '{}')).direction || row.type; } catch { /* the columns still count */ }
    return series + (String(direction).toLowerCase() === 'incoming' ? '-IN' : '-OUT');
  }
  return series;
}

export function operationalDocumentDate(row: Record<string, unknown>) {
  return row.issueDate || row.issuedDate || row.date || row.submittedDate || row.createdDate ||
    row.createdAt || row.requestedDate || row.payDate || row.startDate;
}

