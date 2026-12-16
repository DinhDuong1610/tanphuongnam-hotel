# Hướng dẫn sử dụng — Hệ thống Lễ tân & Thu ngân Tân Phương Nam Hotel

> Dành cho: lễ tân, thu ngân, buồng phòng, quản lý.
> Phiên bản: 12/2026 (sau mốc M3).
> Tên nút, tên menu trong tài liệu được ghi **đúng như trên màn hình**, ví dụ **Check-in**, **Lưu đặt phòng**.
> Ảnh minh họa lấy từ biên bản nghiệm thu nên số liệu, mã đặt phòng chỉ là ví dụ.

## Mục lục

1. [Giới thiệu & đăng nhập](#1-giới-thiệu--đăng-nhập)
2. [Màn hình chính: sơ đồ Tiền sảnh](#2-màn-hình-chính-sơ-đồ-tiền-sảnh)
3. [Đặt phòng](#3-đặt-phòng)
4. [Nhận phòng (Check-in)](#4-nhận-phòng-check-in)
5. [Trong thời gian lưu trú](#5-trong-thời-gian-lưu-trú)
6. [Trả phòng (Check-out)](#6-trả-phòng-check-out)
7. [Buồng phòng](#7-buồng-phòng)
8. [Báo cáo](#8-báo-cáo)
9. [Giá phòng, phiếu chi và các danh mục](#9-giá-phòng-phiếu-chi-và-các-danh-mục)
10. [Dùng trên máy tính bảng / cài như ứng dụng](#10-dùng-trên-máy-tính-bảng--cài-như-ứng-dụng)
11. [Câu hỏi thường gặp & xử lý lỗi](#11-câu-hỏi-thường-gặp--xử-lý-lỗi)

---

## 1. Giới thiệu & đăng nhập

### 1.1. Hệ thống làm được gì

Hệ thống thay cho phần mềm One Hotel cũ, gồm: sơ đồ phòng (Tiền sảnh), đặt phòng lẻ và đoàn, đặt cọc, check-in, check-out, thu tiền (VNĐ và USD), chuyển phòng, đổi giá, phiếu chi, buồng phòng và 9 báo cáo.

> **Đang tạm tắt theo yêu cầu khách sạn:** *Khai báo lưu trú* (xuất file khai báo công an) và *Hóa đơn* (chọn VAT/mã số thuế, nút In hóa đơn, màn **Danh sách thanh toán**). Hai phần này không hiện trên menu. Khi khách sạn cần, kỹ thuật bật lại được mà không mất dữ liệu.

### 1.2. Đăng nhập

1. Mở trình duyệt (Chrome hoặc Edge), vào địa chỉ hệ thống do kỹ thuật cung cấp (dạng `https://<tên-miền-khách-sạn>`).
2. Màn **Đăng nhập hệ thống** hiện ra. Nhập **Tên đăng nhập** (ví dụ `minh`) và **Mật khẩu**. Bấm biểu tượng con mắt để **Hiện mật khẩu** nếu cần kiểm tra lại.
3. Bấm **Đăng nhập**.

![Màn đăng nhập](../reports/M0/01-login.png)

Tài khoản mặc định khi bàn giao: `admin` và các tài khoản nhân viên `huyen`, `duong`, `thuy`, `quy`, `nhattan`, `dung`, `loan`, `minh`, `hoa`. Mật khẩu tạm do kỹ thuật/quản lý báo riêng cho từng người.

Lưu ý bảo mật:
- Nhập sai mật khẩu **5 lần liên tiếp**: tài khoản bị khóa tạm **15 phút**.
- Thử đăng nhập quá nhiều lần trong 1 phút: hệ thống báo *"Quá nhiều lần thử đăng nhập…"*, chờ 1 phút rồi thử lại.
- Không dùng máy trong **12 giờ**: phiên tự hết hạn, phải đăng nhập lại.

### 1.3. Đổi mật khẩu lần đầu (bắt buộc)

Mọi tài khoản mới đều dùng mật khẩu tạm. Lần đầu đăng nhập, hệ thống tự chuyển sang màn **Đổi mật khẩu tài khoản** với thông báo **Yêu cầu đổi mật khẩu lần đầu**. Bạn chưa dùng được chức năng nào khác cho đến khi đổi xong.

1. **Mật khẩu hiện tại**: nhập mật khẩu tạm.
2. **Mật khẩu mới**: tối thiểu 8 ký tự, nên có chữ hoa, chữ thường và số.
3. **Xác nhận mật khẩu mới**: nhập lại đúng mật khẩu mới.
4. Bấm **Lưu mật khẩu mới**. Hệ thống báo *"Đổi mật khẩu thành công."* và vào màn chính.

![Bắt buộc đổi mật khẩu lần đầu](../reports/M0/03-forced-change-password.png)

Muốn đổi mật khẩu sau này: bấm tên mình ở góc trên (menu **Tài khoản nhân viên**), chọn **Đổi mật khẩu**. Muốn thoát: chọn **Đăng xuất**.

### 1.4. Phân quyền

Hệ thống chỉ có **một vai trò "Nhân viên lễ tân"**: mọi tài khoản có cùng quyền (đặt phòng, check-in/out, thu ngân, phiếu chi, báo cáo, buồng phòng, sửa giá phòng). Mỗi thao tác đều ghi lại **người làm và thời điểm**, nên mỗi người phải dùng tài khoản của chính mình.

Việc tạo tài khoản mới, khóa tài khoản nghỉ việc, đặt lại mật khẩu khi quên: **liên hệ kỹ thuật** (chưa có màn hình quản trị người dùng).

### 1.5. Menu chính

Menu bên trái (trên tablet/điện thoại bấm nút ☰ **Mở menu điều hướng**):

| Nhóm | Mục |
|---|---|
| **Quản lý khách sạn** | **Tiền sảnh**, **Buồng phòng** |
| **Quản lý đặt phòng** | **Tạo đặt phòng lẻ**, **Tạo đặt phòng đoàn**, **Tìm kiếm đặt phòng**, **Tìm phòng trống**, **Check-in**, **Check-out**, **Giá phòng** |
| **Quản lý thanh toán** | **Đặt cọc**, **Phiếu chi** |
| **Báo cáo** | (9 báo cáo) |

Có nút chuyển ngôn ngữ **Tiếng Việt / English** trên thanh trên cùng.

---

## 2. Màn hình chính: sơ đồ Tiền sảnh

Menu **Tiền sảnh**. Đây là màn hình làm việc chính của lễ tân.

![Sơ đồ Tiền sảnh](../reports/M1/01-tien-sanh-so-do.png)

### 2.1. Cách đọc sơ đồ

- **Mỗi dòng là một phòng**: cột **STT**, **Hạng**, **Phòng**, **Buồng** (trạng thái sạch/bẩn). Phòng ảo 9000, 9001 có nhãn **Ảo**.
- **Mỗi cột là một ngày**. Cột hôm nay có nhãn **Hôm nay**.
- **Mỗi thanh màu là một phòng đặt**, kéo dài theo số đêm, hiện tên khách hoặc tên đoàn. Rê chuột (hoặc chạm) lên thanh để xem nhanh: mã đặt phòng, khách/đoàn, ngày đến – đi, số đêm, công ty, mã OTA, số khách, trạng thái.
- Thanh có mũi tên ở đầu/cuối nghĩa là **Tiếp tục từ kỳ trước** / **Còn tiếp sang kỳ sau**.

### 2.2. Thanh công cụ

| Nút | Tác dụng |
|---|---|
| **Kỳ trước** / **Kỳ sau** | Lùi / tiến một khoảng xem |
| **Hôm nay** | Về ngày hôm nay |
| **Ngày bắt đầu** | Chọn ngày đầu tiên của sơ đồ |
| **Khoảng xem**: **2 tuần**, **3 tuần**, **Tháng** | Số ngày hiển thị |
| **Sắp xếp**: **Theo hạng**, **Theo số phòng** | Thứ tự các dòng phòng |
| **Chưa xếp phòng** | Mở danh sách đặt phòng chưa gán số phòng; bấm **Mở đặt phòng** để gán |

### 2.3. Màu trạng thái đặt phòng

Thanh chú thích phía trên sơ đồ có **bộ đếm** cho từng trạng thái **trong ngày hôm nay**. Tổng các ô luôn bằng 44 phòng.

| Trạng thái trên màn hình | Màu thanh | Ý nghĩa |
|---|---|---|
| **Chờ xác nhận** | Xám nhạt, viền nét đứt | Đặt phòng mới, chưa xác nhận (mặc định khi tạo) |
| **Đã xác nhận** | Tím nhạt | Đặt phòng đã xác nhận |
| **Đã đặt cọc** | Xanh ngọc nhạt | Đã thu tiền cọc |
| **Dự kiến đến** | Xanh lá nhạt | Khách dự kiến đến hôm nay |
| **Không đến (No show)** | Vàng cam nhạt | Quá ngày đến, khách không tới |
| **Miễn phí (F.O.C)** | Hồng cam | Phòng miễn phí tiền phòng |
| **Đang ở** | Tím đậm | Khách đã check-in |
| **Dự kiến đi** | Xanh dương đậm | Khách dự kiến trả phòng hôm nay |
| **Đã trả phòng** | Hồng nhạt | Đã check-out |
| **Trả phòng muộn** | Xanh chanh nhạt | Trả phòng sau 12:00 |
| **Khóa phòng** | Đỏ đậm | Phòng khóa / sửa chữa / không kinh doanh |
| **Phòng trống** | Trắng | Không có đặt phòng |

Màu cột **Buồng** (sạch/bẩn) xem bảng ở [mục 7](#7-buồng-phòng).

### 2.4. Thao tác nhanh trên sơ đồ

**Bấm vào một thanh đặt phòng** → thanh thao tác hiện ở dưới (*Đang chọn W032128 · Phòng 201*) với các nút:

- **Sửa đặt phòng** — mở chi tiết đặt phòng.
- **Check-in**, **Check-out**, **Khôi phục check-in** — sáng lên khi phù hợp với trạng thái.
- **Chuyển phòng**, **Cập nhật giá** (đổi giá từ ngày X).
- **Thanh toán** — mở màn Thanh toán / CO Bill.
- **Hủy phòng**, **Hủy nhóm** — *hiện chưa dùng trên sơ đồ* (rê chuột thấy "Tính năng sẽ có ở bước sau"). Muốn hủy, vào chi tiết đặt phòng (mục 3.4).

**Bấm–kéo qua các ô trống** của một phòng → thanh thao tác hiện *Phòng 203 (TWJUI) · 15/12 – 17/12* với nút **Tạo đặt phòng** hoặc **Tạo đặt đoàn**. Form mở ra đã điền sẵn phòng, ngày và giờ.

Bấm **Bỏ chọn (Esc)** hoặc phím Esc để bỏ chọn.

---

## 3. Đặt phòng

### 3.1. Tạo đặt phòng lẻ (mã W…)

Cách mở: menu **Tạo đặt phòng lẻ**, hoặc kéo ô trống trên Tiền sảnh rồi bấm **Tạo đặt phòng**, hoặc **Đặt ngay** ở màn Tìm phòng trống.

Form có 3 tab: **Thông tin**, **Khách**, **Giá**. Bên phải là **Tóm tắt đặt phòng**.

**Tab Thông tin**

1. **Ngày đến / Giờ đến**, **Ngày đi / Giờ đi**. Giờ mặc định: đến 14:00, đi 12:00.
2. **Hạng phòng**: mỗi hạng hiện *Còn x/y phòng · giá ₫/đêm*.
3. **Phòng cụ thể**: chỉ liệt kê phòng còn trống. Có thể bỏ trống để gán phòng sau.
4. **Người lớn**, **Trẻ em**, **Suất ăn sáng**.
5. **Công ty / Nguồn khách**, **Người liên hệ**, **Loại khách**, **Thị trường**, **Nơi bán phòng**, **Tỉnh / Thành**, **Mã tham chiếu OTA** (nếu đặt qua Booking, Agoda…).
   - Chưa có công ty trong danh sách: bấm **Thêm công ty** → điền **Mã công ty**, **Tên công ty**… → **Tạo công ty**.
   - Thêm người liên hệ của công ty: **Thêm liên hệ** → **Lưu liên hệ**.
6. **Tên người đặt**, **SĐT người đặt**, **Email người đặt**, **Ghi chú đặt phòng**.

![Form đặt phòng lẻ điền sẵn từ sơ đồ](../reports/M1/03-dat-le-keo-o-trong.png)

**Tab Khách**

1. Ô **Tìm hồ sơ khách cũ**: gõ họ tên, số điện thoại hoặc số CCCD/hộ chiếu. Thấy đúng người thì bấm **Chọn khách này**, thông tin cũ được điền lại.
2. Hoặc bấm **Thêm khách** và nhập: **Họ và tên** (bắt buộc), **Giới tính**, **Quốc tịch**, **Ngày sinh**, **Loại giấy tờ**, **Số CMND/CCCD/Hộ chiếu**, **Điện thoại**, **Email**…
3. Đánh dấu một người là **Đại diện** (khách đại diện).

![Tìm hồ sơ khách cũ](../reports/M1/07-tim-ho-so-khach-cu.png)

**Tab Giá**

1. **PT thanh toán**, **Tiền tệ**, **Tỷ giá (VNĐ)**.
2. **Loại giá**: chọn F.O.C nếu miễn phí tiền phòng (tổng = 0 ₫).
3. Muốn giá khác giá công bố: bật **Sửa giá phòng**, nhập **Giá mỗi đêm (VNĐ)** (và USD nếu cần).
4. **Giảm giá (%)** và/hoặc **Giảm giá thêm (VNĐ)**.
5. Xem **Bảng giá dự kiến theo từng đêm**, **Tổng tiền phòng**, **Tổng thanh toán**.

**Tùy chọn & trạng thái** (khung bên phải)

- **Đã xác nhận (Confirm)**: tích nếu khách đã chắc chắn; không tích thì đặt phòng ở trạng thái *Chờ xác nhận*.
- **Check-in ngay**: khách vào ở luôn (cần đã chọn phòng và có khách đại diện).
- **Hiện tên khách trên sơ đồ**, **Công ty thanh toán tiền phòng**.

Bấm **Lưu đặt phòng**. Hệ thống báo *"Tạo đặt phòng W… thành công"* và thanh mới hiện ngay trên sơ đồ.

> Nếu trong lúc bạn nhập có người khác vừa đặt cùng phòng, hệ thống chặn và báo *"Phòng đã có đặt chỗ trong thời gian này."* Chọn phòng khác rồi lưu lại.

### 3.2. Tạo đặt phòng đoàn (mã B…)

Menu **Tạo đặt phòng đoàn** (hoặc **Tạo đặt đoàn** trên sơ đồ). Có 3 tab: **Thông tin đoàn**, **Chọn phòng**, **Khách**.

1. **Thông tin đoàn**: **Tên đoàn**, **Mã đoàn tham chiếu**, ngày giờ đến/đi, **Thanh toán mặc định cho đoàn** (PT thanh toán, tiền tệ, tỷ giá), công ty, người đặt.
2. **Chọn phòng**: mỗi dòng một hạng phòng: **Hạng phòng** (hiện *Trống x/y phòng*), **Số lượng phòng**, **Số người / phòng**, loại giá, giá sửa tay, giảm giá. Bấm **Thêm dòng hạng phòng** để thêm hạng khác.
3. **Khách** (tùy chọn): nhập trước trưởng đoàn.
4. **Tùy chọn đoàn**: **Đã xác nhận (Confirm)**, **Công ty thanh toán tiền phòng**, **Hiện tên khách thay cho tên đoàn**…
5. Bấm **Tạo đặt phòng đoàn**, rồi **Mở chi tiết & gán phòng**.

![Chọn hạng phòng cho đoàn](../reports/M1/15-dat-doan-chon-hang-phong.png)

**Gán phòng cho đoàn**: trong chi tiết, tab **Gán phòng**, bấm **Tự gán phòng** để hệ thống tự xếp phòng trống đúng hạng, hoặc gán tay từng dòng bằng **Gán phòng**.

![Tự gán phòng](../reports/M1/18-gan-phong-tu-dong.png)

### 3.3. Tìm và sửa đặt phòng

**Tìm**: menu **Tìm kiếm đặt phòng**. Lọc theo ngày đến/đi, ngày tạo, **Mã đặt phòng (RSV)**, **Mã đoàn**, **Tên đoàn**, **Tên khách**, **Người đặt**, **Trạng thái xếp phòng** → **Tìm kiếm**. Ở mỗi dòng: **Chi tiết** hoặc **Xếp phòng** (gán nhanh). Nút **Xuất Excel (CSV)** tải danh sách.

![Tìm kiếm đặt phòng](../reports/M1/19-tim-kiem-dat-phong.png)

**Tìm phòng trống**: menu **Tìm phòng trống** → chọn **Ngày đến**, **Ngày đi**, hạng phòng → **Kiểm tra trống**. Kết quả có bảng tổng hợp theo hạng và danh sách phòng trống; bấm **Đặt theo hạng** hoặc **Đặt ngay**.

**Sửa**: mở chi tiết đặt phòng (từ sơ đồ → **Sửa đặt phòng**, hoặc từ danh sách tìm kiếm → **Chi tiết**). Các tab: **Tổng quan & phòng**, **Gán phòng**, **Khách lưu trú**, **Nhận / Trả & Giá**.

- Sửa người đặt, SĐT, ghi chú… → **Lưu thông tin chung**.
- Sửa danh sách khách của phòng (tab **Khách lưu trú**) → **Lưu danh sách khách**.
- Đổi ngày giờ đến/đi, hạng phòng, số người lớn/trẻ em, ăn sáng: bấm **Sửa phòng** ở dòng phòng → xem **Tổng mới sau giảm giá** và **Chênh lệch** → **Lưu thay đổi**. *Chỉ sửa được trước khi khách nhận phòng*; khách đang ở thì dùng **Chuyển phòng** / **Đổi giá từ ngày X** (mục 5).
- Xác nhận đặt phòng: **Xác nhận đặt phòng**.

### 3.4. Hủy đặt phòng, No-show

Trong chi tiết đặt phòng:

- **Hủy phòng** (một phòng) hoặc **Hủy đặt phòng** (toàn bộ đặt phòng/đoàn).
- Hộp thoại **Xác nhận hủy** hiện ra, nhập **Lý do hủy (tùy chọn)** → **Xác nhận hủy**. Phòng chuyển sang *Đã hủy*, quỹ phòng được trả lại trên sơ đồ.
- Khách không đến: **Đánh dấu No-show** → trạng thái *Không đến*. Bấm nhầm thì dùng **Hoàn tác No-show**.

![Hủy phòng có hỏi xác nhận](../reports/M1/22-huy-phong-hoi-xac-nhan.png)

### 3.5. Đặt cọc

**Thu cọc**

1. Mở chi tiết đặt phòng → bấm **Đặt cọc** (hoặc menu **Đặt cọc**).
2. Bấm **Thu đặt cọc**. Điền: **Phạm vi áp dụng cọc** (một phòng hoặc **Chung cả đặt phòng / đoàn**), **Phương thức TT**, **Tiền tệ**, số tiền VNĐ hoặc USD + **Tỷ giá**, **Thời gian thu (để trống = hiện tại)**, ghi chú.
3. Bấm **Lưu phiếu đặt cọc**. Hệ thống tạo phiếu số `C…`; thanh trên sơ đồ chuyển màu *Đã đặt cọc*.
4. In phiếu: bấm **In** ở dòng phiếu → **In khổ A4**.

![Thu cọc](../reports/M2/03-thu-coc-form.png)

**Danh sách đặt cọc** (menu **Đặt cọc**): lọc theo **Số phiếu cọc**, trạng thái, **Ngày thu từ / đến**. Trạng thái phiếu: **Còn hiệu lực**, **Đã đổi trừ**, **Đã hoàn trả**, **Đã hủy**.

**Hoàn cọc**: bấm **Hoàn cọc** → nhập số tiền (hoặc **Hoàn tối đa**) → **Xác nhận hoàn cọc**. Hoàn được một phần, không vượt số **Còn khả dụng**.

**Hủy cọc** (thu nhầm): **Hủy cọc** → nhập **Lý do** → **Xác nhận hủy**. Phiếu không bị xóa, vẫn lưu lại kèm người hủy.

Tiền cọc được **trừ vào tiền phòng lúc thanh toán** (mục 5.4).

---

## 4. Nhận phòng (Check-in)

### 4.1. Check-in từ danh sách

1. Menu **Check-in**. Mặc định là chế độ **Chờ check-in**, **Ngày đến** = hôm nay (bấm **Tất cả ngày** để xem mọi ngày).
2. Lọc theo **Số phòng**, **Tên khách**, **Nhóm / Mã đoàn / Mã đặt** → **Lọc danh sách**.
3. Ở dòng cần nhận phòng, bấm **Check-in**. Hệ thống báo *"Đã check-in phòng … thành công."*, trạng thái thành **Đang ở**.

![Danh sách chờ check-in](../reports/M3/04-checkin-danh-sach.png)

Điều kiện để check-in được:
- Phòng đã **gán số phòng** (chưa gán thì bấm **Gán phòng** ở dòng đó).
- Đặt phòng đã **xác nhận** (dòng có nhãn **Cần xác nhận** → bấm **Mở để xác nhận**).
- Có ít nhất **một khách đại diện có họ tên** (thiếu thì bấm **Bổ sung thông tin khách**).

Nếu phòng đang **Bẩn**, hệ thống hiện **Cảnh báo phòng chưa dọn sạch**. Vẫn được nhận phòng bằng nút **Vẫn tiếp tục check-in**, nhưng nên báo buồng phòng trước.

### 4.2. Check-in cả đoàn / nhiều phòng

- Ở danh sách **Check-in**: tích chọn nhiều dòng → **Check-in đã chọn (n)**.
- Hoặc trong chi tiết đoàn, tab **Nhận / Trả & Giá** → **Check-in cả đoàn**.

Nếu một phòng trong lô bị lỗi, **cả lô được hoàn tác** và hệ thống chỉ ra phòng gặp lỗi; sửa xong làm lại.

![Check-in đoàn nhiều phòng](../reports/M2/09-nhan-phong-doan-chon-nhieu.png)

Cũng có thể check-in từ sơ đồ Tiền sảnh (bấm thanh → **Check-in**), hoặc tích **Check-in ngay** khi tạo đặt phòng cho khách vãng lai.

### 4.3. Khai báo khách & in phiếu đăng ký

- Bổ sung thông tin khách: chi tiết đặt phòng → tab **Khách lưu trú** → chọn phòng → sửa/**Thêm khách** → **Lưu danh sách khách**.
- In phiếu đăng ký cho khách ký: tab **Nhận / Trả & Giá** → **In phiếu đăng ký** → **In khổ A4**.
- Nút **In danh sách** trên màn Check-in để in danh sách khách đến.

> Khai báo lưu trú với công an (xuất file) hiện **đang tắt**. Hệ thống vẫn lưu đủ các trường giấy tờ, quốc tịch, địa chỉ… nếu lễ tân nhập.

### 4.4. Hoàn tác check-in (bấm nhầm)

Màn **Check-in** → chọn chế độ **Đã check-in hôm nay (Hoàn tác)** → **Hoàn tác check-in** → **Xác nhận hoàn tác**. Phòng trở về *Đã xác nhận*.

---

## 5. Trong thời gian lưu trú

### 5.1. Chuyển phòng

1. Trên sơ đồ bấm thanh của khách → **Chuyển phòng** (hoặc chi tiết đặt phòng → tab **Nhận / Trả & Giá** → **Chuyển phòng**).
2. Chọn **Phòng đích** (chỉ hiện phòng trống).
3. Muốn sang hạng khác: tích **Cho phép chuyển khác hạng phòng** (bắt buộc ghi lý do rõ).
4. Nhập **Lý do chuyển phòng** → **Xác nhận chuyển phòng**.

Giá các đêm **giữ nguyên** khi chuyển phòng. Muốn đổi giá, dùng mục 5.2.

![Chuyển phòng](../reports/M2/14-chuyen-phong-form.png)

### 5.2. Đổi giá từ ngày X

1. Bấm thanh của khách → **Cập nhật giá** (hoặc **Đổi giá từ ngày X** trong chi tiết).
2. **Áp dụng từ đêm**: chọn đêm bắt đầu giá mới.
3. Nhập **Giá mới mỗi đêm (VNĐ)** (và USD nếu cần), hoặc chọn loại giá F.O.C.
4. Xem bảng **Xem trước chi tiết từng đêm & tổng tiền**: đêm trước ngày X **Giữ nguyên**, từ ngày X **Cập nhật**.
5. Bấm **Lưu giá từ ngày đã chọn**.

![Đổi giá từ ngày X](../reports/M2/16-doi-gia-tu-ngay-x.png)

### 5.3. Dịch vụ, phụ thu

Hệ thống **chưa có** module dịch vụ (minibar, giặt là, nhà hàng, phụ thu…), theo phạm vi giai đoạn 1. Folio hiện chỉ gồm **tiền phòng** và các **khoản chuyển thanh toán**. Nếu cần ghi chú, dùng ô **Ghi chú đặt phòng**.

### 5.4. Thanh toán (CO Bill / folio)

Mở màn **Thanh toán / CO Bill**: bấm thanh trên sơ đồ → **Thanh toán**, hoặc chi tiết đặt phòng → **Thanh toán / CO Bill**, hoặc nút **Thanh toán** ở màn Check-out.

![Màn thanh toán](../reports/M2/23-thanh-toan-folio.png)

Khung **Tổng hợp công nợ đặt phòng** cho biết: **Tổng tiền phòng**, **Giảm giá**, **Nhận chuyển thanh toán**, **Đã chuyển thanh toán đi**, **Đặt trước (cọc khả dụng)**, **Đã thanh toán**, **Còn lại phải thu**.

**Các bước thu tiền**

1. Tab **Tiền phòng**: tích từng đêm hoặc cả phòng cần thu. Với đoàn có thể chọn **Chọn cả đoàn (toàn bộ chưa thanh toán)**. Đêm đã thu có nhãn **Đã thanh toán**, đêm chưa thu có nhãn **Chưa thanh toán**.
2. Tab **Đặt cọc** (nếu có cọc): nhập số tiền vào cột **Đổi trừ**, hoặc bấm **Dùng tối đa**.
3. Khung **Ghi nhận thanh toán** bên phải hiện **Tiền dòng đã chọn**, **Đổi trừ đặt cọc**, **Tổng tiền phải thu**.
4. Ở **Hình thức thanh toán (VNĐ / USD)**: chọn phương thức (tiền mặt, chuyển khoản, thẻ…), tiền tệ và số tiền. Khách trả nhiều cách thì bấm **Thêm phương thức** để thêm dòng. Tiền USD được quy đổi theo tỷ giá nhập (**Quy đổi VNĐ**). Bấm **Điền đủ** để tự điền đúng số phải thu.
5. Kiểm tra **Tổng khách thanh toán**, dòng **Còn thiếu** hoặc **Trả thừa (Số dư âm hoàn khách)**.
6. Bấm **Xác nhận thanh toán**. Hệ thống báo *"Đã ghi nhận thanh toán P… thành công."*

![Thanh toán VNĐ + USD, trừ cọc](../reports/M3/06-thanh-toan-vnd-usd-khong-vat.png)

Ghi chú:
- **Được thanh toán nhiều lần** (ví dụ thu từng đêm). Phần chưa thu vẫn nằm trong folio.
- Xem lại các lần thu ở tab **Lịch sử thanh toán**. Thu nhầm: bấm **Hủy** ở phiếu đó, nhập lý do. Phiếu được giữ lại để đối chiếu, các đêm liên quan mở lại để thu.

### 5.5. Khách trả thừa → tín dụng

Khi khách trả **dư** (ví dụ trả USD làm tròn), số dư **không bị mất**:

- Số tiền thừa trở thành **tín dụng của đặt phòng**. Lần thanh toán sau, hệ thống tự trừ: thấy dòng **Đã trả thừa từ lần trước** / **Tín dụng đã áp dụng**, và **Tổng tiền phải thu** đã giảm tương ứng.
- Nếu hủy phiếu thanh toán đã dùng tín dụng, tín dụng được trả lại.
- Đến lúc trả phòng mà vẫn còn dư, đầu màn thanh toán có cảnh báo *"Khách đã trả thừa … — cần hoàn lại"* (nhãn **Hoàn khách**). Vẫn cho trả phòng. Lễ tân hoàn tiền tại quầy và bấm **Lập phiếu chi** để ghi nhận khoản hoàn (mục 9.2).

### 5.6. Chuyển thanh toán sang đặt phòng khác

Dùng khi một phòng/đoàn trả tiền thay cho phòng khác.

1. Ở folio của **phòng trả hộ** (bên nhận), hoặc folio phòng nguồn, bấm **Chuyển thanh toán** (hoặc **Chuyển TT** ở dòng phòng).
2. Chọn **Phòng nguồn (chuyển đi)**, **Tìm đặt phòng nhận**, nhập **Số tiền chuyển (VNĐ)** (hoặc **Tối đa**).
3. **Xác nhận chuyển**.

Bên nguồn hiện *Đã chuyển thanh toán đi*, bên nhận hiện *Nhận chuyển thanh toán* và có thể chọn khoản này khi thu tiền. Làm nhầm: **Hủy chuyển**.

![Chuyển thanh toán](../reports/M2/19-chuyen-thanh-toan-form.png)

---

## 6. Trả phòng (Check-out)

1. Menu **Check-out**. Chọn chế độ: **Đang ở (In-house)**, **Đến ngày check-out** (mặc định **Ngày đi** = hôm nay) hoặc **Đã check-out (Khôi phục)**.
2. Lọc theo **Số phòng**, **Tên khách**, **Nhóm / Mã đoàn / Mã đặt** nếu cần. Phía trên có **Tổng còn thu**.
3. Phòng còn nợ: bấm **Thanh toán** để thu hết (mục 5.4).
4. Bấm **Check-out** ở dòng phòng, hoặc tích nhiều phòng → **Check-out đã chọn (n)**. Với đoàn có thể dùng **Check-out cả đoàn** trong chi tiết đoàn.
5. Hệ thống báo *"Đã check-out phòng … thành công."*; phòng tự chuyển sang **Bẩn** ở màn Buồng phòng.

![Danh sách check-out](../reports/M2/21-danh-sach-tra-phong.png)

**Không cho trả phòng khi còn nợ**: nếu còn số dư, hệ thống báo **Chặn check-out do còn công nợ chưa thanh toán** và có nút **Đi tới thanh toán**. Dòng có nhãn **Nợ thanh toán** hoặc **Công ty trả** là các trường hợp công ty thanh toán sau.

![Bị chặn trả phòng khi còn nợ](../reports/M2/22-tra-phong-bi-chan-con-no.png)

**Khách trả thừa**: vẫn cho check-out, hiện khung **Lưu ý hoàn tiền thừa cho khách**. Hoàn tiền cho khách và lập phiếu chi (mục 5.5).

**Khôi phục check-out** (trả phòng nhầm): chế độ **Đã check-out (Khôi phục)** → **Khôi phục** (hoặc **Khôi phục đã chọn (n)**) → **Xác nhận khôi phục**. Phòng trở lại *Đang ở*. Chỉ khôi phục được phòng check-out trong hôm nay.

Giờ trả phòng chuẩn là **12:00**; trả sau giờ này hiển thị **Trả phòng muộn**.

---

## 7. Buồng phòng

Menu **Buồng phòng**. Màn hình hiện thẻ từng phòng, chia theo tầng, **tự cập nhật mỗi 20 giây** (**Tự cập nhật 20s**); bấm **Làm mới** để cập nhật ngay.

![Buồng phòng](../reports/M2/30-buong-phong-phong-ban.png)

### 7.1. Trạng thái buồng

| Trạng thái | Màu thẻ | Ý nghĩa | Đặt phòng / xếp khách được không |
|---|---|---|---|
| **Sạch** | Xanh lá nhạt | Sẵn sàng đón khách | Được |
| **Bẩn** | Cam nhạt | Cần dọn (tự chuyển sau khi khách trả phòng) | Được (có cảnh báo khi check-in) |
| **Đang dọn** | Xanh dương nhạt | Đang dọn | Được |
| **Sửa chữa** | Vàng nhạt | Đang sửa | **Không** |
| **Không kinh doanh** | Xám nhạt | Tạm ngừng bán | **Không** |
| **Khóa phòng** | Đỏ nhạt | Khóa | **Không** |

Mỗi thẻ còn hiện tình trạng lưu trú (**Trống**, **Đang ở**, **Khách đến**, **Khách đi**), tên khách, ghi chú, người cập nhật gần nhất.

### 7.2. Thao tác

- **Lọc**: theo trạng thái buồng, **Tầng**, **Tình trạng lưu trú**; **Xóa bộ lọc** để xem lại tất cả.
- **Làm sạch một phòng**: bấm **Làm sạch** trên thẻ → phòng thành *Sạch*.
- **Đổi trạng thái khác**: **Đổi trạng thái** → chọn **Trạng thái buồng**, ghi **Ghi chú buồng phòng (tùy chọn)** (ví dụ "cần sửa điều hòa") → **Lưu trạng thái**.
- **Làm sạch cả tầng**: bấm **Làm sạch cả tầng (n)** ở đầu tầng → hộp thoại liệt kê các phòng sẽ đổi → **Làm sạch n phòng**. Chỉ phòng *Bẩn* / *Đang dọn* được đổi; phòng khóa/sửa chữa giữ nguyên.
- **Đổi nhiều phòng một lúc**: tích chọn các phòng (hoặc **Chọn cả tầng**) → chọn **Trạng thái áp dụng** → **Cập nhật (n)**.

> Không thể chuyển phòng sang Sửa chữa / Không kinh doanh / Khóa phòng nếu phòng **đang có khách ở hoặc sắp có khách đến**. Hệ thống liệt kê các đặt phòng gây vướng, bấm **Mở W…** để chuyển phòng cho khách trước.

![Đặt trạng thái sửa chữa](../reports/M2/33-dat-trang-thai-sua-chua.png)

---

## 8. Báo cáo

Menu **Báo cáo** → trang có 9 thẻ báo cáo → bấm **Xem chi tiết**.

![Danh sách báo cáo](../reports/M3/10-bao-cao-danh-sach.png)

| # | Báo cáo | Lọc theo | Dùng để |
|---|---|---|---|
| 1 | **Báo cáo thu ngân** | 1 ngày | Đối chiếu két cuối ca/cuối ngày: 3 mục *Chứng từ thanh toán*, *Chứng từ đặt cọc*, *Phiếu chi*, nhóm theo phương thức thanh toán, **Tổng cộng cuối ngày** |
| 2 | **Tình trạng phòng trong ngày** | Khoảng ngày | Số phòng đến, đang ở, đi, số khách |
| 3 | **Đặt phòng trong tháng theo công ty** | Tháng / năm, công ty | Số booking, số phòng, số đêm theo công ty/nguồn |
| 4 | **Bảng kê tiền phòng tại lễ tân** | Khoảng ngày | Giá bán thực tế so với giá công bố |
| 5 | **Doanh thu hằng ngày** | Khoảng ngày | Doanh thu tiền phòng theo ngày và nguồn khách (không tính No-show/hủy) |
| 6 | **Danh sách đặt phòng (Tình trạng phòng)** | Khoảng ngày | Tổng tiền, giảm giá, cọc, đã trả, còn lại từng đặt phòng |
| 7 | **Khách lưu trú** | Tên, số phòng, ngày sinh, ngày đến, ngày đi, công ty | Tra cứu khách đang/đã ở |
| 8 | **Công suất phòng và ADR/RevPAR** | Khoảng ngày, **Theo ngày** / **Theo tháng** | Tỉ lệ lấp đầy, giá phòng bình quân |
| 9 | **Công nợ theo công ty** | Khoảng ngày, công ty | Số còn phải thu của công ty (số liệu đang chờ khách sạn xác nhận cách tính) |

### 8.1. Xem báo cáo

1. Chọn bộ lọc: **Ngày báo cáo**, hoặc **Tháng** + **Năm**, hoặc **Từ ngày** + **Đến ngày** (tối đa 367 ngày), **Công ty / Nguồn khách**.
2. Bấm **Xem báo cáo**. **Đặt lại** để xóa bộ lọc.
3. Đầu báo cáo có tên khách sạn, **Kỳ báo cáo**, **Người lập / Thời điểm**.
4. Ô **Chuyển nhanh sang báo cáo khác** để đổi báo cáo mà giữ nguyên trang.

![Báo cáo thu ngân](../reports/M3/11-bc-cashier.png)

### 8.2. Xuất file và in

| Nút | Kết quả |
|---|---|
| **Xuất Excel** | Tải tệp `.xlsx` về máy (thông báo *"Đã tải xuống tệp Excel …"*) |
| **Xuất PDF** | Tải tệp PDF khổ A4 ngang |
| **In A4** | Mở hộp **Xem trước In A4** → **In khổ A4** (hoặc **Mở tab mới** nếu khung xem trước không hiện) |
| **Làm mới** | Tải lại số liệu mới nhất |

Mẹo: đường dẫn trang báo cáo lưu luôn bộ lọc. Có thể đánh dấu (bookmark) trang báo cáo thu ngân để mở nhanh mỗi ca.

---

## 9. Giá phòng, phiếu chi và các danh mục

### 9.1. Giá phòng (9 hạng phòng)

Menu **Giá phòng**. Bảng **Bảng giá công bố các hạng phòng** gồm mã hạng, tên, giá VNĐ, giá USD, số người chuẩn.

1. Bấm **Sửa giá** ở hạng cần đổi.
2. Nhập giá VNĐ / USD, số người tiêu chuẩn → **Lưu**.
3. Hộp thoại **Xác nhận cập nhật giá hạng phòng** → **Xác nhận lưu giá**.

Giá mới **chỉ áp dụng cho đặt phòng tạo sau đó**. Đặt phòng cũ giữ nguyên giá; muốn đổi thì dùng **Đổi giá từ ngày X**. Bảng ghi lại người sửa và thời điểm.

![Sửa giá hạng phòng](../reports/M1/27-sua-gia-hoi-xac-nhan.png)

### 9.2. Phiếu chi

Menu **Phiếu chi**. Dùng cho mọi khoản chi tại quầy, kể cả hoàn tiền thừa cho khách.

1. Bấm **Tạo phiếu chi**.
2. Điền **Người nhận tiền**, **Ngày hạch toán**, **Địa chỉ**, **Phương thức TT**, **Lý do chi (21 danh mục)**, **Số tiền chi (VNĐ)**, ghi chú.
3. **Lưu phiếu chi** → hệ thống cấp số phiếu.
4. Ở danh sách: **In** (in A4), **Sửa**, **Hủy** (giữ phiếu, ghi người hủy), **Xóa mềm** (ẩn khỏi danh sách hiện hành, vẫn tra được bằng bộ lọc **Đã xóa mềm**).

![Phiếu chi](../reports/M2/35-phieu-chi-form.png)

### 9.3. Danh mục khác

- **Công ty / nguồn khách và người liên hệ**: thêm nhanh ngay trong form đặt phòng (**Thêm công ty**, **Thêm liên hệ**).
- Các danh mục khác (phòng, hạng phòng, phương thức thanh toán, 21 lý do chi, loại khách, thị trường…) **không có màn hình sửa** ở giai đoạn này. Cần thêm/sửa thì báo kỹ thuật.
- Tài khoản nhân viên: xem mục 1.4.

---

## 10. Dùng trên máy tính bảng / cài như ứng dụng

### 10.1. Máy tính bảng

Hệ thống chạy trên trình duyệt của tablet (khuyên dùng màn hình từ 10 inch, xoay ngang). Menu thu vào nút ☰. Sơ đồ Tiền sảnh, Buồng phòng, Check-in/Check-out và báo cáo đều dùng được bằng cảm ứng.

![Tiền sảnh trên tablet](../reports/M1/02-tien-sanh-tablet.png)

### 10.2. Cài như ứng dụng (PWA)

Có thể "cài" hệ thống để mở bằng biểu tượng **TPN Lễ tân** như một ứng dụng, không có thanh địa chỉ.

- **Máy tính (Chrome/Edge)**: đăng nhập hệ thống → bấm biểu tượng **Cài đặt** (màn hình có dấu +) ở cuối thanh địa chỉ, hoặc menu ⋮ → **Cài đặt Tân Phương Nam Hotel…** / **Ứng dụng → Cài đặt trang này dưới dạng ứng dụng**.
- **Android (Chrome)**: menu ⋮ → **Thêm vào màn hình chính** / **Cài đặt ứng dụng**.
- **iPad (Safari)**: nút **Chia sẻ** → **Thêm vào MH chính**.

Lưu ý: ứng dụng **cần mạng** để làm việc. Hệ thống cố ý không lưu dữ liệu khách trên máy, nên mất mạng thì không xem/ghi được dữ liệu.

---

## 11. Câu hỏi thường gặp & xử lý lỗi

**Quên mật khẩu / tài khoản bị khóa?**
Sai 5 lần thì chờ 15 phút rồi thử lại. Quên hẳn mật khẩu: báo kỹ thuật đặt lại, đăng nhập bằng mật khẩu tạm rồi đổi mật khẩu mới.

**Đăng nhập xong lại bị đẩy về trang đăng nhập.**
Kiểm tra đúng địa chỉ `https://…` mà kỹ thuật cung cấp (không dùng `http://` hoặc địa chỉ IP). Nếu vẫn lỗi, báo kỹ thuật.

**"Không thể kết nối đến máy chủ."**
Kiểm tra mạng/wifi rồi bấm **Thử lại** hoặc tải lại trang (F5).

**"Bạn không có quyền thực hiện thao tác này."**
Thường do phiên đăng nhập đã hết hạn: đăng xuất, đăng nhập lại.

**Lưu đặt phòng báo "Phòng đã có đặt chỗ trong thời gian này."**
Phòng vừa được người khác đặt. Chọn phòng khác hoặc kiểm tra lại sơ đồ.

**Không thấy phòng trong danh sách khi đặt?**
Phòng đã có khách trong khoảng ngày đó, hoặc đang *Sửa chữa / Không kinh doanh / Khóa phòng*. Xem màn **Buồng phòng**.

**Nút Check-in bị mờ.**
Đặt phòng chưa xác nhận, chưa gán phòng, hoặc chưa có khách đại diện có họ tên. Xem mục 4.1.

**Không trả phòng được.**
Phòng còn nợ. Bấm **Đi tới thanh toán**, thu hết rồi check-out lại.

**Thu nhầm tiền / nhập sai số tiền.**
Folio → tab **Lịch sử thanh toán** → **Hủy** phiếu đó (nhập lý do), rồi thu lại. Cọc thu nhầm thì **Hủy cọc**. Chứng từ không bị xóa hẳn, để thu ngân đối chiếu.

**Check-in / check-out nhầm.**
Dùng **Hoàn tác check-in** (mục 4.4) hoặc **Khôi phục** check-out (mục 6).

**Muốn hủy đặt phòng nhưng nút Hủy phòng trên sơ đồ bị mờ.**
Hủy trong chi tiết đặt phòng (mục 3.4).

**Bấm In nhưng không thấy gì.**
Trình duyệt chặn cửa sổ bật lên (pop-up). Cho phép pop-up với trang này, hoặc bấm **Mở tab mới**.

**Báo cáo thu ngân không khớp két.**
Kiểm tra đúng **Ngày báo cáo**, bấm **Làm mới**. Xem có phiếu thanh toán/cọc/phiếu chi nào bị hủy không (cột trạng thái). Tiền thừa được giữ làm tín dụng **không** tính thành tiền thu mới.

**Có xuất hóa đơn VAT / khai báo lưu trú được không?**
Hiện **đang tắt** theo yêu cầu khách sạn (mục 1.1). Liên hệ kỹ thuật khi cần bật lại.

**Có thêm dịch vụ (minibar, giặt là…) vào bill được không?**
Chưa có ở giai đoạn này (mục 5.3).

**Gặp lỗi khác:** chụp màn hình (cả thông báo lỗi), ghi lại mã đặt phòng và thời điểm, gửi cho kỹ thuật.
