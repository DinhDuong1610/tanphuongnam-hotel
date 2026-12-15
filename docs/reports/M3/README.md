# Nghiệm thu M3 — Báo cáo

- Ngày nghiệm thu: 2026-12-15
- Nhánh: `develop` @ `29822fa` (đã có BE-09, BE-12, BE-14, FE-09, FE-11, FE-13)
- Phạm vi sau khi khách đổi yêu cầu (DECISIONS #46): **9 báo cáo F16**: xem trên web có bộ lọc, header khách sạn, tổng nhóm và tổng cuối; xuất Excel; xuất PDF; In A4. Khai báo lưu trú và hóa đơn **ẩn bằng feature flag** (mặc định tắt). Biên bản này chỉ kiểm tra hai phần đó đã bị ẩn, không nghiệm thu màn khai báo lưu trú.
- Cách chạy: Postgres Docker cổng 5544, `npm run db:reset -w @tpn/api` (seed sạch), API `:4001` chạy bản build `dist`, Web `:3001` chạy `next build` + `next start` (không MSW). Không đặt feature flag nào (giữ mặc định tắt).
- Kịch bản tự động: `.agents/tools/m3-flows.cjs` (Playwright, trình duyệt thật gọi API thật): **24/24 bước PASS**.

## 1. Đối chiếu tiêu chí

| # | Tiêu chí | Kết quả | Bằng chứng |
|---|---|---|---|
| 1 | Có đủ 9 báo cáo F16, xem trên web | ✅ ĐẠT | Ảnh 10: trang Báo cáo có 9 thẻ. Ảnh 11–19: mở được cả 9 báo cáo, không có lỗi tải |
| 2 | Header khách sạn trên mọi báo cáo | ✅ ĐẠT | Web, Excel và PDF đều có tên khách sạn, địa chỉ, tên báo cáo, kỳ báo cáo, người lập và thời điểm lập (ảnh 11, 25, 26) |
| 3 | Bộ lọc | ✅ ĐẠT | 1 ngày (thu ngân), tháng/năm (đặt phòng theo công ty), khoảng ngày và công ty (các báo cáo còn lại), lọc theo tên/phòng/ngày sinh/ngày đến/ngày đi (khách lưu trú), xem theo ngày/tháng (công suất). Ảnh 20: lọc khách lưu trú theo tên "Bao Cao", còn 1 dòng. Ảnh 21: công suất xem theo tháng. Bộ lọc được lưu trên URL |
| 4 | Báo cáo thu ngân: 3 mục, nhóm theo PT thanh toán, tổng nhóm, tổng cuối | ✅ ĐẠT | Ảnh 11: mục 1 Chứng từ thanh toán (nhóm Chuyển khoản 990.000 / 20 USD, nhóm Tiền mặt 100.000), mục 2 Chứng từ cọc (Tiền mặt 200.000), mục 3 Phiếu chi (50.000), bảng tổng cuối ngày 1.240.000 ₫ |
| 5 | Số liệu khớp với dữ liệu tạo trong lần chạy | ✅ ĐẠT | Xem mục 2. Thu ngân, công suất/ADR/RevPAR, tiền phòng, doanh thu, danh sách đặt phòng, khách lưu trú và tình trạng phòng đều khớp với giao dịch vừa tạo |
| 6 | Xuất Excel | ✅ ĐẠT | Cả 9 báo cáo: HTTP 200, đúng content-type `spreadsheetml`, có tên tệp, kích thước từ 7–13 KB. Đã mở tệp `cashier-2026-12-15.xlsx` bằng exceljs (sheet "Thu ngân", 28 dòng): header khách sạn, cột F16, dòng "Cộng Chuyển khoản 1.090.000 / 990.000 / 20.00", tổng cuối 1.240.000. Nút "Xuất Excel" trên web tải đúng tệp (ảnh 22) |
| 7 | Xuất PDF | ⚠️ ĐẠT CÓ ĐIỀU KIỆN | Cả 9 báo cáo: HTTP 200, `application/pdf`, kích thước 47–77 KB, khổ A4 ngang (842×595 pt). Báo cáo thu ngân có 2 trang, báo cáo công suất 1 trang (ảnh 25, 26). 8/9 báo cáo có đủ cột như Excel. **Điều kiện:** lỗi #1, PDF thu ngân mục 1 thiếu cột Loại tiền / Số tiền USD / Trạng thái, nên khoản 20 USD không hiện trên bản in |
| 8 | In A4 | ⚠️ ĐẠT CÓ ĐIỀU KIỆN | Ảnh 23: nút "In A4" mở hộp xem trước bản PDF A4 ngang, có nút "In khổ A4" và "Mở tab mới". Trình duyệt tự động không hiển thị được PDF trong khung xem trước, nên nội dung in được kiểm qua ảnh dựng từ chính tệp PDF (ảnh 25). Cùng điều kiện với lỗi #1 |
| 9 | Ẩn Khai báo lưu trú và Hóa đơn (flag mặc định tắt) | ✅ ĐẠT | Ảnh 01: menu không còn "Khai báo lưu trú" và "Danh sách thanh toán"; vẫn còn "Đặt cọc", "Phiếu chi". Ảnh 02–03: `/residence` và `/invoices` hiện trang 404. Ảnh 06: màn thanh toán không có chọn VAT, MST, địa chỉ xuất hóa đơn hay "Ẩn đơn giá phòng". Ảnh 07: sau khi thanh toán không có nút "In hóa đơn" (cả ở thông báo và tab Đã thanh toán) |
| 10 | Thanh toán vẫn hoạt động khi ẩn hóa đơn | ✅ ĐẠT | Ảnh 06–07: thanh toán đêm 15/12 bằng 100.000 ₫ tiền mặt + 20 USD × 25.000 + 490.000 ₫ chuyển khoản → chứng từ `P022554`, "Tổng tiền 1.090.000 ₫ · Khách trả 1.090.000 ₫". Thu cọc 200.000 (`C000001`) và phiếu chi 50.000 (`002663`) chạy bình thường |
| 11 | Check-in chỉ cần khách đại diện có họ tên (BE-14) | ✅ ĐẠT | Ảnh 04–05: đặt phòng W032128 (phòng 201) chỉ nhập họ tên "Le Thi Bao Cao", không có giấy tờ, ngày sinh hay địa chỉ. Bấm Check-in thành công, trạng thái `IN_HOUSE` (lỗi #2 của M2 đã được xử lý theo F7) |

**Tổng: 9 ĐẠT, 2 ĐẠT CÓ ĐIỀU KIỆN, 0 KHÔNG ĐẠT.**

## 2. Đối chiếu số liệu (DB seed sạch, ngày 15/12/2026)

Trước khi giao dịch, báo cáo thu ngân bằng 0 và công suất hôm nay là 0/40 phòng. Các giao dịch tạo trong lần chạy:
- Đặt phòng W032128, phòng 201, từ 15/12 đến 17/12 (2 đêm × 1.090.000 ₫).
- Check-in.
- Thu cọc 200.000 ₫ tiền mặt.
- Thanh toán đêm 15/12: 100.000 ₫ tiền mặt + 20 USD (tỷ giá 25.000, tức 500.000 ₫) + 490.000 ₫ chuyển khoản.
- Phiếu chi 50.000 ₫.

| Báo cáo | Kỳ vọng | Thực tế | Kết quả |
|---|---|---|---|
| Thu ngân: tổng thanh toán | 100.000 + 500.000 + 490.000 = 1.090.000 | 1.090.000 (dòng USD: 20.00 USD = 500.000) | ✅ |
| Thu ngân: cọc / phiếu chi | 200.000 / 50.000 | 200.000 / 50.000 | ✅ |
| Thu ngân: tổng cuối = thanh toán + cọc − phiếu chi | 1.240.000 | 1.240.000; tổng các nhóm bằng tổng từng mục | ✅ |
| Công suất hôm nay | 1/40 = 2,50%; ADR 1.090.000; RevPAR 27.250 | Đúng như kỳ vọng (ảnh 18); tăng đúng 1 đêm phòng so với trước khi check-in | ✅ |
| Công suất 09–17/12 | 2 đêm / 360 = 0,56%; ADR 2.180.000/2 = 1.090.000; RevPAR 2.180.000/360 = 6.055 | Đúng như kỳ vọng | ✅ |
| Tình trạng phòng trong ngày (15/12) | Check-in 1, đã đến 1, lưu trú 1 | Check-in 1, Arrival 1, InHouse 1; khớp với số phòng có khách trong báo cáo công suất | ✅ |
| Bảng kê tiền phòng lễ tân | Giá bán = giá công bố 1.090.000, tỉ lệ 1 | Đúng | ✅ |
| Doanh thu hằng ngày | 15/12 và 16/12, mỗi đêm 1.090.000, nguồn WALKIN | Đúng, tổng 2.180.000 | ✅ |
| Danh sách đặt phòng | Tổng 2.180.000, đặt cọc 200.000, đã trả 1.090.000, còn lại 890.000 | Đúng (ảnh 16) | ✅ |
| Khách lưu trú | Le Thi Bao Cao, phòng 201 | Đúng, lọc theo tên vẫn ra (ảnh 20) | ✅ |
| Đặt phòng tháng theo công ty | 1 đặt phòng, 1 phòng, 2 đêm (khách lẻ) | Đúng | ✅ |
| Công nợ theo công ty | 0 (chưa có công nợ) | 0 dòng, có ghi chú "[cần xác nhận]" | ✅ |

Ghi chú: cột "Số khách" bằng 2 là số người lớn của phòng theo đặt phòng, dù hồ sơ chỉ có 1 khách có tên. Đây không phải lỗi.

## 3. Kết quả test

- Kịch bản Playwright trên hệ thống thật: **24/24 PASS**. Console chỉ có lỗi 401 `/auth/me` lúc chưa đăng nhập. Log API không có lỗi (level 50).
- `npx turbo run test --concurrency=1`: **6/6 task xanh**: `@tpn/api` 299/299 (19 file), `@tpn/web` 94/94 (21 file), `@tpn/ui` 11/11.

## 4. Ảnh màn hình (`docs/reports/M3/`, 1440×900, chụp toàn trang; ảnh 24 là tablet 1024×768)

| Ảnh | Nội dung |
|---|---|
| `01-menu-khong-co-luu-tru-hoa-don.png` | Menu chính sau khi ẩn: không còn Khai báo lưu trú và Danh sách thanh toán |
| `02-residence-404.png` / `03-invoices-404.png` | `/residence` và `/invoices` hiện trang 404 |
| `04-checkin-danh-sach.png` / `05-checkin-chi-ho-ten-thanh-cong.png` | Check-in khi khách chỉ có họ tên |
| `06-thanh-toan-vnd-usd-khong-vat.png` | Thanh toán VND + USD, không có VAT/MST |
| `07-thanh-toan-xong-khong-in-hoa-don.png` | Thanh toán xong, không có nút In hóa đơn |
| `10-bao-cao-danh-sach.png` | Trang Báo cáo với 9 báo cáo |
| `11-bc-cashier.png` | 1. Báo cáo thu ngân |
| `12-bc-room-status-daily.png` | 2. Tình trạng phòng trong ngày |
| `13-bc-monthly-bookings-by-company.png` | 3. Đặt phòng tháng theo công ty |
| `14-bc-front-desk-room-revenue.png` | 4. Bảng kê tiền phòng tại lễ tân |
| `15-bc-daily-revenue.png` | 5. Doanh thu hằng ngày |
| `16-bc-stay-list.png` | 6. Danh sách đặt phòng (Tình trạng phòng) |
| `17-bc-guests-in-house.png` | 7. Khách lưu trú |
| `18-bc-occupancy.png` | 8. Công suất phòng, ADR/RevPAR theo ngày |
| `19-bc-company-debt.png` | 9. Công nợ theo công ty |
| `20-bc-khach-luu-tru-loc-ten.png` | Lọc khách lưu trú theo tên |
| `21-bc-cong-suat-theo-thang.png` | Công suất xem theo tháng |
| `22-xuat-excel-thong-bao.png` | Xuất Excel thành công |
| `23-in-a4-xem-truoc.png` | Hộp xem trước In A4 |
| `24-bc-thu-ngan-tablet.png` | Báo cáo thu ngân trên tablet, trang không bị tràn ngang |
| `25-pdf-bc-thu-ngan-trang1.png` / `26-pdf-bc-cong-suat-trang1.png` | Ảnh dựng từ tệp PDF xuất ra (trang 1) |

## 5. Lỗi tồn đọng

Không có lỗi chặn (blocker).

| # | Mức độ | Mô tả | Cách tái hiện | Đề xuất |
|---|---|---|---|---|
| 1 | Nặng | PDF / In A4 báo cáo thu ngân, **mục 1 Chứng từ thanh toán** chỉ có cột đến "Đã trả". Thiếu các cột Trả lại, Ngày trả, Số tiền VND, Loại tiền, Số tiền USD, Trạng thái (Excel và web có đủ). Vì vậy khoản 20 USD không xuất hiện trên bản in, và thu ngân không đối chiếu được ngoại tệ trong két | Thanh toán có dòng USD → Báo cáo → Thu ngân → Xuất PDF hoặc In A4 (ảnh 25, so với ảnh 11) | BE (`reports.export.ts`): mục payments trong PDF dùng đủ cột như Excel, hoặc ít nhất có Loại tiền + Số tiền USD + tổng USD của nhóm |
| 2 | Nhẹ | Excel/PDF (và một số cột trên web) hiện mã kỹ thuật thay vì tiếng Việt: `PAID`, `ACTIVE` (thu ngân), `IN_HOUSE`, `INDIVIDUAL` (đặt phòng tháng, danh sách đặt phòng), `WALKIN` (doanh thu hằng ngày, cả trên web) | Xuất Excel/PDF các báo cáo trên; mở báo cáo Doanh thu hằng ngày (ảnh 15) | Dịch trạng thái, loại đặt phòng, nguồn khách khi xuất (giống nhãn web "Đang ở", "Hiệu lực") |
| 3 | Nhẹ | Kỳ báo cáo trong Excel/PDF ghi kiểu ISO "Kỳ: 2026-12-15 — 2026-12-15", trong khi các ngày khác ghi dd/mm/yyyy. Báo cáo 1 ngày vẫn ghi dạng khoảng | Xuất bất kỳ báo cáo nào (ảnh 25) | Định dạng dd/mm/yyyy; báo cáo thu ngân ghi "Ngày: 15/12/2026" |
| 4 | Nhẹ | Doanh thu hằng ngày "theo nguồn" chỉ có cột Nguồn, chưa có tổng theo từng nguồn (lần chạy này chỉ có một nguồn nên chưa thấy rõ) | Báo cáo Doanh thu hằng ngày (ảnh 15) | Thêm dòng cộng theo nguồn, hoặc khách xác nhận dạng danh sách là đủ |
| 5 | Nhẹ | `/residence` và `/invoices` hiện nội dung 404 nhưng mã HTTP trả về là 200 (soft 404) | `curl -I http://localhost:3001/invoices` (khi đã đăng nhập) | Không ảnh hưởng người dùng; có thể bỏ qua |
| 6 | Nhẹ | Bảng mục 1 của báo cáo thu ngân trên web rộng hơn màn hình 1440px: cột "Trạng thái" bị cắt, phải cuộn ngang trong bảng | Ảnh 11 | Gọn cột hoặc ghim cột |

Chưa kiểm trong đợt này: báo cáo có nhiều công ty/nguồn khách và đoàn (seed sạch chỉ có 1 đặt phòng), hoàn cọc trên báo cáo thu ngân, công nợ thực tế (F13 công nợ còn chờ xác nhận), dữ liệu lớn (hiệu năng thuộc M4).

## 6. Câu hỏi cho khách hàng

1. Báo cáo Doanh thu hằng ngày có cần dòng cộng theo từng nguồn khách (Walk-in, OTA, công ty…) không? (lỗi #4)
2. Báo cáo công nợ theo công ty vẫn đang chờ khách xác nhận việc dùng "Nợ thanh toán" / công ty trả (F13).

## 7. Kết luận

**M3 ĐẠT CÓ ĐIỀU KIỆN.** Đủ 9 báo cáo F16: xem trên web có bộ lọc, header, tổng nhóm và tổng cuối; xuất Excel và PDF chạy với cả 9 báo cáo. Số liệu khớp với giao dịch tạo thật trong lần chạy. Khai báo lưu trú và hóa đơn đã ẩn đúng yêu cầu, thanh toán vẫn hoạt động. Check-in chỉ cần họ tên khách đại diện. Điều kiện trước khi tag `m3`: sửa lỗi #1 (PDF / In A4 thu ngân thiếu cột ngoại tệ). Lỗi #2 và #3 nên làm cùng đợt vì nhỏ.

## Cập nhật 15/12/2026 — sau BE-15
- Lỗi #1 (major): PDF/In A4 báo cáo thu ngân đã đủ cột (Loại tiền, Số tiền USD, Trạng thái…), dòng 20 USD hiện đầy đủ, vừa 1 trang A4 ngang (ảnh kiểm tra `.agents/outbox/done/BE-15/cashier-p1.png`).
- #2 (Excel/PDF): trạng thái/loại hiện nhãn tiếng Việt; #3: kỳ báo cáo dd/MM/yyyy; #4: doanh thu hằng ngày có cộng theo nguồn.
- Còn lại phía web (#2 phần web, #5, #6) đang sửa trong FE-12 (M4).
- Kết luận M3: **ĐẠT**.
