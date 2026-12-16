# 06 — Đồng bộ đặt phòng từ web cũ One Hotel

> v0.1 · 2026-12-17 · nhánh `feat/legacy-sync` · contract `packages/contracts/src/onehotel-sync.ts`

## 0. Yêu cầu của khách hàng (17/12)
- Cổng khai báo lưu trú (KBTT) chỉ có dữ liệu **tới hôm qua**: khách ngày hôm nay thường tới tối hoặc sáng hôm sau mới được khai báo.
- Vì vậy, **từ hôm nay trở về sau**, lấy **toàn bộ đặt phòng** từ One Hotel (`gialinh.onehotelonline.com`) vào web mới. Đồng bộ tự động như KBTT: dùng phiên đăng nhập trên cùng máy, không copy-dán.
- Khi lệch dữ liệu, xung đột hoặc tranh giành phòng, **luôn ưu tiên KBTT**. Phần của One Hotel có thể bỏ.

## 1. Nguồn dữ liệu (khảo sát 17/12, phiên đăng nhập của khách sạn)
One Hotel là ASP.NET MVC, xác thực bằng **cookie phiên**, **không có API JSON**. Phải đọc HTML.

| Nguồn | Request | Dữ liệu |
|---|---|---|
| Tìm kiếm đặt phòng | `GET /vi/LobbyManagement/BookingHistory?SBeginDateFrom=MM/dd/yyyy 00:00:00&SBeginDateTo=…&TempIsNotArrangeRoom=on&TempIsArrangeRoom=on&page=1&Pagesize=1000`, **bắt buộc header `X-Requested-With: XMLHttpRequest`** (không có header này thì trả trang trống) | Trả HTML bảng `#tb`. Mỗi `tr[reservationid]` có các cột: #, RSV, Mã đoàn, Ngày tạo, Người tạo, Công ty, Tên khách, Người đặt, Ngày đến, Ngày đi, S.Phòng, S.Đêm, Giá phòng, Tiền phòng, Trạng thái, Đặt cọc?, D.vụ, Tiền tệ, Hạng phòng, Ghi chú. Ngày dạng `dd/MM/yyyy`, tiền dạng `463.917`. |
| Sơ đồ buồng phòng | `POST /vi/LobbyManagement/RoomState` (form: `RoomClassID=&BeginDate=dd/MM/yyyy&DayNumbers=90&orderRoom=&orderRoomClass=`, header XHR) | Trả JSON `{lobby: "<html>"}`. Ô đã đặt là `td[resid]`, có `colspan` (số đêm), `data-date-string` (đêm đầu), `data-code` (số phòng), `res-status`, `resgroup`, `resparentcode`, class màu (`bg-purple`, `bg-green`, …). |

- Nối hai nguồn:
  - Đặt phòng lẻ: `td.resid = tr.reservationid`.
  - Đặt phòng đoàn: `td.resgroup = tr.reservationid` (khi đó `resparentcode` là mã G…).
  - Ô của khách đến **trước** hôm nay không có trong danh sách. Bỏ qua các ô này, KBTT đã lo phần đó.
- Đã đo `DayNumbers=90` vẫn chạy được. Cần quét lần lượt từng khoảng 90 ngày tới ngày đi xa nhất, rồi **gộp các ô liền nhau** cùng đặt phòng và cùng phòng.
- Số liệu 17/12: **136 đặt phòng / 210 phòng**, ngày đến từ 17/12/2026 tới 24/01/2028, toàn bộ là VND.

## 2. Kiến trúc
Giống KBTT (`05-sync-kbtt.md` §3a):
- Tiện ích Chrome thêm quyền vào host One Hotel. Nó chạy `fetch` và DOMParser **ngay trong tab One Hotel** (cookie của người dùng), rồi trả về `OneHotelBooking[]` đã chuẩn hoá.
- Trang web gửi dữ liệu lên `/onehotel-sync/*`. Server không giữ cookie hay mật khẩu One Hotel.

## 3. Quy tắc ghi dữ liệu
1. **Phạm vi:** chỉ nhận những đêm từ `syncFrom` trở đi (`syncFrom` = ngày hôm nay theo giờ khách sạn). Nếu một đặt phòng bắt đầu trước `syncFrom` thì bỏ qua (`BEFORE_SYNC_FROM`).
2. **Khoá:**
   - Mỗi `Reservation` có `legacyCode = 'OH:' + reservationId`, mã hiển thị là mã RSV gốc nếu chưa bị trùng.
   - Mỗi `ReservationRoom` có `legacyCode = 'OH:' + reservationId + ':' + roomNumber + ':' + from`.
   - Đồng bộ lại chỉ cập nhật, không tạo trùng.
3. **Trạng thái:**
   - Ô `bg-purple`/`bg-blue` (đang ở, hôm nay đi) → `IN_HOUSE`.
   - Ô còn lại → `CONFIRMED`.
   - "Đã checkout" và "Hủy" không lấy.
   - Ghi nhận giá/đêm và hạng phòng.
   - **Không tạo thanh toán** (khách chưa ở xong). Đặt cọc chỉ ghi chú.
4. **Ưu tiên KBTT:**
   - (a) Nếu phòng và đêm đó đã có lượt KBTT thì bỏ phòng đó của One Hotel (`KBTT_CONFLICT`).
   - (b) Nếu sau này KBTT có lượt chồng lên một phòng nhập từ One Hotel, khi dựng lượt KBTT thì **huỷ** phòng One Hotel đó (status `CANCELLED`, ghi chú `Thay bởi KBTT`, không xoá), sau đó tạo lượt KBTT như bình thường.
5. **Lượt nhập tay** trên web mới chồng phòng → bỏ qua (`ROOM_CONFLICT`). Lượt nhập tay được giữ.
6. **Biến mất ở One Hotel:**
   - Khi lượt đồng bộ đầy đủ (`complete=true`) mà không còn thấy một đặt phòng One Hotel đang mở (chưa check-in ở web mới), thì huỷ nó.
   - Nếu lễ tân đã sửa phòng đó trên web mới, hoặc nó đã check-in, thì giữ nguyên.
7. Tên khách One Hotel → tạo `Guest` tối thiểu (họ tên). Không có giấy tờ, KBTT sẽ bổ sung sau.

## 4. Giao diện
- Trên trang đồng bộ (đổi tên thành **"Đồng bộ dữ liệu"**), thêm thẻ One Hotel:
  - Đã đăng nhập hay chưa, có nút "Đăng nhập One Hotel".
  - Lần chạy gần nhất, số lượng tạo, cập nhật, huỷ, bỏ qua.
- Nút "Đồng bộ ngay" chạy **KBTT trước, One Hotel sau**.
- Tự động mỗi 60 phút như KBTT.
