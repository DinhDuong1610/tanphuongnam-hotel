# Task BE-05b — Tìm hồ sơ khách (`GET /guests?q`) + kiểm tra mã đoàn

- **Assignee:** Codex · **Milestone:** M1 (gap found in PM-03) · **Time box:** 1 hour
- **Branch / worktree:** `feat/BE-05b-guest-search` at `D:\IT\JOB\web\tanphuongnam-wt\BE-05b`
- **Main repo (report):** `D:\IT\JOB\web\tanphuongnam`

## Context
Contract `GuestSearchResponse` (`packages/contracts/src/reservation.ts:46-47`) and the web (`apps/web/src/lib/api/endpoints.ts`, guest tabs) already use `GET /guests?q=`, but no backend route exists → 404. Design `docs/design/02-system-design.md` §5 lists it.

## Requirements
1. `GET /guests?q=` (auth required): `q` trimmed, min 2 chars else 400; match full name (case- and diacritic-insensitive, Vietnamese), phone, or ID document number (exact or prefix). Max 20 results, most recently updated first. Response parses `GuestSearchResponse`. Do not log `q` (may be an ID number). Index-backed: no full table scan on 50k guests (add a migration with a suitable index, e.g. unaccent/trigram or a normalized column — explain choice).
2. Investigate why the first group code after `npm run db:reset -w @tpn/api` is `B000002` instead of `B000001` (seed consuming a number?). Fix if it is a bug in seed/CodeSequenceService; otherwise explain in the report.
3. Swagger; unit + e2e tests (diacritics: "nguyen van" finds "Nguyễn Văn An"; phone; ID prefix; <2 chars → 400; limit 20).

## Scope
`apps/api/**` only. Lint/typecheck/test/e2e with `TZ=Pacific/Honolulu` green. Report `.agents/outbox/BE-05b.md`, written last.
