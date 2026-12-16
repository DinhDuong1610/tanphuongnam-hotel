# 05 — Đồng bộ dữ liệu từ cổng khai báo lưu trú (Bộ Công an)

> Trạng thái: **NHÁP**, chờ khách hàng trả lời mục 6 · nhánh `feat/legacy-sync` · khảo sát ngày 2026-12-17

## 1. Mục tiêu
Lấy **toàn bộ** lượt khai báo lưu trú của khách sạn trên cổng `tbltkbtt.bocongan.gov.vn` (người Việt Nam và người nước ngoài, từ trước tới nay) về web mới, sau đó đồng bộ tự động định kỳ.

## 2. Nguồn dữ liệu (đã khảo sát bằng phiên đăng nhập của khách sạn)
API gốc: `https://api-tbltkbtt.bocongan.gov.vn/client-service`

| Mục đích | Người Việt Nam | Người nước ngoài |
|---|---|---|
| Đang lưu trú | `GET /kbtt-vn/get-all-by-cslt?search=&soPhong=&page&size` | `GET /kbtt/get-all-by-cslt?…` |
| **Lịch sử (dùng để đồng bộ)** | `GET /kbtt-vn/ls-khai-bao?typeDate=3&dateFrom=YYYY-MM-DD HH:mm:ss&dateTo=…&keyword=&soPhong=&page&size` | `GET /kbtt/ls-khai-bao?…` |

- Phân trang: `page` tính từ 0. Response có dạng `{ code, message, data: { content[], totalElements } }`.
- Đã thử `size=1000`: trả đủ 1000 dòng trong khoảng 0,6 giây.
- `typeDate`: với 2 và 3, tổng số như nhau; với 1 thì chỉ ra số khách đang ở. Cần xác nhận ý nghĩa của tham số này trước khi chạy thật.
- Số lượng tính tới 17/12/2026: **2.332 lượt người Việt** (cũ nhất ngày 22/05/2026) và **1.816 lượt người nước ngoài** (cũ nhất ngày 01/01/2026). Lọc từ năm 2015 cũng không ra bản ghi nào cũ hơn.

### Trường dữ liệu
- **Người Việt (`kbtt-vn`):** `id, hoTen, quocTich, gioiTinh(M/F), ngayThangNamSinh, loaiGiayTo(1=CCCD), soGiayTo, tenGiayToKhac, soDienThoai, diaChi, noiCuTru, khuVuc, maTT, maPX, lyDoCuTru, lyDoChiTiet, ghiChu, soPhong, ngayDenCslt, ngayDiDuKien, ngayDiCslt, regDate, lastUpdate, nguoiTao, nguoiSua, tenNguoiNhap, csltId, coQuanId, anhCCTruoc/Sau(+Full)`
- **Người nước ngoài (`kbtt`):** `id, hoTen, quocTich(ISO3), soHoChieu, gioiTinh, ngayThangNamSinh, loaiNgayThangNamSinh(D…), soPhong, ngayDenCslt, ngayDiDuKien, ngayDiCslt, thoiHanTamTru, trangThai(XN…), lyDoTuChoi, ngayXacThuc, quaHanXn, regDate, lastUpdate, nguoiTao, nguoiXuLy, tenNguoiNhap, tenNguoiCheckout, treEmCount, noiDungXml, ngayXml, image/imageFull/imageMRZ, csltId, coQuanId`
- Định dạng ngày là ISO 8601, có múi giờ.

## 3. Ràng buộc đăng nhập
- Trang đăng nhập có **mã xác nhận (CAPTCHA)**. Vì vậy server **không tự đăng nhập được**, và hệ thống sẽ không làm cách vượt CAPTCHA.
- Cách làm: một quản trị viên tự đăng nhập cổng, rồi dán phiên đăng nhập (token) vào trang cài đặt **"Kết nối cổng khai báo"** của web mới. Token được mã hoá khi lưu trong DB, và không bao giờ trả lại cho trình duyệt hay ghi vào log.
- Khi token hết hạn (API trả 401), job đồng bộ tạm dừng và báo cho quản trị viên đăng nhập lại.
- Chưa đo được thời hạn của token. Cần đo trước khi chốt tần suất đồng bộ (mục 6).

## 4. Thiết kế đồng bộ
1. **Bảng mới `portal_declaration`** lưu bản ghi gốc từ cổng:
   - Gồm: `kind (VN|FOREIGN)`, `portal_id` (unique theo `kind`), các trường đã chuẩn hoá, `raw jsonb`, `last_update`, `synced_at`, `guest_id?`, `reservation_guest_id?`.
   - Dữ liệu cổng có nhiều lượt khách không gắn với đặt phòng trong web mới, nên **không** ghi thẳng vào `residence_declaration`, vì bảng đó bắt buộc phải có `reservation_guest_id`.
2. **Lấy lần đầu (backfill):** quét lần lượt từng tháng từ 01/2026 tới nay, mỗi trang 500 dòng. Ghi vào DB theo kiểu upsert theo `(kind, portal_id)`, nên chạy lại bao nhiêu lần cũng không bị trùng.
3. **Đồng bộ định kỳ:** mỗi N phút, quét lại 3 ngày gần nhất và cả danh sách đang lưu trú. Bản ghi nào có `lastUpdate` mới hơn thì cập nhật. Đây là cách bắt được ngày trả phòng (`ngayDiCslt`) và trạng thái xác nhận.
4. **Ghép với khách của web mới:**
   - Ghép theo số giấy tờ (`soGiayTo` hoặc `soHoChieu`) cùng ngày sinh, rồi tới số phòng và ngày đến để gắn vào `reservation_guest`.
   - Nếu không ghép được thì tạo `Guest` mới với `legacyCode = 'KBTT-VN:'+id` hoặc `'KBTT-NN:'+id`, và gắn cờ để lễ tân xem lại.
   - Lượt khai báo nào đã có trên cổng thì đánh dấu `residence_declaration.status = DECLARED` ở web mới.
5. **Nhịp gọi API:** tuần tự, tối đa khoảng 1 request mỗi giây, thử lại có backoff, có ghi log chạy (thời điểm, số bản ghi, lỗi).
6. **Bảo vệ dữ liệu cá nhân:**
   - Ảnh CCCD và hộ chiếu (`anhCC*`, `image*`) **mặc định không tải về**.
   - Số giấy tờ được mã hoá ở mức cột hoặc chỉ hiển thị một phần.
   - Không đưa dữ liệu thật vào repo, seed hay log.

## 5. Phạm vi triển khai (đề xuất)
- **BE:** bảng và migration, module `portal-sync` (client, mapper, job), API để admin lưu token, xem trạng thái và bấm chạy tay, cùng test với fixture **giả lập** (không dùng dữ liệu thật).
- **FE:** trang "Kết nối cổng khai báo" (trạng thái token, lần chạy gần nhất, nút "Đồng bộ ngay") và danh sách lượt khai báo đã lấy về (lọc theo người Việt/người nước ngoài, ngày, phòng).
- **Vận hành:** job chạy trong container API, cấu hình bằng env: `KBTT_SYNC_INTERVAL_MIN`, `KBTT_TOKEN_KEY`.

## 6. Câu hỏi cho khách hàng
1. Có cần tải **ảnh giấy tờ** về không? Mặc định là không.
2. Chỉ **lấy về** (cổng là nguồn chính), hay sau này web mới còn **gửi khai báo lên** cổng? Gửi lên cổng là phần riêng và phức tạp hơn nhiều.
3. Tần suất đồng bộ mong muốn (5, 15 hay 60 phút) và thời hạn token thực tế. Ví dụ: sau bao lâu thì cổng bắt đăng nhập lại?
4. Ai được dán token và xem dữ liệu khai báo: chỉ admin, hay cả lễ tân?
5. Khách sạn có nhiều chi nhánh hoặc tài khoản con (cổng có menu `sub-user` và `branch`) không, hay chỉ có một cơ sở lưu trú?
