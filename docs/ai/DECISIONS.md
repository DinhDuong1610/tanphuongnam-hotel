# DECISIONS (đã chốt — không bàn lại)

## 2026-12-13 — Phạm vi hệ thống mới (người dùng chốt)
1. **Chỉ xây phần Lễ tân** (Front office) của PMS cũ. Không làm phần Quản trị (admin) và Nhà hàng.
2. **Bỏ** phiếu dịch vụ, minibar, giặt là, hỏng đồ và các báo cáo liên quan (doanh thu dịch vụ, doanh thu minibar, tổng hợp minibar), vì khách sạn đã ngưng kinh doanh các dịch vụ này.
3. **Không có website cho khách tự đặt phòng** (không làm booking engine).
4. Danh mục **hạng phòng, giá phòng, danh sách phòng** và các danh mục khác: hardcode hoặc cấu hình sẵn (seed) giống hệt hệ thống cũ, vì khách sạn không thay đổi.
5. **Có chuyển dữ liệu cũ** sang hệ thống mới. Rất quan trọng, nhưng chỉ làm **sau khi** hệ thống mới hoàn thiện ở mức cơ bản. Do đó schema mới phải giữ được các khóa/mã cũ (mã đặt phòng `B…`/`W…`, mã CO bill, số hóa đơn) để import về sau.
6. **Giá phòng thay đổi theo mùa** → cần bảng giá theo mùa (hạng phòng × khoảng ngày), seed giống hệ thống cũ.
7. **Phải khai báo lưu trú với công an** → hồ sơ khách cần đủ trường theo mẫu khai báo; có chức năng xuất danh sách khai báo.
8. **Chưa làm hóa đơn điện tử.** Thay vào đó làm **đầy đủ báo cáo** (tất cả báo cáo lễ tân của hệ thống cũ, trừ các báo cáo dịch vụ/minibar đã bỏ), có xuất file.
9. **Không tách quyền** Lễ tân / Quản lý: mọi tài khoản cùng một quyền (vẫn có đăng nhập và nhật ký thao tác theo từng người).
10. **Giữ phòng ảo 9000, 9001** (hạng DOOM) như hệ thống cũ.
## 2026-12-13 (tối) — Cắt phạm vi (khách hàng chốt, thay thế các mục liên quan ở trên)
13. **Không có AI** trong hệ thống: bỏ toàn bộ AI-1 → AI-5 (quét giấy tờ, trợ lý hỏi đáp, đọc email OTA, tóm tắt ngày, gợi ý giá). Codex chỉ còn vai backend + test.
14. **Bỏ popup "Danh sách chưa check-out"** khi mở Tiền sảnh.
15. **Chưa làm giá theo mùa** (thay mục #6). Thay vào đó, **lễ tân tự sửa giá của từng hạng phòng** (giá công bố VND/USD) trên giao diện; giá mới áp dụng cho các đặt phòng tạo sau khi sửa. Vẫn sửa được giá riêng cho từng đặt phòng như hệ thống cũ.
16. **Bỏ nhật ký thao tác** (màn hình tra cứu và bảng audit log). Chứng từ tài chính vẫn lưu người tạo, người hủy và thời điểm (BR-05).
17. **Bỏ kiểm toán đêm (night audit).** Trạng thái No-show do lễ tân đánh dấu bằng tay.
12. **Stack:** Next.js (App Router) + TypeScript + PostgreSQL + Prisma; Tailwind CSS; Postgres chạy bằng Docker Compose. (chốt 2026-12-13)
11. **Cách lấy dữ liệu cũ:** bắt request của web cũ và đọc response (gọi lại các endpoint mà giao diện web cũ dùng, với phiên đăng nhập của người dùng). Thực hiện ở giai đoạn 2.

## 2026-12-13 04:28 — Khách hàng DUYỆT bộ thiết kế v0.2 ("Duyệt, bắt đầu")
18. Duyệt `docs/design/01–04` v0.2, gồm kiến trúc tách `apps/web` (Next.js) + `apps/api` (NestJS) và "app" = PWA (mặc định trong thiết kế). **Đồng hồ 100 giờ bắt đầu lúc 2026-12-13 04:28.**
19. Postgres dev chạy cổng host **5544** (tránh đụng container của dự án khác trên máy).

## 2026-12-13 (giờ ~6.3) — Enum trạng thái buồng khi có khách (BE-06)
20. Contracts/SRS chỉ có 6 trạng thái buồng (CLEAN, DIRTY, CLEANING, OUT_OF_ORDER, REPAIR, LOCKED) — **không thêm OCCUPIED**. Trạng thái "có khách" suy ra từ reservation_room `IN_HOUSE`. Khi check-in, buồng chuyển `DIRTY` (nghĩa vận hành: phòng đang dùng, cần dọn hằng ngày); check-out/move giữ `DIRTY`; housekeeping screen dựa vào reservation để biết phòng có khách.

## 2026-12-13 (giờ ~7.2) — FE-05
21. Client không gắn bodySchema cho PATCH dùng `.partial()` (Zod 4 tự chèn default làm ghi đè trường không gửi); MSW/BE vẫn validate body. Follow-up M2: map `ApiError.code` → key i18n thay vì hiện thẳng `message` từ server; thêm test lọc ngày/groupName/bookerName cho màn tìm kiếm.

## 2026-12-13 (giờ ~8.7) — FE-06
22. Route màn thanh toán chốt là **`/payments/:reservationId`** (FE-07 dùng; folio lấy từ `GET /reservations/:id/folio`).
23. Payload lưu trú của BE-06 (`stay.schemas.ts`: StaySelection, MoveRoomRequest, priceFromDate) sẽ được Lead đưa vào `packages/contracts` (task CT-01) — FE/BE bỏ bản mirror sau đó.
24. Cần endpoint danh sách check-in/check-out phía BE (`GET /stays?mode=arrivals|departures&date=` trả số dư + hk) để bỏ N+1 trong `useStayRoomsFeed` (FE-06 hiện gọi search + chi tiết từng booking). Giao cùng CT-01.

## 2026-12-14 — BE-11
25. Mọi kết nối DB (Prisma + raw pg) ép `TimeZone=UTC`: adapter-pg 7.10.1 gửi Date không kèm offset, phiên +07 làm cột timestamptz lệch 7h dù API đọc ra vẫn "đúng". Import dữ liệu cũ (GĐ2) phải đi qua adapter đã sửa hoặc literal timestamptz có offset. Chi tiết `apps/api/docs/BE-11.md`.
26. Test API: mỗi lần chạy Vitest dùng schema riêng `t_<pid>_<uuid>` (tạo + migrate + seed, drop khi xong) → nhiều worktree/agent chạy test song song an toàn.
27. Bộ đếm Tiền sảnh là phân hoạch 44 phòng: LOCK (LOCKED/OUT_OF_ORDER/REPAIR) ưu tiên, rồi trạng thái lượt ở hôm nay, còn lại EMPTY — tổng luôn = số phòng.

## 2026-12-14 — Mặc định tạm cho câu hỏi nghiệm thu M1 (khách cho phép Lead tự chốt, chờ khách xác nhận)
28. Sửa đặt phòng **có** đổi ngày đến/đi, số người, suất ăn sáng, hạng phòng (giống web cũ; API đã hỗ trợ) — giao FE ở M2.
29. Giá USD hạng phòng: giữ $0 trong seed cho đến khi khách gửi bảng giá; hạng "Doom" coi là hạng của phòng ảo 9000/9001.
30. "Phòng trống" **không** tính phòng khóa/sửa chữa/không kinh doanh (đã làm ở BE-11, DECISIONS #27).
31. Đặt phòng mới mặc định "Chờ xác nhận" (TENTATIVE), giữ như web cũ; cờ "Đã xác nhận" trên form để đổi.
32. Giờ nhận phòng 14:00, trả phòng 12:00 (quá 12:00 → trả phòng muộn).

## 2026-12-14 — FE-07
33. Cho phép **thanh toán một phần** (SRS F13: "cho phép nhiều lần thanh toán"); bỏ chặn `errorUnderpaid` ở màn thanh toán — phần còn lại tiếp tục nằm trong folio.
34. Bản in FE-07 render phía client từ JSON; khi BE-08 có HTML in phía server, FE chuyển sang dùng (task nhỏ sau BE-08).

## 2026-12-14 — BE-08 / FE-06b
35. Bản in là HTML do server render (`GET /invoices/:id/print`, `/deposits/:id/print`, `/payment-vouchers/:id/print`, `/reservation-rooms/:rid/registration-card`); dữ liệu hóa đơn JSON lấy từ `GET /invoices/:id`. Web lấy HTML bằng fetch có cookie và hiển thị trong iframe → **web và API phải cùng site** khi triển khai (cùng domain gốc, cookie `SameSite=Lax`), xem design §deploy.
36. Chưa có API thêm phòng vào đoàn đã tạo — ghi nhận, làm nếu khách cần.

## 2026-12-14 — BE-09
37. Báo cáo PDF render bằng Playwright/Chromium trong API (mỗi request mở/đóng một browser). Khi viết Dockerfile production (M4) phải cài `npx playwright install --with-deps chromium`; thiếu Chromium thì API trả 503.
38. Công suất/phòng khóa lấy theo **trạng thái hiện tại** của phòng (chưa lưu lịch sử khóa) — báo cáo kỳ quá khứ có thể lệch nếu phòng đã đổi trạng thái.
39. Doanh thu ngày hiện chỉ gồm tiền phòng (chưa có module dịch vụ).
40. Công nợ: số dư dương thuộc công ty của booking; thanh toán "nợ" thuộc công ty trên hóa đơn — `[cần xác nhận]` với khách.

## 2026-12-14 — BE-10
41. Khai báo lưu trú: khi khách chưa gửi mẫu, file xuất tạm là **Excel 2 sheet** ("Người Việt Nam", "Người nước ngoài"), cột theo thứ tự trường F12 `[cần xác nhận]` — đổi sang mẫu chính thức khi khách gửi.

## 2026-12-14 — PM-04 (nghiệm thu M2)
42. Check-in **vẫn chặn** khi hồ sơ khách (phòng thật) thiếu trường khai báo lưu trú F12 — để dữ liệu khai báo công an luôn đủ; chặt hơn F7 nên `[cần xác nhận]` với khách.
43. Khách trả thừa: cho phép trả phòng nhưng cảnh báo rõ số tiền cần hoàn (FE-11).
44. Bản in chưa có điện thoại/MST khách sạn — chờ khách cung cấp; tạm ẩn dòng trống (Codex, sau BE-10).
45. Khách trả thừa ở hóa đơn trước = **tín dụng của đặt phòng**, tự trừ vào hóa đơn kế tiếp (API chấp nhận thanh toán + tín dụng ≥ tổng HĐ); hủy hóa đơn trả lại tín dụng. Còn dư khi trả phòng → cảnh báo hoàn khách (DECISIONS #43).

## 2026-12-15 — Khách đổi phạm vi
46. Khách yêu cầu **ẩn Khai báo lưu trú và Hóa đơn** (bỏ qua các câu hỏi #40–42, #44). Làm bằng feature flag, mặc định tắt, giữ code/API để bật lại: web `NEXT_PUBLIC_FEATURE_RESIDENCE`, `NEXT_PUBLIC_FEATURE_INVOICES`; API `RESIDENCE_REQUIRED_ON_CHECKIN` (mặc định false → check-in chỉ cần phòng + khách đại diện có họ tên, đúng F7; thay #42). "Ẩn hóa đơn" = ẩn chọn VAT/MST, mọi nút In hóa đơn và màn danh sách hóa đơn; thu tiền trong folio, đặt cọc, phiếu chi, các bản in khác giữ nguyên. FE-10 tạm dừng (WIP trên nhánh `feat/FE-10-residence`).

## 2026-12-15 — PM-05 (nghiệm thu M3)
47. Từ 15/12 Codex hết credit: task backend do Claude (subagent) làm trong worktree như Codex; quy trình review/verify giữ nguyên.
48. BE-13: chấp nhận 7 cảnh báo `npm audit` mức high phía API (không có đường gọi, giải trình trong `apps/api/docs/BE-13.md`); gói web `@hookform/resolvers` xử lý ở M4. DB đo hiệu năng `tpn_perf` sẽ xóa (tạo lại bằng `npm run seed:volume`). Báo cáo stay-list ~1,6 s/20k booking — tối ưu sau nếu khách thấy chậm.
49. Follow-up BE-13 (task backend kế tiếp): backup script không truyền `DATABASE_URL` qua argv (dùng biến PG*/PGPASSFILE); runbook deploy ghi chú index `perf_guest_recent` khóa ghi bảng guest vài giây khi migrate.

## 2026-12-15 — PM-06a (deploy)
50. Production: Docker Compose (`infra/docker-compose.prod.yml`) gồm postgres + api + web + **Caddy** (HTTPS tự động, `/api/*` → api, còn lại → web, cùng một origin). Hướng dẫn: `docs/ops/RUNBOOK.md`.
51. Image api giữ ~1,9 GB (Chromium cho PDF + Prisma CLI để `migrate deploy` khi khởi động) — chấp nhận, tối ưu sau nếu cần.
52. Seed tạo 10 tài khoản lễ tân với mật khẩu tạm, **bắt đổi mật khẩu lần đầu** — giữ; khi bàn giao, khách đổi hoặc khóa tài khoản không dùng (ghi trong RUNBOOK).
53. API chặn tài khoản còn `mustChangePassword`: mọi route trả 403 `FORBIDDEN` trừ `/auth/me`, `/auth/change-password`, `/auth/logout` (M4 lỗi #1). DB test đánh dấu `admin`/`asc`/`hoa` đã đổi mật khẩu.
54. FE-12: màu chữ phụ `--color-text-muted` đổi `#64748b` → `#526071` để đạt tương phản WCAG AA; vùng chạm ≥ 44 px dưới 1280 px (`max-xl:`). `/dev/ui` chỉ mở ở môi trường dev.

## 2026-12-17 — Đồng bộ cổng khai báo lưu trú (feat/legacy-sync)
55. Lấy dữ liệu từ cổng tbltkbtt bằng **tiện ích Chrome** trên máy lễ tân, dùng phiên đăng nhập sẵn có của cổng; token không rời trình duyệt. Chỉ lấy về, không gửi lên. Tự đồng bộ 60 phút một lần, có thêm nút đồng bộ tay. Lễ tân và admin đều được dùng. Một cơ sở lưu trú. Không tải ảnh giấy tờ.
56. Mỗi lượt từ cổng tạo thẳng đặt phòng, phòng và khách. Đã có ngày đi thì là CHECKED_OUT và **thanh toán = giá hạng phòng × số đêm** (VND, tiền mặt, ghi chú KBTT). Trùng với lượt nhập tay thì gắn vào lượt có sẵn. Chi tiết ở `docs/design/05-sync-kbtt.md`.
57. Lượt khai báo trên cổng có số phòng không có trong danh mục (607, 611, 709, 804, 807, 810, 906, 907, 909, 911, 1006, 1009, 1107, 411 — 25 lượt, tháng 05/2026) là gõ nhầm: **bỏ qua**, ghi lý do UNKNOWN_ROOM (khách chốt 17/12).
58. Giờ trả phòng trên cổng (ngayDiCslt) thường do lễ tân **bấm checkout muộn**, không phải khách trả phòng muộn. Lượt từ cổng đã có ngày đi → CHECKED_OUT, không tính trả phòng muộn. Gom theo **đêm lưu trú**; đoàn sau vào cùng phòng sau ngày đi dự kiến của đoàn trước thì đoàn trước bị cắt ngày đi tại ngày đoàn sau đến; vào trước ngày đi dự kiến thì coi là người đi cùng (khách chốt 17/12).
59. Từ ngày hiện tại trở đi lấy **toàn bộ đặt phòng từ One Hotel** (tiện ích Chrome, cookie phiên). Xung đột phòng/đêm luôn **ưu tiên KBTT**, bản One Hotel bị bỏ qua hoặc huỷ (khách chốt 17/12). Chi tiết `docs/design/06-sync-onehotel.md`.
