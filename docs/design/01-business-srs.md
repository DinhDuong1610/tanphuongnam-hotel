# 01 — Đặc tả nghiệp vụ (SRS) — Hệ thống Lễ tân Tân Phương Nam Hotel

> Trạng thái: **BẢN NHÁP CHỜ KHÁCH HÀNG DUYỆT** · Phiên bản 0.2 · 2026-12-13 (đã cắt phạm vi theo DECISIONS #13–#17)
> Nguồn: quét hệ thống cũ One Hotel PMS (`docs/legacy/`), các quyết định đã chốt (`docs/ai/DECISIONS.md`).
> Ký hiệu: **[KẾ THỪA]** có ở hệ thống cũ · **[MỚI]** tính năng mới · **[GĐ2]** làm ở giai đoạn 2.

## 1. Mục tiêu
Thay thế phần mềm thuê One Hotel bằng hệ thống riêng của Tân Phương Nam Hotel (Đà Nẵng, 42 phòng + 2 phòng ảo). Hệ thống phải làm được toàn bộ nghiệp vụ **lễ tân và thu ngân** của hệ thống cũ, bổ sung khai báo lưu trú và màn hình sửa giá hạng phòng; chạy HTTPS và dùng tốt trên máy tính lẫn tablet/điện thoại.

**Ngoài phạm vi:** dịch vụ, minibar, giặt là, hỏng đồ, nhà hàng, màn hình quản trị danh mục (ngoài giá hạng phòng), booking engine cho khách, hóa đơn điện tử, **mọi tính năng AI, giá theo mùa, nhật ký thao tác, kiểm toán đêm, popup "chưa check-out"**.

## 2. Người dùng
| Vai trò | Mô tả |
|---|---|
| Nhân viên lễ tân (một vai trò duy nhất) | Mọi tài khoản cùng quyền: đặt phòng, check-in/out, thu ngân, phiếu chi, báo cáo, buồng phòng, sửa giá hạng phòng. |
| Quản trị kỹ thuật (ẩn) | Tạo/khóa tài khoản, đặt lại mật khẩu, sửa danh mục bằng seed/script. Không có giao diện riêng ở giai đoạn 1. |

## 3. Danh mục cấu hình sẵn [KẾ THỪA]
- **Hạng phòng (9) và giá công bố ban đầu** (lễ tân sửa được ở F10): TWJUI 1.090.000 · KINDB 1.090.000 · SUIKIN 1.290.000 · DLXFAM 1.490.000 · TOWAPT 1.650.000 · SUTAPT 2.550.000 · STUAPT 2.250.000 · SINGLE 1.200.000 · DOOM 0 (phòng ảo). Số người tiêu chuẩn: 2.
- **Phòng (44):** xem `docs/legacy/02-data-model.md`. Tầng 2–8, kèm phòng ảo 9000, 9001.
- Công ty/nguồn khách (WALKIN, BOOKING, AGODA, EXPEDIA, TRAVELOKA, AIRBNB, VNTRIP, FACEBOOK, TIKET, TRAVELLINE, các công ty lữ hành…) và người liên hệ của từng công ty; loại khách (OTA, TA, WALKIN, CORP, AGE, FIT, KHACHQUEN); thị trường; tỉnh; nơi bán; PT thanh toán (Tiền mặt, Nợ thanh toán, Thẻ, Chuyển khoản, Khác, Visa, MasterCard); tiền tệ (VNĐ, USD + tỷ giá); loại giá (CB, FOC, Giá khuyến mãi); giảm giá (5%, 10%); lý do chi (21 lý do); quốc tịch (ISO-3).
- **Lễ tân được thêm nhanh công ty mới và người liên hệ ngay trong form đặt phòng** [KẾ THỪA, hệ thống cũ có `Company/Save`, `SaveContact`].

## 4. Chức năng

### F1. Đăng nhập & tài khoản [KẾ THỪA]
Đăng nhập bằng tên đăng nhập + mật khẩu; đổi mật khẩu; đăng xuất; tự đăng xuất sau 12 giờ không hoạt động; chuyển ngôn ngữ vi/en.

### F2. Tiền sảnh — sơ đồ đặt phòng [KẾ THỪA]
- Lưới: dòng là phòng (STT, hạng, số phòng, biểu tượng trạng thái buồng), cột là ngày. Xem 2 tuần / 3 tuần / tháng, chọn ngày bắt đầu, sắp xếp theo hạng hoặc số phòng.
- Ô đặt phòng trải theo số đêm, màu theo trạng thái. Hiện tên khách hoặc tên đoàn (theo cờ "Hiện tên khách"); rê chuột xem chi tiết nhanh.
- Thanh chú thích kèm bộ đếm: Confirmed, Deposited, Exp Arrival, No show, F.O.C, In house, Exp Departure, Checked Out, Late checked out, Lock, Empty.
- Chọn ô đặt phòng → bật thanh thao tác: Tạo / Sửa đặt phòng (lẻ, đoàn), Hủy phòng, Hủy nhóm, Cập nhật giá, Check-in (lẻ, đoàn, khôi phục), Check-out (lẻ, đoàn, khôi phục), Chuyển phòng, Thanh toán (lẻ, đoàn, chuyển, hủy chuyển).
- Chọn ô trống (kéo qua nhiều ngày) → tạo đặt phòng cho phòng và khoảng ngày đó [MỚI, tiện hơn].
- Đánh dấu **No-show** bằng tay cho đặt phòng quá ngày đến mà khách không tới (có hoàn tác).

### F3. Đặt phòng khách lẻ [KẾ THỪA]
- Mã tự sinh `W` + 6 số. Thông tin chung: thị trường, công ty, loại khách, đoàn liên kết (tên đoàn, mã đoàn), người đặt, người tạo, ngày tạo, ghi chú.
- Đặt phòng: ngày giờ đến, ngày giờ đi, số đêm (tự tính), phòng (chỉ liệt kê phòng trống trong khoảng ngày), khu vực, số người lớn, số trẻ em, suất ăn sáng.
- **Danh sách khách trong phòng**, nhiều dòng: đại diện, người lớn/trẻ em, giới tính, họ tên (tìm lại hồ sơ khách cũ), quốc tịch, CMND/CCCD/hộ chiếu, ngày sinh, điện thoại, email, cùng các trường khai báo lưu trú (F12).
- Giá: PT thanh toán, tiền tệ, tỷ giá, loại giá, giá mỗi đêm (mặc định lấy giá hiện hành của hạng phòng ở F10), "Sửa giá phòng" (cố định giá nhập tay), package, giảm giá (%, số tiền), tổng tiền, đặt cọc, còn lại.
- Cờ: in hóa đơn ẩn giá phòng, đã xác nhận (Confirm), check-in ngay, hiện tên khách.
- Có tab In (phiếu đăng ký).

### F4. Đặt phòng đoàn [KẾ THỪA]
- Mã tự sinh `B` + 6 số. Thông tin đoàn: mã đoàn, tên đoàn, công ty, tỉnh, loại khách, người liên hệ, email, điện thoại, fax, thị trường, nơi bán, người tạo, ghi chú, ngày đến, ngày đi, số đêm, PT thanh toán, tiền tệ, tỷ giá.
- Bảng hạng phòng: số phòng trống trong khoảng ngày, số lượng chọn, còn lại, giá VND, giá USD, số người.
- Cờ: công ty trả tiền phòng, công ty trả dịch vụ, in ẩn giá, hiện tên khách, Confirm.
- Tab **Gán phòng:** gán số phòng cụ thể cho từng phòng đã đặt (có nút tự gán) [MỚI]. Tab **In đăng ký**.
- Một đoàn có thể có các phòng với ngày đến/đi khác nhau.

### F5. Tìm kiếm đặt phòng & xếp phòng [KẾ THỪA]
- Lọc theo ngày đến, ngày đi, ngày tạo (từ–đến), người đặt, mã đặt phòng, mã đoàn, tên đoàn, tên khách; trạng thái: chưa xếp phòng, đã xếp phòng, đã hủy, đã check-out.
- Cột: #, RSV, mã đoàn, ngày tạo, người tạo, công ty, tên khách, người đặt, ngày đến, ngày đi, số phòng, số đêm, giá phòng, tiền phòng, trạng thái, đặt cọc?, tiền tệ, hạng phòng, ghi chú. Thao tác: sửa, xếp phòng, mở chi tiết, xuất Excel.

### F6. Tìm phòng trống [KẾ THỪA]
Nhập ngày đến, ngày đi, số đêm, hạng phòng, loại giá, tiền tệ → bảng theo hạng (tổng, còn trống, giá) và danh sách phòng trống → bấm để đặt ngay.

### F7. Check-in / Check-out [KẾ THỪA]
- **Check-in:** danh sách theo ngày, phòng, khách, nhóm. Cột: mã, nhóm, phòng, ngày đến, ngày đi, số đêm, khách, công ty, giá, tổng tiền, cọc, còn lại, tiền tệ, ghi chú. Chọn nhiều phòng để check-in một lần. Phải gán phòng và có ít nhất 1 khách đại diện mới được check-in. Phòng phải sạch, nếu bẩn thì cảnh báo nhưng vẫn cho làm [cần xác nhận].
- **Check-out:** lọc khách trong phòng / đã check-out / đến ngày check-out. Cột thêm "đã trả". Thao tác: in danh sách, trả phòng, thanh toán. **Chặn check-out khi còn nợ**, trừ khi PT thanh toán là "Nợ thanh toán" hoặc công ty trả [cần xác nhận].
- **Khôi phục check-in / check-out**: hoàn tác (hệ thống chỉ hỏi xác nhận).
- Check-out xong thì phòng chuyển sang "bẩn".
- Trả phòng sau giờ quy định (mặc định 12:00) → trạng thái Late checked out [cần xác nhận giờ và có phụ thu không].

### F8. Chuyển phòng [KẾ THỪA]
Đổi phòng cho khách đang ở hoặc đặt trước; chọn phòng trống cùng hạng hoặc khác hạng; giữ giá hoặc lấy giá hạng mới; lưu lại phòng cũ → phòng mới (để báo cáo và hóa đơn đúng theo từng đêm).

### F9. Cập nhật giá phòng [KẾ THỪA]
Theo mã đặt phòng hoặc tên đoàn: đặt giá mới áp dụng **từ ngày X** cho các đêm còn lại. Bảng: khách, hạng, phòng, code, ngày đến, ngày đi, số đêm, giá, giá trung bình, tổng.

### F10. Giá hạng phòng [MỚI, thay cho giá theo mùa]
- Màn hình **"Giá phòng"**: bảng 9 hạng phòng với giá VND, giá USD, số người tiêu chuẩn. Lễ tân sửa trực tiếp rồi lưu (có hỏi xác nhận).
- Giá mới áp dụng cho các đặt phòng **tạo sau khi sửa**. Đặt phòng đã có giữ nguyên giá; muốn đổi thì dùng F9.
- Giá này là "giá công bố" dùng trong báo cáo bảng kê (cột Giá công bố / Tỉ lệ). Hóa đơn và báo cáo quá khứ dùng giá đã lưu trên từng đêm, không bị ảnh hưởng khi sửa giá hạng.
- Lưu thời điểm và người sửa gần nhất của mỗi hạng phòng.

### F11. Đặt cọc [KẾ THỪA]
Thu cọc (số tiền, PT thanh toán, loại tiền, ghi chú) → sinh số phiếu, in phiếu. Trả lại cọc (số tiền trả, ngày trả). Hủy (lưu người hủy, ngày hủy). Danh sách lọc theo ngày, số HĐ, CO bill, đã hủy. Tiền cọc được trừ vào bill khi thanh toán (cột "Đổi trừ").

### F12. Khai báo lưu trú [MỚI]
- Hồ sơ khách có đủ trường theo mẫu khai báo:
  - Người Việt: họ tên, ngày sinh, giới tính, số CCCD hoặc định danh, nơi thường trú (tỉnh, xã, địa chỉ chi tiết).
  - Người nước ngoài: họ tên, giới tính, ngày sinh, quốc tịch, số hộ chiếu, loại và số thị thực, ngày nhập cảnh, cửa khẩu nhập cảnh, mục đích.
  - Chung: phòng, giờ đến, ngày dự kiến đi, ngày đi thực tế.
- Màn hình **"Khai báo lưu trú"**: danh sách khách đến hoặc đi theo ngày, trạng thái đã/chưa khai báo, kiểm tra thiếu trường, xuất file theo mẫu (Excel/XML; định dạng chốt khi khách hàng gửi mẫu), đánh dấu đã khai báo.
- Không tự nộp lên cổng của công an (hệ thống của công an không có API công khai). Lễ tân tải file lên cổng bằng tay.

### F13. Thanh toán / CO bill [KẾ THỪA]
- Màn hình theo đặt phòng (lẻ hoặc cả đoàn): thông tin khách, công ty, MST, địa chỉ; số hóa đơn tự sinh (`P` + 6 số); PT thanh toán; loại hóa đơn (thường/VAT); tiền tệ và tỷ giá.
- Tab Tiền phòng: chọn phòng hoặc các đêm để thanh toán từng phần, có tùy chọn chọn cả đoàn. Tab Đặt cọc. Tab Đã thanh toán (lịch sử, cho phép nhiều lần thanh toán).
- Tổng hợp: tổng tiền phòng − giảm giá − đặt trước − đã thanh toán = còn lại. Thanh toán bằng VNĐ và/hoặc USD (quy đổi theo tỷ giá). Số âm nghĩa là phải trả lại khách.
- **Chuyển thanh toán:** chuyển khoản phải trả của phòng A sang bill của phòng hoặc đoàn B (ví dụ một người trả cho cả nhóm); có hủy chuyển.
- In hóa đơn: in gộp tiền phòng, in nhóm theo giá, ẩn giá, in nhiều loại tiền. In gộp hóa đơn cho cả đoàn.
- Hủy hóa đơn (lưu lý do, người hủy, ngày hủy). Danh sách thanh toán lọc theo khách/đoàn, ngày đến/đi, số HĐ, ngày thanh toán, công ty, PT thanh toán, phòng, code, trạng thái, người tạo.
- **Công nợ:** PT "Nợ thanh toán" và cờ "công ty trả" tạo ra khoản công nợ theo công ty; có danh sách công nợ theo công ty [cần xác nhận].

### F14. Phiếu chi [KẾ THỪA]
Số phiếu tự sinh, người tạo, ngày tạo, người nhận, ngày hạch toán, PT thanh toán, địa chỉ, lý do (21 lý do), số tiền, ghi chú. Danh sách lọc theo ngày tạo, ngày hạch toán, số phiếu, lý do; xóa mềm; in phiếu.

### F15. Buồng phòng [KẾ THỪA]
Lưới như Tiền sảnh. Trạng thái buồng: Sạch, Bẩn, Đang dọn, Không kinh doanh, Sửa chữa, Khóa phòng. Thao tác: làm sạch phòng, làm sạch cả tầng, đặt trạng thái hàng loạt. Phòng đang sửa chữa, khóa hoặc không kinh doanh thì không đặt được.

### F16. Báo cáo [KẾ THỪA, đầy đủ]
Mọi báo cáo có header khách sạn, bộ lọc, xem trên web, in A4 và xuất Excel/PDF.
1. **Báo cáo thu ngân** (1 ngày): mục 1 chứng từ thanh toán, mục 2 chứng từ cọc, mục 3 phiếu chi [MỚI]; cả ba nhóm theo PT thanh toán, có tổng từng nhóm và tổng cuối.
2. **Tình trạng phòng trong ngày** hoặc khoảng ngày: Arrival, InHouse, Out, khách trong phòng, số khách đến, phòng dự kiến đến, phòng chuẩn bị trả.
3. **Đặt phòng trong tháng theo công ty.**
4. **Bảng kê tiền phòng tại lễ tân:** giá bán, giá công bố, tỉ lệ.
5. **Doanh thu hằng ngày** (theo nguồn).
6. **Tình trạng phòng** (danh sách đặt phòng theo khoảng ngày).
7. **Khách lưu trú** (lọc theo tên, phòng, ngày sinh, ngày đến, ngày đi).
8. **Công suất phòng và ADR/RevPAR** theo ngày/tháng [MỚI, nhỏ].
9. **Công nợ theo công ty** [MỚI, nếu F13 công nợ được duyệt].

### ~~F17 Nhật ký thao tác~~, ~~F18 Kiểm toán đêm~~, ~~F19 Trợ lý AI~~: đã bỏ (DECISIONS #13, #16, #17)

### F20. Chuyển dữ liệu cũ [GĐ2]
Bắt request và đọc response của web cũ → lưu JSON thô → chuyển đổi → import theo `legacy_code` → đối chiếu báo cáo giữa hai hệ thống.

## 5. Quy tắc nghiệp vụ chính
| Mã | Quy tắc |
|---|---|
| BR-01 | Một phòng không được có 2 đặt phòng giao nhau về thời gian, trừ đặt phòng đã hủy hoặc no-show. Ràng buộc nằm ở tầng DB. |
| BR-02 | Số đêm = số ngày lịch giữa ngày đến và ngày đi (tối thiểu 1). Giờ mặc định: đến 14:00, đi 12:00 [cần xác nhận]. |
| BR-03 | Giá mỗi đêm = giá nhập tay (nếu cố định hoặc đổi bằng F9), nếu không có thì lấy giá hạng phòng tại thời điểm tạo đặt phòng. Giá được lưu trên từng đêm và không đổi khi sửa giá hạng sau đó. Giảm giá áp dụng sau. |
| BR-04 | Mã tự sinh tăng dần, không tái sử dụng: đặt lẻ `W`, đoàn `B`, hóa đơn `P`, phiếu cọc, phiếu chi. Khi import, giữ nguyên mã cũ và đặt số đếm tiếp nối mã cũ. |
| BR-05 | Không xóa cứng chứng từ tài chính: chỉ hủy hoặc xóa mềm, kèm người và thời điểm. |
| BR-06 | Còn lại = tổng tiền phòng − giảm giá − cọc đã trừ − đã thanh toán (quy về VNĐ theo tỷ giá tại thời điểm thanh toán). |
| BR-07 | Chỉ phòng trạng thái Sạch/Bẩn/Đang dọn mới đặt được. Phòng Sửa chữa, Khóa, Không kinh doanh thì không. |
| BR-08 | Phòng ảo 9000/9001 không tính vào công suất và không cần khai báo lưu trú. |
| BR-09 | Mọi số tiền lưu dạng số nguyên VNĐ (và số thập phân 2 chữ số cho USD), không dùng float. |

## 6. Vòng đời đặt phòng
```mermaid
stateDiagram-v2
  [*] --> Tentative: tạo (chưa Confirm)
  Tentative --> Confirmed: Confirm
  Tentative --> Cancelled
  Confirmed --> Cancelled: Hủy phòng/nhóm
  Confirmed --> NoShow: lễ tân đánh dấu
  NoShow --> Confirmed: hoàn tác
  Confirmed --> InHouse: Check-in
  InHouse --> Confirmed: Khôi phục check-in
  InHouse --> CheckedOut: Check-out
  CheckedOut --> InHouse: Khôi phục check-out
```
Các trạng thái hiển thị **Deposited, Exp Arrival, Exp Departure, Late checked out, F.O.C** được **tính ra** (từ cọc, ngày, giờ, loại giá), không lưu.

## 7. AI
Không có (DECISIONS #13).

## 8. Yêu cầu phi chức năng
- **Hiệu năng:** sơ đồ tháng (44 phòng × 31 ngày) tải dưới 1,5 giây; thao tác thường dưới 500 ms.
- **Bảo mật:** HTTPS; mật khẩu băm argon2/bcrypt; khóa tài khoản sau 5 lần đăng nhập sai liên tiếp; dữ liệu CCCD/hộ chiếu chỉ hiện cho người đã đăng nhập; sao lưu DB hằng ngày, giữ 30 ngày.
- **Sẵn sàng:** chạy trên VPS bằng Docker; khởi động lại tự động.
- **Thiết bị:** Chrome/Edge trên máy tính (từ 1366px), tablet và điện thoại cho các thao tác chính (xem sơ đồ, check-in, nhập khách).
- **Ngôn ngữ:** tiếng Việt mặc định, có tiếng Anh. Tiền VNĐ định dạng `1.090.000`, ngày `dd/MM/yyyy`, múi giờ Asia/Ho_Chi_Minh.
- **Kiểm thử:** unit, integration (API + DB) và e2e (Playwright) cho luồng chính; CI chạy trên mỗi PR.
