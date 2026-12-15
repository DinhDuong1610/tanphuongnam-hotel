# Report FE-06b — Edit Stays, Contract Cleanup, Single-Request `/stays` Feed, Server HTML Print & FE-07 Follow-ups

- **Agent:** Gemini (Frontend `@tpn/web`)
- **Branch / last commit:** `feat/FE-06b-edit-stays` / `05210c0deaf00be6f6835710f405fe04f95200f0`
- **Status:** PARTIAL (Requirement 2 "Add rooms to an existing group" skipped due to missing backend endpoint; all implemented FE-06b + Lead finance + BE-08 print items verified and passing)

## What I did
1. **Room line editing (`PATCH /reservation-rooms/:rid`):**
   - Created `EditRoomDialog` (`apps/web/src/components/reservations/edit-room-dialog.tsx`) supporting date/time arrival & departure (`DatePicker` + `Input type="time"` + `toHotelIsoDateTime`), room class (`Select`), and `adults`/`children`/`breakfast` (`NumberInput`) for `TENTATIVE` and `CONFIRMED` rooms.
   - Displays live re-quoted nightly total before saving via `usePricingQuote` (`GET /pricing/quote`) + BigInt discount math (`calculateRoomTotalBigInt`).
   - Preserves existing assigned room if compatible on the same class; displays warning (`edit-room-class-warning`) when changing class on an assigned room (matching BE `validateRoom` 422 guard).
   - Locks dates, room class, occupancy, and Save button on `IN_HOUSE` rooms with the inline hint `"Khách đang ở không thể sửa ngày, hạng phòng hoặc số khách — dùng Chuyển phòng / Đổi giá từ ngày."`.
   - Surfaces client validation errors and server `409 ROOM_OVERLAP` / `422 BUSINESS_RULE` responses via `formatApiErrorMessage`.
   - Wired `"Sửa phòng"` (`Edit room`) action buttons and dialog into both `ReservationDetailView` (Overview rooms table) and `ReservationStayTab` (room cards).
2. **Skipped Requirement 2 (Add rooms to an existing group):**
   - Checked `apps/api/src/reservations/reservation.controller.ts` and `reservation.service.ts`: `PATCH /reservations/:id` updates header fields only and no endpoint exists to add room slots after reservation creation. Skipped cleanly per instructions.
3. **Contract mirror cleanup:**
   - Deleted `apps/web/src/lib/api/stay-schemas.ts` and removed `MockUpdateRoomPayload` in `apps/web/src/mocks/handlers.ts`.
   - Updated `apps/web/src/lib/api/endpoints.ts`, `hooks.ts`, `index.ts`, `mocks/handlers.ts`, and `apps/web/src/lib/api/__tests__/errors.test.ts` to import canonical `MoveRoomRequest`, `StayBulkResponse`, `StayListQuery`, `StayListResponse`, `StayRoomUpdate`, `StayRow`, `StaySelection` directly from `@tpn/contracts`.
4. **Replaced N+1 stays feed with single `GET /stays` request:**
   - Added `staysApi.list` (`GET /stays?mode=arrivals|departures|in-house&date=...`), updated `useStayRoomsFeed` in `hooks.ts` and `buildStayRoomRows` in `stay-helpers.ts` to consume `StayListResponse` (`1` request, zero N+1 `GET /reservations/:id` calls).
   - In `CheckOutListView`, `inHouse` and `dueToday` modes use `useStayRoomsFeed` (`1` `/stays` request), while `checkedOut` mode uses a single `useReservationsSearch({ state: ['CHECKED_OUT'] })` request via `buildCheckedOutStayRows` (since BE `GET /stays` does not return `CHECKED_OUT` rows).
   - Updated MSW (`mocks/state.ts` `listMockStays` & `mocks/handlers.ts` `GET /api/v1/stays`) to validate `StayListQuery` and return `StayListResponse`; enhanced `updateMockReservationRoom` to mirror BE 409 `ROOM_OVERLAP`, 422 class mismatch, and PAID invoice guards.
5. **BE-08 Server-rendered A4 HTML print integration:**
   - Replaced `invoicesApi.print` (`/invoices/:id/print` JSON) with `invoicesApi.get` (`GET /invoices/:id` parsed by `Invoice` contract) and renamed `useInvoicePrint` -> `useInvoice`.
   - Added credentialed (`credentials: 'include'`) HTML fetchers & query hooks for:
     - `GET /invoices/:id/print` (with query `hidePrice`, `groupByPrice`, `currency=VND|USD|BOTH`, `combined`)
     - `GET /deposits/:id/print`
     - `GET /payment-vouchers/:id/print`
     - `GET /reservation-rooms/:rid/registration-card`
   - Updated `PrintPreviewDialog` to render fetched server A4 HTML inside an `<iframe srcDoc={...}>` with `"Mở tab mới"` and `"In khổ A4"` actions. **Client print preview sheets (`invoice-print-sheet`, `deposit-print-sheet`, `voucher-print-sheet`) are kept only as automatic fallback** if fetching server HTML fails.
   - Added `RegistrationCardPrintDialog` + `"In phiếu đăng ký"` button on reservation Overview and Stay room actions.
   - Added MSW `text/html` print handlers via `apps/web/src/mocks/print-html.ts` and `GET /api/v1/invoices/:id` JSON handler.
6. **Lead FE-07 finance fixes & date-independent test stabilization:**
   - Added `bodySchema: UpdatePaymentVoucher` to `paymentVouchersApi.update` (`endpoints.ts`) and typed `patch: UpdatePaymentVoucherInput` in `vouchers-view.tsx`.
   - Removed the `errorUnderpaid` blocker in `payment-folio-view.tsx` (`DECISIONS #33`) and updated MSW `createMockInvoice` + `computeMockFolio` so partial invoice payments retain the remaining balance on the folio.
   - Removed silent negative clamping (`requestedOffset < 0`) in `finance-helpers.ts`: `computeRoomNightEffectiveAmounts` now throws `ApiClientError(422, { code: 'BUSINESS_RULE', message: 'Hủy chuyển thanh toán hoặc hóa đơn trước khi lập lại.' })`, caught and rendered via `formatApiErrorMessage` in `payment-folio-view.tsx` and `payment-transfer-dialog.tsx`.
   - Stabilized date-dependent tests (`frontdesk-board.test.tsx` via `vi.useFakeTimers({ toFake: ['Date'] })` locked to `2026-12-13T10:00:00+07:00`; `group-search-rates.spec.ts` reading `B000043` arrival/departure dynamically instead of `'2026-12-15'`/`'2026-12-18'`).
   - Updated `vi.json` and `en.json` with full key parity (verified by `messages.test.ts`).

## Files changed
- `apps/web/src/components/reservations/edit-room-dialog.tsx` (new)
- `apps/web/src/components/reservations/registration-card-print-dialog.tsx` (new)
- `apps/web/src/components/reservations/reservation-detail-view.tsx`
- `apps/web/src/components/reservations/reservation-stay-tab.tsx`
- `apps/web/src/components/stays/checkin-list-view.tsx`
- `apps/web/src/components/stays/checkout-list-view.tsx`
- `apps/web/src/components/stays/stay-helpers.ts`
- `apps/web/src/components/finance/print-preview-dialog.tsx`
- `apps/web/src/components/finance/invoice-print-sheet.tsx`
- `apps/web/src/components/finance/deposit-print-sheet.tsx`
- `apps/web/src/components/finance/voucher-print-sheet.tsx`
- `apps/web/src/components/finance/finance-helpers.ts`
- `apps/web/src/components/finance/payment-folio-view.tsx`
- `apps/web/src/components/finance/payment-transfer-dialog.tsx`
- `apps/web/src/components/finance/vouchers-view.tsx`
- `apps/web/src/lib/api/stay-schemas.ts` (deleted)
- `apps/web/src/lib/api/endpoints.ts`
- `apps/web/src/lib/api/hooks.ts`
- `apps/web/src/lib/api/index.ts`
- `apps/web/src/lib/api/query-keys.ts`
- `apps/web/src/mocks/print-html.ts` (new)
- `apps/web/src/mocks/handlers.ts`
- `apps/web/src/mocks/state.ts`
- `apps/web/src/i18n/messages/vi.json`
- `apps/web/src/i18n/messages/en.json`
- `apps/web/src/lib/api/__tests__/errors.test.ts`
- `apps/web/src/components/stays/__tests__/stays-views.test.tsx`
- `apps/web/src/components/reservations/__tests__/group-and-detail.test.tsx`
- `apps/web/src/components/finance/__tests__/finance-helpers.test.ts`
- `apps/web/src/components/finance/__tests__/payment-folio-view.test.tsx`
- `apps/web/src/components/finance/__tests__/finance-lists.test.tsx`
- `apps/web/src/components/frontdesk/__tests__/frontdesk-board.test.tsx`
- `apps/web/e2e/edit-stays-fe06b.spec.ts` (new)
- `apps/web/e2e/finance-fe07.spec.ts`
- `apps/web/e2e/group-search-rates.spec.ts`

## Verification (paste the real command output summary)
Workspaces `@tpn/contracts` and `@tpn/ui` were built first in the worktree (`npm run build -w @tpn/contracts && npm run build -w @tpn/ui`), then after the final edit:

| Command | Result |
|---|---|
| `git grep -n "StaySelection =" -- apps/web` | 0 matches (exit 1 as expected) |
| `git diff --check` | Passed (0 whitespace/conflict issues) |
| `npm run lint -w @tpn/web` | Passed (0 errors, 0 warnings) |
| `npm run typecheck -w @tpn/web` | Passed (`next typegen && tsc --noEmit` 0 errors) |
| `npm test -w @tpn/web -- --maxWorkers=1` | `Test Files 17 passed (17)`, `Tests 75 passed (75)` |
| `npm run build -w @tpn/web` | Passed (`next build`, 26 routes generated) |
| `$env:SCREENSHOT_OUT_DIR='D:\IT\JOB\web\tanphuongnam\.agents\outbox\FE-06b'; npm run e2e -w @tpn/web` | `17 passed (2.0m)` (0 failed, 0 skipped) |

## Acceptance criteria
- [x] Edit room line on reservation detail (`TENTATIVE`/`CONFIRMED` editable dates/times, occupancy, class + live `/pricing/quote` preview + `IN_HOUSE` lock hint `"dùng Chuyển phòng / Đổi giá từ ngày"` + 409/422 errors): verified in `group-and-detail.test.tsx` and `edit-stays-fe06b.spec.ts`.
- [ ] Add rooms to an existing group on detail page: **skipped** — no API endpoint exists (`PATCH /reservations/:id` is header-only).
- [x] Deleted `stay-schemas.ts` and `MockUpdateRoomPayload`; canonical schemas imported from `@tpn/contracts`: verified via `git grep`, `errors.test.ts`, and `typecheck`.
- [x] `useStayRoomsFeed` uses single `GET /stays` request (`arrivals` / `departures` / `in-house`) with MSW validating `StayListQuery` and returning `StayListResponse`: verified in `stays-views.test.tsx` (1 `/api/v1/stays`, 0 N+1 detail requests) and `edit-stays-fe06b.spec.ts` (note: Playwright in `next dev` React StrictMode allows up to 2 mount fetches of the single `/stays` endpoint and asserts 0 N+1 detail calls).
- [x] FE-07 finance fixes (`UpdatePaymentVoucher` bodySchema/type, partial payment without `errorUnderpaid`, 422 error instead of silent clamping on negative transfer offset): verified in `finance-helpers.test.ts` and `payment-folio-view.test.tsx`.
- [x] Date-independent tests (`frontdesk-board.test.tsx`, `group-search-rates.spec.ts`): verified in full Vitest & Playwright runs on `2026-12-14`.
- [x] BE-08 print architecture (`GET /invoices/:id` JSON, server A4 HTML `/invoices/:id/print`, `/deposits/:id/print`, `/payment-vouchers/:id/print`, `/reservation-rooms/:rid/registration-card`): verified in `payment-folio-view.test.tsx`, `finance-lists.test.tsx`, `group-and-detail.test.tsx`, `finance-fe07.spec.ts`, and `edit-stays-fe06b.spec.ts`.
- [x] vi/en parity: verified via `src/i18n/__tests__/messages.test.ts`.

## Screenshots (frontend)
- `.agents/outbox/FE-06b/edit-room-desktop.png` (1440×900 — CONFIRMED room edit dialog with updated 4-night quote preview)
- `.agents/outbox/FE-06b/edit-room-tablet.png` (1024×768 — responsive check with zero horizontal overflow)
- `.agents/outbox/FE-06b/invoice-print-preview.png` (BE-08 server A4 HTML iframe preview with options)
- `.agents/outbox/FE-06b/deposit-print-preview.png`
- `.agents/outbox/FE-06b/voucher-print-preview.png`

## Questions / Assumptions
- Under `DECISIONS #33` (partial payment allowed), MSW (`mocks/state.ts`) was updated to permit `paidSum < computedTotal` and reflect partial payments on `remainingVnd`. Real BE (`apps/api/src/finance/finance.service.ts:451`) still contains the underpayment check on `8d5eca1` — confirm BE alignment when integrating.
- For server HTML print (`GET .../print`), browser auth uses HTTP-only cookies via `fetch(..., { credentials: 'include' })` rendered in an `iframe srcDoc` (with Blob URL `"Open in new tab"` and client preview retained purely as fallback on fetch failure). Notice in `CheckOutListView` `checkedOut` mode (`GET /reservations?state=CHECKED_OUT`), `checkedOutAt` is unavailable on `ReservationSearchRow`, so the Restore Check-In button is rendered for checked-out rows and relies on BE/MSW 422 validation if clicked for non-today check-outs.

## Proposed contract changes (if any)
- Consider adding `checkedInAt` (and optionally `groupCode` / `nightlyRateVnd`) to `StayRow` (`packages/contracts/src/stay.ts`) so `CheckInListView` `"Checked in today"` can strictly filter same-day check-ins client-side and render revert actions only for same-day rows without extra detail requests.
- Consider allowing `PATCH /reservation-rooms/:rid` (`updateRoom` in `reservation.service.ts`) to auto-unassign `roomId = null` (or accept an optional unassign flag) when `roomClassId` changes on `TENTATIVE`/`CONFIRMED` assigned rooms instead of rejecting via `validateRoom`.
