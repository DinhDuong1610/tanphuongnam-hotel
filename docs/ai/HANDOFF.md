# HANDOFF

## Đã làm (2026-12-12)
- Tạo skill dự án `.claude/skills/scan-web` (quy trình quét web cũ, chỉ đọc).
- Quét đợt 1 hệ thống cũ One Hotel PMS (`gialinh.onehotelonline.com`) bằng tài khoản lễ tân → tài liệu trong `docs/legacy/` (tổng quan, sitemap, module đặt phòng, data model, luồng nghiệp vụ, gaps).

- 2026-12-13: chốt phạm vi (DECISIONS #1–#11); lấy danh sách phòng; quét kết quả báo cáo SSRS; dò giá theo tháng (form đặt phòng trả cùng giá cho mọi tháng năm 2027, nên giá mùa nằm ở admin hoặc do lễ tân nhập tay); cập nhật đề xuất kiến trúc.

## Còn lại
- Quét menu Quản trị và Quản lý nhà hàng (cần tài khoản admin).
- Mở các form chi tiết: phiếu dịch vụ/minibar/giặt là/hỏng đồ, phiếu chi, đặt cọc, thanh toán/CO bill, chuyển phòng, chuyển thanh toán; các mẫu in.
- Bấm "Xem" trên các báo cáo in để lấy cột kết quả.
- Chốt danh sách tính năng mới, rồi đề xuất kiến trúc vào `docs/ai/DECISIONS.md`.

## Vướng
- Tài khoản hiện tại không thấy menu Quản trị và Quản lý nhà hàng.

## Cách tiếp tục
- Dùng skill `scan-web` với Claude in Chrome; web cũ phải đang đăng nhập trong Chrome.

## 2026-12-13 (chiều) — Chuẩn bị điều phối 3 AI
- Khách hàng giao: Claude = PM nghiệm thu + Lead/BA điều phối; Codex = backend + AI + test; Gemini (Antigravity, không dùng Gemini CLI) = frontend + test; mục tiêu 100 giờ.
- Kênh đã kiểm thử: `codex exec` (Codex 0.172, cờ `-s workspace-write`; `--full-auto` không còn) và Antigravity `agentapi` (`~/.gemini/antigravity/bin/agentapi.bat`, env lấy từ `daemon/hub_*.json`), kết quả trả qua `.agents/outbox/`.
- Quét thêm: màn hình thanh toán, phiếu chi (`docs/legacy/modules/payment.md`).
- Viết bộ thiết kế `docs/design/00–04`, context agent, template, script `scripts/agents/{gemini.ps1,codex.sh}`, skill dispatch/review/pm-acceptance.
- **Đang chờ khách hàng duyệt + trả lời `docs/ai/QUESTIONS.md` mục 1–5. Chưa viết code, chưa push GitHub.**
- 2026-12-13 (tối): khách hàng cắt phạm vi (DECISIONS #13–#17): bỏ AI, popup chưa check-out, giá theo mùa (thay bằng lễ tân sửa giá hạng phòng), nhật ký thao tác, night audit. Thiết kế nâng lên v0.2; kế hoạch còn 5 mốc (M0–M4), 28 task.

## 2026-12-13 04:28 — BẮT ĐẦU TRIỂN KHAI (giờ 0)
- Đang làm M0. Figma chưa có link → FE-01 dùng design tokens tạm, sẽ khớp Figma khi khách gửi.
- Giờ ~1.6: BE-01, FE-01 ACCEPT và merge vào develop (develop xanh 16/16 task turbo). Đang chạy BE-02 (Codex), FE-02 (Gemini). Ảnh FE-01 ở `docs/reports/M0/`.
- Lưu ý chạy local: cần `apps/api/.env` (copy từ `.env.example`), vì `prisma generate` đọc DATABASE_URL.
- Sửa `scripts/agents/codex.sh`: thêm `--add-dir $REPO/.git` để Codex tự commit được trong worktree.

## 2026-12-13 ~07:05 (giờ ~2.6) — TẠM DỪNG theo yêu cầu khách hàng
- Đã merge vào develop: PM-01, BE-01, BE-02, FE-01, FE-02 (develop xanh 16/16 task turbo, đã push).
- **Đang chạy dở khi dừng:** BE-03 (Codex, worktree `../tanphuongnam-wt/BE-03`, log `.agents/logs/BE-03.log`). Để Codex chạy hết; khi tiếp tục: đọc `.agents/outbox/BE-03.md` → skill review-task (Lead commit thay nếu sandbox chặn git).
- **Việc tiếp theo khi khách bảo tiếp tục:** (1) review BE-03; (2) PM-02 nghiệm thu M0: `npm run db:up`, `npm run dev -w @tpn/api` + `npm run dev -w @tpn/web` (không bật mock), đăng nhập `minh`/`ChangeMe@123` → đổi mật khẩu → shell; chụp ảnh vào `docs/reports/M0/`, viết README, gửi khách, merge develop → main, tag m0; (3) viết + giao FE-03 (Tiền sảnh) cho Gemini và BE-04 (Board API) cho Codex.
- Ghi chú: merge nào cũng hay xung đột `package-lock.json` → `git checkout --theirs package-lock.json && npm install` rồi commit.

## 2026-12-13 ~07:30 (giờ ~3.3) — TIẾP TỤC SAU TẠM DỪNG
- **BE-03 ACCEPT**: tự chạy lại lint/typecheck/98 unit/45 e2e đều xanh trong worktree; Lead commit thay Codex (`ea5d413`), merge `develop` (`36f0c64`), push. Báo cáo đã cất vào `.agents/outbox/done/BE-03.md`.
- **M0 nghiệm thu (PM-02)**: chạy API + web thật (không mock), đăng nhập/đổi mật khẩu/đăng xuất thật, chụp 8 ảnh vào `docs/reports/M0/`, viết `README.md`. Kết luận M0 ĐẠT (Figma còn thiếu link → tokens tạm).
- **Đang chạy:** BE-04 (Codex, board API) worktree `../tanphuongnam-wt/BE-04`; FE-03 (Gemini, Tiền sảnh) worktree `../tanphuongnam-wt/FE-03`. Task: `.agents/tasks/BE-04.md`, `FE-03.md`.
- **Khi có báo cáo:** chạy skill `review-task` cho từng task. BE-04 cần Postgres; FE-03 cần `NEXT_PUBLIC_API_MOCKING=enabled` khi tự dựng app để xem.
- **Việc tiếp theo:** BE-05 (Reservation API — dùng `PricingService.calculate`, xem README BE-03), FE-04 (form đặt lẻ), FE-05 (đoàn + Giá phòng). PM-03 ráp FE↔BE thật, e2e "đặt phòng".
- **Lưu ý môi trường:** Chrome extension không kết nối được (OAuth lệch tài khoản) → dùng Playwright script `.agents/tools/m0-screenshots.mjs` để chụp nghiệm thu. Worktree `../tanphuongnam-wt/BE-03` còn sót (xóa bị chặn bởi chính sách) — có thể xóa tay bằng `git worktree remove ../tanphuongnam-wt/BE-03 --force`.

## 2026-12-13 (giờ ~4.0) — BE-04 + FE-03 accepted, M0 đã release
- **BE-04 ACCEPT** (board API): tự chạy 142 unit + 65 e2e (TZ Honolulu) xanh; commit thay Codex `7b0d60f`, merge `efcc6f8`, push. | **FE-03 ACCEPT** (Tiền sảnh): 29 test + 5 e2e + build xanh, ảnh trong `.agents/outbox/FE-03/`; merge `89b3b09`, push.
- **M0 đã merge `main` + tag `m0`**, biên bản `docs/reports/M0/README.md`. Develop xanh 6/6 task turbo.
- Ảnh FE-03 trong outbox bị Lead xóa nhầm rồi chụp lại từ e2e (`apps/web/test-results/screenshots`).
- **Đang chạy:** BE-05 (Reservation API, Codex) + FE-04 (form đặt lẻ, Gemini).
- **Quy ước mới của khách/Lead:** review giao subagent để tiết kiệm context; task file ngắn, chi tiết link SRS/design; gộp verify một lần; chỉ xem ảnh khi cần đánh giá UI.
- **CI:** GitHub Actions chưa từng tạo run (0 run, repo private) dù workflow active; cần khách kiểm tra Settings → Billing/Actions. Cục bộ turbo vẫn xanh; đã sửa báo cáo M0 thành "đạt một phần".

## 2026-12-13 (giờ ~6.1) — BE-05 + FE-04 accepted
- **BE-05 ACCEPT**: 160 unit + 79 e2e độc lập xanh (TZ Honolulu); commit giúp Codex `b938a85`, merge `b4b0909`. **FE-04 ACCEPT**: 39 test + e2e 6/6 (lần đầu fail 1 test do cold-compile networkidle, rerun xanh); merge `648441c`. Ảnh FE-04 trong `.agents/outbox/FE-04/`.
- **Lưu ý:** subagent review bị hủy do API hết credit → Lead tự review bằng grep chọn lọc; `npm test` full-suite có thể fail `@tpn/ui` do tranh CPU khi e2e chạy song song — chạy riêng lại xanh.
- **Đang chạy:** BE-06 (check-in/out, restore, move, đổi giá từ X — Codex), verify đang chạy. Codex hỏi enum hk: **không có OCCUPIED trong contracts/SRS** — dùng IN_HOUSE (reservation) + DIRTY (buồng), đã xác nhận đúng SRS BR-07; sẽ ghi DECISIONS.md khi accept.
- **Tiếp theo:** FE-05 (form đoàn + gán phòng + search + availability + Giá phòng, Gemini) sau khi BE-06 xong; sau đó BE-07 (tài chính).

## 2026-12-13 (giờ ~7.8) — FE-05 accepted, PM-03 ráp FE↔BE thật
- **FE-05 ACCEPT** (subagent review): 48 test + 10 e2e, vi/en 756 key khớp; merge `2242466`. Follow-up ghi DECISIONS #21.
- **BE-07** vòng 1 đạt (198 unit + 113 e2e), commit trên nhánh `c72cbf7`, **chưa merge**; Codex đang làm vòng follow-up (tên người tạo/hủy trong contract finance, một nguồn số dư, page response sạch, amountVnd cọc, offset chuyển thanh toán). Sau merge: `npm run db:migrate -w @tpn/api` (có migration finance).
- **PM-03 dò ráp nối** (web build production + API thật, không MSW): 7/7 luồng M1 qua. Lỗi tìm ra:
  1. Service worker bị CSP của chính nó chặn request sang origin API → login hỏng ở bản production. **Đã sửa** `db66f28` (SW bỏ qua request khác origin), chạy lại 7/7 qua với SW bật.
  2. **Thiếu `GET /guests?q`** ở BE (contract + FE có, không task BE nào nhận) → ô tìm hồ sơ khách cũ 404. Giao Codex sau BE-07.
  3. Mã đoàn đầu tiên sau reset là B000002 (seed tiêu 1 số?) — kiểm tra sau.
- **Lưu ý môi trường:** Next 16 chỉ cho 1 `next dev` mỗi thư mục → chạy web thật song song thì dùng `next build` + `next start -p <port>` với `NEXT_PUBLIC_API_BASE_URL`; API: `API_PORT`, `WEB_ORIGIN`. Script dò M1 (Playwright) ở scratchpad phiên này, nên chuyển vào `.agents/tools/m1-flows.cjs` (đã chép). DB dev đã bị `db:reset` trong lúc dò (mật khẩu `minh` hiện là `NewPass@2026`).
- **Còn lại cho nghiệm thu M1:** thêm `GET /guests`, chụp ảnh chính thức vào `docs/reports/M1/`, viết README, merge develop→main, tag `m1`.

## 2026-12-14 — TẠM DỪNG theo yêu cầu khách (máy nặng)
- **Đã release:** M0 (tag m0), M1 (tag m1, main `516a761`). Develop xanh 6/6 sau merge BE-08 + FE-06b.
- **M2 đã merge:** BE-06, BE-06b, BE-07, BE-08, BE-11, FE-06, FE-06b, FE-07. Mặc định tạm cho câu hỏi khách: DECISIONS #28–36.
- **Đang chạy lúc dừng (để tự xong, chưa review):** FE-08 (Gemini, màn buồng phòng + follow-up FE-06b; conversation `4bfeb575-8115-443d-8010-cdcbdd0b0170`), BE-09 (Codex, 9 báo cáo M3).
- **Khi khách nói "tiếp tục":**
  1. Review FE-08 + BE-09 (subagent review, một lệnh verify gộp). Codex không tự commit được → Lead commit thay (`Co-Authored-By: Codex`). BE-09 có contracts mới → `npm run build -w @tpn/contracts`; có thể có migration → `npm run db:migrate -w @tpn/api`.
  2. PM-04 nghiệm thu M2 (subagent theo `.claude/skills/pm-acceptance`): luồng đặt → nhận phòng → thu cọc → thanh toán (VND+USD, đổi trừ cọc) → trả phòng; buồng phòng; bản in. Chạy hệ thống thật bằng `next build` + `next start -p 3001` và API `API_PORT=4001 WEB_ORIGIN=http://localhost:3001`; script mẫu `.agents/tools/m1-flows.cjs`. Ảnh vào `docs/reports/M2/`. Đạt → merge main, tag m2.
  3. M3 còn: BE-10 (khai báo lưu trú), FE-09 (trang báo cáo + in A4), FE-10 (khai báo lưu trú).
- **Vướng còn mở:** GitHub Actions chưa từng chạy (repo private, kiểm tra Billing/Actions). Worktree cũ trong `../tanphuongnam-wt/` có thể dọn bằng `git worktree remove` khi rảnh.

## 2026-12-15 — M2 ĐẠT (tag m2), M3 gần xong, bắt đầu M4
- Đã merge: BE-09 (9 báo cáo), BE-09b (khách quá hạn), FE-08 (buồng phòng), FE-09 (trang báo cáo), BE-10 (API khai báo lưu trú), BE-12 (tín dụng khách trả thừa #45, ẩn dòng in trống #44), FE-11 (sửa lỗi M2).
- PM-04: `docs/reports/M2/README.md` — chạy lại `.agents/tools/m2-flows.cjs` 23/23 PASS → main `918c8af`, tag `m2` (đã push).
- Đang chạy: FE-10 (Gemini, màn hình khai báo lưu trú, conversation `bd429287-…`), BE-13 (Codex, hiệu năng/bảo mật/backup).
- Tiếp theo: review FE-10 → PM-05 nghiệm thu M3 (`docs/reports/M3/`) → merge main tag m3. M4: FE-12 (responsive/PWA/a11y/e2e toàn bộ), PM-06 (Docker production + Chromium cho PDF #37, tài liệu, UAT).
- Câu hỏi chờ khách: chặn check-in khi thiếu trường khai báo (#42), SĐT/MST khách sạn (#44, env `HOTEL_PHONE`/`HOTEL_TAX_CODE`), mẫu file khai báo lưu trú (#41), quy tắc công nợ (#40).
- Lưu ý máy: RAM thấp — chạy verify tuần tự, vitest `--pool=forks --maxWorkers=1`, e2e `--workers=1`; worktree mới cần chép `.env` và `apps/api/.env`.

## 2026-12-16 — M4 ĐẠT, tag m4
- FE-12 (Gemini) merge: responsive/tablet, PWA, axe a11y, e2e toàn luồng, lỗi web M3. Lead sửa race trong `full-flow-fe12.spec.ts`. Máy cần Chromium Playwright rev 1259 (đã cài).
- Hướng dẫn sử dụng: `docs/user-guide/huong-dan-su-dung.md`. Checklist UAT: `docs/uat/UAT-checklist.md`. Biên bản: `docs/reports/M4/README.md`.
- PM-06: ĐẠT CÓ ĐIỀU KIỆN → Lead sửa lỗi #1–#5 (API chặn đổi mật khẩu bắt buộc, `/dev/ui` 404 ở prod, tổng còn thu check-out, run-e2e build deps, RUNBOOK khóa tài khoản) → ĐẠT. Verify: API 307+201, Web 95 unit + 24 e2e.
- Công cụ: `.agents/tools/m4-flows.cjs` (luồng thật), `m4-security-perf.cjs`. DB `tpn_m4` để lại cho chạy lại.

### Còn lại
- Khách chạy UAT + ký; trả lời câu hỏi mục 7 của biên bản M4 (domain/máy chủ, SĐT/MST khách sạn, số tài khoản, hiệu năng stay-list).
- ~~Nit FE-12~~ xong (2026-12-16): DataTable dùng prop sticky (mặc định true, giữ hành vi cũ), merge `b9f0104`. Phần đổi `text-white` sang token màu đã **hoàn tác**, vì làm hỏng axe a11y (chữ nút thành `#0f172a`). Web e2e sau khi hoàn tác: 23 + 1 (flags-off) đạt.
- **Lỗi gốc phát hiện khi chạy e2e (chưa sửa):** Tailwind 4 dịch `text-[var(--text-xs..2xl)]` thành `color: var(--text-*)` chứ không phải `font-size`. Hệ quả: (1) các token cỡ chữ này **chưa bao giờ có tác dụng**; (2) class này ghi đè màu chữ, và giá trị không hợp lệ làm chữ rơi về màu kế thừa. `text-white` chỉ thắng vì nằm sau trong file CSS. Cách sửa: đổi sang `text-(length:--text-base)` hoặc `text-[length:var(--text-base)]` trong `packages/ui` và `apps/web`, rồi mới đổi màu chữ sang token. Việc này làm **đổi cỡ chữ toàn app**, nên cần duyệt lại giao diện và chụp lại ảnh.
- **Bài học khi dọn worktree:** worktree có `node_modules/@tpn/*` là junction trỏ về `packages/*` của repo chính. `Remove-Item -Recurse` trên PowerShell 5.1 đi theo junction và **xoá luôn thư mục đích** (đã làm mất `packages/contracts`, khôi phục bằng `git restore`). Chỉ dùng `git worktree remove --force`, không dùng `Remove-Item -Recurse` cho worktree.
- ~~Dọn worktree~~ xong: chỉ còn `../tanphuongnam-wt/FE-10` (nhánh chưa merge).
- Backlog: FE-10 + `PATCH /guests/:id` nếu bật lại khai báo lưu trú; `m2-flows.cjs` cũ so với #46.
- Từ 2026-12-16 Lead làm trực tiếp trong app Claude desktop (không chạy CLI riêng).
- Codex hết credit: backend do Claude subagent làm (#47).

## 2026-12-17 — Đồng bộ cổng khai báo lưu trú (nhánh `feat/legacy-sync`, chưa push)
- Đã làm: contract `packages/contracts/src/portal-sync.ts`; BE-16 (API ingest + dựng lượt lưu trú/thanh toán), EXT-01 (`tools/kbtt-extension`, tiện ích Chrome MV3 đọc cổng bằng cookie phiên), FE-14 (`/residence/portal-sync`, tự đồng bộ 60 phút). Thiết kế `docs/design/05-sync-kbtt.md`, quyết định #55–58.
- Chạy thật trên DB riêng `tpn_kbtt` (cổng 5544): 4.123 khai báo (2.332 VN + 1.791 NN; 25 lượt phòng gõ nhầm bị bỏ qua) → 2.645 lượt lưu trú (17 đang ở, 2.628 đã checkout), 6.750 đêm, thanh toán KBTT 9,83 tỷ theo giá niêm yết.
- Chạy: Postgres Docker; API `DATABASE_URL=…/tpn_kbtt npm run dev -w @tpn/api`; web `npm run dev -w @tpn/web`; tiện ích: `npm run build -w @tpn/kbtt-extension` (env `TPN_WEB_ORIGINS` cho domain server) → Chrome Load unpacked `tools/kbtt-extension/dist`.
- Còn lại: tải lại trang giữa chừng để lại run RUNNING (tự FAILED sau 30 phút) — có thể cho engine gọi finish khi pagehide; 12 lượt > 20 đêm cần khách xem; build tiện ích với domain server thật khi deploy; phần dữ liệu One Hotel PMS chưa bắt đầu.
- Lưu ý: sandbox Codex không ghi được `.git` worktree → Lead commit thay.
- 2026-12-17 (tiếp): đồng bộ **One Hotel** (thiết kế `docs/design/06-sync-onehotel.md`, quyết định #59): BE-17, EXT-02, FE-15 đã merge. Chạy thật trên `tpn_kbtt`: 136 đặt phòng → 199 phòng CONFIRMED từ 17/12/2026 tới 25/01/2028 (866 đêm), 8 mục bỏ qua, 0 chồng lấn với KBTT. Tiện ích cần build lại với `TPN_WEB_ORIGINS` (domain server) và `TPN_ONEHOTEL_ORIGIN` khi deploy. Lượt tự động đầu sau khi tải lại tiện ích báo PORTAL_ERROR (tiện ích chưa sẵn sàng), lượt thủ công sau đó thành công.
