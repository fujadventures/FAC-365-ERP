# HR: employee profile

Date: 2026-12-23 · Branch: pc-backup · Status: **live on 3404 since 2026-12-23** (backup `data/backups/pre-deploy-2026-12-23b`)

Clicking a person in HR → Employees opens their profile at `/hr/employees?employee=<id>`. It is part of the
Employees page, not a page of its own.

| Piece | File |
|---|---|
| Profile, 12 tabs | `src/components/modules/hr/EmployeeProfileV2.tsx` |
| Add and edit form | `src/components/modules/hr/EmployeeFormV2.tsx` |
| API | `src/app/api/hr/employee-profile/route.ts` (`?id=`, `?summary=1`, `?lists=1`, POST actions) |
| Access, snapshot, actions | `src/lib/hr-profile.ts` |
| Rules without a database | `src/lib/hr-profile-rules.ts` |
| Styles | the `ep-` classes in `src/components/proto-v2/tableCss.ts` |
| Tests | `src/__tests__/HrEmployeeProfile.test.ts` |

Leave, entitlement, review and attendance use HR's existing forms with the person already chosen.

## Data

Two new tables, both additive (`ensureHRSchema` in `db.ts`): `hr_employee_profiles` (one row of extra details per
person) and `hr_employee_records` (training, notes and job history). They are left out of `/api/data` on purpose:
only the profile route reads them. Removing a course hides it; the row stays.

## Who sees what (checked on the server)

| | HR | The employee | Their manager | Finance payroll |
|---|---|---|---|---|
| Job, attendance, leave, reviews | yes | yes | yes | no |
| Date of birth, Emirates ID, papers, emergency contact | yes | yes | no | no |
| Salary and bank | yes | released months | no | yes |
| HR notes | yes, not about themself | no | no | no |
| Edit | yes | asks HR | no | no |

The audit log names the fields that changed, never their private values.

## Known limits

- Staff outside HR cannot open any HR page: the app sends them to their home page. The server already allows an
  employee their own profile and a manager their team's; a link for them belongs in My workspace.
- The asset register writes holders in Arabic, so held assets show once the person's Arabic name is filled in.
- Pension and end-of-service figures are not shown: HR has not confirmed the rules.
- Papers count as expiring 60 days before their date.
