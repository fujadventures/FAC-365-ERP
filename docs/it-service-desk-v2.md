# IT service desk v2 (Phase 1, Dec 2026)

Tickets, Requests, Problems and Knowledge now use the approved design template
(`PageV2` + `ProtoV2`), matching `08-IT--tickets.html`, `08-IT--requests.html`,
`08-IT--problems.html` and `08-IT--knowledge.html`.

| Page | Route | Component | Table |
|---|---|---|---|
| Tickets | `/it/tickets` | `src/components/modules/it/TicketsV2.tsx` | `tickets` |
| Requests & Catalogue | `/it/requests` | `src/components/modules/it/RequestsV2.tsx` | `it_requests` |
| Problems | `/it/problems` (new route) | `src/components/modules/it/ProblemsV2.tsx` | `it_problems` |
| Knowledge Base | `/it/knowledge` (new route) | `src/components/modules/it/KnowledgeV2.tsx` | `it_kb_articles` |

Problems and Knowledge were buttons inside the old Tickets page; they are now
their own sidebar pages. The old `TicketsView` keeps `TicketDetail` (work log,
internal notes) and `ChangesPanel`; `RequestsView.tsx` is no longer routed.

## New features

- **Priority matrix**: impact × urgency gives the priority (`priorityFromMatrix`, `src/lib/it-service-desk.ts`).
- **Auto-assign**: a new ticket goes to the technician with the fewest open tickets
  (`pickTechnician`). IT Settings → "New tickets" turns it off (`autoAssign` setting).
- **Help article suggestion** while typing a ticket (`suggestArticles`; Approved counts as Published).
- **SLA pause**: Pending User / Vendor / Change stops the clock; on resume the due
  times move on by the wait (`pausedAt`, `pausedMinutes`, server side).
- **Priority change** restarts the resolution time on the new priority's SLA policy.
- **Major incident**: declare from the toolbar or a ticket; a red note shows while open.
- **Ticket ↔ problem link**: written on both records (`tickets.problemRef`, `it_problems.relatedTickets`).
- **Requester rating** 1–5: the `Rate ticket` workflow action is open only to the
  ticket's requester, once, after it is resolved. Staff cannot set it.
- **Starter / leaver / mover checklist** on requests (`Update checklist` action, IT staff only).
- **Workaround → help article**, **help article from a resolved ticket**, article views and helpful votes
  (one vote per person, kept in `it_kb_articles.voters`).

## Template additions (`src/components/proto-v2`)

- `RowAction.ask`: a small form before an action runs (reason, root cause, rating…).
- `form.hint`: live help under the create form.
- `onOpen`: runs when a record opens in the drawer.
- `titleFirst`: opt-in table layout where the title column comes before the ref (IT pages only;
  other departments keep their widths).
- `tableCss`: a page with one panel shows it full width, as in the design files.

## Added columns (additive, `addColumnIfMissing`)

`tickets`: rating, ratingComment, ratedAt, majorIncident, pausedAt, pausedMinutes.
`it_kb_articles`: audience, views, helpful, notHelpful, sourceTicket, createdDate, viewLog, files, voters.
`it_problems`: system, summary, rootCauseDate, kbRef.
`it_requests`: forEmployee, checklist.

## Known limits

- Request approvals (unchanged server rule): the IT approver must be IT staff and differ from
  the requester and the manager approver. Today only two accounts can open IT (admin and one
  IT employee), so a request cannot reach "Approved" on live until a third IT-capable user exists.
  Tested on the copy database by setting the IT approval directly; the rest of the flow
  (fulfilment ticket, checklist, resolve, Mark done) works.
- IT stamps are stored as UTC wall-clock text ("YYYY-MM-DD HH:mm", from `nowStr()` and, since this
  change, the server's own SLA times too). SLA business hours (08:00–16:00) are therefore UTC,
  i.e. 12:00–20:00 UAE time. Older behaviour, not changed here.
- The old ticket screen (`TicketDetail`) now saves assignee, priority and escalation through the
  IT workflow; before, those changes vanished on reload.
- The design's Table / Board / Cards switch is not in the template yet.
- Only IT staff can open the IT module, so a requester outside IT cannot rate yet.
