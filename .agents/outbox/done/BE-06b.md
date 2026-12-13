# Report BE-06b — Shared stay contracts and batched stay lists

- **Agent:** Codex
- **Branch / last commit:** `feat/BE-06b-stays-list` / base `4b794c0d7a3826b15e2a51c7716889090596936e`; thay đổi chưa commit (xem vướng bên dưới).
- **Status:** DONE (implementation + verification); Lead cần commit thay do quyền filesystem.

## What I did
- Tạo `stay.ts`: StaySelection, MoveRoomRequest, StayRoomUpdate (priceFromDate), StayBulkResponse, StayListQuery, StayRow, StayListResponse và các kiểu tương ứng. API dùng contracts, xóa `stay.schemas.ts`, giữ nguyên payload/validation của các thao tác lưu trú.
- Thêm `GET /api/v1/stays` với arrivals/departures/in-house, ngày khách sạn UTC+07, q/roomId/reservationId, thông tin booking/phòng/khách/công ty/HK và số dư.
- Tải dữ liệu tài chính theo lô bằng `loadBalances()`, tái sử dụng chính `balance()` trong transaction RepeatableRead. Luôn tải cả booking trước khi phân bổ cọc đoàn, kể cả khi lọc ra một phòng.
- Swagger dùng shared schemas cho query, response danh sách và response bulk.
- Thêm unit + HTTP/PostgreSQL tests: validation, auth, hotel midnight, lifecycle modes, search/filter, nullable room/HK, financial parity gồm discount/refund/invoice, cọc đoàn với phòng bị ẩn, Swagger và số SQL thực tế.
- Bổ sung `databaseAdapter()` hỗ trợ tham số schema của Prisma URL, dùng thống nhất trong PrismaService và các client test có query logging; mặc định vẫn public. Việc này cho phép chạy test riêng trong schema `be06b`, tránh reset dữ liệu của phiên khác.

## Files changed
- `packages/contracts/src/stay.ts` (new), `packages/contracts/src/index.ts` (một dòng export).
- `apps/api/src/reservations/reservation.controller.ts`, `reservation.service.ts`, `stay.schemas.ts` (deleted).
- `apps/api/src/finance/finance.helpers.ts`.
- `apps/api/src/database.ts`, `apps/api/src/prisma.module.ts`.
- `apps/api/tests/reservation.helpers.test.ts`, `reservations.test.ts`, `stays.test.ts`.
- Không sửa web, các contract khác hoặc lockfile.

## Verification (paste the real command output summary)
| Command | Result |
|---|---|
| `npm run lint -w @tpn/api` | PASS, exit 0 |
| `npm run typecheck -w @tpn/api` | PASS, Prisma generated + tsc --noEmit, exit 0 |
| `npm run build -w @tpn/contracts` | PASS, tsc -p tsconfig.json, exit 0 |
| `npm test -w @tpn/api -- --testTimeout=120000` | **15 files passed; 234 passed / 0 failed**, 243.90 s |
| `npm run e2e -w @tpn/api -- --testTimeout=120000` | **7 files passed; 143 passed / 0 failed**, 143.54 s |
| SQL query-count integration test | **1 booking = 32 SQL queries; 200 bookings = 32 SQL queries**, bao gồm auth và transaction; assert bằng sự kiện Prisma, không mock |
| `git diff --check` | PASS |

Cả full suite và e2e chạy với `TZ=Pacific/Honolulu`, schema riêng `be06b` của database `tpn_test`. Tái chạy từ worktree bằng PowerShell:

```powershell
$env:TEST_DATABASE_URL = node -e "require('dotenv').config({path:'apps/api/.env',quiet:true}); const u=new URL(process.env.TEST_DATABASE_URL); u.searchParams.set('schema','be06b'); u.searchParams.set('options','-c search_path=be06b,public'); process.stdout.write(u.href)"
$env:TZ = 'Pacific/Honolulu'
npm test -w @tpn/api -- --testTimeout=120000
npm run e2e -w @tpn/api -- --testTimeout=120000
```

Lượt chạy trên schema public ban đầu gặp dữ liệu bị đổi trong lúc test (user seed biến mất, sequence tăng ngoài dự kiến). Sau khi cô lập schema, chỉ còn bài performance cũ nạp 50.000 khách vượt timeout mặc định 30 s. Tăng timeout qua CLI lên 120 s, không sửa hay bỏ assertion: toàn bộ hai lượt cuối đều xanh. Không khẳng định SLA 150 ms; dùng tiêu chí số truy vấn cố định được task cho phép.

## Acceptance criteria
- [x] Shared stay mutation/bulk contracts, một dòng export; API bỏ local schema.
- [x] GET /stays đủ ba mode và các filter; hàng dữ liệu đầy đủ cho F7; ngày Việt Nam độc lập timezone process.
- [x] Tiền dùng chung balance(), totalVnd sau discount như ReservationRoom; test cọc/hoàn cọc/invoice và phân bổ cọc đoàn.
- [x] Không N+1: assert SQL count bằng nhau cho 1 và 200 booking có dữ liệu đêm phòng.
- [x] Swagger; API lint/typecheck; full tests + e2e Honolulu; contracts build đều đạt.

## Screenshots (frontend)
- Không áp dụng.

## Questions / Assumptions
- q tìm không phân biệt hoa/thường theo mã booking, tên đoàn, công ty, số phòng hoặc tên khách trong phòng; chưa thêm tìm không dấu vì task không yêu cầu.
- guestName ưu tiên representative, fallback khách đầu tiên theo id khi chưa có representative; không có khách thì null. Phòng chưa gán trả roomId/roomNumber/hkStatus null.
- nights lấy số nightly snapshots đã lưu; note là ghi chú header; totalVnd là tổng sau discount, nhất quán với ReservationRoom. in-house yêu cầu date hợp lệ nhưng không lọc ngày, đúng yêu cầu lấy toàn bộ IN_HOUSE.
- **Vướng commit:** cả git add và git commit bị `fatal: Unable to create 'D:/IT/JOB/web/tanphuongnam/.git/worktrees/BE-06b/index.lock': Permission denied`. Không push/merge/rebase. Lead có thể chạy `git add apps/api packages/contracts/src/stay.ts packages/contracts/src/index.ts` rồi `git commit -m "feat(api): share stay contracts and add batched stay lists"` trong worktree này.
- **Bàn giao:** backend và kiểm chứng hoàn tất; còn Lead commit/nghiệm thu, cập nhật TASKS/HANDOFF và giao FE thay mirror/hook bằng contracts + GET /stays. Không sửa docs/ai vì scope riêng của BE-06b chỉ cho API, hai file contracts và report. Report này được ghi cuối cùng.

## Proposed contract changes (if any)
- Các schema stay mới đã triển khai trong file được task cho phép; không sửa contract hiện có ngoài một dòng export.
- FE dùng `StaySelection`, `MoveRoomRequest`, `StayRoomUpdate`, `StayBulkResponse`, `StayListQuery`, `StayRow`, `StayListResponse` từ `@tpn/contracts`.
