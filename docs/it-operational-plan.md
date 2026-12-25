# IT operational plan (IT · Reports)

The plan opens in `/it/reports` for IT staff. The old report list is one click away: **All IT reports**.
No new route or menu entry.

## How it works

- **Import plan** (IT manager) reads the plan workbook, English and Arabic sheets together, and shows what it
  found before saving. It stops when the two sheets disagree on a target. The plan itself is never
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
- Each operation has its own mark out of 100: how much of its target was reached. The plan score is the average of the measured ones (owner's decision, 25 Dec 2026). The weight columns of the workbook are not read.
- Entries are cancelled, not deleted. Target, reason and cancel each write one `it_audit_log` line.

## Data

Additive tables `it_plan_kpis`, `it_plan_records`, `it_plan_files`; own route `/api/it/plan`, IT staff only.
They are not in the `/api/data` bridge on purpose.

## Word reports

IT · Reports → **Word reports**. Monthly, quarterly, half-year and yearly, only for a period that has ended.

1. IT makes a draft. Figures and evidence come from the plan; the typed text is optional. A draft always shows the figures of now.
2. The IT manager sends it to one manager. A KPI below target needs its reason first; a KPI without a result needs a clear yes. Sending freezes the figures.
3. That person approves or returns it. They may be outside IT: the page and a menu link open for them, with only the reports sent to them. No signatures.
4. Approval stores the Word file and locks the month. Entries, reasons and cancellations that would change it are refused (409).
5. A correction opens a new version. The approved one stays valid until the new one is approved, then it is kept as Replaced.

- Look (approved 25 Dec 2026): the ERP's KPI cards, lists, colours and icons, and the Almarai font inside the file. One card for each operation, then its work log and evidence. Icons: `node scripts/gen-report-icons.mjs`.
- SLA section: answer and solution times of the tickets against `it_sla_policies`, by priority; cause and fix of late work come from the ticket; availability of network, servers, website and field systems.
  SLA times confirmed by the owner on 25 Dec 2026 (answer / solution, hours): Critical 0.5/4, High 2/8, Medium 8/48, Low 24/120.
- SWOT: required in quarterly, half-year and yearly reports, optional in a monthly one. Strengths and weaknesses are suggested from the results; opportunities, threats and actions (action | who | date) are typed.
- Longer reports take their months from the monthly reports where those exist, and repeat no evidence of them.
- "Word and evidence" is a zip: the Word file and every original proof, one folder for each KPI.
- The browser draws the first 3 pages of PDF and photo proofs for the Word file. A file that cannot be drawn is listed by name.
- Code: `it-plan-report-server.ts` (rules), `it-plan-report-doc.ts` (content), `it-plan-report-sla.ts` (SLA and SWOT), `word-file.ts` (writes .docx), `PlanReportsV2.tsx` (page). Tables: `it_plan_reports`, `it_plan_pages`.

## Not built yet

- Zabbix and backup email connections: outages and backup results are typed by hand until then.
