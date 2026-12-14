# Nghiệm thu M0 — Nền móng (giờ 0 → ~3.3)

- Ngày nghiệm thu: 2026-12-13
- Nhánh: `develop` @ `36f0c64` (merge BE-03)
- Cách chạy: Postgres Docker cổng 5544 → `npm run db:reset -w @tpn/api` (seed) → API `:4000` + Web `:3000` chạy thật (không bật MSW).

## 1. Đối chiếu tiêu chí mốc M0 (03-plan.md mục 3)

| Tiêu chí | Kết quả | Bằng chứng |
|---|---|---|
| Monorepo (npm workspaces + Turborepo) | ✅ Đạt | `apps/web`, `apps/api`, `packages/contracts`, `packages/ui` |
| CI xanh | ⚠️ Một phần | Workflow `.github/workflows/ci.yml` có trên main (state active) nhưng GitHub chưa tạo run nào (0 run — cần kiểm tra phút Actions/billing của repo private); turbo chạy cục bộ 6/6 task xanh |
| Postgres Docker | ✅ Đạt | `tpn-dev-postgres-1` healthy, cổng host 5544 |
| Schema + seed đầy đủ (31 bảng, 9 hạng phòng, 44 phòng, giá, user) | ✅ Đạt | BE-01: migration + exclusion constraint + seed, 18 test |
| Đăng nhập chạy thật | ✅ Đạt | ảnh 01–04, 07–08 (login thật, sai mật khẩu báo lỗi, ép đổi mật khẩu lần đầu, đăng xuất, deep-link redirect) |
| Khung giao diện theo Figma | ⚠️ Đạt một phần | FE-01/FE-02 dùng design tokens tạm vì khách chưa gửi link Figma; sẽ khớp Figma khi có |

## 2. Kết quả test

- Backend: lint ✅, typecheck ✅, 98 test unit/integration ✅, 45 test e2e (auth + catalog/pricing) ✅.
- Frontend: lint ✅, typecheck ✅, 14 test + 11 test ui ✅, build Next.js ✅, 4 test e2e Playwright ✅.

## 3. Ảnh màn hình (`docs/reports/M0/`)

| Ảnh | Nội dung |
|---|---|
| `01-login.png` | Trang đăng nhập thật (API thật, không mock) |
| `02-login-wrong-password.png` | Sai mật khẩu → thông báo lỗi tiếng Việt |
| `03-forced-change-password.png` | Đăng nhập lần đầu → bắt buộc đổi mật khẩu |
| `04-change-password-result.png` | Đổi mật khẩu thành công |
| `05-shell-frontdesk.png` | Shell sau đăng nhập, tài khoản thật, menu như hệ thống cũ |
| `06-rates-tablet.png` | Màn hình Giá phòng (placeholder), tablet 1024px |
| `07-logout.png` | Đăng xuất |
| `08-redirect-login.png` | Deep-link khi chưa đăng nhập → chuyển về /login |

## 4. Lỗi tồn đọng

- Không có lỗi chặn. Các console 401 trong quá trình chụp là chủ ý (thử sai mật khẩu / gọi `/auth/me` khi chưa có phiên).
- Figma chưa có link → màu/chữ theo tokens tạm; task khớp Figma sẽ làm khi khách gửi.

## 5. Câu hỏi cho khách hàng

- Vui lòng gửi link Figma của giao diện để khớp design system (hiện dùng tokens tạm, màu trạng thái giữ đúng nghĩa hệ thống cũ).
- Xác nhận giờ check-out chuẩn 12:00 và chính sách cho phép check-in khi buồng bẩn (SRS F7).

## 6. Kết luận

**M0 ĐẠT** — merge `develop` → `main`, tag `m0`, push. Hệ móng (schema, auth, shell, contracts) sẵn sàng cho M1 (BE-04/BE-05 + FE-03/FE-04/FE-05 đang chạy).
