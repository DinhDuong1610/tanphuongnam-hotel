# Task EXT-01 — Chrome extension "TPN KBTT Sync" (portal proxy)

- **Assignee:** Codex · **Milestone:** Legacy sync · **Time box:** 3 hours
- **Branch / worktree:** `feat/EXT-01-kbtt-extension` at `D:\IT\JOB\web\tanphuongnam-wt\EXT-01` (based on `feat/legacy-sync`)
- **Main repo (report):** `D:\IT\JOB\web\tanphuongnam`

## Goal
A Manifest V3 Chrome extension installed on the front-desk PC lets our web page read the hotel's KBTT portal data using the session the user already has in Chrome. No token copy/paste; the token never leaves the browser.

## Read first
`AGENTS.md`; `docs/design/05-sync-kbtt.md` §3a (v0.3 note); contract `packages/contracts/src/portal-sync.ts` (`KbttExtRequest`, `KbttExtResponse`).

## Scope
Allowed: `tools/kbtt-extension/**` (new npm workspace `@tpn/kbtt-extension`, plain TS or JS; add it to root workspaces only if needed). Out of scope: web app, API.

## Requirements
1. **Bridge:** content script on our web origins listens to `window.postMessage` `{source:'tpn-web', id, type, ...}` (validate shape; ignore other sources / other origins), forwards to the service worker, replies `{source:'tpn-kbtt-ext', id, ...KbttExtResponse}`. On load, posts `{source:'tpn-kbtt-ext', type:'READY', version}`.
2. Web origins come from a build step: `npm run build -w @tpn/kbtt-extension` with env `TPN_WEB_ORIGINS` (comma list, default `http://localhost:3000`) → writes `dist/` with `manifest.json` (content_scripts.matches + host_permissions). Portal hosts: `https://tbltkbtt.bocongan.gov.vn/*`, `https://api-tbltkbtt.bocongan.gov.vn/*`.
3. **Service worker:**
   - `PING` → `{ok:true, version, loggedIn}`; loggedIn = a portal tab exists and its localStorage holds a non-expired JWT (decode `exp` only; never send/log the token).
   - `FETCH` → find a portal tab (`tabs.query` on portal host); if none, open one `active:false` at the portal root, wait for load. Use `chrome.scripting.executeScript` in that tab to: read the JWT from localStorage, `fetch` `https://api-tbltkbtt.bocongan.gov.vn/client-service/{kbtt-vn|kbtt}/{ls-khai-bao|get-all-by-cslt}` with `Authorization: Bearer`, return `data.content` + `data.totalElements`. History query: `typeDate=3&dateFrom=YYYY-MM-DD 00:00:00&dateTo=YYYY-MM-DD 23:59:59&keyword=&soPhong=&page&size`; current: `search=&soPhong=&page&size`. Strip image fields (`anhCC*`, `image*`, `noiDungXml`) before returning.
   - 401/no token → `NOT_LOGGED_IN`; other HTTP → `PORTAL_ERROR` with status; 30 s → `TIMEOUT`. Serialize FETCHes (one at a time) and wait ≥ 1 s between portal calls.
   - `OPEN_LOGIN` → focus/open the portal login page (`/auth/login`) in a foreground tab. Never fill credentials.
4. Close tabs the extension opened itself after 2 min idle.
5. Popup (tiny): version, portal logged-in yes/no, button "Mở cổng khai báo".
6. `README.md` (Vietnamese): build with origins, install via chrome://extensions → Developer mode → Load unpacked `dist/`, update.

## Acceptance criteria
- [ ] Unit tests (vitest, chrome APIs mocked): message validation & origin filtering, URL building for 4 endpoint combos, image-field stripping, JWT-expiry check, error mapping, serialization delay.
- [ ] `npm run build` produces a loadable `dist/` (manifest valid MV3).
- [ ] lint/typecheck/test of the workspace green.

## Deliver
Commit on your branch; report `.agents/outbox/EXT-01.md` written last. No real portal data in fixtures.
