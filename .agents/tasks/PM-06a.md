# Task PM-06a — Docker production + tài liệu vận hành

- **Assignee:** Claude (subagent) · **Milestone:** M4 · **Time box:** 3 hours
- **Branch / worktree:** `feat/PM-06a-deploy` at `D:\IT\JOB\web\tanphuongnam-wt\PM-06a`
- **Main repo (report):** `D:\IT\JOB\web\tanphuongnam`
- Read: `docs/design/02-system-design.md` (§deploy), DECISIONS #35 (web+API same site, cookie SameSite=Lax), #37 (Chromium for PDF), #46 (feature flags default off), #49; `apps/api/docs/BE-13.md` (backup scripts, health/readiness, security env).

## Requirements
1. `apps/api/Dockerfile` (multi-stage, node 22 slim/bookworm, `npm ci` with workspaces, build contracts + api, prune dev deps, non-root user, `npx playwright install --with-deps chromium` in the runtime image, `prisma migrate deploy` on start via entrypoint, HEALTHCHECK on readiness). `apps/web/Dockerfile` (Next standalone output, `NEXT_PUBLIC_*` as build args incl. API base URL and feature flags, non-root). `.dockerignore`.
2. `infra/docker-compose.prod.yml`: postgres (volume, no public port), api, web, **Caddy** reverse proxy with automatic HTTPS for `${DOMAIN}`: `/api/*` → api, everything else → web (one origin ⇒ cookies + CSRF Origin check work; set `WEB_ORIGIN=https://${DOMAIN}`), backup service or host cron using `infra/backup/*` with retention. `infra/.env.prod.example` listing every required env (no real secrets), incl. `HOTEL_PHONE`, `HOTEL_TAX_CODE`, `RESIDENCE_REQUIRED_ON_CHECKIN`, feature flags.
3. BE-13 follow-ups (#49): backup/restore scripts must not pass `DATABASE_URL`/password on argv (use PG* env or PGPASSFILE); keep the round-trip working (re-run it against a throwaway DB `tpn_restore_test` and drop it).
4. `docs/ops/RUNBOOK.md` (Vietnamese): server requirements, first deploy, update/rollback (tags), migrations note (index `perf_guest_recent` locks guest writes briefly), backup/restore + schedule, logs, health checks, turning feature flags on, seeding the first admin account, troubleshooting (PDF 503 = Chromium missing, login cookie issues = not same-site).
5. Prove it: `docker compose -f infra/docker-compose.prod.yml build` succeeds, then `up` locally with `DOMAIN=localhost` (Caddy internal TLS) on non-conflicting ports, login works through the proxy, one report PDF downloads (200, application/pdf), `/api/v1/health` ok. Paste outputs. Then `down -v` and remove the images you built if disk is tight.

## Constraints
Low RAM host (check free RAM before `docker build`; build one image at a time). Don't touch the dev Postgres container's data, ports 3001/4001/5544 usage by others, other processes, `.claude/settings.local.json*`. Scope: `apps/api/Dockerfile`, `apps/web/Dockerfile`, `.dockerignore`, `apps/web/next.config.*` (standalone only), `infra/**`, `docs/ops/**`. Commit on branch; report `.agents/outbox/PM-06a.md` written last.
