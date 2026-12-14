# Nghiệm thu M1 — Đặt phòng

- Ngày nghiệm thu: 2026-12-13
- Nhánh: `develop` @ `4b794c0` (sau merge BE-05b, FE-06)
- Cách chạy: Postgres Docker cổng 5544 → `npm run db:reset -w @tpn/api` (seed sạch) → API `:4001` (build `dist`) + Web `:3001` (`next build` + `next start`, **không bật MSW**, **bật service worker**).
- Kịch bản tự động: `.agents/tools/m1-flows.cjs` (Playwright, 11 bước, **11/11 PASS**), ảnh lưu trong thư mục này.

## 1. Đối chiếu tiêu chí mốc M1 (03-plan.md mục 3)

| Tiêu chí | Kết quả | Bằng chứng |
|---|---|---|
| Sơ đồ Tiền sảnh với dữ liệu thật | ✅ Đạt | Ảnh 01, 02 (tablet), 05, 25: đủ 44 phòng từ DB, cột ngày, bộ đếm chú thích, 2 tuần / 3 tuần / tháng, theo hạng / theo số phòng, kéo ô trống để tạo đặt phòng |
| Tạo đặt lẻ | ✅ Đạt | Ảnh 03–05: kéo ô trống phòng 203 → form điền sẵn phòng/ngày/giờ 14:00–12:00 → mã `W032128`, hiện ngay trên sơ đồ |
| Sửa đặt lẻ / đoàn | ⚠️ Đạt một phần | Ảnh 09–11: sửa người đặt, SĐT, ghi chú, thêm khách → lưu và tải lại vẫn còn. **Chưa sửa được ngày đến/đi, số người, hạng phòng** của đặt phòng đã tạo trên giao diện (API `PATCH /reservation-rooms/:rid` đã hỗ trợ). Đổi phòng/giá đi qua "Chuyển phòng" và "Đổi giá từ ngày X" (M2) |
| Hủy đặt (phòng lẻ, cả đoàn) | ✅ Đạt | Ảnh 22–25: hủy 1 phòng của đoàn (có lý do, hỏi xác nhận) → "Đã hủy"; hủy cả đoàn → mọi phòng "Đã hủy", sơ đồ trống lại |
| Tạo đặt đoàn | ✅ Đạt | Ảnh 14–15: 2 dòng hạng phòng (TWJUI ×2, KINDB ×1), hiện số phòng trống từng hạng → mã `B000002` |
| Gán phòng | ✅ Đạt | Ảnh 16–18: tab Gán phòng, nút "Tự gán phòng" gán đủ 3/3 phòng trống đúng hạng |
| Tìm kiếm đặt phòng | ✅ Đạt | Ảnh 19–20: bộ lọc đủ trường F5, cột đúng F5, lọc theo mã; xuất Excel (CSV) có nút |
| Tìm hồ sơ khách cũ trong form | ✅ Đạt | Ảnh 07–08: gõ "Le Van" → `GET /guests?q` trả "Le Van Test" → "Chọn khách này" điền lại hồ sơ |
| Tìm phòng trống | ✅ Đạt | Ảnh 21: bảng theo hạng (tổng / còn trống / giá công bố) + danh sách 39 phòng trống, nút "Đặt ngay" |
| Màn hình sửa giá hạng phòng | ✅ Đạt | Ảnh 26–28: bảng 9 hạng, sửa VND/USD, hỏi xác nhận, lưu → hiện người sửa và thời điểm |
| Đánh dấu no-show (+ hoàn tác) | ✅ Đạt | Ảnh 12–13: xác nhận đặt phòng → "Đánh dấu No-show" → trạng thái "Không đến"; "Hoàn tác No-show" → "Đã xác nhận" |
| Chặn trùng phòng | ✅ Đạt | Ảnh 06: mở form cho phòng đã có khách → cảnh báo "Phòng 203 không còn trống…" và bỏ chọn phòng. Ảnh 06b: người khác đặt trước trong lúc đang nhập → bấm Lưu bị chặn, thông báo tiếng Việt "Phòng đã có đặt chỗ trong thời gian này." (HTTP 409 `ROOM_OVERLAP`). Gọi API trực tiếp với phòng đã đặt cũng trả 409 (ràng buộc DB) |

Đối chiếu SRS: F2 ✅ (thiếu "rê chuột xem nhanh" chưa kiểm bằng ảnh), F3 ✅ (trừ sửa ngày/số người sau khi tạo), F4 ✅ (bảng hạng phòng chưa có cột giá USD), F5 ✅, F6 ✅, F10 ✅. BR-01 ✅, BR-04 ✅ (W/B tăng dần).

## 2. Kết quả test

- Kịch bản nghiệm thu Playwright trên hệ thống thật: **11/11 bước PASS**, service worker đăng ký 1 bản, không có lỗi JS. Console chỉ có 401 `/auth/me` lúc chưa đăng nhập và 409 ở bước thử trùng phòng (đều là chủ ý).
- `npm test` (turbo, từ thư mục gốc): `@tpn/contracts` ✅, `@tpn/ui` ✅ **11/11**, `@tpn/web` ✅ **57/57** (14 file), `@tpn/api`: ❌ **không ổn định** — chạy 3 lần, mỗi lần hỏng một nhóm test khác nhau:
  - Lần 1 (turbo): 181 pass / **12 fail** / 35 skip (228) — `stays`, `guests` (index 50k dòng, timeout 30s), `auth`/`database` không chạy được `beforeAll`.
  - Lần 2 (riêng `-w @tpn/api`): 8 fail — `seed`, `reservations` (no-show/hủy/trùng), gán phòng, tìm phòng trống, tìm kiếm.
  - Lần 3 (riêng, không có kết nối nào khác vào DB): 213 pass / **8 fail** (228) — `board` thấy 54 phòng thay vì 44, 1.674 thanh thay vì 1.364, 11 hạng thay vì 9; worker vitest thoát mã 134 khi chạy `reservations.test.ts`; `guests` timeout 30s.
  - Nhận định: các file test chạy song song trên **cùng một DB `tpn_test`** nên dữ liệu test này lọt sang test khác (đếm phòng/hạng bị lệch), cộng thêm máy đang bị các agent khác dùng nhiều CPU. Lỗi nằm ở cách cô lập test, không phải ở sản phẩm: các luồng tương ứng chạy thật trên giao diện đều PASS. Cần task BE sửa (chạy tuần tự `fileParallelism: false` hoặc mỗi file một schema/DB riêng) rồi mới coi CI là xanh.

## 3. Ảnh màn hình (`docs/reports/M1/`, 1440×900)

| Ảnh | Nội dung |
|---|---|
| `01-tien-sanh-so-do.png` | Sơ đồ Tiền sảnh 44 phòng từ DB, bộ đếm chú thích, chọn 2 tuần / 3 tuần / tháng |
| `02-tien-sanh-tablet.png` | Sơ đồ Tiền sảnh trên tablet 1024×768 |
| `03-dat-le-keo-o-trong.png` | Kéo ô trống phòng 203 (15→17/12) → form đặt lẻ điền sẵn phòng, ngày, giờ, giá |
| `04-dat-le-nhap-khach.png` | Tab Khách: nhập khách đại diện |
| `05-tien-sanh-sau-dat-le.png` | Lưu xong: thông báo "Tạo đặt phòng W032128 thành công", ô đặt phòng hiện trên sơ đồ |
| `06-chan-trung-phong-canh-bao-phong-da-dat.png` | Mở form cho phòng/ngày đã có khách → cảnh báo phòng không còn trống, bỏ chọn phòng |
| `06b-chan-trung-phong-loi-409.png` | Người khác đặt trước trong lúc nhập → bị chặn, lỗi tiếng Việt "Phòng đã có đặt chỗ trong thời gian này." |
| `07-tim-ho-so-khach-cu.png` | Tìm hồ sơ khách cũ "Le Van" trong form đặt phòng |
| `08-chon-ho-so-khach-cu.png` | Chọn hồ sơ → điền lại thông tin khách |
| `09-chi-tiet-dat-le.png` | Chi tiết đặt phòng W032128 |
| `10-sua-dat-le-luu-thong-tin.png` | Sửa người đặt, SĐT, ghi chú → "Đã cập nhật thông tin đặt phòng" |
| `11-sua-dat-le-them-khach.png` | Thêm khách thứ 2 vào phòng → "Đã cập nhật danh sách khách cho phòng" |
| `12-danh-dau-no-show.png` | Xác nhận đặt phòng, đánh dấu No-show → trạng thái "Không đến" |
| `13-hoan-tac-no-show.png` | Hoàn tác No-show → "Đã xác nhận", tiền phòng hiện lại |
| `14-dat-doan-thong-tin.png` | Tạo đặt đoàn: thông tin đoàn |
| `15-dat-doan-chon-hang-phong.png` | Chọn 2 hạng phòng, số phòng trống từng hạng, tổng tiền dự kiến |
| `16-chi-tiet-doan.png` | Chi tiết đoàn B000002 |
| `17-gan-phong-truoc.png` | Tab Gán phòng trước khi gán |
| `18-gan-phong-tu-dong.png` | Tự gán phòng: 3/3 phòng đã gán (201, 301, 202) |
| `19-tim-kiem-dat-phong.png` | Tìm kiếm đặt phòng: bộ lọc F5 và danh sách 5 dòng |
| `20-tim-kiem-theo-ma.png` | Lọc theo mã đoàn B000002 → 3 dòng |
| `21-tim-phong-trong.png` | Tìm phòng trống: tổng hợp theo hạng + danh sách phòng trống |
| `22-huy-phong-hoi-xac-nhan.png` | Hủy 1 phòng của đoàn: hộp thoại xác nhận có lý do |
| `23-huy-mot-phong-cua-doan.png` | Phòng 201 "Đã hủy", 2 phòng còn lại giữ nguyên |
| `24-huy-ca-doan.png` | Hủy cả đoàn → mọi phòng "Đã hủy" |
| `25-tien-sanh-sau-huy-doan.png` | Sơ đồ sau khi hủy đoàn (chỉ còn 2 đặt lẻ phòng 203) |
| `26-gia-hang-phong.png` | Màn hình Giá phòng: 9 hạng, giá VND/USD, số người chuẩn |
| `27-sua-gia-hoi-xac-nhan.png` | Sửa giá TWJUI → hộp thoại xác nhận |
| `28-sua-gia-da-luu.png` | Lưu giá mới 1.150.000 đ / $48.00, ghi người sửa và thời điểm |

## 4. Lỗi tồn đọng / nhận xét

| # | Mức độ | Mô tả | Đề xuất |
|---|---|---|---|
| 1 | Trung bình | Sửa đặt phòng chỉ sửa được thông tin chung và danh sách khách; **không sửa được ngày đến/đi, số người lớn/trẻ em, suất ăn sáng, hạng phòng** của phòng đã đặt; đoàn đã tạo không thêm được phòng. API đã có (`PATCH /reservation-rooms/:rid`, trả 409 khi trùng) | Task FE: form sửa phòng đặt trong chi tiết đặt phòng (`apps/web/src/components/reservations/reservation-detail-view.tsx`) |
| 2 | Thấp (cần BE kiểm tra) | Thời điểm lưu trong DB lệch 7 giờ so với giờ thật: đặt đến 15/12 14:00 (+07) nhưng cột `reservation_room.arrival_at` lưu `2026-12-15 00:00Z` (= 07:00 giờ VN); API đọc ra vẫn đúng 14:00 nên giao diện không sai. Rủi ro cho báo cáo SQL/khai báo lưu trú ở M3 nếu truy vấn trực tiếp theo giờ | BE rà lại cách ghi `timestamptz` (adapter pg + `TZ=Asia/Ho_Chi_Minh`, `serializeDateTime` cộng 7h trong `apps/api/src/common/serialize.ts:37`) |
| 3 | Thấp | Bộ đếm "Phòng trống" = 44 trong khi "Khóa phòng" = 2 (tổng 46 > 44 phòng): phòng khóa/sửa chữa vẫn được đếm là trống (`apps/api/src/board/board.service.ts:123-125`) | Không đếm phòng khóa vào "Phòng trống" (nếu khách đồng ý cách hiểu này) |
| 4 | Thấp | Bảng hạng phòng khi đặt đoàn chưa có cột giá USD (SRS F4); giá USD seed đều $0.00 | Bổ sung cột khi khách gửi giá USD |
| 5 | Ghi chú | Bộ đếm chú thích tính cho **hôm nay**, nên đặt phòng ở ngày tương lai không làm tăng bộ đếm — đúng thiết kế API | — |

Không có lỗi chặn nghiệp vụ M1: chặn trùng phòng hoạt động ở cả giao diện và DB.

## 5. Câu hỏi cho khách hàng

1. Khi sửa đặt phòng, lễ tân có cần đổi ngày đến/đi và số người ngay trên đặt phòng (như web cũ) không, hay chỉ cần chuyển phòng / đổi giá từ ngày X? (ảnh hưởng lỗi #1)
2. Vui lòng gửi giá USD cho 9 hạng phòng (hiện đang $0.00) và xác nhận hạng "Doom" (giá 0 đ) là hạng gì — có phải phòng ảo 9000/9001?
3. Bộ đếm "Phòng trống" có tính cả phòng đang khóa/sửa chữa không?
4. Đặt phòng mới mặc định "Chờ xác nhận" (chưa Confirm). Khách sạn muốn mặc định đã xác nhận không?
5. Xác nhận giờ mặc định đến 14:00 / đi 12:00 (BR-02).

## 6. Kết luận

**M1 ĐẠT CÓ ĐIỀU KIỆN.** 11/12 tiêu chí đạt trọn vẹn trên hệ thống thật (không mock, bật service worker), chặn trùng phòng hoạt động cả ở giao diện lẫn DB. Điều kiện trước khi merge `main` / tag `m1`:
1. Bộ test API phải chạy ổn định, xanh nhiều lần liên tiếp (cô lập DB test).
2. Có quyết định về việc sửa ngày/số người của đặt phòng đã tạo (lỗi #1): làm ngay ở M1 hoặc chuyển sang M2, tùy câu trả lời của khách cho câu hỏi 1.

## Cập nhật 2026-12-14 — đã xử lý điều kiện nghiệm thu (BE-11, merge `8d543c1`)
- ✅ Bộ test API ổn định: mỗi lần chạy dùng schema DB riêng; hai worktree chạy song song đều xanh. Develop: 236 unit + 145 e2e.
- ✅ Giờ lưu trong DB đúng thời điểm thật (14:00 giờ VN = 07:00 UTC), có test đọc thẳng cột DB.
- ✅ Bộ đếm Tiền sảnh cộng đúng 44 phòng; phòng khóa/sửa chữa không còn tính là trống.
- ⏳ Còn chờ khách trả lời câu hỏi 1 (sửa ngày/số người khi sửa đặt phòng) — không chặn tag `m1`, làm ở M2 nếu khách cần.
