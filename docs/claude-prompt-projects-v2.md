# Prompt for Claude Code: Projects department (06)

Paste the block below into a new Claude Code session opened in `D:\Devloping\erp\next-erp`.

---

```
Projects department (06) Phase 1 തുടങ്ങൂ. ("Start Projects department Phase 1.")

Context:
- Admin, Finance, HR, IT and Assets inner pages are done in the design template (PageV2).
- IT is the latest finished example: IT Phase 3 is commit 4bb1231, on branch pc-backup.
- Projects is still the old Projects.tsx.

Read first:
1. CLAUDE.md (permanent rules) and your memory folder.
2. docs/agent-prompt-projects-v2.md. It is the full brief: pages, phases, rules, safety, checks, report. Follow it exactly. Where it says "stop and report", do that.
3. docs/opencode-projects-brief.md (features, existing tables, APIs and calculations), and the page registry section "## 06-Projects".
4. The design files, read-only: docs/design/06-Projects/ in the repo (copy of Desktop\erp design\06-Projects\).

Phase 1: Projects & Portfolio, Project Requests, Approvals, Tasks, Risks & Issues.

Use these skills, and in the report say which ones actually ran:
- anthropic-skills:deep-research to compare SAP PS, Oracle Primavera, Microsoft Project / Dynamics Project Operations and Procore. Before building, tell me what we can add.
- superpowers:writing-plans for the Phase 1 plan.
- ui-ux-pro-max for table, form and drawer UX rules.
- design-qa for the rendered audit: contrast, 12px, dead buttons, empty/error states.
- design-superpowers:design-review for a side-by-side review against the design HTML.
- superpowers:verification-before-completion and a code review before saying done.

Testing:
- Use a copy of data/erp.db in the scratchpad with the 3406 check server.
- Build with NEXT_DIST_DIR=.next-check.
- The vitest baseline is 46 failed / 4512 passed.
- Never write to the live DB. Never deploy, commit or push without my OK.

Reply in simple Malayalam with English tech words, short tables, and one question at the end.
```

## Later phases

When Phase 1 is committed, start a new message with:

- `Projects Phase 2 തുടങ്ങൂ` ("Start Projects Phase 2"): Schedule & Milestones, Budget & Cost, Resources & Timesheets, Change Requests.
- `Projects Phase 3 തുടങ്ങൂ` ("Start Projects Phase 3"): Site & Quality, Project Workspace, Reports, Settings.

Claude will read the same two docs again, so you do not need to paste the long prompt each time.
