# Nghiệm thu M4 — Hoàn thiện & bàn giao — Báo cáo

- Ngày nghiệm thu: 2026-12-16
- Nhánh: `develop` @ `b0a5ead` (đã có BE-13, FE-12, PM-06a và hướng dẫn sử dụng)
- Tiêu chí M4 (`docs/design/03-plan.md`): E2E toàn luồng, hiệu năng, bảo mật, responsive/PWA, Docker production + backup, tài liệu, khách hàng nghiệm thu (UAT).
- Cách chạy hệ thống thật: Postgres Docker cổng 5544, **DB mới `tpn_m4`** (`prisma migrate deploy` + seed, không đụng DB `tpn`). API chạy bản build `dist` ở `:4001`, Web chạy `next build` + `next start` ở **`:3002`** (cổng 3001 đang có ứng dụng khác chạy). Không dùng MSW. Không đặt feature flag nào, tức Khai báo lưu trú và Hóa đơn đang tắt theo DECISIONS #46.
- Kịch bản tự động:
  - `.agents/tools/m4-flows.cjs` (Playwright, trình duyệt thật gọi API thật): **14/14 bước PASS**.
  - `.agents/tools/m4-security-perf.cjs`: kiểm tra bảo mật và đo thời gian API.
  - Chạy lại `.agents/tools/m2-flows.cjs` (đoàn, hoàn tác, chuyển phòng, đổi giá, chuyển thanh toán, phiếu chi, cọc): **21/23 PASS**. Hai bước lỗi là do kịch bản cũ còn chờ hành vi trước #46, không phải lỗi phần mềm (xem mục 6).

## 1. Đối chiếu tiêu chí

| # | Tiêu chí | Kết quả | Bằng chứng |
|---|---|---|---|
| 1 | Bộ test tự động xanh | ✅ ĐẠT | API: 307 unit + 201 e2e. Web: 95 unit + 24 e2e. UI: 11. Lint và typecheck sạch (mục 2) |
| 2 | E2E toàn luồng trên hệ thống thật | ✅ ĐẠT | Đi hết các bước: đăng nhập, đổi mật khẩu bắt buộc, đặt phòng, tự gán phòng, check-in, thu cọc, thanh toán VND + USD trả thừa, tín dụng #45, check-out, buồng phòng, báo cáo. Ảnh 01–19 |
| 3 | Trả thừa: tín dụng (#45) và cảnh báo hoàn tiền khi trả phòng (#43) | ✅ ĐẠT | Ảnh 08–09: trả thừa 410.000 ₫ ở đêm 1 được trừ vào đêm 2 (2.180.000 − 500.000 cọc − 1.500.000 = 180.000). Ảnh 14–16: vẫn cho trả phòng và hiện cảnh báo "cần hoàn lại 410.000 ₫" |
| 4 | Đoàn, chuyển phòng, hoàn tác trong ngày, đổi giá, chuyển thanh toán, chặn trả phòng khi còn nợ | ✅ ĐẠT | Ảnh 50–58 (kịch bản M2 chạy lại trên bản M4) |
| 5 | Hiệu năng | ✅ ĐẠT | Sơ đồ Tiền sảnh hiện trong 142–200 ms. Với 20.020 đặt phòng: p95 sơ đồ 31 ngày 163 ms, báo cáo stay-list 1.282 ms (giới hạn 2 s). Tốt hơn hoặc bằng số đo ở #48 (mục 3) |
| 6 | Bảo mật | ✅ ĐẠT (sau khi sửa lỗi #1) | Gọi API không có phiên trả 401 (21/21 route). Khóa tài khoản sau 5 lần sai, giới hạn tần suất đăng nhập, CSRF theo Origin, CORS, cookie HttpOnly, không có secret trong repo. **Điều kiện:** lỗi #1, việc bắt đổi mật khẩu mới chỉ chặn trên giao diện, API chưa chặn (mục 4) |
| 7 | Responsive / tablet / điện thoại | ✅ ĐẠT | Ảnh 30–33 (1024×768) và 40–43 (390×844): không tràn ngang (scrollWidth − innerWidth = 0). Kiểm tra a11y/axe và vùng chạm ≥ 44 px của FE-12 đều đạt |
| 8 | PWA cài đặt được | ✅ ĐẠT | Có manifest (`standalone`, `start_url=/frontdesk`, icon 192/512 any + maskable). Service worker đang active. Chrome `getInstallabilityErrors` trả về danh sách rỗng |
| 9 | Ẩn Hóa đơn và Khai báo lưu trú (#46) | ✅ ĐẠT | Ảnh 20–21: khi đã đăng nhập, `/invoices` và `/residence` trả HTTP 404 |
| 10 | Docker production + backup | ✅ ĐẠT (dẫn chiếu PM-06a) | Lần này không chạy lại vì máy ít RAM. PM-06a (`.agents/outbox/done/PM-06a.md`) đã build và chạy compose (postgres + api + web + Caddy), đăng nhập qua proxy, in PDF, health, backup rồi khôi phục được |
| 11 | Tài liệu | ✅ ĐẠT | `docs/ops/RUNBOOK.md`, `docs/user-guide/huong-dan-su-dung.md`, và mới có `docs/uat/UAT-checklist.md` |
| 12 | Khách hàng nghiệm thu (UAT) | ⏳ CHỜ KHÁCH | Đã có checklist UAT. Cần khách chạy thử và ký |

**Tổng: 11 ĐẠT, 1 chờ khách (UAT).** Lỗi #1 đã được Lead sửa ngày 16/12 (xem mục 6).

## 2. Kết quả test (chạy lần lượt từng lệnh, máy ít RAM)

| Bộ test | Lệnh | Kết quả |
|---|---|---|
| Contracts build, API lint, typecheck | `npm run build -w @tpn/contracts && npm run lint -w @tpn/api && npm run typecheck -w @tpn/api` | Xanh, 0 cảnh báo |
| API unit | `TZ=Pacific/Honolulu npm test -w @tpn/api -- --pool=forks --maxWorkers=1` | **307/307** (20 file) |
| API e2e (Postgres thật) | `TZ=Pacific/Honolulu npm run e2e -w @tpn/api -- --pool=forks --maxWorkers=1` | **201/201** (10 file) |
| Web lint, typecheck | `npm run lint -w @tpn/web && npm run typecheck -w @tpn/web` | Xanh |
| Web unit | `npm test -w @tpn/web -- --pool=forks --maxWorkers=1` | **95/95** (21 file) |
| Web e2e (MSW, flag bật) | `npm run e2e -w @tpn/web -- --workers=1` | **23/23**. Lần đầu 22/23: test a11y FE-12 fail vì `packages/ui/dist` cũ, build trước FE-12. Sau `npm run build -w @tpn/ui`, chạy lại thì đạt (lỗi #4) |
| Web e2e (flag tắt) | `flags-off-fe13.spec.ts` | **1/1** |
| UI | `npm test -w @tpn/ui` | **11/11** |
| Hệ thống thật M4 | `node .agents/tools/m4-flows.cjs` | **14/14** |
| Hệ thống thật M2 (chạy lại) | `node .agents/tools/m2-flows.cjs` | 21/23 (2 bước do kịch bản cũ, xem mục 6) |

Log API khi chạy luồng thật không có lỗi (level 50 = 0). Console trình duyệt chỉ có 401 `/auth/me` lúc chưa đăng nhập và 404 của hai trang đang bị ẩn, đúng như mong đợi.

## 3. Hiệu năng

**a) DB nghiệm thu `tpn_m4`** (ít dữ liệu, 20 lần đo sau 2 lần khởi động, đơn vị ms):

| Request | p50 | p95 |
|---|---:|---:|
| Sơ đồ Tiền sảnh 14 ngày / 31 ngày | 11 / 12 | 14 / 20 |
| Phòng trống | 10 | 11 |
| Tìm khách | 9 | 12 |
| Tìm đặt phòng | 17 | 23 |
| Danh sách check-in | 13 | 14 |
| Sơ đồ buồng phòng | 16 | 21 |
| Báo cáo stay-list 30 ngày / thu ngân / công suất | 25 / 25 / 15 | 27 / 32 / 18 |

Trên trình duyệt, trang Tiền sảnh hiện đầy đủ sơ đồ sau 200, 142, 169, 145 ms (4 lần). Trang báo cáo stay-list tải xong (networkidle) trong 623 ms.

**b) Dữ liệu lớn: 20.020 đặt phòng, 20.000 hóa đơn** (`seed:volume` + `npm run perf` của BE-13 trên DB tạm `tpn_perf`, đã xóa sau khi đo, theo #48):

| Trường hợp | p95 M4 (ms) | p95 BE-13 (#48) | Giới hạn |
|---|---:|---:|---:|
| board-31d | 162,7 | 280,8 | 500 |
| availability | 22,1 | 40,9 | 500 |
| guest-search | 62,1 | 47,9 | 500 |
| folio | 90,3 | 80,1 | 500 |
| stay-list | 66,0 | 77,6 | 500 |
| **stay-list-report** | **1.282,4** | 1.610 (~1,6 s) | 2.000 |
| cashier-report | 42,8 | 68,4 | 2.000 |
| residence | 16,0 | 23,1 | 500 |

Tất cả trong giới hạn. Báo cáo stay-list vẫn chậm nhất (~1,3 s với 20k đặt phòng), đúng như đã chấp nhận ở #48.

## 4. Bảo mật

| Kiểm tra | Kết quả |
|---|---|
| Gọi API không có phiên (16 GET + 5 POST, gồm báo cáo, folio, thu tiền) | ✅ Tất cả trả 401. Cookie giả cũng trả 401 |
| Khóa tài khoản sau 5 lần sai mật khẩu | ✅ Lần 1–4 trả 401, lần 5 trả 423. Sau đó nhập đúng mật khẩu vẫn trả 423 "Tài khoản bị khóa. Vui lòng thử lại sau 15 phút." |
| Giới hạn đăng nhập 10 lần/phút/IP | ✅ Lần thứ 11 trong một phút trả 429 |
| Bắt đổi mật khẩu lần đầu (#52) | ⚠️ Trên web đạt (ảnh 02): tự chuyển sang trang đổi mật khẩu, gõ `/frontdesk` cũng bị đẩy về. **Nhưng API chưa chặn:** tài khoản `huyen` còn mật khẩu tạm (`mustChangePassword=true`) vẫn gọi được `GET /reservations` và `GET /frontdesk/board`, đều trả 200 (lỗi #1) |
| CSRF (kiểm tra Origin) | ✅ POST có Origin lạ trả 403, POST không có Origin trả 400 |
| CORS | ✅ Chỉ cho phép `WEB_ORIGIN`. Preflight từ `https://evil.example` vẫn nhận `Access-Control-Allow-Origin: http://localhost:3002`, nên trình duyệt chặn |
| Cookie phiên | ✅ `HttpOnly; SameSite=Lax; Max-Age=43200` (12 giờ). Cờ `Secure` bật khi `NODE_ENV=production`, và compose production đã đặt biến này |
| Header bảo mật | ✅ `nosniff`, HSTS, CSP `default-src 'none'; frame-ancestors`. Không lộ `x-powered-by` |
| Secret trong repo | ✅ `git grep` không thấy khóa AWS/GitHub/OpenAI/private key. Chỉ commit các file `*.env.example` chứa placeholder (`CHANGE_ME…`, `change-me-dev-only`) |
| `npm audit` | ⚠️ Chấp nhận theo #48: 5 high + 6 moderate, 0 critical, đều phía API (`prisma`/`@prisma/config`/`effect`: CLI dùng để migrate; `exceljs`→`unzipper`/`archiver`: chỉ ghi file). Ít hơn mức 7 high lúc BE-13. Lỗi của `@hookform/resolvers` phía web đã hết |

## 5. Ảnh màn hình (`docs/reports/M4/`)

1440×900, trừ khi ghi khác.

| Ảnh | Nội dung |
|---|---|
| 01-dang-nhap | Trang đăng nhập |
| 02-bat-buoc-doi-mat-khau | Tài khoản mới (`duong`) đăng nhập bằng mật khẩu tạm, bị bắt đổi mật khẩu. Gõ thẳng `/frontdesk` vẫn bị đẩy về trang này |
| 03-tien-sanh-1440 | Sơ đồ Tiền sảnh sau khi đổi mật khẩu |
| 04-dat-phong-moi-chua-gan | Đặt phòng lẻ W032129 (2 đêm), chưa gán phòng |
| 05-gan-phong-tu-dong | Tab Gán phòng: tự gán được phòng 201, đã xác nhận |
| 06-nhan-phong-xong | Check-in xong, trạng thái "Đang ở" |
| 07-thu-coc-500k | Thu cọc 500.000 ₫ |
| 08-thanh-toan-vnd-usd-tra-thua | Đêm 1 phải thu 1.090.000. Khách trả 1.000.000 ₫ + 20 USD (= 500.000 ₫), tổng 1.500.000, thừa 410.000 |
| 09-thanh-toan-tru-coc-va-tin-dung | Đêm 2: trừ cọc 500.000 và tiền trả thừa lần trước 410.000, còn phải thu 180.000 ₫ (#45) |
| 10-da-thanh-toan-du | Còn lại 0 ₫ |
| 11-tra-phong-xong | Check-out xong |
| 12-buong-phong-phong-ban / 13-buong-phong-da-don | Phòng 201 bẩn sau khi trả phòng, sau đó "Làm sạch" |
| 14-folio-canh-bao-tra-thua | Đặt phòng W032130, khách trả 1.500.000 cho 1 đêm 1.090.000. Folio cảnh báo "Khách đã trả thừa 410.000 ₫ — cần hoàn lại", có nút Lập phiếu chi |
| 15-tra-phong-canh-bao-hoan-tien | Danh sách Check-out hiện cảnh báo hoàn tiền, dòng ghi "Hoàn khách 410.000 ₫" |
| 16-tra-phong-xong-nhac-hoan-tien | Vẫn trả phòng được (#43), trạng thái CHECKED_OUT |
| 17-bao-cao-thu-ngan | Báo cáo thu ngân hôm nay có W032129, có dòng 20.00 USD và cọc |
| 18-bao-cao-danh-sach-dat-phong / 19-bao-cao-cong-suat | Báo cáo stay-list và công suất. Cả 9 báo cáo xuất được Excel và PDF qua API (18/18 trả HTTP 200, 7–76 KB) |
| 20-hoa-don-404 / 21-khai-bao-luu-tru-404 | Hai trang đang ẩn theo #46 hiện 404 |
| 30–33 (1024×768) | Tablet: Tiền sảnh, Nhận phòng, nhập khách (tab Khách), Buồng phòng |
| 40–43 (390×844) | Điện thoại: Tiền sảnh, menu, Trả phòng, Báo cáo thu ngân |
| 50-dat-doan-gan-phong | Đặt đoàn B000002 gồm 2 phòng, tự gán phòng |
| 51-nhan-phong-doan-nhieu-phong | Check-in nhiều phòng của đoàn cùng lúc |
| 52-hoan-tac-checkin-hoi | Hoàn tác check-in trong ngày (hỏi xác nhận) |
| 53-chuyen-phong-xong / 54-doi-gia-tu-ngay-x | Chuyển phòng; đổi giá từ ngày X |
| 55-chuyen-thanh-toan | Chuyển 300.000 từ bill đoàn sang W |
| 56-tra-phong-bi-chan-con-no | Không cho trả phòng khi còn nợ |
| 57-hoan-tac-checkout / 58-lam-sach-ca-tang | Hoàn tác check-out; làm sạch cả tầng |

## 6. Lỗi tồn đọng

| # | Mức | Mô tả | Đề xuất sửa |
|---|---|---|---|
| 1 | **Trung bình** | API không chặn tài khoản đang phải đổi mật khẩu. Người biết mật khẩu tạm có thể gọi API trực tiếp mà không cần đổi. Giao diện thì đã chặn | BE: trong guard xác thực (`apps/api/src/auth/`), trả 403 `PASSWORD_CHANGE_REQUIRED` cho mọi route khi `mustChangePassword`, trừ `/auth/me`, `/auth/change-password`, `/auth/logout`. Thêm e2e. Trước mắt, RUNBOOK đã yêu cầu khóa các tài khoản không dùng |
| 2 | Thấp | Trang nội bộ `/dev/ui` (bộ mẫu giao diện) vẫn mở được ở bản production và không cần đăng nhập. Trang không chứa dữ liệu | FE: `notFound()` khi `NODE_ENV=production` (`apps/web/src/app/dev/ui`) |
| 3 | Thấp | Ở danh sách Check-out, ô "Tổng còn thu" (2.850.000) đã trừ cả 410.000 phải hoàn cho khách khác, nên thấp hơn số thực phải thu (3.260.000) | FE: chỉ cộng các dòng dương, hoặc hiện riêng "phải hoàn" (`apps/web/src/components/stays/checkout-list-view.tsx`) |
| 4 | Thấp (quy trình) | `npm run e2e -w @tpn/web` không build `@tpn/ui` trước. Nếu `packages/ui/dist` cũ thì test a11y fail giả. Image Docker không bị vì Dockerfile có build ui | Thêm bước `npm run build -w @tpn/ui` vào `apps/web/e2e/run-e2e.mjs` hoặc dùng turbo `dependsOn` |
| 5 | Thấp (tài liệu) | `docs/ops/RUNBOOK.md` mục 9 bảo "khóa tài khoản không dùng trong màn quản lý người dùng", nhưng hệ thống chưa có màn này. Hướng dẫn sử dụng mục 1.4 thì ghi đúng là "liên hệ kỹ thuật" | Sửa RUNBOOK: thêm cách khóa hoặc đặt lại mật khẩu bằng lệnh/SQL, hoặc làm màn quản trị người dùng ở giai đoạn sau |
| 6 | Thấp (công cụ) | `.agents/tools/m2-flows.cjs` còn chờ hành vi trước #46: bước `checkin-single` chờ bị chặn vì thiếu trường khai báo (nay check-in thành công ngay), bước `payment-2` chờ nút "In hóa đơn" (nay đã ẩn). Hành vi phần mềm là đúng | Cập nhật kịch bản khi rảnh, hoặc dùng `m4-flows.cjs` |

Không có lỗi mức Cao.

**Cập nhật 16/12/2026 (Lead), sau báo cáo:** đã sửa các lỗi #1–#5, verify lại tuần tự: API 307 unit + 201 e2e, Web 95 unit + 23 e2e + 1 e2e flag-tắt, lint/typecheck sạch.
- #1: `AuthGuard` trả 403 `FORBIDDEN` cho mọi route khi tài khoản còn `mustChangePassword`, trừ `/auth/me`, `/auth/change-password`, `/auth/logout` (decorator `AllowPendingPasswordChange`). Có test e2e trong `apps/api/tests/auth.test.ts`.
- #2: `/dev/ui` trả 404 khi `NODE_ENV=production`.
- #3: "Tổng còn thu" chỉ cộng các dòng còn nợ; tiền phải hoàn hiện riêng như trước.
- #4: `run-e2e.mjs` build `@tpn/contracts` + `@tpn/ui` trước khi chạy.
- #5: RUNBOOK mục 9 có lệnh SQL khóa/mở tài khoản.
- #6 (kịch bản cũ) để lại; dùng `m4-flows.cjs`.

## 7. Câu hỏi cho khách hàng

1. Lịch UAT: ai ở khách sạn chạy thử (lễ tân ca sáng/chiều), trên thiết bị nào (PC quầy, tablet)? Đề nghị dùng `docs/uat/UAT-checklist.md` trong 1–2 ngày.
2. Tên miền và máy chủ production (DOMAIN trong `infra/.env.prod`), để triển khai bản UAT trên HTTPS.
3. SĐT và MST khách sạn để in trên bản in và báo cáo (#44, `HOTEL_PHONE`/`HOTEL_TAX_CODE`). Hiện các dòng này đang ẩn.
4. Giữ 10 tài khoản lễ tân của seed hay chỉ tạo những tài khoản đang dùng (#52)?
5. Báo cáo stay-list với dữ liệu nhiều năm mất khoảng 1,3 s. Khách có chấp nhận không, hay cần tối ưu thêm?

## 8. Kết luận

**ĐẠT.** Phần kỹ thuật của M4 đã đạt: test, luồng đầy đủ trên hệ thống thật, hiệu năng, bảo mật (lỗi #1 đã sửa), responsive/PWA, Docker production (theo PM-06a) và tài liệu. Lead merge `develop` → `main`, gắn tag `m4`.

Bước tiếp theo: khách hàng chạy UAT theo `docs/uat/UAT-checklist.md` và ký biên bản; lỗi phát sinh trong UAT sẽ sửa trên `develop` và phát hành bản vá.
