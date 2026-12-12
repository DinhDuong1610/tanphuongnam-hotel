# Thanh toán, đặt cọc, phiếu chi, chuyển thanh toán (quét 2026-12-13)

## Màn hình Thanh toán — `Payment/Payment?ResID={reservationRoomId}`
Mở từ Tiền sảnh: chọn ô đặt phòng → Thanh toán ▾ (Thanh toán khách lẻ · Thanh toán khách đoàn · Chuyển thanh toán · Hủy chuyển thanh toán). Trước khi mở, hệ thống gọi `Payment/CheckPermissionPayment` để kiểm tra.

Nút trên đầu trang: **Đặt cọc · Thanh toán tiền phòng · Thanh toán dịch vụ · In hóa đơn · In gộp hóa đơn · Trả phòng**. Nút bị khóa khi không còn gì để làm, ví dụ đã trả đủ thì không đặt cọc được nữa.

**Thông tin (chỉ đọc):** Khách hàng, Công ty, Mã số thuế, Ngày đến, Ngày đi, Phòng số, Số đêm, Địa chỉ, Ghi chú.

**Bên phải:**
| Nhãn | name | Ghi chú |
|---|---|---|
| Số hóa đơn | — | tự sinh, dạng `P022553` (= CO bill) |
| Phương thức thanh toán | PaymentMethodID | Tiền mặt, Nợ thanh toán, Thẻ, Chuyển khoản, Khác, Thẻ Visa, MasterCard |
| Loại hóa đơn | ReceiptTypeID | (trống) / VAT |
| Loại tiền thanh toán / Tỷ giá | CurrencyID / ExchangeRate | VNĐ, USD |
| Tổng tiền phòng | tbTotalRoomMoney | |
| Dịch vụ? | cbPaymentService | gộp tiền dịch vụ vào lần thanh toán này |
| Giảm giá | tbTotalDiscount | |
| Đặt trước | tbTotalDeposite | tổng tiền cọc |
| Đã thanh toán | tbTotalRoomPayment | |
| Còn lại | tbTotalRoomRemain | |
| Thanh toán (VNĐ) / Thanh toán USD | tbRoomPaymentMoney / tbRoomPaymentMoneyUSD | có thể trả bằng cả hai loại tiền |
| Cờ in | IsGroupChargeRoom (in gộp tiền phòng), IsGroupService (in gộp dịch vụ), IsGroupPrice (in nhóm theo giá phòng), in nhiều loại tiền | |

**Các tab chi tiết:**
1. **Tiền phòng:** checkbox chọn phòng, có tùy chọn "Nhóm phòng?" để chọn tất cả phòng của đoàn. Cột: Hạng phòng, Ngày đến, Ngày đi, Ngày, Số ngày, Tổng tiền, Đã trả, Còn lại. Có thể chọn từng phòng hoặc từng dòng giá để thanh toán từng phần.
2. **Đặt cọc:** Số, Ngày, Tổng tiền, Đổi trừ (số tiền cọc đã trừ vào bill), Tiền tệ, Loại thanh toán, Ghi chú.
3. **Dịch vụ:** bỏ trong hệ thống mới.
4. **Đã thanh toán:** STT, Ngày-Giờ, Số hóa đơn, Người tạo, Tổng tiền, Tiền tệ, Ghi chú. Một đặt phòng có thể thanh toán nhiều lần.

Ngoài ra còn tab "Hóa đơn" (xem trước bản in).

## Danh sách thanh toán — bộ lọc đầy đủ
Tên khách/đoàn, Ngày đến, Ngày đi, Số hóa đơn, Ngày TT (từ–đến), Công ty, Phương thức thanh toán, Phòng, Mã code, **Trạng thái (Đã thanh toán / Đã hủy)**, Người tạo. Có thể hủy hóa đơn, lưu người hủy và ngày hủy.

## Đặt cọc
Trường (lấy từ danh sách và báo cáo thu ngân): mã đặt phòng, phòng, CO bill, số hóa đơn, ngày cọc, tiền cọc, PT thanh toán, loại tiền, thu ngân, ghi chú. Thao tác: thu, in phiếu, **trả lại** (tiền trả lại, ngày trả), **hủy** (người hủy, ngày hủy). Trạng thái: còn hiệu lực / đã trừ vào bill / đã trả lại / đã hủy.

## Phiếu chi — popup "Phiếu chi"
| Nhãn | name | Ghi chú |
|---|---|---|
| Số phiếu chi | VoucherCode | tự sinh, dạng `002662` |
| Người tạo / Ngày tạo | CreatorName / CreatedDate | tự động |
| Người nhận | Receiver | |
| Ngày hạch toán | AccountingDate | |
| Phương thức TT | (select) | như trên |
| Địa chỉ | Address | |
| Lý do | VoucherReasonID | Chi nhà hàng, Chi tiền giặt là, Chi lương, Chi tiền hàng buồng phòng, Chi tiền giặt là cho khách, Chi tiền điện, Chi tiền nước, Chi tiền viễn thông, Chi tiền NCC dịch vụ, Chi TM cho Owner, Chi khác, Chi tiền nhà CC giặt là, Chi ngoài, Chi thưởng, Chi lễ tân, Chi văn phòng phẩm, Chi mua đồ free, Mua công cụ dụng cụ cho khách sạn, Chi đồng phục khách sạn, Chi tiền đi chợ, Chi casual |
| Số tiền | Money | |
| Ghi chú | Note | |
Nút: Cập nhật, Đóng. Danh sách có xóa mềm (lọc "Đã xóa").

## Endpoint quan sát được (dùng cho giai đoạn import dữ liệu)
`Reservation/CheckRoom`, `CheckOut/GetListNotCheckOut`, `CheckIn/CheckedIn`, `CheckIn/RevertCheckIn`, `CheckOut/CheckedOut`, `CheckOut/RevertCheckOut`, `MoveRoom/MoveRoom`, `MoveRoom/SaveChangingRoom`, `IndividualReservation/{DeleteRoom,CancelRoom,GetDiscount}`, `GroupReservation/{DeleteGroup,CancelGroup,Print}`, `BookingReservation/{GetRoomEmpty,GetListCompany,GetInfoCompany,GetInfoContact,GetExchangeRate,GetInfoRoom,AddCustomerInRoom,Save,SaveArrange,SaveContact,DeleteBooking}`, `Payment/{CheckPermissionPayment,Payment}`, `TransferencePayment/{SaveTransferencePayment,CancelTransferencePayment}`, `SearchAvailableRoom/GetEmptyRoom` (jqGrid JSON), `Categories/Company/{Detail,Save}`, `ChangeRoomCharge`, `Deposit`.
