# TASKS

## Chuẩn bị (xong)
- [x] Skill scan-web; quét hệ thống cũ (đặt phòng, check-in/out, thanh toán, cọc, phiếu chi, báo cáo SSRS, danh sách phòng)
- [x] Chốt phạm vi (DECISIONS #1–#12)
- [x] Kiểm thử kênh giao việc: Codex CLI (`CODEX_OK`), Gemini trong Antigravity qua agentapi (`GEMINI_OK`)
- [x] Bộ thiết kế `docs/design/00–04`, context `AGENTS.md`/`GEMINI.md`/`CLAUDE.md`, template, script, skill

## Đang chờ
- [x] Khách hàng duyệt thiết kế v0.2 — **giờ 0 = 2026-12-13 04:28**

## Backlog (WBS chi tiết: `docs/design/03-plan.md` mục 4)
| ID | Ai | Trạng thái |
|---|---|---|
| PM-01 | Claude | DONE (giờ ~0.5) — monorepo, contracts v0, CI, Postgres :5544, GitHub main/develop |
| BE-01 | Codex | DONE (giờ ~1.3) — 31 bảng, exclusion constraint, seed, 18 test |
| BE-02 | Codex | DONE (giờ ~2.3) — NestJS, auth cookie, khóa 5 lần sai, code sequence, 42+17 test |
| FE-01 | Gemini | DONE (giờ ~0.9) — @tpn/ui, /dev/ui, Vitest+Playwright |
| FE-02 | Gemini | DONE (giờ ~2.6) — shell, login, i18n, PWA, MSW, 14 test + 4 e2e |
| BE-03 | Codex | DONE (giờ ~3.0) — catalog, room-classes + sửa giá, pricing quote, 98 unit + 45 e2e |
| BE-04 | Codex | IN_PROGRESS (giao giờ ~3.1) — board API |
| FE-03 | Gemini | IN_PROGRESS (giao giờ ~3.1) — Tiền sảnh (lưới Gantt) |
| PM-02 | Claude-PM | TODO — nghiệm thu M0 (chạy web + API thật, chụp ảnh) |
| … M1–M4 | | TODO |
