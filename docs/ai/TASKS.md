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
| BE-04 | Codex | DONE (giờ ~3.5) — board API, 142 unit + 65 e2e, 44×31 dưới 120ms |
| FE-03 | Gemini | DONE (giờ ~3.7) — Tiền sảnh Gantt, 29 test + 5 e2e, ảnh outbox/FE-03 |
| BE-05 | Codex | DONE (giờ ~5.1) — Reservation workflow API, 160 unit + 79 e2e |
| FE-04 | Gemini | DONE (giờ ~5.6) — Form đặt phòng lẻ, 39 test + 6 e2e |
| BE-06 | Codex | DONE (giờ ~6.3) — Check-in/out, move, đổi giá từ ngày X; 175 unit + 94 e2e |
| FE-05 | Gemini | DONE (giờ ~7.2) — Form đoàn, gán phòng, tìm kiếm, phòng trống, Giá phòng; 48 test + 10 e2e |
| BE-07 | Codex | DONE (giờ ~8.2) — Tài chính + contracts finance.ts; 202 unit + 117 e2e |
| BE-05b | Codex | DONE (giờ ~8.9) — GET /guests?q (thiếu khi chia task); 228 unit + 138 e2e; B000002 là mốc legacy (đúng) |
| FE-06 | Gemini | DONE (giờ ~8.7) — Check-in/out, chuyển phòng, đổi giá; 57 test + 13 e2e |
| BE-06b | Codex | DONE — contracts stay.ts + GET /stays (bỏ N+1); 234 unit + 143 e2e |
| BE-11 | Codex | DONE — cô lập DB test, giờ lưu DB lệch 7h, đếm phòng trống (điều kiện tag m1); 236 unit + 145 e2e |
| PM-03 | Claude-PM | DONE — M1 ĐẠT, main `516a761`, tag m1; mặc định tạm DECISIONS #28–32 |
| BE-08 | Codex | DONE — housekeeping API + mẫu in; 255 unit + 160 e2e; thêm GET /invoices/:id |
| FE-07 | Gemini | DONE — Thanh toán, cọc, phiếu chi, bản in; 70 test + 16 e2e (2 test hỏng do ngày cứng, sửa ở FE-06b) |
| FE-06b | Gemini | DONE — sửa ngày/số người/hạng; dùng GET /stays + contracts stay.ts; 75 test + 17 e2e |
| FE-08 | Gemini | DONE — Buồng phòng + follow-up FE-06b (80 test + 18 e2e) |
| FE-09 | Gemini | DONE — 9 trang báo cáo, Excel/PDF/In A4 (85 test + 19 e2e) |
| PM-04 | Claude-PM | DONE — M2 ĐẠT CÓ ĐIỀU KIỆN (13 đạt, 1 có điều kiện, 5 lỗi nhỏ), `docs/reports/M2/` |
| FE-11 | Gemini | DONE — sửa lỗi M2, 2 vòng review (88 test + 21 e2e) |
| BE-09 | Codex | DONE — 9 báo cáo JSON/xlsx/pdf, merge `46e1951` (271+176 test) |
| BE-09b | Codex | DONE — khách quá hạn trả phòng trong báo cáo + board, hoàn cọc USD (272+177 test) |
| BE-10 | Codex | DONE — Khai báo lưu trú API, 2 vòng review (286+191 test) |
| BE-12 | Codex | DONE — tín dụng khách trả thừa + bản in ẩn dòng trống, 2 vòng review (296+196 test) |
| FE-10 | Gemini | PAUSED — xong UI trên nhánh `f38f901` chưa merge; nếu bật lại cần thêm API `PATCH /guests/:id` |
| FE-13 | Gemini | DONE — cờ ẩn Khai báo lưu trú + Hóa đơn, mặc định tắt (94 test + 22 e2e) |
| PM-05 | Claude-PM | DONE — M3 ĐẠT CÓ ĐIỀU KIỆN (9 đạt, 2 có điều kiện; 1 major, 5 minor), `docs/reports/M3/` |
| BE-15 | Claude (thay Codex) | DONE — sửa xuất báo cáo M3 (307+201 test) |
| PM-06a | Claude (subagent) | DONE — Docker prod + Caddy + backup + RUNBOOK, chạy thử local đạt |
| FE-12 | Gemini | DONE — responsive/tablet, PWA, axe a11y, e2e toàn luồng, lỗi web M3 #2/#5/#6 (95 unit + 23 e2e; Lead sửa race e2e) |
| DOC-01 | Claude (subagent) | DONE — hướng dẫn sử dụng lễ tân `docs/user-guide/huong-dan-su-dung.md` |
| PM-06 | Claude-PM | DONE — M4 ĐẠT (sau khi Lead sửa 5 lỗi thấp/trung bình), `docs/reports/M4/`, checklist `docs/uat/UAT-checklist.md`; main tag m4 |
| UAT | Khách hàng | TODO — chạy `docs/uat/UAT-checklist.md`, ký biên bản |
| BE-14 | Codex | DONE — check-in chỉ cần khách đại diện, cờ RESIDENCE_REQUIRED_ON_CHECKIN (299+198 test) |
| BE-13 | Claude (thay Codex) | DONE — hiệu năng, bảo mật, backup/restore (merge d138db3) |
| PM-02 | Claude-PM | DONE (giờ ~3.4) — M0 ĐẠT, 8 ảnh docs/reports/M0, main tag m0 |
| FE-12-nits | Claude (Lead) | DONE — DataTable dùng prop stickyFirstColumn/stickyActionsColumn, nút primary/danger + DatePicker dùng token foreground; merge `b9f0104` (ui 13 test, web 95 unit; chưa chạy e2e) |
| Dọn worktree | Claude (Lead) | DONE — gỡ 15 worktree đã merge, giữ FE-10 (chưa merge) |
| BE-16 | Codex | DONE — merged feat/legacy-sync (2 rework: gom theo đêm, cắt ngày đi khi bấm checkout muộn). Chạy thật DB tpn_kbtt: 4.123 khai báo → 2.645 lượt lưu trú |
| FE-14 | Gemini | DONE — merged feat/legacy-sync; web 116 test xanh |
| EXT-01 | Codex | DONE — merged feat/legacy-sync (cookie auth sau rework; chưa thử trên cổng thật) |
| BE-17 | Codex | DONE — merged; chạy thật: 136 đặt phòng → 199 phòng CONFIRMED (17/12/2026–25/01/2028), 0 trùng với KBTT |
| EXT-02 | Codex | DONE — merged; đọc One Hotel thật OK |
| FE-15 | Gemini | DONE — merged; web 125 test xanh |
| BE-18 | Codex | DONE — ẩn phòng (801, 802, 9000, 9001), nhãn đoàn = tên khách |
| EXT-03 | Codex | DONE — popup tiện ích mới + icon |
| FE-16 | Gemini | DONE — bỏ header Tiền sảnh, ẩn menu Khai báo lưu trú, ẩn/hiện phòng ở trang Giá phòng |
