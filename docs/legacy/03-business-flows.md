# Luồng nghiệp vụ (suy ra từ giao diện — cần xác nhận với khách sạn)

```mermaid
stateDiagram-v2
  [*] --> Booked: Tạo đặt phòng (lẻ/đoàn)
  Booked --> Confirmed: tick Confirm
  Confirmed --> Deposited: thu đặt cọc
  Booked --> Cancelled: Hủy phòng / Hủy nhóm
  Confirmed --> NoShow: quá ngày đến
  Deposited --> InHouse: Check-in
  Confirmed --> InHouse: Check-in
  InHouse --> CheckedOut: Thanh toán + Check-out
  InHouse --> LateCheckedOut
  CheckedOut --> InHouse: Khôi phục check-out
  InHouse --> Booked: Khôi phục check-in
```

1. **Đặt phòng**: nhận từ OTA, đại lý hoặc khách walk-in. Đặt đoàn thì chọn số lượng theo hạng phòng rồi gán phòng sau; đặt lẻ thì chọn luôn phòng và nhập khách. Mã OTA được ghi kèm tên khách (vd `Tên B58…`).
2. **Xếp phòng**: dùng "Tìm kiếm đặt phòng" (lọc Chưa xếp phòng) hoặc tab "Gán phòng".
3. **Check-in**: làm từng phòng hoặc cả đoàn; có thể check-in ngay khi tạo (`IsCheckedIn`). Nhập thông tin khách lưu trú (CMND/hộ chiếu, quốc tịch) để làm báo cáo khách lưu trú.
4. **Trong thời gian ở**: thêm phiếu dịch vụ, minibar, giặt là, hỏng đồ vào phòng; đổi phòng (có ghi lịch sử); cập nhật giá phòng từ một ngày nào đó.
5. **Thanh toán/Check-out**: CO Bill = tiền phòng + dịch vụ − đặt cọc − giảm giá. Thanh toán bằng VNĐ và/hoặc USD; công ty có thể trả phần tiền phòng hoặc dịch vụ; có thể chuyển thanh toán sang phòng hoặc đoàn khác; in hóa đơn (có tùy chọn ẩn giá phòng).
6. **Đặt cọc**: thu, in phiếu, hoàn cọc (Trả tiền), hủy (lưu người hủy và ngày hủy).
7. **Phiếu chi**: chi tiền của quầy, có ngày hạch toán riêng.
8. **Buồng phòng**: cập nhật trạng thái buồng (làm sạch phòng hoặc cả tầng, không kinh doanh, sửa chữa, khóa).
9. **Cuối ngày**: báo cáo thu ngân, bảng kê tiền phòng, doanh thu hằng ngày, tình trạng phòng; danh sách phòng quá hạn chưa check-out hiện ra khi mở Tiền sảnh.
