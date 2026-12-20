# FAC 360: UI/UX audit, 20 Dec 2026

How the audit was done:
- Every page in the sidebar was opened in Chrome at 1440×900, on a copy of the live database (not the live DB itself).
- Super Admin: 184 pages, each with a screenshot.
- Also run as HR manager (24 pages), Finance manager (16), Exploration staff (14) and Ranger staff (20).
- Measured on every page: horizontal scroll, menus that repeat the sidebar, page titles, cut-off text, text under 12px, emoji icons, text contrast, buttons with no name, KPI card size, empty space, and browser errors.
- Screenshots: `%TEMP%\claude\s\206451515211\scratchpad\audit\admin\` (one per page) and `...\audit\sheets\` (9 pages per sheet).

## A. Problems found in every department

| # | Problem | Where | Severity |
|---|---|---|---|
| A1 | A menu inside the page repeats the sidebar | Administration (7 pages), Marketing (9 pages), plus in-page tab pills in Events, IT, Destination, Exploration and Projects | High |
| A2 | Old page design: no page header bar, no Customise / Refresh / Excel / PDF row, no period filter, a lot of empty space | Strategy (21 pages), Exploration inner pages (12), Destination inner pages (19), Training inner pages (19), Projects inner pages (4), Permits inner pages (7), IT inner pages (5), some HR pages (Payroll & WPS, Service requests, Calendar, Announcements, Executive view) | High |
| A3 | Sample (made-up) data from the prototype shows on real pages | HR Employees (names such as "Priya Nair", "Ravi Pillai" that are not in the DB), and Assets Work orders, Maintenance, Inspections, Warranties, Stock count, Requests and Reports (sample rows such as "Generator G-2 4 faults"). 13 source files under `src/components/proto/generated/` and `hr-proto/generated/` | High (breaks the real-data-only rule) |
| A4 | Figures that disagree | Strategy: the dashboard and KPI catalogue show 208 KPIs, but the KPIs, Annual plan, Strategic, Operational, Struggling and No-readings pages each show 0 | High |
| A5 | The sidebar scrolls | Strategy (21 pages under Daily work: 909px of content in a 529px box), Destination and Training (15 pages each, 30px over) | Medium |
| A6 | Characters and emoji used as icons | ◀ ▶ on 5 calendars; ↕ as the sort icon on 40+ tables (Training, Projects, Permits, HR); 🏛 ✉ 📞 on Strategy organisation; 📊 📁 on KPI readings; 🚀 on the Marketing calendar; 🖨 Print; ⬇ Export; ➕ Add permit; ⚠ and 💰 page titles in Exploration. 55 source files contain emoji | Medium |
| A7 | Every page sends 12 failing (403) requests for staff | The app loads permits, projects, assets, courses, campaigns and social_posts on every page, even for users who aren't allowed to see them. The console fills with errors | Medium |
| A8 | Labels that don't match | HR "Users & departments" opens a page titled "Workforce & pay planning". Exploration and Permits "My budget" says "Enterprise budget (0)" | Medium |
| A9 | Department name cut off in the sidebar card | "Administrative Resou…", "Strategic Planning & P…", "Information Technolo…", "Marketing & Events Of…" | Low |
| A10 | Official KPIs pages: tall cards (218–304px) that only say "No target set · No reading" | All 13 departments | Low |

## B. Measured problems by page

| Page | Problem |
|---|---|
| /hr/leave | Horizontal scroll, 286px |
| /hr/recruitment | Horizontal scroll, 138px |
| /hr/requests | Horizontal scroll, 106px |
| /hr/performance | Horizontal scroll, 31px |
| /hr/budget | Request returns 404 |
| /strategy/kpis-catalogue | Two page titles (two h1) |
| /hr/job-descriptions, /hr/my-job | Low contrast (3.0:1) on the breadcrumb line |
| /exploration/analytics | Low contrast (2.8:1) on the zero numbers |
| /strategy/organization, /strategy/services, /training/reports | 6 or more low-contrast text items |
| KPI cards on Finance, Assets, Strategy, HR Attendance and Job descriptions | Labels cut off with "…" (for example "Not calculated from the quotat…", "Invoice scanning is not built…") |
| Marketing (all pages) | Low contrast on the active tab in the in-page menu |

## C. Departments in order of how much work they need

| Department | Pages | State |
|---|---|---|
| Strategy | 24 | Old design, sidebar scrolls, KPI figures disagree, emoji |
| Exploration | 14 | Inner pages are bare titles with empty space |
| Destination | 20 | Old design with tab pills; mostly empty registers; sidebar scrolls |
| Training | 20 | Old design, ↕ icons, all tables empty; sidebar scrolls |
| Marketing & Events | 19 | Repeated 12-button menu, old design, in-page tabs in Events |
| Administration | 12 | Repeated menu on 7 pages; otherwise new design |
| IT | 7 | In-page tabs and a "Manage IT" toggle, old design |
| Permits | 10 | Old tables with ↕ icons, ➕ emoji |
| Projects | 6 | Old toolbar ("Refresh shared records", "Import browser records") |
| HR | 24 | Mostly new design; 4 pages scroll sideways; sample names on Employees; 5 old pages |
| Assets | 12 | New design, but sample rows from the prototype |
| Finance | 16 | Best state: cut-off KPI labels only |

## D. Proposed fix order

1. Remove the repeated menus (Administration, Marketing) and the in-page tab pills. The sidebar already covers them.
2. Remove the sample data (proto `generated` files) and show only real records, or a clear empty state.
3. Fix the Strategy KPI figures (0 against 208).
4. Move the old-design pages onto the inner-page template that Finance already uses (header, actions, period filter, KPI row, table). Order: Strategy, Exploration, Destination, Training, Marketing/Events, IT, Permits, Projects, HR.
5. Fix the sidebar so it doesn't scroll in Strategy, Destination and Training (group pages better).
6. Replace emoji and characters with Lucide icons. Fix horizontal scroll, contrast and cut-off labels.
7. Load data only for tables the user is allowed to see (no more 403s).
8. Before each department: research the premium ERP equivalent (SAP Fiori, Oracle Redwood, Dynamics 365, Odoo, Workday) and decide what that page needs. Send images to the owner before deploy.
