# IT operational plan (IT · Reports)

The plan opens in `/it/reports` for IT staff. The old report list is one click away: **All IT reports**.
No new route or menu entry.

## How it works

- **Import plan** (IT manager) reads the plan workbook, English and Arabic sheets together, and shows what it
  found before saving. It stops when the two sheets disagree on a target or weight. The plan itself is never
  written in the code: this repository is public.
- A new import updates the KPIs by number. Entries and proofs stay.
- Each kind of work has its own form (`src/lib/it-plan-rules.ts`, `KINDS`).
- Tickets, requests, new starters, folder access, IT projects, licences and critical incidents come from the
  ERP registers. The rest is typed with proof.
- Proof is a reference, PDF, saved email (.eml, .msg) or photo. **Finished work without proof does not count.**
- Folder access = IT requests whose type names a folder or access permission.
- Critical incidents: zero counts only after the alert log is added.
- Uptime needs the monitoring report of the period; daily checks and backups count missing days as not done.
- A quarter, half-year or year is measured in its last month.
- The plan score uses the weights in the plan. When they do not add up to 100% the page says so.
- Entries are cancelled, not deleted. Target, weight, reason and cancel each write one `it_audit_log` line.

## Data

Additive tables `it_plan_kpis`, `it_plan_records`, `it_plan_files`; own route `/api/it/plan`, IT staff only.
They are not in the `/api/data` bridge on purpose.

## Not built yet

- Word report, its approval and lock. The button is shown disabled with the reason.
- Zabbix and backup email connections: outages and backup results are typed by hand until then.
