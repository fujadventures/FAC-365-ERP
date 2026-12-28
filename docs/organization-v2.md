# Organization department (V2)

Date: 2026-12-24 · Branch: pc-backup · Status: **built, joined with the dashboards and the IT plan on branch pc-backup-llgaxc (27 Dec 2026), checked on a copy; the owner says it is live (27 Dec 2026)**

Designs: folder `01-Organization` of the approved "erp design" folder. The 7 inner pages run on `PageV2`.
Pages live in `src/components/modules/organization/*V2.tsx`; what they share is in `useOrganization.tsx`.

| Page | Route | Who | Changes go to |
|---|---|---|---|
| Approvals Inbox | `/approvals-inbox` | Everybody, own items | The owning module's own API; `/api/org/reassign`, `/api/org/leave` |
| Out of Office & Delegation | `/delegations` | Everybody | `/api/approvals/delegations` |
| Service Catalogue | `/services-catalogue` | Everybody | `/api/org/services` |
| Requests | `/requests` | Everybody, own and own department | `/api/org/requests` |
| Budget Control | `/budget-management` | Managers | `/api/org/transfers` |
| Department Status | `/department-status` | Managers, own department | read only |
| Reports | `/reports` | Managers, own department | `/api/org/reports` |

`GET /api/org/pages?page=` loads one page. Rules are in `src/lib/org-rules.ts`, reading in `org-server.ts`, changes in `org-commands.ts`,
the list of everything waiting in `approval-inbox.ts`, its history in `org-ledger.ts`, reports in `org-reports.ts`, daily work in `org-jobs.ts`.
New tables and columns are additive. No table and no record was removed.

Older addresses: `/kpi` opens Department Status (staff: My job), `/official-letters` opens Administration, Outgoing.
Requests made before the catalogue, and finance forms, stay in the old screen: `/requests?legacy=1&open=<id>`.

## Rules

- A decision is always made by the module that owns the record. The inbox only calls it. Nobody decides their own record.
- A delegate must accept first. A delegation can cover everything, money up to a limit, or leave only. Above the limit it goes to the next person.
- An item with no decision for 5 working days (the saved reminder rule; the design note says 3) moves up to the next person.
- "Approve selected" takes one type at a time, each under AED 5,000. The amount is a setting.
- A budget transfer inside one department up to AED 20,000 needs Finance only. Anything else needs Finance and the General Manager.
- A purchase is warned at 90 % and stopped at 100 % of its budget.
- A new service and a new service level need the department head, then Strategy.
- Department status is worked out: at risk when over budget or under half of the KPIs on target, watch above 80 % or with late requests.

## New request form (28 December 2026)

One wide window on `/requests` and `/requests?mine=1`, for a new request and for editing one: `RequestForm.tsx`, drawn through `render` of `PageForm` (other forms do not change). Rules: `src/lib/request-form.ts`; approvers and links: `src/lib/request-server.ts`.

- **Service:** search by name (Arabic too), by department, and the ones this person uses most. A service with its own form still opens that form.
- **Questions:** 14 services have starter questions (`STARTERS`). They count until the department head saves the service in the catalogue; from then on the department's own list is used. A star (`Destination*`) marks a question that must be answered; the server checks it too.
- **Priority:** Low, Medium, High, Urgent. Urgent needs a reason, and the approver's alert says it is urgent. The due date does not change.
- **Approval route:** the names of the people who will be asked, the stand-in from an accepted delegation, or "Away until" from approved leave (never which leave).
- **Same request twice:** same person, same service, nearly the same title and still open. The person must tick "This is a different request".
- **Copy:** "Copy an earlier request" in the form, "Ask again" on a finished request (`?copy=<id>`). The date and the files are asked again.
- **Kept text:** what is typed stays in this browser under the person's account (three texts, two weeks, no files). "Save as draft" still stores a real draft.
- **Keep informed:** up to 10 people who may read and comment, and hear when it is sent and done. **Link to:** own projects, assets in their name, own earlier requests.

## Also changed outside Organization

- **Sidebar:** the organization pages come first on Home; departments are in a group below. Somebody who covers for the organization manager gets the icon grid (12 buttons used to overlap).
- **All department approvals:** delegation limits and acceptance are checked in the approval engine, so they also hold on each department's own page.
- **Finance:** the 100 % stop is also checked where an LPO is made.
- **Every PageV2 page:** a bulk action now shows its real result; a link can open one record or the new-record form.
- **New request buttons** open the new form. The old out-of-office window is replaced by the page.
- **Old Requests screen:** a leftover "Debug" box is gone.

## Open points for the owner

| Point | Effect until it is decided |
|---|---|
| The 85 services came from the old request form | All are "Manager, then department head" and have no service level; heads set them |
| 5 days before an item moves up, the design says 3 | 5 days are used |
| Leave without an entitlement record | HR's rule refuses approve and also reject until HR records the entitlement |
| Several departments have no manager login | The organization manager decides for them |
| No KPI readings and few budgets yet | Status shows "—" and "On track" for these departments |
| Decision history starts on the day it goes live | Average decision time and approval reports start empty |

## Arabic

The words of the seven pages are in `src/i18n/organization-ar.ts` and are used only on their addresses; the menu names are used everywhere. `OrganizationArabic.test.ts` fails when a sentence of these pages or a refusal of the server has no Arabic. Titles, names, notes and saved history lines stay as they were typed. Downloaded PDF and Excel files, notifications and the old request screen stay in English. **Open: a person who reads Arabic must check the wording.**
