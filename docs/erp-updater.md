# ERP Updater

Brings a new version from GitHub to the live PC by itself, at night (owner's decision, 2026-12-28). Nothing is pasted by hand.

| File | What it does |
|---|---|
| `scripts/erp-updater.mjs` | The rules and the work. Tests: `src/__tests__/ErpUpdater.test.ts` |
| `scripts/erp-updater-window.ps1` | The window with Yes / No |
| `scripts/install-erp-updater.ps1` | One-time installation: folder, scheduled task, desktop shortcut |

## One round (every 15 minutes, 05:00 to 24:00, while the owner is signed in to Windows)

1. Fetch `pc-backup-llgaxc` and `pc-backup`. Send commits of the PC (`pc-backup`) to GitHub, never with force. Uncommitted work is never sent. A commit with a private file (`.env`, databases, Office files, logs …) or a value from `.env.local` is held back and reported, because the repository is public.
2. Take the newer side. Stop and say why when both sides have new work, code is not committed, packages changed, the disk is nearly full, or the live server belongs to another Windows account.
3. In `erp-updater\work`, a separate checkout: type check, build, all tests. A test counts as a new failure only if it fails twice and does not fail in the live version with today's records.
4. Start the new build on port 3416 with a copy of the database and made-up secrets (no mail, no BioCloud). Check the first page, that strangers are refused and a signed-in read works, wait six minutes for the daily jobs, and compare the row counts of every table. The copy is deleted.
5. Between 22:00 and 06:00 go on without a question. By day do nothing until 22:00, unless the owner pressed **ERP Update**: then ask. **No:** not now; the next night it goes live.
6. Going live: check that the code is still the same, copy `data/erp.db` to `data/backups/pre-deploy-<date><letter>/`, keep the running `.next`, `git merge --ff-only`, `run-erp-3404.ps1 -Rebuild`, and check port 3404.
7. If the new version does not open: build the old version again from its own commit; if that fails too, copy the old `.next` back. The branch never moves backwards and the database is never restored. That version is not offered again; the next commit is.

## Folder `erp-updater` (beside the live folder)

`bin` (the updater of the live version, so a new version cannot change its own check), `work`, `previous` (last `.next`), `logs`, `config.json`, `state.json` (`live` = the commit that is live, `known` = tests that already fail).

- Look now, or try a failed version again: desktop shortcut **ERP Update** (`check.cmd --now`).
- Ask before every update again: put `"auto": false` in `config.json`.
- Off: `install-erp-updater.ps1 -Live <folder> -Remove`.
- After a deploy by hand, run the installer again: it learns the new live commit and its known test failures.
- The live server runs as SYSTEM: install with `-Elevated` from an administrator window.

## Limits

- The check runs the code from GitHub on this PC, and at night it goes live without a person looking. Whoever can push to `pc-backup-llgaxc` can change the live ERP. Keep two-step sign-in on the GitHub account.
- The PC must be on, awake and signed in to Windows at night. Otherwise nothing goes live; the next night tries again.
- The checks are not a person looking at the pages. A change to a page is still looked at before it is pushed.
