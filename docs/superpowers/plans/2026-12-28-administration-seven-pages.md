# Administration in seven pages: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native, in this session). The owner approved the design (23 images, 28 Dec 2026) and asked for the build without another review.

**Goal:** Administration has 7 sidebar pages with tabs, the approved layout with a glass look and no empty space, real data only, automation, and a code on every letter and record.

**Architecture:** The existing pages keep their config; a `DeskContext` around `PageV2` gives them the new head, tab bar, KPI cards, strip, panels and side column. New records live in one additive table (`office_records`) with pure rules, one command route and one daily job. Every old address still opens.

**Tech Stack:** Next.js 16, React 19, TypeScript, sql.js, Vitest.

**Spec:** the approved images; owner's messages of 28 Dec 2026.

## Global Constraints

- The General Manager approves and signs every outgoing letter. The Administration manager prepares and checks.
- Exactly 6 KPI cards; the table stays; minimum text 12px; contrast 4.5:1; vector icons; tokens only; English and Arabic.
- Real data only. A figure with nothing behind it shows a dash, never a sample.
- Schema additive; mutating routes use `authenticateCsrf`; one audit line per action.
- Cards in one row end at the same height and their content fills them.
- The Dashboard and the five letter templates do not change.

## Review Focus

- A confidential letter, meeting or document must not reach a person who may not read it (search, desk, calendar).
- Two people booking one room at the same time: the second is refused.
- A directive without a due date, or whose owner left: still listed, never crashes the job.
- An empty system: every page still looks complete, with a next step in place of an empty card.
- The daily job run twice: nobody is told twice.

## Tasks

1. `proto-v2/desk.tsx`, `deskCss.ts`, `PageV2` desk mode, 7-item sidebar, routes. Test: `AdministrationDesk.test.tsx`.
2. GM decides every letter: `letter-rules.ts`, pickers, tests.
3. `office-rules.ts`, `office-server.ts`, `office-commands.ts`, `office-jobs.ts`, `/api/office`, schema. Test: `OfficeApi.test.ts`.
4. Letters: all, incoming, outgoing, FAC, writer, templates and contacts, codes and automation.
5. Meetings, committees, rooms. 6. Directives, decisions, circulars. 7. Calendar, visitors, travel.
8. Documents, contracts, records, search. 9. Budget. 10. Manager's desk.
11. Arabic words, page registry, full checks, screenshots, push to the feature branch.
