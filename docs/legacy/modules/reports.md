# Báo cáo (kết quả thực tế, quét 2026-12-13)

Hệ thống cũ dùng **SSRS ReportViewer** (`/ReportViewerWebForm.aspx` nhúng iframe): có phân trang, tìm kiếm, xuất file (Excel/PDF/Word) và in.
Đầu mỗi báo cáo là thông tin khách sạn: logo, **TAN PHUONG NAM HOTEL**, 494A Đường 2/9, P. Hòa Cường Nam, Q. Hải Châu, TP Đà Nẵng; Tel +84 2362 484 488; www.tanphuongnamhotel.com.vn; tanphuongnamhotel@gmail.com.

## 1. Báo cáo thu ngân (`BaoCaoThuNgan`), lọc theo 1 ngày
- **Mục 1. Chứng từ thanh toán**, nhóm theo hình thức thanh toán (Chuyển khoản, Tiền mặt, Khác…), mỗi nhóm có dòng tổng. Cột: STT, Nhân viên, Code (mã đặt phòng), CO bill, Ngày TT, Phòng (một bill có thể gộp nhiều phòng, vd "301, 401"), Tên khách, Công ty, Ngày đến, Ngày đi, Tổng tiền, Đặt cọc, Đã trả. Số âm được ghi trong ngoặc, ví dụ (1,880,000) là phải trả lại khách.
- **Mục 2. Chứng từ cọc**, cũng nhóm theo hình thức. Cột: STT, Mã đặt phòng, Phòng, CO Bill, Tên khách/Nhóm, Công ty, Thu ngân, Số hóa đơn, Tiền cọc, Ngày đặt cọc, Tiền trả lại, Loại tiền, Ngày trả, Trạng thái.
- Cuối báo cáo có dòng Tổng cộng.

## 2. Tình trạng phòng trong ngày (`BaoCaoTinhTrangPhongTrongNgay`)
Cột: No, Room, Check in, Check out, Arrival/Đã đến, InHouse/Lưu trú, Out/Đã trả phòng, Guest inhouse/Khách trong phòng, Guest arrival/Số khách đến, ExpArrival/Phòng dự kiến đến, ExpOut/Phòng chuẩn bị trả. Lọc theo 1 ngày hoặc khoảng ngày, bật/tắt từng cột chỉ số.

## 3. Đặt phòng trong tháng theo công ty (`BaoCaoTinhTrangDatPhongTheoCongTy`)
"BÁO CÁO ĐẶT PHÒNG THÁNG mm/yyyy". Cột: STT, Code, Trạng thái, Loại đặt phòng (… cần xem thêm các cột ngày nếu báo cáo dạng ma trận).

## 4. Bảng kê tiền phòng tại lễ tân (`DailyRevenueRoom`)
Cột: STT, Tên khách, Công ty, Loại khách, Phòng số, Ngày đến, Ngày đi, Giờ đến, Số khách, **Giá bán phòng, Giá công bố, Tỉ lệ** (giá bán ÷ giá công bố), Ghi chú.
→ Giá công bố là giá niêm yết theo hạng phòng; giá bán thực tế thấp hơn nhiều (vd Single niêm yết 1.200.000, bán 450.000).

## 5. Doanh thu hằng ngày (`DailyRevenue`)
Cột: STT, Loại (nguồn: Booking.com, WALKIN…, có nhóm), Phòng, Tên khách, Ngày đến, Ngày đi, Giá phòng, Dịch vụ, Minibar, Giặt ủi, Tổng.
→ Hệ thống mới bỏ 3 cột Dịch vụ, Minibar, Giặt ủi (DECISIONS #2), nhưng phải giữ được khi import dữ liệu cũ.

## 6. Tình trạng phòng (`LobbyManagement/Dashboard`) và 7. Khách lưu trú (`BaoCaoKhachLuuTru`)
Dạng lưới trên web, xem `01-sitemap.md`.

## Bỏ
Doanh thu dịch vụ, doanh thu minibar, tổng hợp minibar.
