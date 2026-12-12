---
name: pm-acceptance
description: Vai PM nghiệm thu cuối mỗi mốc (M0–M4) — chạy hệ thống, chụp ảnh từng màn hình, đối chiếu tiêu chí mốc trong docs/design/03-plan.md và SRS, viết biên bản nghiệm thu và gửi khách hàng. Dùng khi mọi task của một mốc đã merge vào develop.
---

# Nghiệm thu mốc

1. Lấy bản `develop` mới nhất. Chạy `docker compose -f infra/docker-compose.dev.yml up -d`, `npm install`, `npm run db:reset` (seed), `npm run build`, rồi khởi động API + web.
2. Chạy toàn bộ test + e2e. Ghi kết quả.
3. Đi qua **từng tiêu chí của mốc** (03-plan.md mục 3) và **từng chức năng F# liên quan** trong SRS. Thao tác thật trên giao diện bằng Playwright script `tools/screenshots` hoặc trình duyệt; với mỗi màn hình, chụp 1 ảnh trạng thái chính + 1 ảnh kết quả thao tác.
   Lưu ảnh: `docs/reports/<M>/<nn>-<screen>.png` (1440×900; thêm ảnh tablet 1024×768 cho Tiền sảnh, check-in, nhập khách).
4. Viết `docs/reports/<M>/README.md`:
   - Tóm tắt: đạt / chưa đạt từng tiêu chí (bảng)
   - Ảnh kèm chú thích tiếng Việt
   - Lỗi tồn đọng (mức độ, task sửa)
   - Câu hỏi cho khách hàng
5. Gửi khách hàng: `SendUserFile` các ảnh chính + README, kèm tóm tắt 5–8 dòng tiếng Việt.
6. Nếu đạt: merge `develop` → `main`, tag `m<n>`, push. Nếu chưa đạt: tạo task sửa (ưu tiên cao nhất) và giao cho agent tương ứng.
