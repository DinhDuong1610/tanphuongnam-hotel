# Điểm yếu web cũ, tính năng mới, câu hỏi mở

## Điểm yếu quan sát được
- Chạy HTTP, không có HTTPS, trong khi dữ liệu có CMND/hộ chiếu.
- Danh sách "chưa check out" còn những đặt phòng từ 2022–2025 chưa đóng: dữ liệu bẩn, thiếu quy trình night audit / tự động đánh dấu No-show.
- Giao diện jQuery/Ace cũ, không dùng tốt trên điện thoại.
- Lỗi chính tả trong mã nguồn (`ReservaitonService`, `AdutsNumber`, `SUITE APARTMEMNT`).
- Không thấy kết nối channel manager / OTA tự động (mã OTA được nhập tay vào tên khách).

## Phạm vi đã chốt (2026-12-13, xem `docs/ai/DECISIONS.md`)
- Chỉ làm phần Lễ tân; danh mục cấu hình sẵn giống hệ thống cũ.
- Bỏ dịch vụ, minibar, giặt là, hỏng đồ (cùng các báo cáo của chúng). Hệ quả: có thể không cần phòng ảo 9000/9001 → cần xác nhận.
- Không làm booking engine.
- Chuyển dữ liệu cũ: làm sau giai đoạn cơ bản.

## Tính năng mới
*(Chờ bạn liệt kê.)*

## Câu hỏi mở cho khách sạn
1. ~~Quét Quản trị/Nhà hàng~~: không cần nữa (chốt cấu hình sẵn).
2. Giá phòng có thay đổi theo mùa, ngày cuối tuần hoặc theo công ty không? Package gồm những gì?
3. Có cần khai báo lưu trú online với công an (từ CMND/hộ chiếu đã nhập) không?
4. Có xuất hóa đơn điện tử không?
5. ~~Booking engine~~: không làm.
6. Chuyển dữ liệu cũ: có, làm sau. Còn mở: lấy dữ liệu bằng cách nào (export Excel, xin DB từ nhà cung cấp, hay scrape qua giao diện)?
7. Phân quyền lễ tân: mọi nhân viên lễ tân có cùng quyền không? Có cần vai trò quản lý (xem báo cáo, sửa giá, hủy phiếu) không?
8. Phòng ảo 9000/9001 còn cần không, khi đã bỏ dịch vụ?
