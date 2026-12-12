# Module Đặt phòng

## A. Đặt phòng đoàn — `BookingReservation` / `GroupReservation`
### Tab "Thông tin đặt phòng"
| Nhãn | name | Kiểu | Ghi chú |
|---|---|---|---|
| Mã đặt phòng | ReservationCode | text, chỉ đọc | tự sinh, dạng `B000002` |
| Mã đoàn | GroupCode | text | |
| Tên đoàn | GroupName | text | |
| Công ty | CompanyID | select có tìm kiếm | nguồn khách / đại lý / OTA |
| Tỉnh thành | ProvinceID | select | HCM, TTH, DN, KH, CT, LX |
| Loại khách | CustomerTypeID | select | OTA, TA, WALKIN, CORP, AGE, FIT, KHACHQUEN |
| Người liên hệ | ContactID | select | phụ thuộc Công ty |
| Email / Điện thoại / Fax | Email, PhoneNumber, Fax | text | |
| Thị trường | MarketingID | select | TT CHÂU ÂU, CHÂU Á |
| Nơi bán phòng | SalePlaceID | select | |
| Người tạo | CreatedUserID | select, chỉ đọc | mặc định là user đang đăng nhập |
| Ghi chú | Note | textarea | |
| Ngày đến / Ngày đi | BeginDate / EndDate | datetime `dd/MM/yyyy HH:mm` | mặc định đi lúc 00:00 ngày hôm sau |
| Số đêm | DatesNumber | number | tự tính |
| Loại thanh toán | PaymentMethodID | select | Tiền mặt, Nợ thanh toán, Thẻ, Chuyển khoản, Khác, Thẻ Visa, MasterCard |
| Tiền tệ / Tỷ giá | CurrencyID / ExchangeRate | select VNĐ, USD / number | |

**Bảng chọn số lượng theo hạng phòng** (mỗi dòng là một hạng): Hạng phòng · Số phòng trống · Đã chọn (`TotalRoom`) · Còn lại · Giá VND (`PriceVND`) · Giá USD (`PriceUSD`) · Số người (`PersonNumber`). Giá mặc định lấy từ bảng giá của hạng phòng.

Checkbox: `IsCompanyPaymentRoom` (Công ty thanh toán tiền phòng) · `IsCompanyPaymentService` (Công ty thanh toán dịch vụ) · `IsHidePrice` (In hóa đơn ẩn giá phòng) · `IsShowName` (Hiện tên khách trên sơ đồ) · `IsConfirm` (đã xác nhận).

### Tab "Gán phòng"
Gán số phòng cụ thể cho từng phòng đã chọn (bảng chỉ hiện sau khi đã chọn số lượng).
### Tab "In đăng ký"
In phiếu đăng ký. Nút trên đầu trang: Lưu, In đăng ký.

## B. Đặt phòng khách lẻ — `IndividualReservation`
Gồm 3 tab: Thông tin đặt phòng · Thông tin dịch vụ · In.

**Thông tin chung:** Mã đặt phòng (`ReservationCode`, dạng `W032127`) · Thị trường · Ngày tạo (`CreateDate`) · Công ty · Loại khách · Tên đoàn (chọn bằng ô tìm kiếm, liên kết một đoàn có sẵn) · Người đặt phòng (`RepresentID`) · Người tạo · Mã đoàn · Ghi chú.

**Thông tin đặt phòng:** Ngày/giờ đến · Ngày/giờ đi · Số đêm · Phòng số (`RoomID`, chỉ liệt kê phòng còn trống) · Khu vực (`AreaID`) · Số người lớn (`AdutsNumber`) · Số trẻ em (`ChildsNumber`) · Số suất ăn sáng (`breakfast`).

**Danh sách khách trong phòng** (nhiều dòng, nút + để thêm, có sửa/xóa từng dòng):
| Cột | name | Kiểu |
|---|---|---|
| Đại diện | IsRepresented | checkbox (người đại diện của phòng) |
| Khách | IsAdult | Người lớn / Trẻ em |
| Giới tính | Gender | Nam / Nữ |
| Họ và tên | CustomerName | text + nút tìm khách cũ (hồ sơ khách dùng lại được) |
| Quốc tịch | NationID | select mã ISO-3 |
| Số CMND/Hộ chiếu | IDNumber_Passport | text |
| Ngày sinh | DateOfBirth | date |
| Điện thoại / Email | Phone / Email | text |

**Thanh toán & giá:** Loại thanh toán · Tiền tệ · Tỷ giá · Loại giá (`PriceTypeID`: CB / FOC / GIA KHUYEN MAI) · Giá (`Price`) · Sửa giá phòng (`IsFixedPrice`) · Package (`PackageId`, `IsPackage`) · Giảm giá (`DiscountID`: 5%, 10% · `Discount` · `TotalDiscount`) · Tổng tiền (`TotalMoney`) · Đặt cọc (`TotalDeposit`) · Còn lại (`TotalRemain`) · `IsHidePrice` · `IsConfirm` · `IsCheckedIn` (check-in ngay khi lưu) · `IsShowName`.

## C. Trạng thái đặt phòng (theo chú thích màu trên sơ đồ)
Confirmed · Deposited · Exp Arrival (dự kiến đến hôm nay) · No show · F.O.C (miễn phí) · In house · Exp Departure (dự kiến đi hôm nay) · Checked Out · Late checked out · Lock · Empty.
Giá trị `res-status` trong DOM quan sát được: 0, 2, 3 (đoán: 0 = đã đặt, 2 = in house, 3 = checked out; cần xác nhận).
