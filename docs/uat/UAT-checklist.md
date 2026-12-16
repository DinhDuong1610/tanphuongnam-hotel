# Danh sách kiểm tra nghiệm thu người dùng (UAT)
## Hệ thống Lễ tân & Thu ngân — Tân Phương Nam Hotel

- Phiên bản: `develop` @ `b0a5ead` (mốc M4)
- Tài liệu kèm theo: `docs/user-guide/huong-dan-su-dung.md` (hướng dẫn sử dụng), `docs/reports/M4/README.md` (biên bản nghiệm thu nội bộ M4)
- Cách ghi: mỗi dòng đánh dấu **Đạt** hoặc **Không đạt**. Nếu không đạt hoặc có góp ý, ghi vào cột *Ghi chú*: mã đặt phòng, ảnh chụp màn hình, giờ xảy ra.

---

## 1. Chuẩn bị

| Hạng mục | Nội dung |
|---|---|
| Địa chỉ | `https://<tên-miền-khách-sạn>`, do kỹ thuật gửi sau khi triển khai (RUNBOOK mục 3). Web và API dùng chung một tên miền HTTPS |
| Tài khoản (DECISIONS #52) | `admin` và 9 tài khoản lễ tân: `huyen`, `duong`, `thuy`, `quy`, `nhattan`, `dung`, `loan`, `minh`, `hoa`. Mật khẩu tạm do kỹ thuật báo riêng. **Lần đầu đăng nhập bắt buộc đổi mật khẩu.** Mỗi người dùng tài khoản của mình, vì hệ thống ghi lại người thao tác |
| Thiết bị | (1) Máy tính quầy lễ tân, Chrome hoặc Edge, màn hình ≥ 1366 px. (2) Máy tính bảng ngang 1024×768 trở lên (buồng phòng, check-in). (3) Một điện thoại để xem nhanh (không bắt buộc) |
| Máy in | Máy in A4 ở quầy (in phiếu cọc, phiếu đăng ký, phiếu chi, báo cáo) |
| Dữ liệu | Dùng dữ liệu thử: tên khách có chữ "UAT" (ví dụ "Nguyen Van UAT 1"). Sau UAT, kỹ thuật xóa dữ liệu thử trước khi chạy thật (nếu khách sạn muốn) |
| Tỷ giá | Ghi lại tỷ giá USD đang dùng để đối chiếu số quy đổi |
| Thời gian | Khoảng 1–2 ca làm việc. Nên có 2 người: một người thao tác, một người ghi kết quả |

**Ngoài phạm vi UAT lần này** (đang ẩn theo yêu cầu khách sạn, DECISIONS #46): **Khai báo lưu trú** (F12) và **Hóa đơn** (chọn VAT/MST, nút In hóa đơn, màn Danh sách thanh toán). Hai mục này không có trên menu, gõ địa chỉ `/invoices` hoặc `/residence` sẽ ra trang 404. Khi khách sạn muốn dùng lại, kỹ thuật bật lên và sẽ làm UAT riêng. Các chức năng đã bỏ khỏi phạm vi từ trước (nhật ký thao tác, kiểm toán đêm, trợ lý AI, chuyển dữ liệu cũ) cũng không kiểm tra.

---

## 2. Kịch bản kiểm tra

### A. Đăng nhập & tài khoản (F1)

| # | Bước thực hiện | Kết quả mong đợi | Đạt / Không đạt | Ghi chú |
|---|---|---|---|---|
| A1 | Đăng nhập lần đầu bằng mật khẩu tạm | Tự chuyển sang màn **Đổi mật khẩu**. Bấm menu hoặc gõ địa chỉ khác vẫn bị đưa về màn này | | |
| A2 | Đổi mật khẩu mới (≥ 8 ký tự), đăng xuất, đăng nhập lại bằng mật khẩu mới | Báo "Đổi mật khẩu thành công", vào được sơ đồ Tiền sảnh | | |
| A3 | Dùng một tài khoản thử, nhập sai mật khẩu 5 lần liên tiếp | Lần thứ 5 báo tài khoản bị khóa 15 phút. Nhập đúng mật khẩu vẫn bị từ chối cho đến hết 15 phút | | |
| A4 | Chuyển ngôn ngữ VI ↔ EN | Toàn bộ menu và nhãn đổi ngôn ngữ | | |
| A5 | Đăng xuất | Về màn đăng nhập. Bấm "Back" trên trình duyệt không vào lại được | | |

### B. Tiền sảnh — sơ đồ đặt phòng (F2)

| # | Bước thực hiện | Kết quả mong đợi | Đạt / Không đạt | Ghi chú |
|---|---|---|---|---|
| B1 | Mở **Tiền sảnh** | Sơ đồ 44 phòng hiện trong khoảng 1 giây. Có thanh chú thích kèm bộ đếm trạng thái | | |
| B2 | Đổi kiểu xem 2 tuần / 3 tuần / tháng; chọn ngày bắt đầu; sắp xếp theo hạng / số phòng | Sơ đồ cập nhật đúng | | |
| B3 | Rê chuột vào ô đặt phòng | Hiện thông tin nhanh (khách, ngày, trạng thái) | | |
| B4 | Kéo chọn ô trống qua 2 ngày của một phòng → tạo đặt phòng | Mở form đặt lẻ, đã điền sẵn phòng và ngày | | |
| B5 | Chọn ô đặt phòng → dùng thanh thao tác (Check-in, Chuyển phòng, Thanh toán…) | Thao tác đúng với đặt phòng đã chọn | | |
| B6 | Đặt phòng quá ngày đến mà khách không tới → đánh dấu **No-show**, rồi hoàn tác | Trạng thái đổi sang No show, hoàn tác thì trở lại như cũ | | |

### C. Đặt phòng lẻ, đoàn, tìm kiếm, phòng trống, giá (F3, F4, F5, F6, F9, F10)

| # | Bước thực hiện | Kết quả mong đợi | Đạt / Không đạt | Ghi chú |
|---|---|---|---|---|
| C1 | **Tạo đặt phòng lẻ** 2 đêm, chưa chọn phòng, nhập 1 khách đại diện (họ tên) | Sinh mã `W` + 6 số. Số đêm và tổng tiền tự tính theo giá hạng phòng | | |
| C2 | Trong form, tìm lại hồ sơ khách cũ theo tên | Danh sách gợi ý hiện ra, chọn thì điền sẵn thông tin | | |
| C3 | Thêm nhanh công ty mới và người liên hệ ngay trong form | Lưu được và chọn được ngay | | |
| C4 | Mở đặt phòng vừa tạo → tab **Gán phòng** → tự gán | Gán được phòng trống đúng hạng. Phòng đang Sửa chữa/Khóa/Không kinh doanh không được đề xuất | | |
| C5 | **Tạo đặt phòng đoàn** gồm 2–3 phòng (có thể khác hạng) → tự gán phòng | Sinh mã `B` + 6 số. Mọi phòng được gán, tên đoàn hiện trên sơ đồ | | |
| C6 | Đoàn có một phòng ngày đi khác các phòng còn lại | Lưu đúng ngày riêng của phòng đó | | |
| C7 | **Tìm kiếm đặt phòng**: lọc theo mã, tên khách, mã đoàn, ngày đến, trạng thái; xuất Excel | Kết quả đúng; tải được file Excel | | |
| C8 | **Tìm phòng trống** theo ngày và hạng → bấm đặt ngay | Danh sách trống đúng với sơ đồ; mở form đặt với phòng đã chọn | | |
| C9 | Đặt 2 phòng trùng ngày cho cùng một phòng | Hệ thống không cho (báo phòng đã có đặt phòng) | | |
| C10 | **Giá phòng** (F10): sửa giá 1 hạng phòng, lưu (có hỏi xác nhận) → tạo đặt phòng mới hạng đó | Đặt phòng mới lấy giá mới. Đặt phòng cũ giữ nguyên giá | | |
| C11 | **Đổi giá từ ngày X** (F9) cho đặt phòng nhiều đêm | Chỉ các đêm từ ngày X đổi giá; tổng tiền cập nhật | | |
| C12 | Hủy 1 phòng trong đoàn; hủy cả đoàn | Trạng thái Đã hủy; phòng trống lại trên sơ đồ | | |

### D. Đặt cọc (F11)

| # | Bước thực hiện | Kết quả mong đợi | Đạt / Không đạt | Ghi chú |
|---|---|---|---|---|
| D1 | Thu cọc 500.000 ₫ tiền mặt cho đặt phòng C1 → in phiếu cọc | Sinh số phiếu, in được A4 | | |
| D2 | Thu cọc bằng USD | Quy đổi VNĐ đúng tỷ giá | | |
| D3 | Trả lại một phần cọc; hủy một phiếu cọc (nhập lý do) | Lưu người và ngày; danh sách **Đặt cọc** lọc được theo trạng thái | | |

### E. Check-in, chuyển phòng, hoàn tác (F7, F8)

| # | Bước thực hiện | Kết quả mong đợi | Đạt / Không đạt | Ghi chú |
|---|---|---|---|---|
| E1 | **Check-in** đặt phòng C1 (chỉ cần phòng đã gán + khách đại diện có họ tên) | Trạng thái "Đang ở"; sơ đồ đổi màu | | |
| E2 | Check-in đặt phòng **chưa gán phòng** hoặc **chưa có khách đại diện** | Hệ thống chặn và nói rõ thiếu gì | | |
| E3 | Check-in vào phòng đang **Bẩn** | Có cảnh báo, xác nhận thì vẫn cho check-in | | |
| E4 | Check-in nhiều phòng của đoàn C5 cùng lúc (chọn nhiều dòng) | Tất cả chuyển "Đang ở" | | |
| E5 | **Hoàn tác check-in trong ngày** (bấm nhầm) | Hỏi xác nhận; đặt phòng trở về trạng thái trước check-in | | |
| E6 | In **phiếu đăng ký** khách | In được A4 với thông tin khách và phòng | | |
| E7 | **Chuyển phòng** khách đang ở sang phòng khác hạng, chọn giữ giá cũ hoặc lấy giá mới | Khách sang phòng mới, phòng cũ thành Bẩn. Các đêm trước vẫn ghi phòng cũ trong báo cáo | | |

### F. Thanh toán / CO Bill (F13 — phần thu tiền, không gồm hóa đơn VAT)

| # | Bước thực hiện | Kết quả mong đợi | Đạt / Không đạt | Ghi chú |
|---|---|---|---|---|
| F1 | Mở **Thanh toán** của đặt phòng C1, chọn đêm 1, trả bằng **VNĐ + USD** (ví dụ 1.000.000 ₫ + 20 USD) | USD quy đổi đúng tỷ giá; sinh chứng từ `P` + 6 số | | |
| F2 | Thanh toán đêm 2, **đổi trừ cọc** | Cọc được trừ; "Còn lại" đúng công thức: tổng − giảm giá − cọc − đã trả | | |
| F3 | **Khách trả thừa** ở lần trước (#45): đêm 1 trả nhiều hơn số phải thu, sau đó thanh toán đêm 2 | Dòng "Đã trả thừa từ lần trước" tự trừ vào lần thanh toán sau | | |
| F4 | Thanh toán nhiều lần cho cùng một đặt phòng | Tab "Đã thanh toán" có đủ lịch sử | | |
| F5 | **Chuyển thanh toán** một khoản từ phòng A sang bill phòng/đoàn B, rồi hủy chuyển | Số dư hai bên cập nhật đúng; hủy thì trở lại như cũ | | |
| F6 | Thanh toán cả đoàn (chọn cả đoàn) | Gộp được mọi phòng chưa thanh toán | | |
| F7 | Hủy một chứng từ thanh toán (nhập lý do) | Chứng từ đánh dấu hủy (không bị xóa); số dư cộng lại; tín dụng trả thừa (nếu có) được trả lại | | |
| F8 | Kiểm tra màn thanh toán **không** có chọn VAT/MST, **không** có nút "In hóa đơn" | Đúng như yêu cầu ẩn hóa đơn (#46) | | |

### G. Check-out (F7)

| # | Bước thực hiện | Kết quả mong đợi | Đạt / Không đạt | Ghi chú |
|---|---|---|---|---|
| G1 | Check-out khách **còn nợ** | Bị chặn, có nút sang thanh toán | | |
| G2 | Thanh toán đủ rồi check-out | Trạng thái "Đã trả phòng"; phòng chuyển **Bẩn** | | |
| G3 | **Khách trả thừa** (#43): 1 đêm 1.090.000, khách trả 1.500.000 → check-out | Folio và danh sách Check-out cảnh báo "Khách đã trả thừa 410.000 ₫ — cần hoàn lại". Vẫn cho trả phòng. Lập phiếu chi hoàn tiền được | | |
| G4 | Check-out nhiều phòng cùng lúc | Đúng các phòng đã chọn | | |
| G5 | **Hoàn tác check-out trong ngày** | Hỏi xác nhận; khách trở lại "Đang ở" | | |
| G6 | Check-out sau 12:00 | Trạng thái "Trả phòng muộn" (Late checked out) | | |
| G7 | In danh sách check-out | In được A4 | | |

### H. Phiếu chi (F14)

| # | Bước thực hiện | Kết quả mong đợi | Đạt / Không đạt | Ghi chú |
|---|---|---|---|---|
| H1 | Tạo phiếu chi (người nhận, lý do trong 21 lý do, số tiền) → in | Sinh số phiếu; in A4 | | |
| H2 | Sửa, xóa mềm phiếu chi; lọc danh sách theo ngày, lý do | Phiếu bị xóa vẫn còn trong danh sách với trạng thái đã hủy | | |

### I. Buồng phòng (F15)

| # | Bước thực hiện | Kết quả mong đợi | Đạt / Không đạt | Ghi chú |
|---|---|---|---|---|
| I1 | Mở **Buồng phòng** trên **máy tính bảng** | Hiện rõ, bấm được bằng tay, không phải kéo ngang | | |
| I2 | "Làm sạch" phòng vừa check-out ở G2 | Phòng thành Sạch; sơ đồ Tiền sảnh cập nhật | | |
| I3 | Làm sạch cả tầng | Mọi phòng Bẩn hoặc Đang dọn của tầng đó thành Sạch | | |
| I4 | Đặt trạng thái hàng loạt: Sửa chữa / Khóa / Không kinh doanh | Các phòng này không còn đặt được (thử đặt thì bị từ chối) | | |

### J. Báo cáo (F16) — mỗi báo cáo: xem trên web, lọc, xuất Excel, xuất PDF, In A4

Kiểm tra trên dữ liệu vừa tạo ở các mục C–I. Đối chiếu với sổ tay hoặc máy tính.

| # | Báo cáo | Kiểm tra | Đạt / Không đạt | Ghi chú |
|---|---|---|---|---|
| J1 | Thu ngân (1 ngày) | 3 mục: thanh toán, cọc, phiếu chi. Nhóm theo PT thanh toán, có tổng nhóm và tổng cuối. Có dòng USD. Tổng cuối = thanh toán + cọc − phiếu chi | | |
| J2 | Tình trạng phòng trong ngày | Arrival / InHouse / Out khớp với các check-in, check-out đã làm | | |
| J3 | Đặt phòng trong tháng theo công ty | Đúng số đặt phòng, số phòng, số đêm theo công ty | | |
| J4 | Bảng kê tiền phòng tại lễ tân | Giá bán, giá công bố, tỉ lệ đúng (đặc biệt phòng đã đổi giá ở C11) | | |
| J5 | Doanh thu hằng ngày (theo nguồn) | Đúng theo từng đêm và nguồn khách | | |
| J6 | Tình trạng phòng (danh sách đặt phòng) | Tổng tiền, cọc, đã trả, còn lại khớp với màn thanh toán | | |
| J7 | Khách lưu trú | Lọc theo tên, phòng, ngày sinh, ngày đến, ngày đi | | |
| J8 | Công suất phòng, ADR, RevPAR | Xem theo ngày và theo tháng. Phòng ảo 9000/9001 không tính vào công suất | | |
| J9 | Công nợ theo công ty | Hiện đúng (nếu khách sạn dùng "Nợ thanh toán" hoặc công ty trả) | | |
| J10 | Với **từng** báo cáo J1–J9: bấm **Xuất Excel**, **Xuất PDF**, **In A4** | File mở được, có header khách sạn (tên, địa chỉ, kỳ báo cáo, người lập). Bản in vừa khổ A4 | | |

### K. Thiết bị, cài đặt và vận hành

| # | Bước thực hiện | Kết quả mong đợi | Đạt / Không đạt | Ghi chú |
|---|---|---|---|---|
| K1 | Trên máy tính bảng: Tiền sảnh, Check-in, nhập khách trong form đặt phòng | Dùng được bằng tay, không vỡ giao diện | | |
| K2 | Trên điện thoại: mở menu ☰, xem Tiền sảnh, Check-out, Báo cáo | Hiển thị được, không tràn ngang | | |
| K3 | Cài ứng dụng: Chrome → biểu tượng "Cài đặt" trên thanh địa chỉ (hoặc "Thêm vào màn hình chính" trên tablet) | Có biểu tượng "TPN Lễ tân", mở ra cửa sổ riêng vào thẳng Tiền sảnh | | |
| K4 | Để máy không thao tác lâu (phiên hết hạn sau 12 giờ) | Phải đăng nhập lại; không mất dữ liệu đã lưu | | |
| K5 | Hai lễ tân cùng thao tác trên 2 máy (một người đặt phòng, người kia xem sơ đồ, bấm làm mới) | Máy kia thấy đặt phòng mới | | |
| K6 | Kỹ thuật làm mẫu sao lưu và khôi phục dữ liệu (RUNBOOK mục 6) | Có file backup hằng ngày; khôi phục thử thành công trên DB tạm | | |
| K7 | Gõ `/invoices`, `/residence` | Trang 404 (đang ẩn theo #46) | | |

---

## 3. Lỗi và góp ý trong UAT

| STT | Mục (vd. F3) | Mô tả | Mức độ (Cao / Trung bình / Thấp) | Người báo | Ngày |
|---|---|---|---|---|---|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |

Mức độ: **Cao** là không làm được nghiệp vụ hoặc sai tiền; **Trung bình** là làm được nhưng phải đi đường vòng; **Thấp** là giao diện hoặc chữ chưa tốt.

---

## 4. Xác nhận nghiệm thu

Kết luận (đánh dấu một ô):

- [ ] **Đồng ý nghiệm thu**: hệ thống đáp ứng yêu cầu, đưa vào sử dụng.
- [ ] **Đồng ý có điều kiện**: đưa vào sử dụng, nhà thầu sửa các lỗi ở mục 3 trước ngày ____/____/______.
- [ ] **Chưa đồng ý**: cần sửa các lỗi mức Cao rồi UAT lại.

| | Đại diện khách sạn Tân Phương Nam | Đại diện đơn vị phát triển |
|---|---|---|
| Họ tên | | |
| Chức vụ | | |
| Ngày | | |
| Chữ ký | | |
