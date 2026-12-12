# 02 — Thiết kế hệ thống

> Trạng thái: **BẢN NHÁP CHỜ DUYỆT** · v0.2 2026-12-13 (cắt AI, mùa giá, nhật ký, night audit) · Dựa trên `01-business-srs.md` và DECISIONS #12 (Next.js + PostgreSQL + Prisma)

## 1. Kiến trúc tổng thể
```mermaid
flowchart LR
  subgraph Client
    W[Web Next.js<br/>desktop + tablet + PWA]
  end
  subgraph Server[VPS - Docker Compose]
    C[Caddy<br/>HTTPS reverse proxy]
    WEB[apps/web<br/>Next.js SSR]
    API[apps/api<br/>NestJS REST + OpenAPI]
    DB[(PostgreSQL 17)]
    S3[(File xuất tạm<br/>Excel, PDF)]
  end
  W --> C --> WEB
  C --> API
  WEB -- server fetch --> API
  API --> DB
  API --> S3
```

**Vì sao tách `apps/web` và `apps/api`:**
- Cho phép **Gemini (frontend) và Codex (backend) làm song song** trên 2 thư mục riêng, không giẫm chân nhau.
- Ranh giới giữa hai bên là **hợp đồng OpenAPI + zod schema** trong `packages/contracts`.
- Frontend chạy trên **mock API (MSW)** sinh từ contract trong khi backend chưa xong.

**"App":** mặc định là **PWA** (cài lên màn hình tablet/điện thoại), dùng chung code web. Nếu khách hàng cần app native (store), làm thêm `apps/mobile` bằng Expo ở giai đoạn sau, dùng lại cùng API (xem câu hỏi mở).

## 2. Cấu trúc monorepo (repo GitHub `DinhDuong1610/tanphuongnam-hotel`)
```
/
├─ AGENTS.md            # luật chung cho mọi agent (Codex đọc tự động)
├─ CLAUDE.md, GEMINI.md # trỏ về AGENTS.md + luật riêng theo vai
├─ apps/
│  ├─ web/              # Next.js 16 App Router (Gemini)
│  └─ api/              # NestJS 11 + Prisma 7 (Codex)
├─ packages/
│  ├─ contracts/        # zod schema + OpenAPI types dùng chung (PM duyệt mọi thay đổi)
│  ├─ ui/               # design system từ Figma (Gemini)
│  └─ config/           # eslint, tsconfig, prettier
├─ infra/               # docker-compose, Caddyfile, backup script
├─ tools/legacy-import/ # GĐ2
├─ docs/                # legacy/, design/, ai/, reports/ (ảnh nghiệm thu)
└─ .agents/             # tasks/ (giao việc), outbox/ (báo cáo), templates/
```
Công cụ: npm workspaces + Turborepo; Node 22 LTS trong Docker (máy dev đang có Node 26); TypeScript strict.

## 3. Công nghệ
| Lớp | Chọn | Ghi chú |
|---|---|---|
| Web | Next.js 16 (App Router, RSC), React 19, Tailwind 4, shadcn/ui + Radix, TanStack Query, react-hook-form + zod, next-intl, dayjs (Asia/Ho_Chi_Minh) | Lưới Tiền sảnh tự viết (CSS grid + virtualization) |
| API | NestJS 11, Prisma 7 (adapter pg), zod (nestjs-zod), @nestjs/swagger, pino log | REST `/api/v1`, OpenAPI tại `/api/docs` |
| Auth | Session cookie httpOnly (bảng `session`), argon2 | Một vai trò; CSRF bằng SameSite=Lax + header |
| DB | PostgreSQL 17, extension `btree_gist` | Exclusion constraint chống đặt trùng phòng |
| Báo cáo | API trả JSON → web render và in (CSS print A4); xuất Excel bằng exceljs, PDF bằng Playwright print-to-PDF | |
| Test | API: Vitest + Supertest + Testcontainers (Postgres thật). Web: Vitest + Testing Library + MSW; e2e: Playwright | Coverage tối thiểu 80% cho domain logic |
| CI | GitHub Actions: lint, typecheck, test, build, e2e | |
| Triển khai | Docker Compose + Caddy (HTTPS tự động), backup `pg_dump` hằng ngày | |

## 4. Mô hình dữ liệu (Prisma, tên bảng snake_case)
Mọi bảng nghiệp vụ có `id uuid`, `created_at`, `updated_at`, `created_by`, `legacy_code` (nullable, unique theo bảng) để import GĐ2.

**Danh mục**
- `room_class(code PK-like, name, rack_rate_vnd bigint, rack_rate_usd numeric(12,2), std_persons, sort, price_updated_at, price_updated_by)`: giá do lễ tân sửa (F10)
- `room(number unique, room_class_id, floor, area, is_virtual bool, hk_status enum[CLEAN,DIRTY,CLEANING,OUT_OF_ORDER,REPAIR,LOCKED], hk_note)`
- `company(code, name, tax_code, address, phone, email, is_ota)`; `contact(company_id, name, phone, email)`
- `customer_type`, `market`, `province`, `sale_place`, `payment_method(code, name, is_debt)`, `currency(code, rate_to_vnd)`, `price_type(code, name, is_foc)`, `discount_preset(percent)`, `voucher_reason`, `nation(iso3, name_vi, name_en)`

**Đặt phòng**
- `reservation`: code (`W…`/`B…`), kind enum[INDIVIDUAL,GROUP], group_code, group_name, company_id, contact_id, customer_type_id, market_id, province_id, sale_place_id, booker_name, booker_phone, booker_email, fax, payment_method_id, currency_code, exchange_rate, flags (company_pays_room, company_pays_service, hide_price_on_invoice, show_guest_name, confirmed), note, ota_ref
- `reservation_room`: reservation_id, room_class_id, room_id nullable, arrival_at timestamptz, departure_at timestamptz, adults, children, breakfast, price_type_id, fixed_price bool, discount_percent, discount_amount, status enum[TENTATIVE,CONFIRMED,IN_HOUSE,CHECKED_OUT,CANCELLED,NO_SHOW], checked_in_at, checked_out_at, cancelled_at, cancel_reason
  - **Ràng buộc chống trùng:** `EXCLUDE USING gist (room_id WITH =, tstzrange(arrival_at, departure_at) WITH &&) WHERE (status NOT IN ('CANCELLED','NO_SHOW') AND room_id IS NOT NULL)`
- `room_night(reservation_room_id, stay_date date, price_vnd bigint, price_usd numeric, source enum[RACK,MANUAL])`, unique(reservation_room_id, stay_date)
- `room_move(reservation_room_id, from_room_id, to_room_id, moved_at, reason, keep_price)`

**Khách và lưu trú**
- `guest`: full_name, gender, dob, nationality_iso3, id_type enum[CCCD,CMND,PASSPORT,OTHER], id_number, phone, email, address_line, ward, province, visa_type, visa_number, entry_date, entry_port, entry_purpose, note. Chỉ mục tìm kiếm trên tên, số giấy tờ, điện thoại.
- `reservation_guest(reservation_room_id, guest_id, is_representative, is_adult)`
- `residence_declaration(reservation_guest_id, status enum[PENDING,EXPORTED,DECLARED], exported_at, declared_at, declared_by, batch_id)`

**Tài chính**
- `deposit`: code, reservation_id, reservation_room_id nullable, amount, currency_code, exchange_rate, payment_method_id, received_at, cashier_id, note, status enum[ACTIVE,APPLIED,REFUNDED,CANCELLED], refund_amount, refunded_at, cancelled_by, cancelled_at
- `invoice` (CO bill): code `P…`, reservation_id, receipt_type enum[NORMAL,VAT], customer_name, company_id, tax_code, address, status enum[PAID,CANCELLED], paid_at, cashier_id, print_flags json, cancel_reason, cancelled_by, cancelled_at
- `invoice_line(invoice_id, reservation_room_id, room_night_id nullable, description, amount_vnd)`
- `invoice_payment(invoice_id, payment_method_id, currency_code, amount, exchange_rate, amount_vnd)` (một bill trả bằng nhiều PT/loại tiền)
- `invoice_deposit(invoice_id, deposit_id, applied_vnd)`
- `payment_transfer(from_reservation_room_id, to_reservation_id, amount_vnd, status, cancelled_at)`
- `payment_voucher`: code, receiver, address, accounting_date, payment_method_id, reason_id, amount, note, deleted_at, deleted_by
- `company_ledger` (công nợ, nếu được duyệt)

**Hệ thống**
- `user(username, full_name, password_hash, active, failed_attempts, locked_until)`, `session`
- `code_sequence(prefix, next_value)` (sinh mã; khởi tạo theo mã lớn nhất khi import)

## 5. API (REST `/api/v1`, mọi body/response có zod schema trong `packages/contracts`)
| Nhóm | Endpoint chính |
|---|---|
| Auth | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password` |
| Danh mục | `GET /catalog` (gộp mọi danh mục), `GET /rooms`, `GET /room-classes`, `PATCH /room-classes/:id` (sửa giá), `POST /companies`, `POST /companies/:id/contacts` |
| Sơ đồ | `GET /frontdesk/board?from&days` (phòng + đoạn đặt phòng + bộ đếm) |
| Đặt phòng | `GET /reservations` (lọc F5), `POST /reservations/individual`, `POST /reservations/group`, `GET/PATCH /reservations/:id`, `POST /reservations/:id/rooms/:rid/assign`, `POST /reservations/:id/auto-assign`, `POST /reservation-rooms/:rid/cancel`, `POST /reservations/:id/cancel`, `POST /reservations/:id/confirm`, `POST /reservation-rooms/:rid/no-show`, `.../revert-no-show` |
| Phòng trống, giá | `GET /availability?from&to&roomClass`, `GET /pricing/quote?roomClass&from&to&priceType` (giá hạng hiện hành × số đêm) |
| Lưu trú | `POST /reservation-rooms/:rid/check-in` (nhiều phòng: `POST /check-ins`), `.../revert-check-in`, `.../check-out`, `.../revert-check-out`, `.../move`, `PUT .../nights` (đổi giá từ ngày X), `GET /check-ins?date`, `GET /check-outs?date&filter` |
| Khách | `GET /guests?q`, `POST/PATCH /guests`, `POST /reservation-rooms/:rid/guests` |
| Khai báo | `GET /residence-declarations?date&status`, `POST /residence-declarations/export`, `POST /residence-declarations/mark-declared` |
| Tài chính | `GET/POST /deposits`, `POST /deposits/:id/refund`, `POST /deposits/:id/cancel`, `GET /reservations/:id/folio` (số liệu màn hình thanh toán), `POST /invoices`, `POST /invoices/:id/cancel`, `GET /invoices` , `GET /invoices/:id/print`, `POST /payment-transfers`, `POST /payment-transfers/:id/cancel`, `GET/POST/DELETE /payment-vouchers` |
| Buồng phòng | `GET /housekeeping/board`, `POST /rooms/:id/hk-status`, `POST /floors/:floor/clean` |
| Báo cáo | `GET /reports/{cashier,room-status-daily,monthly-bookings-by-company,front-desk-room-revenue,daily-revenue,stay-list,guests-in-house,occupancy,company-debt}` + `?format=json|xlsx|pdf` |

Lỗi chuẩn: `{ code, message, details }`, mã HTTP đúng nghĩa (409 khi trùng phòng, 422 khi sai nghiệp vụ).

## 6. Frontend — danh sách màn hình
| Route | Màn hình | Ghi chú |
|---|---|---|
| `/login` | Đăng nhập | |
| `/` → `/frontdesk` | **Tiền sảnh** (lưới Gantt, thanh thao tác, chú thích, bộ đếm) | màn hình chủ lực, cần mượt |
| `/reservations/new?kind=individual|group` , `/reservations/[id]` | Form đặt lẻ / đoàn (tab Thông tin, Khách, Gán phòng, Thanh toán, In, Lịch sử) | drawer/fullscreen |
| `/reservations` | Tìm kiếm đặt phòng | |
| `/availability` | Tìm phòng trống | |
| `/check-in`, `/check-out` | Danh sách check-in / check-out | |
| `/reservations/[id]/folio` | Thanh toán / CO bill | |
| `/rates` | **Giá phòng**: sửa giá VND/USD của 9 hạng phòng | |
| `/deposits`, `/invoices`, `/vouchers` | Đặt cọc, danh sách thanh toán, phiếu chi | |
| `/housekeeping` | Buồng phòng | |
| `/residence` | Khai báo lưu trú | |
| `/reports/*` | 9 báo cáo + trang in | |
| `/account` | Đổi mật khẩu | |
Design system lấy từ Figma của khách hàng (màu, chữ, component). Màu trạng thái giữ đúng nghĩa như hệ thống cũ để lễ tân quen tay.

## 7. Bảo mật & vận hành
- Secret qua biến môi trường (`.env` không commit); repo private.
- Rate limit cho login.
- Log có cấu trúc, không ghi số giấy tờ vào log.
- Backup DB lúc 02:00 hằng ngày, giữ 30 bản; script khôi phục kèm theo.
- Seed: danh mục + phòng + giá hạng phòng + tài khoản (mật khẩu tạm, bắt đổi khi đăng nhập lần đầu).
