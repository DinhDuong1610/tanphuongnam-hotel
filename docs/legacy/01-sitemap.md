# Sơ đồ trang (tiền tố `/vi/`)

## Quản lý khách sạn
- `LobbyManagement/Reservation`: **Tiền sảnh**. Lưới Gantt gồm các dòng phòng (số thứ tự, hạng phòng, số phòng) và các cột ngày; chọn xem 2 tuần / 3 tuần / tháng. Khi mở trang, hiện popup "Danh sách chưa check out" (Phòng, Mã đặt phòng, Tên khách/đoàn, Ngày đến, Ngày đi).
  - Thanh công cụ: Tạo đặt phòng ▾, Sửa đặt phòng ▾, Check in ▾, Check out ▾, Chuyển phòng, Dịch vụ ▾, Minibar ▾, Giặt là ▾, Thanh toán ▾.
  - Các thao tác (menu xổ xuống, áp cho ô đặt phòng đang chọn): Tạo đặt phòng khách lẻ/đoàn · Sửa đặt phòng lẻ/đoàn · Hủy phòng · Hủy nhóm · Cập nhật giá phòng · Check-in lẻ/đoàn (+ Khôi phục) · Check-out lẻ/đoàn (+ Khôi phục) · Tạo dịch vụ · Tạo phiếu Minibar · Tạo phiếu giặt là · Tạo phiếu hỏng đồ · Thanh toán lẻ/đoàn · Chuyển thanh toán · Hủy chuyển thanh toán.
  - Chú thích màu kèm bộ đếm: Confirmed, Deposited, Exp Arrival, No show, F.O.C, In house, Exp Departure, Checked Out, Late checked out, Lock, Empty.
  - Mỗi ô đặt phòng (`td`) mang: `resid`, `res-status`, `data-room`, `data-code`, `data-date-string`; rê chuột hiện tên khách và mã OTA.
- `LobbyManagement/RoomState`: **Buồng phòng**. Lưới giống Tiền sảnh. Nút: Minibar ▾, Giặt là ▾, Hỏng đồ ▾, Trạng thái phòng ▾ (Làm sạch phòng · Làm sạch tầng · Không kinh doanh · Sửa chữa · Khóa phòng).

## Quản lý thanh toán
- `LobbyManagement/PaymentReceipt`: **Danh sách thanh toán**. Lọc theo tên khách/đoàn, ngày đến/đi, số hóa đơn, ngày thanh toán, mã code. Cột: Người tạo, Người cập nhật, Mã code, CO Bill, Ngày TT, Phòng, Tên khách, Công ty, Ngày đến, Ngày đi, Tổng tiền, Đặt trước, Thanh toán VNĐ, Thanh toán USD, Hình thức TT, Ghi chú, Thao tác. Nút: In danh sách, In chi tiết, Đã thanh toán, Xem.
- `LobbyManagement/Deposit/List`: **Đặt cọc**. Lọc từ ngày–đến ngày, số hóa đơn, CO bill, có/không lấy phiếu đã hủy. Cột: STT, Mã đặt phòng, Ngày đến, Ngày đi, Phòng, CO bill, Tên khách/Nhóm, Công ty, Thu ngân, Số hóa đơn, Ngày đặt cọc, Đặt cọc, PT thanh toán, Tiền trả lại, Loại tiền, Ngày trả tiền, Trạng thái, Người hủy, Ngày hủy. Nút: Trả tiền (hoàn cọc), In, Hủy.
- `LobbyManagement/PaymentVoucher`: **Phiếu chi**. Lọc theo ngày, số phiếu, ngày hạch toán, người nhận/lý do, đã xóa. Cột: STT, Người tạo, Ngày tạo, Ngày hạch toán, Người cập nhật, Ngày cập nhật, Mã phiếu, Người nhận, Phương thức TT, Số tiền, Lý do chi, Ghi chú. Nút: Thêm mới, In.
- `Reporting/BaoCaoThuNgan`: **Báo cáo thu ngân**, lọc theo 1 ngày.

## Quản lý đặt phòng
- `LobbyManagement/BookingReservation`: **Tạo đặt phòng (đoàn)**. Gồm 3 tab: Thông tin đặt phòng · Gán phòng · In đăng ký. Chi tiết ở `modules/reservation.md`.
- `LobbyManagement/IndividualReservation`: **Đặt phòng khách lẻ**. Gồm 3 tab: Thông tin đặt phòng · Thông tin dịch vụ · In.
- `LobbyManagement/GroupReservation`: sửa đặt phòng đoàn.
- `LobbyManagement/BookingHistory`: **Tìm kiếm đặt phòng**. Lọc theo ngày đến / ngày đi / ngày tạo (từ–đến), người đặt, mã đặt phòng, mã đoàn, tên đoàn, tên khách; trạng thái: Chưa xếp phòng · Đã xếp phòng · Hủy đặt phòng · Đã checkout. Cột: #, RSV, Mã đoàn, Ngày tạo, Người tạo, Công ty, Tên khách, Người đặt, Ngày đến, Ngày đi, Số phòng, Số đêm, Giá phòng, Tiền phòng, Trạng thái, Đặt cọc?, Dịch vụ, Tiền tệ, Hạng phòng, Ghi chú. Nút: Xóa trắng, Sửa đặt phòng, Xếp phòng. Nhấp đúp vào dòng để mở chi tiết.
- `LobbyManagement/SearchAvailableRoom`: **Tìm phòng trống**. Nhập ngày đến, ngày đi, số đêm. Bảng 1 (Hạng phòng, Tổng, Còn trống, Số lượng, Giá); bảng 2 (Phòng, Loại phòng, Hạng phòng). Chọn loại giá (CB) và tiền tệ.
- `LobbyManagement/CheckIn`: **Quản lý check-in**. Lọc theo ngày, phòng, tên khách, tên nhóm. Cột: Mã, Tên nhóm, Phòng số, Ngày đến, Ngày đi, Số đêm, Tên khách, Công ty, Giá phòng, Tổng tiền, Đặt cọc, Còn lại, Tiền tệ, Ghi chú. Check-in nhiều phòng một lần (chọn bằng checkbox).
- `LobbyManagement/CheckOut`: **Quản lý check-out**. Lọc theo ngày, phòng, khách, nhóm; Khách trong phòng / Đã checkout / Đến ngày checkout. Cột: … Tổng tiền, Đặt cọc, Đã trả, Còn lại, Tiền tệ. Nút: In danh sách, Trả phòng, Thanh toán.
- `LobbyManagement/ChangeRoomCharge`: **Cập nhật giá phòng** theo mã đặt phòng / tên đoàn / khoảng ngày; đặt giá mới từ một ngày cho trước. Cột: Tên khách, Hạng phòng, Phòng, Code, Ngày đến, Ngày đi, Số đêm, Giá phòng, Giá TB, Tổng tiền.
- `LobbyManagement/MoveRoom/MoveRoomHistory`: **Lịch sử người dùng (nhật ký thao tác)**. Lọc theo mã, phòng, khoảng ngày, ghi chú. Cột: Ngày thay đổi, Người cập nhật, Mã đặt phòng, Phòng, Ghi chú, Mô tả.

## Phiếu dịch vụ
- `LobbyManagement/ReservaitonService/List`: **Phiếu dịch vụ**. Cột: Mã code, Phòng, Người lập, Ngày lập, Họ tên khách, Ngày đến, Ngày đi, Dịch vụ, Tổng tiền, % Giảm giá, Giảm giá, Đã trả, Còn nợ, Tiền tệ, CO Bill, Ghi chú, Thao tác.
- `LobbyManagement/Minibar/List`: **Phiếu minibar**, cột tương tự (không có cột Dịch vụ).
- `LobbyManagement/LaundryNew/List`: **Phiếu giặt là**, cột tương tự, thêm cột **Phụ thu**.
- Phiếu hỏng đồ: chỉ mở được từ menu, chưa thấy URL danh sách riêng.

## Báo cáo (`Reporting/…`)
| URL | Tên | Bộ lọc / cột |
|---|---|---|
| `LobbyManagement/Dashboard` | Tình trạng phòng | Từ–đến ngày. Cột: RSV, Phòng, Tour Code, Ngày tạo, Người tạo, Tên khách, Người đặt, Ngày đến, Ngày đi, Số phòng, Số đêm, Giá phòng, Tiền phòng, Hạng phòng |
| `BaoCaoTinhTrangPhongTrongNgay` | Tình trạng phòng trong ngày | Theo ngày hoặc khoảng ngày; lọc Arrival, InHouse, Out, Guest inhouse, Guest arrival, ExpArrival, ExpOut |
| `BaoCaoTinhTrangDatPhongTheoCongTy` | Tình trạng đặt phòng trong tháng (theo công ty) | Tháng |
| `DailyRevenueService` | Doanh thu dịch vụ | Từ–đến; nhóm theo ngày tạo / ngày đến / ngày đi / ngày thanh toán / nhà cung cấp / khách / dịch vụ |
| `DailyRevenueRoom` | Bảng kê tiền phòng tại lễ tân | Theo ngày |
| `DailyRevenue` | Doanh thu hằng ngày | Theo ngày |
| `DoanhThuMinibar` | Doanh thu minibar | Từ–đến, tên hàng. Cột: Tên hàng, Giá nhập, Giá bán, Tiền tệ, Số lượng, Đơn vị, Tổng tiền |
| `TongHopDoanhThuMinibar` | Tổng hợp minibar theo tháng | Ma trận Mã hàng × ngày 01–31 + Tổng |
| `BaoCaoKhachLuuTru` | Khách lưu trú | Tên, phòng, ngày sinh, ngày đến, ngày đi. Cột: Mã, Người xếp, Tên khách, Điện thoại, Email, Ngày sinh, Quốc tịch, Công ty, Phòng, Hạng phòng, Ngày đến, Ngày đi, Số đêm, Người lớn, Trẻ em, Trạng thái, Giá phòng, Tiền phòng, Tiền tệ |

## Tài khoản
- `AccountMembership/Profile` (Cấu hình), `AccountMembership/ChangePassword`, `AccountMembership/Logoff`.
