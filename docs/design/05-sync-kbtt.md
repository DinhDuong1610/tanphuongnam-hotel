# 05 — Đồng bộ dữ liệu từ cổng khai báo lưu trú (Bộ Công an)

> Trạng thái: **v0.2**: khách hàng đã trả lời mục 6, còn 2 điểm mở ở mục 7 · nhánh `feat/legacy-sync` · cập nhật ngày 2026-12-17

## 0. Quyết định của khách hàng (2026-12-17)
| # | Quyết định |
|---|---|
| K1 | Mở web mới thì tự lấy phiên đăng nhập cổng **trên chính máy đó**, không phải copy-dán token hay cookie. Bấm "Đồng bộ" là cập nhật ngay danh sách khách và phòng. |
| K2 | Dữ liệu cổng **tạo trực tiếp lượt lưu trú** (đặt phòng, phòng, khách) và trạng thái phòng tính theo **ngày hiện tại**. Khách đã có ngày đi thì coi là đã trả phòng và **đã thanh toán đủ**. Không gắn cờ để lễ tân xem lại. |
| K3 | Không tải ảnh giấy tờ. |
| K4 | Chỉ lấy về từ cổng, không bao giờ gửi khai báo ngược lên. |
| K5 | Tự đồng bộ **60 phút một lần**, ngoài ra có nút "Đồng bộ ngay". |
| K6 | Cả **lễ tân và admin** được xem dữ liệu khai báo và bấm đồng bộ. |
| K7 | Chỉ có **một** cơ sở lưu trú. |

**Thay thế mục 3 và mục 4 bên dưới:** mục 3a và mục 4a ghi đè lên chỗ nào mâu thuẫn.

## 3a. Lấy phiên đăng nhập trên cùng máy: dùng tiện ích Chrome "TPN Sync"
- Đã kiểm chứng ngày 17/12:
  - API cổng **chặn CORS** từ origin khác (preflight trả 403).
  - Token nằm trong `localStorage` của origin `tbltkbtt.bocongan.gov.vn`.
  - Vì vậy web mới **không thể** tự đọc token hay gọi thẳng API cổng. Trình duyệt chặn việc này với mọi website.
- Giải pháp là một **tiện ích Chrome (Manifest V3) cài trên máy lễ tân**:
  - Quyền `host_permissions`: `https://tbltkbtt.bocongan.gov.vn/*`, `https://api-tbltkbtt.bocongan.gov.vn/*` và domain của web mới.
  - Khi web mới gửi yêu cầu (bấm nút, hoặc theo hẹn giờ 60 phút qua `chrome.alarms`), tiện ích tìm tab cổng đang đăng nhập, đọc token trong tab đó và **tự gọi API cổng** với token ấy.
  - Tiện ích gửi các dòng JSON đã lấy được tới `POST /api/portal-sync/ingest` của web mới, kèm cookie phiên của người dùng web mới.
  - **Token không bao giờ rời trình duyệt.** Server của web mới không lưu token.
  - Nếu chưa mở hoặc chưa đăng nhập cổng, tiện ích báo "Hãy đăng nhập cổng khai báo lưu trú", kèm link mở trang đăng nhập. Người dùng tự nhập mật khẩu và mã xác nhận.
- **Chốt khi triển khai (v0.3):** tiện ích chỉ làm **proxy đọc cổng**, còn **trang web mới điều khiển** việc đồng bộ:
  - Trang tự đồng bộ khi mở, sau đó mỗi 60 phút khi vẫn đang mở, và khi bấm nút.
  - Trang và tiện ích nói chuyện qua `window.postMessage` với content script của tiện ích.
  - Trang tự gửi dữ liệu lên API bằng phiên đăng nhập web của chính nó.
  - Nhờ vậy tiện ích không cần cookie hay đăng nhập web mới.
  - Contract: `packages/contracts/src/portal-sync.ts` (gồm `KbttExtRequest`/`KbttExtResponse`).
- Web mới phát hiện tiện ích qua `externally_connectable` hoặc `postMessage`. Nếu chưa cài thì hiện hướng dẫn cài (cài bằng chế độ "Load unpacked", hoặc gói `.crx` nội bộ).
- Hạn chế:
  - Chỉ đồng bộ được khi máy đang bật, Chrome đang mở và vẫn đăng nhập cổng.
  - Sau mỗi lần cổng bắt đăng nhập lại, có thể phải có người đăng nhập.

## 4a. Ghi dữ liệu (thay cho mục 4)
1. Lưu bản ghi gốc vào `portal_declaration` (upsert theo `kind + portal_id`, không lưu ảnh).
2. **Gom thành lượt lưu trú:**
   - Các bản ghi trùng `soPhong` và `ngayDenCslt` (cùng ngày) gộp vào cùng một `reservation_room`. Người có `regDate` sớm nhất làm khách đại diện.
   - Khách được upsert vào `guest` theo số giấy tờ hoặc hộ chiếu cùng ngày sinh. Không có giấy tờ thì theo họ tên cùng ngày sinh.
3. **Trạng thái tính theo ngày hiện tại:**
   - Có `ngayDiCslt` thì lượt lưu trú là `CHECKED_OUT`, folio **đã tất toán**.
   - Không có `ngayDiCslt` thì lượt lưu trú là `IN_HOUSE`, phòng có khách. Quá `ngayDiDuKien` thì hiện là khách quá hạn, theo cách web mới đang làm.
4. Mã đặt phòng sinh theo dãy riêng (ví dụ `K…`), và `legacyCode` để là `KBTT:<kind>:<id>`. Đồng bộ lại chỉ cập nhật, không tạo trùng.
5. Số phòng trên cổng không có trong danh mục 44 phòng thì bỏ qua bản ghi đó và ghi vào log lần chạy.
6. Lượt lưu trú do lễ tân tạo trên web mới và lượt lấy từ cổng (cùng phòng, giao ngày) **không được tạo trùng**. Xem mục 7.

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

## 7a. Đã chốt (2026-12-17)
- **Thanh toán: chọn cách (a).** Với mỗi lượt đã trả phòng:
  - Tiền phòng = **giá hiện tại của hạng phòng × số đêm** (từ `ngayDenCslt` tới `ngayDiCslt`, ít nhất 1 đêm).
  - Tạo chứng từ thanh toán bằng VND cho đúng số tiền đó, ngày thanh toán là ngày đi. Folio tất toán.
  - Phương thức mặc định là **tiền mặt** `[giả định]`. Chứng từ ghi chú `KBTT` để lọc ra được.
  - Hệ quả: báo cáo doanh thu, thu ngân và công suất của những ngày cũ **sẽ có số liệu từ dữ liệu cổng**.
  - Đồng bộ lại thì không tạo thêm chứng từ. Nếu ngày đi thay đổi, chứng từ được cập nhật.
- **Trùng với dữ liệu nhập tay:** gắn bản ghi từ cổng vào lượt lưu trú đã có (cùng khách, cùng phòng, cùng ngày). Không tạo lượt mới, không tạo thêm chứng từ.

## 7. Điểm còn mở (đã chốt ở mục 7a)
1. **Số tiền "đã thanh toán":** cổng không có giá hay số tiền. Có 3 cách:
   - (a) Tính theo giá hạng phòng × số đêm, rồi tạo chứng từ thanh toán. Cách này **làm đổi báo cáo doanh thu và thu ngân**.
   - (b) Chỉ đánh dấu folio đã tất toán, số tiền 0. Báo cáo doanh thu không đổi.
   - (c) Như (a), nhưng chứng từ có nguồn "KBTT" và mặc định không tính vào báo cáo thu ngân.
   - Đề xuất: **(b)**.
2. **Trùng với dữ liệu nhập tay:** nếu lễ tân đã tạo lượt lưu trú trên web mới cho cùng khách, cùng phòng, cùng ngày, thì **gắn bản ghi cổng vào lượt đó** (không tạo mới). Đề xuất: đồng ý.

## 6. Câu hỏi cho khách hàng (đã trả lời, xem mục 0)
1. Có cần tải **ảnh giấy tờ** về không? Mặc định là không.
2. Chỉ **lấy về** (cổng là nguồn chính), hay sau này web mới còn **gửi khai báo lên** cổng? Gửi lên cổng là phần riêng và phức tạp hơn nhiều.
3. Tần suất đồng bộ mong muốn (5, 15 hay 60 phút) và thời hạn token thực tế. Ví dụ: sau bao lâu thì cổng bắt đăng nhập lại?
4. Ai được dán token và xem dữ liệu khai báo: chỉ admin, hay cả lễ tân?
5. Khách sạn có nhiều chi nhánh hoặc tài khoản con (cổng có menu `sub-user` và `branch`) không, hay chỉ có một cơ sở lưu trú?
