# Nghiệm thu M2 — Lưu trú & thu ngân

- Ngày nghiệm thu: 2026-12-14
- Nhánh: `develop` @ `e222c61` (đã có đủ BE-06/07/08, FE-06/07/08; nhánh cũng đã có trang Báo cáo M3 nhưng không thuộc phạm vi biên bản này)
- Cách chạy: Postgres Docker cổng 5544 → `npm run db:reset -w @tpn/api` (seed sạch) → API `:4001` (build `dist`) + Web `:3001` (`next build` + `next start`, không MSW, cùng site `localhost` để bản in dùng được cookie).
- Kịch bản tự động: `.agents/tools/m2-flows.cjs` (Playwright, trình duyệt thật gọi API thật): **23/23 bước PASS** (21 bước luồng chính + 2 bước hoàn/hủy cọc, hủy hóa đơn chạy thêm với `ONLY=login,deposit-refund-cancel,invoice-cancel PW=NewPass@2026`).

## 1. Đối chiếu tiêu chí mốc M2 (03-plan.md mục 3)

| # | Tiêu chí | Kết quả | Bằng chứng |
|---|---|---|---|
| 1 | Check-in phòng lẻ | ✅ ĐẠT | Ảnh 07, 08a, 08: danh sách chờ check-in theo ngày (đủ cột F7). Hồ sơ khách thiếu trường khai báo lưu trú → bị chặn, liệt kê trường thiếu, có nút "Bổ sung thông tin khách". Bổ sung xong → check-in thành công, trạng thái "Đang ở" |
| 2 | Check-in đoàn (chọn nhiều phòng) | ✅ ĐẠT | Ảnh 09–10: lọc theo mã đoàn, tích 2 phòng → "Đã check-in 2 phòng thành công" |
| 3 | Khôi phục check-in / check-out | ✅ ĐẠT | Ảnh 11–12: hoàn tác check-in phòng 401 (có hỏi xác nhận) → về "Đã xác nhận", rồi nhận lại. Ảnh 29: khôi phục check-out W032128 → về "Đang ở", rồi trả phòng lại |
| 4 | Check-out, chặn khi còn nợ | ✅ ĐẠT | Ảnh 21–22: trả phòng khi còn 1.790.000 ₫ → bị chặn "Phải thanh toán hết số dư trước khi trả phòng", có nút "Đi tới thanh toán". Ảnh 28: thanh toán đủ → trả phòng thành công |
| 5 | Chuyển phòng | ✅ ĐẠT | Ảnh 14–15: chuyển W032128 từ 201 → 501 (có lý do), thông báo "Đã chuyển sang phòng 501" |
| 6 | Đổi giá từ ngày X | ✅ ĐẠT | Ảnh 16–17: chọn từ đêm 15/12, giá mới 900.000 ₫; xem trước từng đêm (14/12 giữ nguyên, 15/12 cập nhật), tổng 2.180.000 → 1.990.000 ₫ |
| 7 | Đặt cọc: thu, in phiếu, hoàn, hủy, danh sách | ✅ ĐẠT | Ảnh 03–06: thu cọc 500.000 ₫ → phiếu `C000001`, bản in A4, danh sách đặt cọc. Ảnh 40–41: hoàn 200.000 ₫ của phiếu C000002 (còn khả dụng 800.000 ₫), hủy phiếu C000003 (có lý do, lưu người hủy) |
| 8 | Thanh toán / CO bill: VND + USD, trừ cọc, nhiều lần | ⚠️ ĐẠT CÓ ĐIỀU KIỆN | Ảnh 23–26: lần 1 chọn đêm 14/12 (1.090.000) − trừ cọc 500.000 = 590.000; khách trả 100.000 ₫ tiền mặt + 20 USD × 25.000 (chuyển khoản) = 600.000 → HĐ `P022554`, trả thừa 10.000. Lần 2: đêm 15/12 + khoản nhận chuyển 300.000 = 1.200.000 → HĐ `P022555`. Lịch sử 2 hóa đơn. Điều kiện: lỗi #1 (khoản trả thừa 10.000 không được trừ ở lần 2, cuối cùng còn "Hoàn khách −10.000" mà vẫn trả phòng được) |
| 9 | Chuyển thanh toán | ✅ ĐẠT | Ảnh 18–20: chuyển 300.000 ₫ từ phòng 301 (đoàn B000002) sang bill W032128; bên đoàn hiện "Đã chuyển thanh toán đi −300.000", bên W hiện "Nhận chuyển thanh toán +300.000", có nút "Hủy chuyển" |
| 10 | In hóa đơn, hủy hóa đơn, danh sách thanh toán | ✅ ĐẠT | Ảnh 27: bản in A4 HĐ P022555 (tùy chọn ẩn giá, nhóm theo giá, tiền tệ, in gộp, gộp đoàn). Ảnh 42–43: hủy HĐ P022556 có lý do → đêm đã xuất HĐ được mở lại để thanh toán. Ảnh 38: danh sách thanh toán |
| 11 | Phiếu chi | ✅ ĐẠT | Ảnh 35–37: tạo phiếu chi 750.000 ₫ (người nhận, địa chỉ, PT thanh toán, lý do trong 21 lý do, ghi chú) → số `002663`, danh sách có In / Sửa / Hủy / Xóa mềm, bản in A4 |
| 12 | Buồng phòng | ✅ ĐẠT | Ảnh 30–34: sau trả phòng, phòng 501 tự chuyển "Bẩn" → "Làm sạch" → "Sạch"; làm sạch cả tầng (hộp thoại liệt kê phòng); đặt phòng 802 "Sửa chữa" kèm ghi chú. Kiểm tra API: phòng 802 không còn trong danh sách phòng trống (BR-07) |
| 13 | Phiếu đăng ký lưu trú (in) | ✅ ĐẠT | Ảnh 13: phiếu A4 có giờ đến dự kiến/thực tế, đủ trường khai báo của khách |
| 14 | Luồng e2e đặt → nhận phòng → thu cọc → thanh toán → trả phòng | ✅ ĐẠT | Ảnh 01 → 03/04 → 08 → 24–26 → 28 → 30–31 → 39 (Tiền sảnh sau M2: "Đang ở 2", "Đã trả phòng 1") |

**Tổng: 13 ĐẠT, 1 ĐẠT CÓ ĐIỀU KIỆN, 0 KHÔNG ĐẠT.**

Đối chiếu SRS: F7 ✅ (chưa kiểm cảnh báo phòng bẩn khi check-in vì mọi phòng đều sạch; chưa kiểm Late checked out), F8 ✅, F9 ✅, F11 ✅, F13 ✅ (trừ lỗi #1; chưa kiểm công nợ "Nợ thanh toán"/công ty trả — đang chờ khách xác nhận), F14 ✅, F15 ✅. BR-05 ✅ (cọc/HĐ chỉ hủy, giữ chứng từ), BR-06 ✅, BR-07 ✅.

## 2. Kết quả test

- Kịch bản Playwright trên hệ thống thật: **23/23 PASS**. Console chỉ có 401 `/auth/me` lúc chưa đăng nhập và 422 ở hai bước cố ý (check-in thiếu thông tin khách, trả phòng khi còn nợ).
- `npx turbo run test --concurrency=1`: **6/6 task xanh** — `@tpn/api` 272/272 (18 file), `@tpn/web` 85/85 (19 file), `@tpn/ui` 11/11.

## 3. Ảnh màn hình (`docs/reports/M2/`, 1440×900; ảnh `b` là tablet 1024×768)

| Ảnh | Nội dung |
|---|---|
| `01-dat-phong-le-chi-tiet.png` | Đặt lẻ W032128 phòng 201, 14→16/12, đã xác nhận |
| `02-dat-doan-chi-tiet.png` | Đặt đoàn B000002 (2 phòng TWJUI), tự gán 301, 401 |
| `03-thu-coc-form.png` / `04-thu-coc-da-luu.png` | Thu cọc 500.000 ₫ → phiếu C000001 |
| `05-in-phieu-coc.png` | Bản in phiếu thu tiền cọc A4 |
| `06-danh-sach-dat-coc.png` | Danh sách đặt cọc |
| `07-danh-sach-nhan-phong.png` / `07b-…-tablet.png` | Danh sách chờ check-in hôm nay (máy tính, tablet) |
| `08a-checkin-thieu-thong-tin-khach.png` | Check-in bị chặn vì hồ sơ khách thiếu trường khai báo lưu trú |
| `08-nhan-phong-le-xong.png` | Check-in phòng lẻ thành công |
| `09-…-chon-nhieu.png` / `10-…-ket-qua.png` | Check-in cả đoàn 2 phòng một lần |
| `11-khoi-phuc-checkin-hoi.png` / `12-…-xong.png` | Hoàn tác check-in có hỏi xác nhận |
| `13-in-phieu-dang-ky.png` | Phiếu đăng ký lưu trú A4 |
| `14-chuyen-phong-form.png` / `15-chuyen-phong-xong.png` | Chuyển phòng 201 → 501 |
| `16-doi-gia-tu-ngay-x.png` / `17-doi-gia-xong.png` | Đổi giá từ ngày 15/12, xem trước từng đêm |
| `18-thanh-toan-doan.png` | CO bill của đoàn (4 đêm, 2 phòng) |
| `19-chuyen-thanh-toan-form.png` / `20-…-xong.png` | Chuyển 300.000 ₫ từ phòng 301 sang bill W032128 |
| `21-danh-sach-tra-phong.png` / `22-tra-phong-bi-chan-con-no.png` | Danh sách check-out; bị chặn trả phòng khi còn nợ |
| `23-thanh-toan-folio.png` | CO bill W032128 trước thanh toán |
| `24-thanh-toan-vnd-usd-tru-coc.png` | Lần 1: 1 đêm, trừ cọc, trả VND + USD (tỷ giá 25.000) |
| `25-thanh-toan-lan-1-xong.png` | Lập HĐ P022554 |
| `25b-thanh-toan-lan-2-chon-dem-con-lai.png` | Lần 2: đêm còn lại + khoản nhận chuyển |
| `26-lich-su-thanh-toan-nhieu-lan.png` | Tab "Đã thanh toán": 2 hóa đơn |
| `27-in-hoa-don.png` | Bản in hóa đơn A4 và các tùy chọn in |
| `28-tra-phong-xong.png` | Trả phòng thành công |
| `29-khoi-phuc-checkout.png` | Khôi phục check-out |
| `30-buong-phong-phong-ban.png` / `31-…-lam-sach.png` / `31b-…-tablet.png` | Phòng 501 "Bẩn" sau trả phòng → làm sạch |
| `32-lam-sach-ca-tang.png` | Làm sạch cả tầng |
| `33-dat-trang-thai-sua-chua.png` / `34-buong-phong-sau-cap-nhat.png` | Đặt phòng 802 "Sửa chữa" |
| `35-phieu-chi-form.png` / `36-…-danh-sach.png` / `37-in-phieu-chi.png` | Phiếu chi: tạo, danh sách, in |
| `38-danh-sach-thanh-toan.png` | Danh sách hóa đơn / thanh toán |
| `39-tien-sanh-sau-m2.png` | Tiền sảnh sau toàn bộ luồng |
| `40-hoan-coc-form.png` / `41-hoan-coc-huy-coc-xong.png` | Hoàn một phần cọc, hủy phiếu cọc |
| `42-huy-hoa-don-hoi.png` / `43-huy-hoa-don-xong.png` | Hủy hóa đơn có lý do |

## 4. Lỗi tồn đọng

Không có lỗi chặn (blocker) hay lỗi nặng (major).

| # | Mức độ | Mô tả | Cách tái hiện | Đề xuất |
|---|---|---|---|---|
| 1 | Nhẹ | Khoản trả thừa ở lần thanh toán trước không được trừ ở lần sau: nút "Điền đủ" lấy theo tổng hóa đơn mới, không theo "Còn lại phải thu" của folio. Cuối cùng folio còn "Hoàn khách −10.000 ₫" và hệ thống vẫn cho trả phòng, không nhắc hoàn tiền / không có chỗ ghi nhận đã hoàn | W032128: lần 1 chọn 1 đêm (due 590.000), trả 100.000 ₫ + 20 USD (=600.000) → lập HĐ; lần 2 chọn đêm còn lại + khoản chuyển, bấm "Điền đủ" → điền 1.200.000 trong khi còn lại 1.190.000 → folio −10.000; check-out vẫn thành công (ảnh 24–26) | FE-07/BE-07: "Điền đủ" dùng số còn lại sau khi trừ số dư; khi trả phòng mà số dư âm thì cảnh báo hoàn tiền (hoặc ghi nhận tiền thối ngay ở hóa đơn) |
| 2 | Nhẹ (cần khách xác nhận) | Check-in bắt buộc đủ trường khai báo lưu trú (giới tính, ngày sinh, quốc tịch, loại + số giấy tờ, địa chỉ, phường/xã, tỉnh; khách nước ngoài thêm visa, nhập cảnh) — chặt hơn SRS F7 ("có ít nhất 1 khách đại diện") | Đặt phòng chỉ nhập họ tên khách → Check-in → 422 "Thiếu thông tin khách bắt buộc" (ảnh 08a) | Giữ nếu khách đồng ý (đảm bảo khai báo công an); nếu không, chuyển thành cảnh báo |
| 3 | Nhẹ | Bản in (phiếu cọc, hóa đơn, phiếu chi, phiếu đăng ký) có dòng "Điện thoại: · MST:" trống — chưa có thông tin khách sạn | Mở bất kỳ bản in nào (ảnh 05, 13, 27, 37) | Cấu hình địa chỉ / điện thoại / MST khách sạn khi khách gửi |
| 4 | Nhẹ | Tiêu đề phụ hộp thoại in hiện chữ kỹ thuật cho lễ tân: "Biểu mẫu A4 xuất từ GET /reservation-rooms/:rid/registration-card", "Bản in khổ A4 từ GET /invoices/:id/print" | Mở "In phiếu đăng ký" hoặc "In" hóa đơn (ảnh 13, 27) | FE: sửa chuỗi i18n `vi.json`/`en.json` |
| 5 | Nhẹ | Bảng check-in/check-out rộng hơn màn hình: ở 1440px cột thao tác của danh sách check-out bị cắt (nút "Khôi phục"), ở tablet 1024px nút "Check-in" nằm ngoài màn hình, phải cuộn ngang | Mở `/check-out` (ảnh 22) hoặc `/check-in` ở 1024×768 (ảnh 07b) | FE-11 (responsive M4): ghim cột thao tác bên phải hoặc gọn cột |

Chưa kiểm trong đợt này: cảnh báo phòng bẩn khi check-in (seed mọi phòng sạch), Late checked out, công nợ theo công ty, hủy chuyển thanh toán, in gộp hóa đơn đoàn.

## 5. Câu hỏi cho khách hàng

1. Lễ tân có bắt buộc nhập đủ thông tin khai báo lưu trú (giấy tờ, ngày sinh, địa chỉ…) **trước khi** check-in không, hay cho check-in rồi bổ sung sau? (lỗi #2)
2. Khi khách trả thừa (ví dụ trả USD làm tròn), lễ tân thối tiền ngay tại quầy hay giữ lại trừ vào lần thanh toán sau? (lỗi #1)
3. Vui lòng gửi địa chỉ, số điện thoại, mã số thuế khách sạn để in lên chứng từ. (lỗi #3)
4. Có cần công nợ ("Nợ thanh toán" / công ty trả) cho phép trả phòng khi còn nợ không? (SRS F7, F13 đang ghi [cần xác nhận])

## 6. Kết luận

**M2 ĐẠT CÓ ĐIỀU KIỆN.** Toàn bộ luồng chính đặt phòng → nhận phòng → thu cọc → thanh toán VND + USD (trừ cọc, nhiều lần) → trả phòng → buồng phòng chạy đúng trên hệ thống thật, kèm đủ 4 loại bản in (hóa đơn, phiếu cọc, phiếu chi, phiếu đăng ký). Không có lỗi chặn hay lỗi nặng. Điều kiện trước khi tag `m2`:
1. Sửa lỗi #1 (số dư trả thừa giữa các lần thanh toán) hoặc có câu trả lời của khách cho câu hỏi 2.
2. Sửa chuỗi kỹ thuật trên hộp thoại in (lỗi #4) — việc nhỏ, làm cùng đợt.

## Cập nhật 15/12/2026 — sau FE-11 + BE-12
- Lỗi #1 (trả thừa): khoản trả thừa thành **tín dụng của đặt phòng**, tự trừ vào hóa đơn kế tiếp (DECISIONS #45). Chạy lại kịch bản trên hệ thống thật: còn lại trước lần 2 = 1.190.000 ₫, sau lần 2 = **0 ₫**, không còn dòng "Hoàn khách". Báo cáo thu ngân không tính tín dụng thành tiền mới.
- Lỗi #3: bản in ẩn dòng điện thoại/MST khi chưa cấu hình (`HOTEL_PHONE`, `HOTEL_TAX_CODE` trong `.env`) — chờ khách cung cấp số.
- Lỗi #4 (chữ kỹ thuật trên hộp thoại in) và #5 (bảng tràn ngang ở /check-in, /check-out): đã sửa.
- Lỗi #2: giữ chặn check-in khi thiếu trường khai báo (DECISIONS #42) — chờ khách xác nhận.
- Kịch bản Playwright `.agents/tools/m2-flows.cjs`: **23/23 PASS**. Kết luận M2: **ĐẠT**.
