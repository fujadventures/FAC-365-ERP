# Department dashboards: plan (19 Dec 2026)

**Look:** ഓരോ department dashboard-ഉം Home dashboard പോലെ തന്നെ ഇരിക്കും ("Welcome back, Super Admin" page, `design-previews/home-dashboard-apple.html`). Glass top bar, header, alert bar, 7 KPI tiles, moss "My work" card, Needs your decision, Quick actions, പിന്നെ താഴെ charts / lists.

**ഉള്ളടക്കം:** ഓരോ department-ന്റെയും KPIs, decisions, quick actions, charts ആ department-ന്റെ ജോലിയിൽ നിന്നാണ്. ഇവ desktop-ലെ `erp design` folder-ലെ ആ department-ന്റെ prototype-ൽ നിന്ന് എടുത്തതാണ്. എല്ലാ figures-ഉം ERP database-ലെ real data-യിൽ നിന്ന്. Data ഇല്ലാത്തത് ഊഹിച്ച് കാണിക്കില്ല.

**Data status key:**
- ✅ Real data ഉണ്ട്
- ⚪ Table ഉണ്ട്, പക്ഷേ ഇപ്പോൾ empty. Data ചേർക്കുമ്പോൾ dashboard തനിയെ നിറയും. അതുവരെ 0 അല്ലെങ്കിൽ "None yet" കാണിക്കും.
- ❌ ERP-ൽ ഈ data ഇല്ല. പകരം വെക്കുന്നത് താഴെ എഴുതിയിട്ടുണ്ട്.

Every dashboard keeps the same parts as Home: header with period / fiscal year / Refresh / Excel / PDF, alert bar, 7 KPIs, My work card, Needs your decision, Quick actions, then 3–4 panels and an "Upcoming deadlines" list with the mini calendar.

---

## 1. Organization (whole centre)
**Already done**: this is the Home dashboard itself (Super Admin / Manager). No new build. It will link to every department dashboard below.

## 2. My workspace (every employee)
| Part | Content | Data |
|---|---|---|
| KPIs | Open tasks · Due today · Overdue · My requests · Leave days left · Letters to read · Work reports due | ✅ my_tasks, requests, leave_requests · ⚪ leave_balances, work_reports |
| Alert | My overdue tasks or requests returned to me | ✅ |
| Needs your decision | Items waiting for me (if I approve anything) | ✅ |
| Quick actions | New request · Apply leave · Work report · My letters · Calendar · Sticky notes | ✅ |
| Panels | My tasks (Today / Week / All) · Where my requests are (approval chain steps) · Month calendar · Upcoming deadlines | ✅ |

## 3. Finance
| Part | Content | Data |
|---|---|---|
| KPIs | Approved budget · Open commitments (LPOs) · Actual spending · Available budget · Cash position · Payables due · Purchase requests waiting | ✅ finance_budgets, lpos, purchase_requests, supplier_invoices, bank_accounts |
| Alert | Budget lines over 90% used, invoices past due | ✅ |
| Needs your decision | Purchase requests, LPOs, supplier invoices, budget transfers, payments to approve | ✅ |
| Quick actions | Purchase request · Record payment · Supplier invoice · Open budget · Budget transfer · Reports | ✅ |
| Panels | Spend vs budget by department · Purchase orders by month · Recent finance activity (table) · Upcoming deadlines (finance calendar) | ✅ |
| Prototype parts replaced | Receivables aging → **Payables aging** (no customer invoices in ERP ❌). Month-end close checklist ⚪ empty, shown when used |

## 4. HR
| Part | Content | Data |
|---|---|---|
| KPIs | Employees · Present today · On leave · Open vacancies · Requests waiting · Documents expiring · Reviews due | ✅ employees, attendance, leave_requests, job_postings, hr_service_requests, employee_documents, performance_reviews |
| Alert | Visas / documents expiring in 7 days | ✅ |
| Needs your decision | Leave requests, HR service requests, candidate offers | ✅ |
| Quick actions | Add employee · Approve leave · Attendance · Post a job · Service letters · Reports | ✅ |
| Panels | Attendance by day (6-week heatmap) · Headcount by department · Leave taken by type · Leave requests list | ✅ |

## 5. Projects
| Part | Content | Data |
|---|---|---|
| KPIs | Active projects · Tasks done · Overdue tasks · Milestones due · Budget used · Change requests · Reviews open | ✅ projects, project_tasks, project_costs, project_reviews, project_approvals · ⚪ project_change_requests |
| Needs your decision | Project approvals, change requests, review sign-offs | ✅ |
| Quick actions | New project · Add task · Change request · Gantt · Reports · Calendar | ✅ |
| Panels | Project timeline (progress vs plan) · Tasks planned vs done per week · Next milestones · Budget by project | ✅ (only 1 project today, so panels will be small) |

## 6. Assets
| Part | Content | Data |
|---|---|---|
| KPIs | Total assets · In service · Under maintenance · In storage · Utilisation · Open work orders · Requests waiting | ✅ assets (1,360), work_orders, asset_requests |
| Alert | Assets out of service, maintenance overdue | ✅ |
| Needs your decision | Asset requests, disposals, work orders to assign | ✅ · ⚪ asset_disposals |
| Quick actions | Register asset · Assign · Move · Maintenance · Dispose · Report | ✅ |
| Panels | Inventory by category · Asset status · Maintenance schedule · Recent asset activity (table) | ✅ assets, asset_audit_log · ⚪ maintenance_schedules, warranties |

## 7. IT
| Part | Content | Data |
|---|---|---|
| KPIs | Open IT requests · Breached SLA · Due today · IT assets · Laptops assigned · Access requests · Resolved this month | ✅ requests sent to IT, assets (IT category), it_sla_policies · ⚪ tickets, it_access_requests |
| Prototype parts replaced | System uptime %, backups, Wi-Fi health ❌: ERP does not monitor servers. Replaced with request and SLA figures above |
| Needs your decision | IT requests and access requests to approve | ✅ / ⚪ |
| Quick actions | New ticket · Assign · Access request · IT assets · Reports · Settings | ✅ |
| Panels | Requests opened vs resolved · SLA met by priority · Open requests closest to breaching (table) · Upcoming deadlines (licences, certificates ⚪) | ✅ / ⚪ |

## 8. Marketing
| Part | Content | Data |
|---|---|---|
| KPIs | Active campaigns · Campaign budget · Campaign spend · Approvals waiting · Content requests · Design requests · Posts scheduled | ✅ campaigns, marketing_approvals · ⚪ marketing_requests, marketing_budgets, social_posts |
| Prototype parts replaced | Reach, leads, bookings, return on spend ❌: no social/ads link in ERP. Shown only after a social integration exists |
| Needs your decision | Campaign and content approvals, media buys | ✅ |
| Quick actions | New campaign · Content request · Design request · Calendar · Gallery · Reports | ✅ |
| Panels | Campaign activity · Budget by campaign · Content pipeline (briefed → scheduled) · Upcoming deadlines | ✅ / ⚪ |

## 9. Events
| Part | Content | Data |
|---|---|---|
| KPIs | Upcoming events · Events this month · Approvals waiting · Event budget · Spent · Milestones due · Post-event reports due | ✅ events (8), event_milestones (48), event_approvals, event_finance_* |
| Alert | Milestones overdue, events over budget | ✅ |
| Needs your decision | Event approvals, advances, LPOs, bills | ✅ |
| Quick actions | New event · Planning · Expenses · Vendors · Calendar · Reports | ✅ |
| Panels | Next events cards (date, venue, status) · Budget by event (spent vs approved) · Milestones this week · Upcoming deadlines | ✅ |
| Prototype parts replaced | Registrations and satisfaction ⚪ (event_attendees, event_feedback empty). Permits ⚪. Shown once used |

## 10. Destinations
| Part | Content | Data |
|---|---|---|
| KPIs | Sites open · Inspections due · Open incidents · Fines issued · Rangers on duty · Work orders · Warnings | ⚪ **all empty today** |
| Needs your decision | Incident reports, fines, work orders | ⚪ |
| Quick actions | Log incident · Inspection · Fine · Rangers · Sites · Reports | ✅ |
| Panels | Site status cards · Incidents and safety · Sites table · Rangers on duty | ⚪ |
| Note | ⚠️ The Destinations pages today use **sample data from code**, not the database. The new dashboard will show real (empty) figures until staff enter sites, rangers and inspections. Visitors per month ❌ (no visitor counts in ERP) |

## 11. Exploration
| Part | Content | Data |
|---|---|---|
| KPIs | Expeditions · Participants · Open risks · Equipment ready · Routes surveyed · Guides | ⚪ / ❌ **no database tables for expeditions** (only `trails`, empty) |
| Note | ⚠️ Exploration has no saved data in ERP yet. Two options: (a) show the dashboard with empty states, or (b) first add expedition records to the database. Needs your decision |

## 12. Strategy
| Part | Content | Data |
|---|---|---|
| KPIs | Strategic goals · Initiatives · On track · At risk · Behind · KPIs updated · Performance % | ⚪ strategy_goals, strategy_initiatives, strategy_kpis **all empty** |
| Needs your decision | Initiative stage-gates, late KPI updates | ⚪ |
| Panels | Balanced scorecard · Initiative status · KPIs off target (table) · Upcoming deadlines | ⚪ |
| Note | ⚠️ Strategy pages today read **sample data from code**. Real figures appear once Strategy enters goals and KPIs |

## 13. Training
| Part | Content | Data |
|---|---|---|
| KPIs | Courses · Batches running · Students · Completion % · Certificates expiring · Training hours · Training budget used | ⚪ training_* **all empty** |
| Needs your decision | Enrolments, external courses, trainer requests | ⚪ |
| Panels | Sessions this week · Certificates expiring · Training hours by type · Skills coverage | ⚪ |
| Note | ⚠️ Training pages today use **sample data from code** |

## 14. Administration
| Part | Content | Data |
|---|---|---|
| KPIs | Active users · Roles · Letters this month · Letters to sign · Meetings · Action items open · Locked accounts | ✅ erp_users, erp_roles, admin_letters (48), admin_meetings (80), admin_audit_logs |
| Needs your decision | Letters to sign, access requests | ✅ |
| Quick actions | New letter · Create user · Manage roles · Meetings · Audit log · Reports | ✅ |
| Panels | Letters handled per month (in / out) · Meetings this month · Recent system activity · Upcoming deadlines | ✅ |
| Note | Admin dashboard is in the prototype style today; it moves to the Home look like all others |

## 15. Services
| Part | Content | Data |
|---|---|---|
| KPIs | Open service requests · Waiting approval · Overdue · Completed this month · Average time · Most-used service · My requests | ✅ requests, hr_service_requests |
| Needs your decision | Service requests waiting for me | ✅ |
| Quick actions | New request · Service catalogue · My requests · Approvals · Reports | ✅ |
| Panels | Requests by service type · Open by department · Oldest open requests (table) | ✅ |

---

## How it gets built
1. **One shared template** from the Home dashboard. Each department only gives its list of KPIs, decisions, quick actions and panels. Same look everywhere; a fix in one place fixes all 15.
2. **One server endpoint per department** that reads its real tables (like `/api/dashboard/home`).
3. Tests for every department's figures.
4. Check on the test server with a copy of live data: English and Arabic, 1440 and 1366 screens, no empty space.
5. Show screenshots → owner OK → deploy.

**Order (most real data first):** Assets → Events → HR → Finance → Administration → Services → My workspace → Projects → IT → Marketing → Destinations → Strategy → Training → Exploration.

## Open decisions for the owner
1. Destinations, Strategy, Training, Exploration have **no real data** today (their pages show sample data from code). Build their dashboards with empty states now, or wait until data is entered?
2. Exploration has no expedition tables at all. Add them (new work), or leave Exploration for later?
3. Where the prototype shows numbers the ERP cannot measure (IT uptime, marketing reach/leads, visitors), the plan uses the replacements above. OK?

## The TV screen (2026-12-28)

- Tools & Services, "TV screen" (`/tv`, `/tv/<department>`): a full-screen view for a wall screen. The dashboards themselves did not change.
- It uses the figures and access check of the department dashboard (`?view=tv`) and shows only the cards and panels listed in `src/lib/dept-dash/tv.ts`: no names, money or requests. Finance has no TV screen.
- Pages turn every 30 seconds and figures reload every minute; the age turns red after 3 minutes. A sign-in lasts 12 hours. Use an account with little access on the TV.
