> ⚠️ Đã được thay thế bởi `docs/design/02-system-design.md` và `03-plan.md` (2026-12-13). Giữ lại để tham khảo.

# Đề xuất kiến trúc hệ thống Lễ tân mới (CHỜ CHỐT)

## 1. Phạm vi MVP (giai đoạn 1)
| # | Module | Kế thừa từ web cũ |
|---|---|---|
| 1 | Đăng nhập, đổi mật khẩu, nhật ký thao tác | AccountMembership, MoveRoomHistory |
| 2 | **Tiền sảnh**: sơ đồ phòng × ngày (2 tuần / 3 tuần / tháng), màu theo trạng thái, bộ đếm, popup "chưa check-out", thao tác qua menu | Reservation |
| 3 | Đặt phòng khách lẻ (kèm danh sách khách, CMND/hộ chiếu) | IndividualReservation |
| 4 | Đặt phòng đoàn: chọn số lượng theo hạng → gán phòng | BookingReservation / GroupReservation |
| 5 | Tìm kiếm đặt phòng, tìm phòng trống, xếp phòng | BookingHistory, SearchAvailableRoom |
| 6 | Check-in / Check-out (lẻ, đoàn, khôi phục), chuyển phòng, hủy phòng/nhóm | CheckIn, CheckOut, MoveRoom |
| 7 | Cập nhật giá phòng theo đêm | ChangeRoomCharge |
| 8 | Đặt cọc (thu, hoàn, hủy, in) | Deposit |
| 9 | Thanh toán / CO bill (VNĐ + USD, công ty trả, chuyển thanh toán, in hóa đơn có thể ẩn giá) | PaymentReceipt |
| 10 | Phiếu chi | PaymentVoucher |
| 11 | Buồng phòng: trạng thái dọn/khóa/sửa | RoomState |
| 12 | Báo cáo đầy đủ (xem `docs/legacy/modules/reports.md`): thu ngân (chứng từ thanh toán + chứng từ cọc, nhóm theo hình thức TT), tình trạng phòng trong ngày, đặt phòng trong tháng theo công ty, bảng kê tiền phòng (giá bán / giá công bố / tỉ lệ), doanh thu hằng ngày, tình trạng phòng, khách lưu trú; có header khách sạn, in và xuất Excel/PDF | Reporting/* |
| 13 | **Giá theo mùa** (mới): bảng mùa × hạng phòng; khi đặt phòng, giá mỗi đêm tự lấy theo mùa và vẫn sửa tay được | (admin cũ, không xem được) |
| 14 | **Khai báo lưu trú** (mới): hồ sơ khách đủ trường theo mẫu khai báo; danh sách khách đến/đang ở theo ngày; xuất file theo mẫu của cơ quan công an | BaoCaoKhachLuuTru (mở rộng) |
| — | Danh mục (hạng, giá, phòng, công ty, loại khách, thị trường, PT thanh toán, quốc tịch, user) | seed cố định, chưa có màn hình quản trị |

Bỏ: dịch vụ, minibar, giặt là, hỏng đồ, nhà hàng, booking engine.
Giai đoạn 2: import dữ liệu cũ (thiết kế sẵn cột `legacy_code`/`legacy_id`).

## 2. Stack đề xuất
| Lớp | Lựa chọn | Lý do |
|---|---|---|
| Fullstack | **Next.js (App Router) + TypeScript** | Một codebase cho cả giao diện và API, cộng đồng lớn, dễ thuê người bảo trì |
| UI | Tailwind + shadcn/ui; lưới Tiền sảnh tự viết (CSS grid + virtualization) | Lưới Gantt là màn hình chính, cần kiểm soát hoàn toàn |
| DB | **PostgreSQL** + Prisma ORM | Có transaction và ràng buộc chống đặt trùng phòng (exclusion constraint theo khoảng ngày) |
| Auth | Session cookie (Auth.js / Lucia), mật khẩu băm argon2 | Nội bộ, không cần OAuth |
| Báo cáo/in | Trang HTML in được + xuất Excel (exceljs) | Thay cho ReportViewer cũ |
| Triển khai | Docker Compose trên VPS, HTTPS (Caddy), backup DB hằng ngày | Khắc phục việc web cũ chạy HTTP |

Phương án thay thế nếu đội quen .NET: ASP.NET Core + Blazor/React, cũng dùng PostgreSQL hoặc SQL Server. SQL Server sẽ thuận lợi hơn cho việc import nếu xin được bản backup DB cũ (hệ thống cũ nhiều khả năng dùng SQL Server).

## 3. Mô hình dữ liệu cốt lõi (rút gọn)
- `room_class`, `room` (status_hk: clean / dirty / out_of_order / repair / locked), các bảng danh mục.
- `reservation` (booking/đoàn: code `B…`/`W…`, group_code, group_name, company, contact, customer_type, market, province, sale_place, payment_method, currency, exchange_rate, flags, note, created_by)
- `reservation_room` (room_class, room nullable, arrival_at, departure_at, adults, children, breakfast, price_type, discount, status, checked_in_at, checked_out_at)
- `room_night_charge` (reservation_room, date, price): hỗ trợ đổi giá từ một ngày bất kỳ
- `guest` + `reservation_guest` (is_representative)
- `deposit`, `payment` (CO bill) + `payment_line`, `payment_transfer`, `payment_voucher`
- `season` (tên, từ ngày–đến ngày, lặp hằng năm?, ưu tiên) + `season_rate` (season × room_class → giá VND/USD). Giá công bố = `room_class.rack_rate`; báo cáo "Tỉ lệ" = giá bán / giá công bố.
- `guest` mở rộng cho khai báo lưu trú (cần đối chiếu với mẫu thực tế mà phường đang dùng):
  - Khách Việt Nam: họ tên, ngày sinh, giới tính, số CCCD/định danh, nơi thường trú (tỉnh, xã, địa chỉ), điện thoại, lý do lưu trú.
  - Khách nước ngoài: họ tên, giới tính, ngày sinh, quốc tịch, số hộ chiếu, loại và số thị thực, ngày nhập cảnh, cửa khẩu nhập cảnh, mục đích nhập cảnh.
  - Chung: phòng, ngày giờ đến, ngày dự kiến đi, ngày đi thực tế; cờ "đã khai báo" + thời điểm khai báo.
- `audit_log` (mọi thao tác: đặt, sửa, hủy, chuyển phòng, check-in/out, khôi phục, thanh toán)
- Mọi bảng nghiệp vụ có `legacy_code` để import sau này.

Trạng thái `reservation_room`: `booked → confirmed → (deposited) → in_house → checked_out`, cùng các nhánh `cancelled` và `no_show`. Các trạng thái hiển thị "Exp Arrival / Exp Departure / Late checked out" được **tính ra** từ ngày, không lưu.

## 4. Cải tiến so với web cũ (không đổi nghiệp vụ)
- HTTPS. Một vai trò duy nhất (DECISIONS #9), nhật ký thao tác ghi theo từng người.
- Chặn đặt trùng phòng ở mức DB.
- Night audit: cảnh báo hoặc tự đánh dấu No-show và phòng quá hạn check-out (web cũ còn tồn đặt phòng từ 2022).
- Giao diện dùng được trên tablet.

## 5. Lộ trình
1. Khởi tạo dự án, DB, seed danh mục, đăng nhập.
2. Tiền sảnh + đặt phòng lẻ/đoàn + tìm kiếm.
3. Check-in/out, chuyển phòng, giá theo đêm, buồng phòng.
4. Đặt cọc, thanh toán, phiếu chi, in ấn.
5. Báo cáo.
6. (Giai đoạn 2) Import dữ liệu cũ: viết công cụ chạy trong trình duyệt đang đăng nhập web cũ, gọi lại các endpoint mà web cũ dùng (vd `BookingHistory` dạng lưới, `GetEmptyRoom`, `GroupReservation/…`, `Deposit/List`, `PaymentReceipt`, các report SSRS xuất Excel/CSV), lưu JSON thô → script chuyển đổi → import vào DB mới (đối chiếu theo `legacy_code`). Chạy thử trên DB staging, so số liệu bằng báo cáo thu ngân/doanh thu của cả hai hệ thống.

## Cần quét bổ sung trước bước 4
Form thanh toán/CO bill, đặt cọc, phiếu chi, chuyển phòng, chuyển thanh toán, các mẫu in (phiếu đăng ký, hóa đơn) và cột kết quả của các báo cáo.
