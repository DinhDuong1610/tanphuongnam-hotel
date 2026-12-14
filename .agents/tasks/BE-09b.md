# Task BE-09b — Report follow-ups from BE-09 review

- **Assignee:** Codex · **Milestone:** M3 · **Time box:** 1.5 hours
- **Branch / worktree:** `feat/BE-09b-report-fixes` at `D:\IT\JOB\web\tanphuongnam-wt\BE-09b`
- **Main repo (report):** `D:\IT\JOB\web\tanphuongnam`
- Context: BE-09 merged (`apps/api/src/reports/*`, `apps/api/docs/BE-09.md`).

## Requirements
1. **Overdue stays.** A room segment that is checked in, `departureAt` in the past and `checkedOutAt` null is still in the house. Count it in `guests-in-house`, `room-status-daily` (today) and `occupancy` (nights up to today) by using effective departure = `max(departureAt, now)` while not checked out (`reports.service.ts` ~101, ~442). The board (`board.service.ts`) must agree — check it and fix the same way if it differs. Add fixture + hand-computed tests.
2. **USD deposit refund in cashier.** A refund-only USD row shows `amountUsd = "0.00"` (`reports.service.ts` ~317); show the refunded USD amount. Test it.
3. **Locked rooms in past periods:** keep current behaviour (status is current-only); state it in `apps/api/docs/BE-09.md` and the occupancy Swagger description. No code change.
4. lint/typecheck/test/e2e `-w @tpn/api` green with `TZ=Pacific/Honolulu`; existing tests untouched except where (1) legitimately changes expected numbers — explain each.

## Scope
`apps/api/**` only. Do not leave temp DB dirs (e.g. `.test-pg`) in the worktree. Report `.agents/outbox/BE-09b.md`, written last.

## Resume note (2026-12-14)
A previous Codex run was killed (low RAM) mid-task. The worktree already contains its uncommitted edits (board.helpers/service, reports service/controller, fixtures, tests, docs). Review them, finish what is missing, delete `apps/api/.test-pg`, `.npm-cache`, `.prisma-cache` when done. Prefer the dev Postgres on port 5544 (Docker container `tpn-dev-postgres-1` is running) over a temporary cluster; run vitest with `--pool=forks --maxWorkers=1` to save memory.
