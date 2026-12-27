# Organization V2 Implementation Plan

**Goal:** rebuild the 7 approved Organization inner pages on real records.
**Spec:** `docs/opencode-organization-brief.md` + the 7 HTML files in `01-Organization` + `docs/page-registry.md`.
**Pattern:** the same as Services: `/api/org/pages` (read), `/api/org/<area>` (one command per POST), `org-rules.ts` (pure), `org-server.ts`, `org-commands.ts`, `org-jobs.ts`, `useOrg.tsx`, one `PageV2` config per page.

## Global constraints

- Additive schema only. Exactly one audit line and one activity line per change. Replayed `operationId` changes nothing.
- The decision is always made by the owning module's own API. The inbox only calls it.
- Nobody decides their own record, nor one of the person they cover for.
- Existing `/api/sync/requests`, `/api/approvals/*`, finance routes and the Marketing hand-over keep working.
- Values set by the design: approve many under AED 5,000; budget warning 90 %, stop 100 %; transfer inside a department up to AED 20,000 needs Finance only, everything else Finance and the General Manager. They are settings, not fixed numbers.
- Escalation days come from the approved reminder rules (today 5 working days, not the 3 in the design note). The page shows the saved value.

## Decisions

1. **Delegation limits live in one place, the approval engine.** `approval_delegations` gets `covers`, `amount_limit`, `kind`, `accepted_at`, `message`, `leave_id`. A row made before this change counts as accepted.
   - `pickApprover(actor, allowed, owners, item?)`: a delegation that covers everything works as today. A limited one is used only when the item is known and covered: the engine finds the item in the absent person's own inbox by id, so no caller has to know amounts. An unknown item is refused (closed by default). Read-only callers pass `'reading'`.
   - A new delegation starts to work when the delegate accepts it.
   - Not covered (over the limit, wrong type): the item goes to the absent person's manager.
   - The same lookup serves one reassigned item and an escalated item.
2. **`buildInbox` moves to `src/lib/approval-inbox.ts`** (the route keeps its answer) and also lists requests, budget transfers, catalogue services and Administration letters.
3. **Decision ledger** (`org_records`, kind `waiting`): every item seen waiting, who holds it, since when; when it leaves every inbox the ledger looks up the decision in the audit log. It feeds Waiting for others, Approved, Average decision time, Approval times and Approvals waiting per department. It starts empty on the day it goes live.
4. **Requests stay in the `requests` table with the same field names.** New fields: `serviceId`, `answers`, `steps`, `waitingFor`, `waits`, `rating`. Old statuses map to the design's names (`requestStage`). The old LPO/invoice screen stays at `/requests?legacy=1` for records that hold LPO data (same way Finance keeps its old request screen).
5. **Catalogue** starts from the category lists people already pick from (`REQ_CATEGORIES`), imported once as Live with no service level. A service level is set by the department head and approved by Strategy.
6. **Budget Control** reads `finance_budgets`; a transfer is applied to the two lines in one transaction with two `finance_budget_history` rows and a raised version, so a stale browser cannot write the old amounts back.
7. **Department Status** is worked out from budget, Strategy KPIs and risks, the ledger and late requests. The daily job keeps one copy per month for "Compare with last month".
8. **Reports**: the six of the design plus the eight lists of the old page, run on the server, kept as runs, downloaded as Excel or PDF, sent on schedule to the owner as a notification.
9. **Navigation**: `organization-navigation.ts`; organisation managers get an Organization group (8 pages); staff keep Requests, Service Catalogue and Out of Office in their tools; managers also Department Status and Reports for their own department.
10. `/kpi` opens Department Status (staff: My job, where their own KPIs are); `/official-letters` opens Administration, Outgoing. Old components stay in the code.

## Added after the review

- Order: inbox library with its gaps first, then the engine, then the existing tests, then tables and commands, then pages.
- Items are matched on module + kind + id, everywhere. Each kind says whether it is money; money with no known amount is refused for a limited delegate and left out of "Approve selected".
- Kinds that need an answer (permit fee, class of an enrolment, appeal) offer only "Open in module".
- Limits and acceptance also reach requests (`actingProfiles`), HR (`coverHrScopes`), work reports, `/api/data` and `auth.ts`; a reassigned item opens the department's service for its holder.
- Escalated: the manager above sees it and may reassign it. Signing for the absent seat is not given to somebody who signs later on the same record. The top manager's own items stay with them.
- `request-access.ts` protects `steps`, `waitingFor`, `waits`, `serviceId`, `rating`. A new request posted by the old route cannot carry approvals.
- Categories that already have their own register (leave, purchases, petty cash, events, courses, IT, assets) become catalogue entries that open that page.
- One figure for committed; a paid LPO that is not in `spent` is shown as "paid, not posted".
- The 100 % stop is enforced where an LPO is made (`/api/finance/workflow`) and in the purchase approval.
- The ledger is written by the job, holds several holders per item, leaves out Super Admin, and says "Result not recorded" when the audit log has no answer.
- One out-of-office form: `openOutOfOffice` opens the new page's form. Dates use the Dubai day.

## Tasks

1. Rules (`org-rules.ts`) with tests: coverage, delegation stage, request stage and clock, budget figures, transfer route, department status.
2. Engine: columns, acceptance, coverage, reassign, escalation; callers pass the item id. Tests: over the limit refused, unknown item refused, leave only, own record, not accepted yet, reassigned item once.
3. Inbox library, ledger, decision calls per kind.
4. Tables, server, commands, jobs; tests for every command including refusals and replay.
5. Seven pages, navigation, redirects, access lists.
6. tsc, full suite against the baseline (46 known failures), build into `.next-check-projects`.
7. Browser check on the copy database: every page, button, form, tab, view, role; neighbours: Finance Budgets and Purchases, HR Leave, Marketing hand-over, Dashboard, department approvals.
8. Registry, `docs/organization-v2.md`, memory, ledger.

## Review focus

- A limited delegate using a department page's own Approve button, not the inbox.
- A leave-only delegate opening Finance data.
- Two people approving the same transfer at once; money moved out of a line after the transfer was asked.
- A request returned to the requester near its due date: the clock must stop and start again.
- An old request without any of the new fields.
