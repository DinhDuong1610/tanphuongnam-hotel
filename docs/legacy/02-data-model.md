# Mô hình dữ liệu suy ra (bản nháp, đợt quét 1)

## Danh mục (master data)
- **RoomClass (hạng phòng)**: mã viết tắt, tên, giá VND, giá USD, số người tiêu chuẩn.
  | Mã | Tên | Giá VND | Số phòng |
  |---|---|---|---|
  | TWJUI | Twin Junior | 1.090.000 | 4 |
  | KINDB | King Double | 1.090.000 | 8 |
  | SUIKIN | Suite King | 1.290.000 | 4 |
  | DLXFAM | Deluxe Family | 1.490.000 | 12 |
  | TOWAPT | Tower Apartment | 1.650.000 | 4 |
  | SUTAPT | Suite Apartment | 2.550.000 | 2 |
  | STUAPT | Studio Apartment | 2.250.000 | 6 |
  | SINGLE | Single Room | 1.200.000 | 2 |
  | DOOM | Doom (giá 0, có thể là phòng nội bộ hoặc phòng ảo) | 0 | 2 |
- **Danh sách phòng thật** (lấy ngày 2026-12-13, dùng làm seed):
  | Hạng | Phòng |
  |---|---|
  | TWJUI | 201, 301, 401, 501 |
  | KINDB | 202, 203, 302, 303, 402, 403, 502, 503 |
  | SUIKIN | 204, 304, 404, 504 |
  | DLXFAM | 205, 206, 207, 305, 306, 307, 405, 406, 407, 505, 506, 507 |
  | TOWAPT | 601, 603, 701, 703 |
  | SUTAPT | 602, 702 |
  | STUAPT | 604, 605, 606, 704, 705, 706 |
  | SINGLE | 801, 802 |
  | DOOM | 9000, 9001 (phòng ảo, giá 0, cũ dùng để ghi dịch vụ) |
  Phòng 206 và 307 đang được tô đỏ kèm biểu tượng (trạng thái buồng đặc biệt, có thể là đang sửa hoặc bị khóa). Tổng: 42 phòng thật + 2 phòng ảo, tầng 2–8.
- **Room (phòng)**: số phòng, hạng phòng, tầng, khu vực (`AreaID`), trạng thái buồng (sạch, bẩn, không kinh doanh, sửa chữa, khóa). Có phòng ảo 9000, 9001 để ghi dịch vụ/khách vãng lai.
- **Company (nguồn khách / đại lý / OTA)** gồm **Contact (người liên hệ)** của công ty đó.
- **CustomerType**: OTA, TA, WALKIN, CORP, AGE, FIT, KHACHQUEN.
- **Market**: TT Châu Âu, Châu Á. **Province**: HCM, TTH, DN, KH, CT, LX. **SalePlace**: nơi bán phòng.
- **PaymentMethod**: Tiền mặt, Nợ thanh toán, Thẻ, Chuyển khoản, Khác, Visa, MasterCard.
- **Currency**: VNĐ, USD, có tỷ giá.
- **PriceType**: CB (giá chuẩn), FOC, Giá khuyến mãi. **Discount**: 5%, 10%. **Package**.
- **Nation**: mã ISO-3.
- **ServiceItem / MinibarItem / LaundryItem**: mã hàng, tên, giá nhập, giá bán, đơn vị, nhà cung cấp.
- **User**: tài khoản nhân viên (phân quyền nằm trong menu Quản trị, chưa quét).

## Nghiệp vụ
```mermaid
erDiagram
  RESERVATION_GROUP ||--o{ RESERVATION_ROOM : gom
  RESERVATION_GROUP }o--|| COMPANY : "nguồn"
  RESERVATION_ROOM }o--|| ROOM_CLASS : "hạng"
  RESERVATION_ROOM }o--o| ROOM : "gán phòng"
  RESERVATION_ROOM ||--o{ RESERVATION_GUEST : "khách trong phòng"
  RESERVATION_GUEST }o--|| GUEST : "hồ sơ khách"
  RESERVATION_ROOM ||--o{ ROOM_CHARGE : "giá theo đêm"
  RESERVATION_ROOM ||--o{ SERVICE_TICKET : "phiếu DV/minibar/giặt/hỏng đồ"
  SERVICE_TICKET ||--o{ SERVICE_TICKET_LINE : chi_tiet
  RESERVATION_ROOM ||--o{ DEPOSIT : "đặt cọc"
  RESERVATION_ROOM ||--o{ PAYMENT : "thanh toán (CO bill)"
  RESERVATION_ROOM ||--o{ AUDIT_LOG : "lịch sử"
```
- **Reservation (đoàn/booking)**: mã (`B…` cho đoàn, `W…` cho khách lẻ), mã đoàn, tên đoàn, công ty, người liên hệ/người đặt, loại khách, thị trường, tỉnh, nơi bán, người tạo, ngày tạo, ghi chú, ngày đến/đi (có giờ), số đêm, PT thanh toán, tiền tệ, tỷ giá, cờ: công ty trả tiền phòng, công ty trả dịch vụ, ẩn giá khi in, hiện tên khách, đã xác nhận.
- **ReservationRoom**: hạng phòng, phòng gán, số người lớn, số trẻ em, suất ăn sáng, loại giá, giá, cố định giá, package, giảm giá, tổng tiền, đặt cọc, còn lại, trạng thái (xem `modules/reservation.md` mục C), thời điểm check-in/out thực tế.
- **RoomCharge**: giá từng đêm (có màn "Cập nhật giá phòng từ ngày X"; báo cáo có cột "Giá TB", suy ra giá có thể khác nhau theo đêm).
- **Guest**: họ tên, giới tính, người lớn/trẻ em, quốc tịch, CMND/hộ chiếu, ngày sinh, điện thoại, email; mỗi phòng có 1 người đại diện.
- **ServiceTicket** (loại: dịch vụ, minibar, giặt là, hỏng đồ): mã, phòng/đặt phòng, người lập, ngày lập, tổng tiền, % giảm, tiền giảm, phụ thu (giặt là), đã trả, còn nợ, tiền tệ, CO Bill, ghi chú.
- **Deposit**: số hóa đơn, ngày cọc, số tiền, PT thanh toán, loại tiền, thu ngân, tiền trả lại, ngày trả, trạng thái, người hủy, ngày hủy.
- **Payment (CO Bill/hóa đơn)**: mã, số hóa đơn, ngày thanh toán, tổng tiền, đặt trước, thanh toán VNĐ, thanh toán USD, hình thức, ghi chú, người tạo, người cập nhật. Hỗ trợ **chuyển thanh toán** (gộp bill sang phòng hoặc đoàn khác) và hủy chuyển.
- **PaymentVoucher (phiếu chi)**: mã phiếu, ngày tạo, ngày hạch toán, người nhận, PT thanh toán, số tiền, lý do chi, ghi chú, xóa mềm.
- **AuditLog**: ngày, người dùng, mã đặt phòng, phòng, ghi chú, mô tả.
