# Task EXT-02 — Extension: One Hotel fetch + parse

- **Assignee:** Codex · **Time box:** 3 hours
- **Branch / worktree:** `feat/EXT-02-onehotel` at `D:\IT\JOB\web\tanphuongnam-wt\EXT-02` (based on `feat/legacy-sync`)
- **Main repo (report):** `D:\IT\JOB\web\tanphuongnam`

## Goal
The "TPN KBTT Sync" extension also reads the legacy One Hotel PMS (`http://gialinh.onehotelonline.com`) with the user's cookie session and returns normalized future bookings to our web page.

## Read first
`docs/design/06-sync-onehotel.md` §1–2 (exact requests, headers, HTML structure); contract `packages/contracts/src/onehotel-sync.ts` (`OneHotelExtRequest/Response`, `OneHotelBooking`); existing code `tools/kbtt-extension/src/*` (bridge, queue, tab handling, tests).

## Scope
`tools/kbtt-extension/**` only.

## Requirements
1. Manifest: add host permission `http://gialinh.onehotelonline.com/*` (configurable `TPN_ONEHOTEL_ORIGIN`, default that). Bridge accepts `OH_PING`, `OH_FETCH`, `OH_OPEN_LOGIN` (validate with contracts), same reply envelope.
2. Run everything inside a One Hotel tab via `chrome.scripting.executeScript` (find tab on the origin; else open one inactive at `/vi/LobbyManagement/RoomState`, wait load). Cookie session only (`credentials:'include'`), never read/store cookies.
3. Logged-in detection: GET `/vi/LobbyManagement/RoomState` → logged in iff final URL is not a login page (`/Account/Login` or any URL containing `login`, case-insensitive) and the body contains `#_Lobby` or `simpletable`. `OH_OPEN_LOGIN` focuses/opens the One Hotel origin in a foreground tab.
4. `OH_FETCH {dateFrom,dateTo}`:
   - BookingHistory: `GET /vi/LobbyManagement/BookingHistory` with `SBeginDateFrom=MM/dd/yyyy 00:00:00`, `SBeginDateTo=MM/dd/yyyy 00:00:00`, `TempIsNotArrangeRoom=on`, `TempIsArrangeRoom=on`, `page=N`, `Pagesize=500`, **header `X-Requested-With: XMLHttpRequest`**; parse `#tb thead th` texts to find columns BY HEADER TEXT (not index); rows `#tb tbody tr[reservationid]`; loop pages until a page returns < 500 rows.
   - Grid: `POST /vi/LobbyManagement/RoomState` form-urlencoded `RoomClassID=&BeginDate=dd/MM/yyyy&DayNumbers=90&orderRoom=&orderRoomClass=` with XHR header → JSON `{lobby}`; parse `td[resid]`; windows of 90 days from dateFrom until the max departure of the bookings. Join: individual `resid == reservationid`, group `resgroup == reservationid`. Merge contiguous cells of the same booking + room (`data-code`) across windows into one assignment (`from`, `nights` = sum colspan, `cellId` = first cell id, `statusClass` = the `bg-*` class, `resStatus`).
   - Normalize: dates `dd/MM/yyyy` → ISO; money `463.917` → 463917; empty strings → null; `hasDeposit` from the checkbox/marker in "Đặt cọc?".
   - Return `{ok:true, bookings}`; serialize with the existing queue; ≥ 1 s between requests; 60 s total timeout per OH_FETCH (pages + windows); `PARSE_ERROR` if the expected table/headers are missing.
5. Popup: add One Hotel login status line + button.
6. README: One Hotel section.

## Acceptance criteria
- [ ] Vitest with **synthetic HTML fixtures** you write (fake names): column-by-header parsing, money/date normalization, pagination stop, group vs individual join, cross-window merge, login detection, error mapping.
- [ ] Build + smoke test green; lint/typecheck/test green.

## Deliver
Commit (if the sandbox blocks git, leave uncommitted and say so). Report `.agents/outbox/EXT-02.md` last.
