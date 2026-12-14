# Task BE-06b — Stay contracts + danh sách khách đến/đi trong ngày

- **Assignee:** Codex · **Milestone:** M2 · **Time box:** 2 hours
- **Branch / worktree:** `feat/BE-06b-stays-list` at `D:\IT\JOB\web\tanphuongnam-wt\BE-06b`
- **Main repo (report):** `D:\IT\JOB\web\tanphuongnam`

## Context
`docs/ai/DECISIONS.md` #23–24. FE-06 mirrors `apps/api/src/reservations/stay.schemas.ts` in the web app and builds the check-in/out lists with search + one `GET /reservations/:id` per booking (N+1, see `apps/web/src/lib/api/hooks.ts` `useStayRoomsFeed`).

## Requirements
1. Move `StaySelection`, `MoveRoomRequest`, `StayRoomUpdate` (with `priceFromDate`) and the bulk response `{ items: ReservationRoom[] }` into **new file** `packages/contracts/src/stay.ts` (+ one export line in `index.ts`). API imports them from `@tpn/contracts`; delete `stay.schemas.ts`. Behaviour unchanged.
2. `GET /stays?mode=arrivals|departures|in-house&date=YYYY-MM-DD[&q=][&roomId=][&reservationId=]` → `{ items: StayRow[] }` where `StayRow` (contract) has everything the F7 check-in/check-out tables need in one row: reservation id/code/kind/group name, reservationRoom id/status, room number + class code + hkStatus, arrivalAt/departureAt, nights, representative guest name, company name, currency, totals (`totalVnd`, `depositVnd`, `paidVnd`, `remainingVnd` from the shared `balance()`), note. Arrivals = arrival on date and status TENTATIVE/CONFIRMED; departures = departure on date and IN_HOUSE; in-house = all IN_HOUSE. Hotel day Asia/Ho_Chi_Minh.
3. Fixed number of queries regardless of rows (no N+1) — assert it in a test (count Prisma queries or measure 200 rows < 150 ms locally and report).
4. Swagger; unit + e2e green with `TZ=Pacific/Honolulu`; `npm run build -w @tpn/contracts` green.

## Scope
`apps/api/**`, root lockfile, new `packages/contracts/src/stay.ts` + export line. Do not touch other contract files or the web. Report `.agents/outbox/BE-06b.md`, written last.
