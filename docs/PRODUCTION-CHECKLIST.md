# Production Checklist (FAC 360 ERP)

## Internal company / LAN (minimum GO blockers)

- [ ] **Secrets**
  - Set strong random `TOKEN_SECRET` and `CSRF_SECRET` in `.env.local` / server env (required in production).
  - Do not commit `.env*` files. Keep only `.env.example`.
  - Run a secret scan before release: `gitleaks detect --source . --verbose` (or GitHub secret scanning).
  - Rotate any key that was ever exposed.

- [ ] **Runtime config**
  - `NODE_ENV=production`
  - `ALLOW_SEED` unset/`0` (seed route is blocked in production by default).
  - `ERP_DATA_DIR` points to a persistent, backed-up data folder.

- [ ] **HTTPS / reverse proxy**
  - Run behind Nginx/IIS/Apache reverse proxy.
  - Enforce HTTP -> HTTPS redirect at the proxy.
  - Use a valid internal/public TLS certificate.
  - Forward `X-Forwarded-For` and `X-Forwarded-Proto` correctly.

- [ ] **Backups**
  - Schedule nightly backup: `npm run backup` (or `scripts/backup-db.ps1`).
  - Keep backup copies off the app host.
  - Perform a restore drill (copy backup DB to test instance and verify login/data).

- [ ] **Monitoring**
  - Monitor `/api/health`.
  - Alert on failed logins, 403 spikes, 500 errors, disk space, and DB backup failures.

## Internet-facing production (additional blockers)

- [ ] **Shared rate limiting**
  - Current in-app rate limiter is in-memory per process (OK for single-node internal use).
  - For internet/multi-instance: enforce rate limits at proxy/WAF/CDN and/or add shared store (Redis/Upstash).

- [ ] **CSP hardening**
  - Move CSP from `unsafe-inline` to nonce/hash-based policy (test exports/PDF/wasm/inline UI).

- [ ] **Security testing**
  - Full BOLA/IDOR test on body/query ID actions.
  - Upload fuzzing/magic-byte coverage on all upload endpoints.
  - Staging penetration/security smoke test.

- [ ] **Ops**
  - Centralized logs + alerting.
  - Automatic backups + restore drill.
  - Patch/update process (`npm audit --omit=dev --audit-level=high` clean before release).

## Quick preflight

```powershell
cd D:\Devloping\erp\next-erp
npm audit --omit=dev --audit-level=high
npm run build
npx vitest run src/__tests__/ApiAuthCoverage.test.ts
```
