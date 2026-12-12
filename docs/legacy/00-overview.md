# Tổng quan hệ thống cũ — "One Hotel" (PMS)

- URL gốc: `http://gialinh.onehotelonline.com/{vi|en}/...` (đa ngôn ngữ vi/en qua tiền tố URL)
- Loại hệ thống: **PMS — phần mềm quản lý khách sạn nội bộ cho lễ tân/kế toán**, không phải website giới thiệu/đặt phòng cho khách. Đây là SaaS của bên thứ ba (onehotelonline), mỗi khách sạn một subdomain.
- Công nghệ: ASP.NET MVC (các Area `LobbyManagement`, `Reporting`, `AccountMembership`), jQuery, theme admin Bootstrap "Ace", unobtrusive-ajax, bootbox, chosen/bootstrap-select, datetimepicker, autoNumeric. Gọi HTTP thường (không HTTPS).
- Ngày quét: 2026-12-12, đăng nhập bằng tài khoản lễ tân "Minh". Chỉ đọc, không lưu thay đổi nào.

## Quy mô dữ liệu thấy được
- 44 dòng trên sơ đồ phòng, gồm 9 hạng phòng (xem `02-data-model.md`). Có cả phòng ảo `9000`, `9001` dùng để ghi dịch vụ/khách không ở phòng.
- 11 người dùng: admin, Quản Trị Hệ Thống, Huyền, Dương, Thủy, Quý, Nhật Tân, Dũng, Loan, Minh, Hòa.
- Nguồn khách (Công ty): WALKIN, BOOKING, AGODA, EXPEDIA, TRAVELOKA, AIRBNB, VNTRIP, FACEBOOK, TIKET, TRAVELLINE và nhiều công ty lữ hành…

## Module (menu chính)
| Nhóm menu | Chức năng |
|---|---|
| Quản lý khách sạn | Tiền sảnh (sơ đồ đặt phòng dạng Gantt), Buồng phòng (housekeeping) |
| Quản lý thanh toán | Danh sách thanh toán, Đặt cọc, Phiếu chi, Báo cáo thu ngân |
| Quản lý đặt phòng | Tạo đặt phòng (đoàn), Tìm kiếm đặt phòng, Tìm phòng trống, Check-in, Check-out, Cập nhật giá phòng, Lịch sử người dùng |
| Quản lý nhà hàng | *(menu rỗng với tài khoản này: chưa có quyền hoặc chưa dùng)* |
| Quản trị | *(menu rỗng với tài khoản này: cần tài khoản admin để quét)* |
| Báo cáo | 9 báo cáo (xem `01-sitemap.md`) |
| Tài khoản | Cấu hình (Profile), Đổi mật khẩu, Đăng xuất |

## Tiến độ quét
- [x] Menu, sơ đồ trang
- [x] Tiền sảnh / Buồng phòng (lưới, trạng thái, menu thao tác)
- [x] Form đặt phòng đoàn, form đặt phòng khách lẻ (kèm danh sách khách)
- [x] Toàn bộ trang danh sách và bộ lọc của nhóm đặt phòng, thanh toán, dịch vụ
- [x] Form lọc của 9 báo cáo (chưa bấm "Xem" để xem cột kết quả của các báo cáo dạng in)
- [ ] Form chi tiết: phiếu dịch vụ, minibar, giặt là, hỏng đồ, phiếu chi, đặt cọc, thanh toán/hóa đơn, chuyển phòng
- [ ] Mẫu in: phiếu đăng ký, hóa đơn, phiếu thu
- [ ] **Quản trị** (danh mục phòng, hạng phòng, giá, dịch vụ, minibar, công ty, người dùng/phân quyền) → cần tài khoản admin
- [ ] Quản lý nhà hàng
- [ ] Trang Cấu hình (Profile) không hiện field nào → cần kiểm tra lại
