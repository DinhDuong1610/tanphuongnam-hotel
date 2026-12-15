# Task FE-06b — Sửa ngày/số người/hạng khi sửa đặt phòng + dùng GET /stays

- **Assignee:** Gemini · **Milestone:** M2 · **Time box:** 3 hours
- **Branch / worktree:** `feat/FE-06b-edit-stays` at `D:\IT\JOB\web\tanphuongnam-wt\FE-06b`
- **Main repo (report):** `D:\IT\JOB\web\tanphuongnam`

## Read first
- `docs/ai/DECISIONS.md` #23, #24, #28; M1 report `docs/reports/M1/README.md` (issue 1)
- Contracts `packages/contracts/src/stay.ts` (`StaySelection`, `MoveRoomRequest`, `StayRoomUpdate`, `StayListQuery`, `StayRow`, `StayListResponse`) and `reservation.ts` (`UpdateReservationRoomRequest`); BE notes `.agents/outbox/done/BE-06b.md`

## Requirements
1. **Edit room line** in `apps/web/src/components/reservations/reservation-detail-view.tsx`: for TENTATIVE/CONFIRMED rooms allow changing arrival/departure date-time, adults, children, breakfast, room class (room kept only if still valid, else unassign with warning) → `PATCH /reservation-rooms/:rid`. Show re-quoted nightly total before saving. IN_HOUSE rooms: dates/class disabled with hint "dùng Chuyển phòng / Đổi giá từ ngày" (API rejects otherwise). 409 overlap and 422 business errors via the existing code→i18n mapping.
2. **Add rooms to an existing group** (detail page): add class × quantity lines → existing group create/update endpoint per BE-05 (check `apps/api/src/reservations/reservation.controller.ts`; if no endpoint exists, say so in the report and skip).
3. **Replace mirrors with contracts:** delete the web copies of stay schemas, import from `@tpn/contracts`.
4. **Replace N+1 feed:** `useStayRoomsFeed` → `GET /stays?mode=arrivals|departures|in-house&date=` (one request). Update MSW handler to validate `StayListQuery` and return `StayListResponse`.
5. i18n vi/en parity; tests for edit validation, IN_HOUSE lock, feed uses one request.

## Acceptance criteria
- [ ] Change dates + adults of a CONFIRMED booking, quote updates, save → detail and board reflect it.
- [ ] Check-in/out lists issue exactly one `/stays` request (assert in e2e or test).
- [ ] No stay schema mirror left in apps/web (`grep -r "StaySelection =" apps/web` empty).
- [ ] lint, typecheck, test, build, e2e green; screenshots of the edit dialog (desktop + tablet) in `.agents/outbox/FE-06b/`.

## Scope
`apps/web/**` only. Commit on branch; report `.agents/outbox/FE-06b.md` written last.
