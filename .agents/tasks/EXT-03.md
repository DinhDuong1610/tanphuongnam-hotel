# Task EXT-03 — Extension popup redesign

- **Assignee:** Codex · **Time box:** 1.5 hours
- **Branch / worktree:** `feat/EXT-03-popup-ui` at `D:\IT\JOB\web\tanphuongnam-wt\EXT-03` (based on `feat/legacy-sync`)
- **Main repo (report):** `D:\IT\JOB\web\tanphuongnam`

## Goal
The client wants the "TPN KBTT Sync" extension to look polished. Redesign the popup (and set an icon) so it matches the web app's look.

## Read first
`tools/kbtt-extension/popup.html`, `src/popup.ts`, README; web design tokens `packages/ui/src/styles/tokens.css` (brand orange, neutrals, radius, font "Be Vietnam Pro" — use a system font stack fallback, no remote fonts).

## Scope
`tools/kbtt-extension/**` only.

## Requirements
1. Popup ~340px wide: header with hotel logo mark + "Tân Phương Nam · Đồng bộ dữ liệu" + version; two status cards ("Cổng khai báo lưu trú", "One Hotel") each with a colored status pill (Đã đăng nhập / Chưa đăng nhập / Đang kiểm tra), a short hint, and a button ("Mở cổng" / "Mở One Hotel"); footer button "Mở trang Đồng bộ dữ liệu" that opens the first configured web origin + `/residence/portal-sync`; small note "Chỉ đọc dữ liệu — mật khẩu và phiên đăng nhập không rời trình duyệt".
2. Use the web tokens (brand `#d9480f`-ish from tokens.css — read actual values), 8px radius, subtle borders, hover/focus states, accessible contrast (WCAG AA), keyboard focus ring; Vietnamese default, English by browser locale (existing i18n).
3. Extension icons: generate simple PNG icons 16/32/48/128 (brand-colored rounded square with a sync arrow glyph) at build time or commit them; set `icons` and `action.default_icon` in the manifest.
4. No new permissions; no remote assets.

## Acceptance
- [ ] Tests updated (popup render states), build + smoke green, lint/typecheck/test green.
- [ ] Screenshot of the popup in the 3 states saved to `.agents/outbox/EXT-03/` (the smoke test's Chromium can capture it).

## Deliver
Commit (if the sandbox blocks git, leave uncommitted and say so). Report `.agents/outbox/EXT-03.md` last.
