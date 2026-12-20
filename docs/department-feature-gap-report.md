# FAC 360: each department's real work vs. premium ERPs

19 December 2026. Read-only check of the live ERP (about 170 inner pages, every department) and of the database copy (284 tables). Nothing in live was changed.

**Compared against:** SAP S/4HANA, Oracle Fusion Cloud (ERP + HCM), Microsoft Dynamics 365, Workday, Oracle NetSuite, IFS Cloud, Infor CloudSuite, Odoo, Sage Intacct, and ServiceNow. Specialist leaders were used for the work the big ERPs do not cover: IBM Maximo (assets), Cvent (events), SAP SuccessFactors Learning (training), ClearPoint / Spider Impact (strategy), and park, ranger and permit systems (destinations, services).

## 1. Answer first

- **The pages already do different work per department.** The new styling only made the frame the same: title, KPI tiles and cards. SAP Fiori, Oracle Redwood and Dynamics 365 all keep one frame across every module on purpose. What must differ, and does differ, is the work inside each page: the columns, the actions, the steps and the rules.
- **Three pages only look like they work.** These must be fixed before any new feature:

  | Department | Problem | Why it matters |
  |---|---|---|
  | Services (Permits) | Permits, guides, tourism companies, government requests and complaints come from sample rows written in the code (`SEED_PERMITS`, `SEED_GUIDES`…). The `permits` table has 0 rows. | A new permit typed in is not saved for others. The figures are not real. |
  | Exploration | Missions, sites, petroglyphs, field reports, media, team, warnings and fines are saved only in that person's browser (`localStorage`). | Another user or another PC never sees them. Clearing the browser loses them. |
  | Marketing & Events Office dashboard (sidebar) | Opened the public website page instead of the ERP. | Fixed in this round, not yet live. |

- **Departments with no data yet:** Destinations, Training, Strategy, IT and Services have complete page sets, but their tables are empty. This is data entry, not a missing feature.

## 2. Department by department

Legend: **Must** = premium ERPs treat it as core for this work. **Should** = clear value. **Later** = nice to have.

### Finance (Financial Resources)
**Today:** budgets, purchase requests to LPOs, payables, suppliers, receivables, banking and petty cash, event finance, general ledger, VAT, fixed assets, statements, approvals.

| Priority | Missing compared with SAP / Oracle / NetSuite / Sage Intacct |
|---|---|
| Must | **UAE e-invoicing readiness.** The UAE Ministry of Finance is rolling out e-invoicing and approved SAP as an e-invoicing provider in April 2026. Check whether FAC, as a government entity, falls in scope and when. |
| Must | **Bank reconciliation** with a statement import and auto-match. The `bank_statements` and `statement_lines` tables exist but are empty. |
| Must | **Three-way match** (LPO ↔ goods receipt ↔ supplier invoice) before payment, plus a goods-received note step. |
| Should | Period close checklist. The `finance_close_checklist` table exists but is empty. |
| Should | Budget versions and forecast (original / revised / forecast) with variance alerts. |
| Should | Cash-flow forecast for the next 90 days from LPOs and payables. |
| Later | Recurring journals; intercompany entries if FAC has related entities. |

### Human Resources
**Today:** employees, users and departments, documents, attendance (Biocloud sync), leave, recruitment, onboarding, performance, service and document requests, grievances, WPS and salary structures, announcements, an executive view showing visa, Emirates ID and passport expiry.

| Priority | Missing compared with Workday / SAP SuccessFactors / Oracle HCM |
|---|---|
| Must | **Payroll run that produces the WPS SIF file.** The `payroll_runs` and `payslips` tables are empty, so salary structures exist but no monthly run happens. |
| Must | **End-of-service gratuity** and leave-salary accrual calculation (UAE labour or federal HR rules). |
| Must | **Employee self-service** for payslips, leave balance and letters in one place, with leave balances computed. `leave_balances` is empty. |
| Should | Org chart and position management (positions, grades, vacancies tied to budget). |
| Should | Mandatory training and licence tracking per employee, linked to Training certificates. |
| Should | Probation tracking and contract renewal alerts. |
| Later | Succession planning; engagement surveys (the survey tables exist). |

### Administration (Administrative Resources)
**Today:** outgoing, incoming and official letters, approvals with delegation and SLA, meetings, documents, records and retention, search and reports. This is the most complete department.

| Priority | Missing compared with UAE government correspondence systems (Digital Dubai, FAHR) and Oracle / SAP document management |
|---|---|
| Must | **UAE PASS digital signing** of letters. The button exists; confirm the real integration and not only the screen. |
| Should | Incoming-letter scanning with OCR and auto-fill (sender, subject, date). |
| Should | Meeting minutes with action items that turn into tasks and are tracked to closure. `admin_action_items` is empty. |
| Later | Board and committee resolutions register. |

### Assets (Asset Management)
**Today:** 1,360 assets, requests, work orders, maintenance, inspections, warranties, stock count, disposal, approvals, reports.

| Priority | Missing compared with IBM Maximo / IFS / SAP EAM |
|---|---|
| Must | **Preventive maintenance plans** that create work orders by date or by meter reading. The `maintenance_plans` and `asset_meter_readings` tables exist but are empty. |
| Must | **Depreciation run** posted to Finance. `depreciation_runs` is empty, and Finance → Fixed assets is not linked to the 1,360-asset register. |
| Should | QR or barcode labels plus mobile scan to check, move or audit an asset (the stock count is ready for this). |
| Should | Asset check-out and booking (vehicles, equipment). `asset_bookings` exists but is empty. |
| Later | Condition and risk scoring to prioritise replacement. |

### Events (Event Management)
**Today:** events, planning and milestones, requests, approvals, event finance (advances, LPOs, bills), reports, settings.

| Priority | Missing compared with Cvent and similar event platforms |
|---|---|
| Must | **Registration and attendee check-in** (QR badge, capacity). The `event_attendees` and `event_checkins` tables are empty and not on any page. |
| Must | **Run sheet / run of show** and a safety checklist per event. The `event_run_sheets` and `event_safety_checklists` tables exist but are not used. |
| Should | Vendor and sponsor management with contracts. The `event_vendors`, `event_sponsors` and `event_contracts` tables are empty. |
| Should | Post-event survey to attendees, linked to the existing survey engine. |
| Later | Ticketing and online payment. |

### Marketing
**Today:** campaigns, social media, content calendar, requests, gallery with usage rights, budget, expenses, approvals, vendors, reports.

| Priority | Missing compared with Dynamics 365 Marketing / HubSpot |
|---|---|
| Should | Social account connection to publish and schedule real posts. `social_accounts` is empty, so posts are recorded but not sent. |
| Should | Campaign results (reach, leads, cost per lead) brought in from the platforms. |
| Later | Brand asset approval with version history. |

### Projects
**Today:** projects, my work, approvals, reports, a Gantt chart, change requests, project budget.

| Priority | Missing compared with Oracle Projects / Dynamics 365 Project Operations |
|---|---|
| Must | **Milestone and deliverable sign-off** plus a risk and issue log per project. |
| Should | Resource plan (who works on what and for how many hours) and timesheets. |
| Should | Earned value (planned vs. actual cost and progress). |

### IT (Information Technology)
**Today:** service desk tickets, IT assets and software licences, security and access, projects and changes, reports. The database already has tables for problems, CMDB, knowledge base, SLA, releases and vulnerabilities, but they are empty and some have no page.

| Priority | Missing compared with ServiceNow ITSM |
|---|---|
| Must | **SLA timers** on tickets (first response and resolution) with breach alerts. Four SLA policies exist; check that the clock really runs. |
| Must | **Service catalogue** for employees: request laptop, access or email through one form with approval. |
| Should | Knowledge base articles shown when someone opens a ticket. |
| Should | Problem management (root cause for repeat incidents) and a change calendar. |
| Later | CMDB relationships (which server runs which system). |

### Services (Permits Unit)
**Today:** permits, event permits, guides, tourism companies, government requests, complaints. All of it is sample data (see section 1).

| Priority | Missing compared with government licensing and permit platforms (NIC / Tyler, Accela) |
|---|---|
| Must | **Save to the database** (the `permits` table) and move the real permits in. |
| Must | **Fee calculation, invoice and payment status** for each permit, with revenue sent to Finance. |
| Must | **Renewal reminders** at 60, 30 and 7 days before expiry, sent to the company. |
| Should | Public application form or portal so companies apply online with documents. |
| Should | Permit certificate PDF with QR verification (the same pattern as the official-letter QR). |
| Should | Guide licence linked to Training certificates (a guide must hold a valid first-aid or guide course). |

### Destinations (Destination Admin)
**Today:** a complete set of 19 pages: registry, rangers and field assignments, maintenance (CMMS), modifications, inspections, assets, finance, documents, warnings, fines, contractors, inventory, incidents with CAPA, reports. All tables are empty.

| Priority | Missing compared with park and ranger systems (California State Parks RMS, King County ranger app) |
|---|---|
| Must | **Mobile ranger app view**: log an incident or fine with a photo and GPS from the field, including offline. |
| Should | **Map (GIS) view** of sites, trails, incidents and warnings. |
| Should | Visitor counts and carrying capacity per site, with a closure trigger. |
| Later | Patrol routes and check-in points. |

### Exploration (Exploration Unit)
**Today:** missions, sites and trails, petroglyphs, field reports, media, team, approvals, analytics. Everything except trails is stored only in the browser.

| Priority | Missing |
|---|---|
| Must | **Database tables** for missions, sites, petroglyphs, field reports and media, so the data is shared and safe. |
| Should | GPS coordinates and map for sites and petroglyphs, plus photo upload stored on the server. |
| Should | Heritage record fields (condition, threat, protection status) for petroglyph documentation. |

### Strategy (Strategic Planning & Performance Office)
**Today:** goals, unit goals, linkage, initiatives, processes, services, KPIs (strategic, operational, struggling, no readings), entering readings with evidence, risks, corrective actions, individual evaluation, templates. The strategy tables are empty.

| Priority | Missing compared with ClearPoint / Spider Impact (balanced scorecard) |
|---|---|
| Must | **Reading reminders** to KPI owners each period, escalating when a reading is late. |
| Should | Strategy map (perspective → goal → KPI → initiative) shown as one picture. |
| Should | Automatic KPI values from other departments (for example, the event count from Events) instead of typing them. |
| Later | Scenario and target modelling. |

### Training (Technical Training Unit)
**Today:** courses, batches, students, enrolments, trainers, classroom and outdoor sessions, attendance, logbook, assessments, competencies, certificates, materials, finance, budget, reports. Everything is empty.

| Priority | Missing compared with SAP SuccessFactors Learning / Cornerstone |
|---|---|
| Must | **Certificate expiry renewal flow**: remind, then auto-enrol in a refresher batch. |
| Should | Online student registration and payment. |
| Should | Certificate verification page for the public (scan the QR to see that it is valid). |
| Later | Online quizzes (the `question_bank` table exists). |

## 3. Features that cross every department

| Priority | Feature | Premium ERP reference |
|---|---|---|
| Must | **Email (and optionally SMS) notifications** for approvals, expiries and SLA breaches, not only in-app. | All ten |
| Must | **One attachment store** with versions. The `attachments` table is empty, so each module handles files on its own. | SAP DMS, Oracle Content |
| Should | **Mobile-friendly field screens** (rangers, inspections, stock count, check-in). | IFS, Maximo Mobile |
| Should | **Scheduled reports by email** (weekly KPI pack to management). | NetSuite, Dynamics |
| Should | **AI assistant answers from real data** ("how many permits expire this month?"). The "Ask FAC assistant" button exists. | SAP Joule, Oracle AI agents, Copilot |
| Later | Power BI or Excel live connection for management. | Dynamics, SAP Analytics Cloud |

## 4. Suggested order

1. Fix the pages that only look like they work: Services saves to the database, and Exploration moves into the database.
2. Do the Must items in the departments that already have real data: Finance (bank reconciliation, three-way match), HR (payroll run plus WPS file, gratuity), Assets (preventive plans, depreciation), Events (check-in, run sheet).
3. Add email notifications across all departments.
4. Do the Must items in the departments that are waiting for data entry: Destinations, Training, Strategy and IT.

## Sources

- [Evaluating today's 10 leading ERP software vendors (TechTarget)](https://www.techtarget.com/enterprise-software/feature/Evaluating-todays-10-leading-ERP-software-vendors)
- [Top 10 ERP systems 2027 (Panorama Consulting)](https://www.panorama-consulting.com/?p=238334)
- [UAE Ministry of Finance approves SAP as e-invoicing service provider (SAP News, April 2026)](https://news.sap.com/mena/2026/04/uae-ministry-of-finance-approves-sap-as-einvoicing-service-provider/)
- [MoF and FAHR federal resource planning project (Oracle Fusion ERP and HCM)](https://mof.gov.ae/en/news/ministry-of-finance-and-federal-authority-for-government-human-resources-partner-to-launch-the-digital-transformation-project-for-federal-resource-planning-systems/)
- [Digital Dubai correspondence service with UAE PASS signing](https://connect.smartdubai.ae/Services/Details/6d58b06d-1bac-4614-a4a1-e76cfd64a629)
- [IBM Maximo asset management](https://www.ibm.com/products/maximo/asset-management)
- [Cvent event management features](https://www.cvent.com/en/event-management-software/features)
- [ServiceNow IT Service Management](https://www.servicenow.com/docs/r/zurich/it-service-management/r_ITServiceManagement.html)
- [SAP SuccessFactors Learning features](https://www.sap.com/mena/products/hcm/corporate-lms/features.html)
- [ClearPoint: best strategy execution software](https://www.clearpointstrategy.com/blog/best-strategy-execution-software)
- [Spider Strategies balanced scorecard software](https://spiderstrategies.com/balanced-scorecard-software)
- [California State Parks records management system](https://www.techwire.net/news/in-budget-proposal-state-parks-seeks-staff-software-renewal-funds.html)
- [King County park ranger app](https://kcemployees.com/2026/02/09/kcit-launches-innovative-app-to-support-dnrp-park-rangers/)
- [Motorola / Spillman licenses and permits module](https://www.motorolasolutions.com:443/content/dam/msi/docs/products/command-center-software/records-and-evidence/commandcentral-analytics/licenses-_-permits.pdf)
