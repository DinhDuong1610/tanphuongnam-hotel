# RUNBOOK — Vận hành hệ thống Khách sạn Tân Phương Nam

Tài liệu cho người vận hành máy chủ. Mọi lệnh chạy ở **thư mục gốc repo** trên server (ví dụ `/srv/tpn`), trừ khi ghi khác.

Viết tắt dùng trong tài liệu:

```bash
DC="docker compose --env-file infra/.env.prod -f infra/docker-compose.prod.yml"
```

## 1. Kiến trúc triển khai

```
Internet ──443/80──► caddy (HTTPS tự động, Let's Encrypt)
                       ├─ /api/*  ──► api  (NestJS, cổng 4000 nội bộ)  ──► db (PostgreSQL 17, không mở cổng ra ngoài)
                       └─ còn lại ──► web  (Next.js standalone, cổng 3000 nội bộ)
backup ──(mỗi ngày BACKUP_AT)──► pg_dump ──► BACKUP_HOST_DIR (giữ RETENTION_DAYS ngày)
```

- Web và API **cùng một domain** (`https://DOMAIN`): bắt buộc để cookie đăng nhập (`SameSite=Lax`, `Secure`) và kiểm tra CSRF theo `Origin` hoạt động (DECISIONS #35). Không tách API sang subdomain khác.
- Chỉ Caddy mở cổng ra ngoài. API tin đúng 1 proxy (`TRUST_PROXY_HOPS=1`).
- File: `apps/api/Dockerfile`, `apps/web/Dockerfile`, `infra/docker-compose.prod.yml`, `infra/caddy/Caddyfile`, `infra/backup/*`, `infra/.env.prod.example`.

## 2. Yêu cầu máy chủ

| Hạng mục | Tối thiểu | Khuyến nghị |
|---|---|---|
| CPU | 2 vCPU | 4 vCPU |
| RAM | 4 GB (build image cần ~3 GB trống) | 8 GB |
| Ổ đĩa | 30 GB SSD | 60 GB SSD + ổ/khu vực riêng cho backup |
| Hệ điều hành | Ubuntu 22.04/24.04 LTS (hoặc Linux có Docker) | |
| Phần mềm | Docker Engine 24+ và Docker Compose v2, git | |
| Mạng | Domain có bản ghi A/AAAA trỏ về server; mở cổng **80 và 443** (TCP, 443/UDP cho HTTP/3) | Firewall chỉ mở 22, 80, 443 |

Kích thước image tham khảo: xem báo cáo PM-06a (api lớn hơn vì chứa Chromium cho PDF).

Nếu RAM server ít, có thể build image trên máy khác/CI, đẩy lên registry, rồi trên server chỉ `pull` (đặt `IMAGE_PREFIX` = địa chỉ registry).

## 3. Triển khai lần đầu

1. Cài Docker + Compose, clone repo:
   ```bash
   git clone <repo> /srv/tpn && cd /srv/tpn
   git checkout <tag phát hành, ví dụ v1.0.0>
   ```
2. Tạo file môi trường:
   ```bash
   cp infra/.env.prod.example infra/.env.prod
   chmod 600 infra/.env.prod
   nano infra/.env.prod
   ```
   Bắt buộc sửa: `DOMAIN`, `POSTGRES_PASSWORD` (chỉ chữ + số, ≥ 24 ký tự, ví dụ `openssl rand -hex 24`), `TAG`/`APP_COMMIT` (= tag/SHA git), `BACKUP_HOST_DIR`, thông tin in ấn `HOTEL_*`.
3. Tạo thư mục backup và giới hạn quyền:
   ```bash
   sudo mkdir -p /srv/tpn/backups && sudo chmod 700 /srv/tpn/backups
   ```
4. Build và chạy (build từng image một nếu RAM thấp):
   ```bash
   $DC build api
   $DC build web
   $DC up -d
   $DC ps          # api, web phải "healthy"/"running"
   ```
   Container `api` tự chạy `prisma migrate deploy` khi khởi động (tắt bằng `MIGRATE_ON_START=false`).
5. Tạo tài khoản đầu tiên (mục 9), đăng nhập `https://DOMAIN`, đổi mật khẩu.
6. Kiểm tra sức khỏe (mục 7) và chạy thử một bản backup (mục 6).

## 4. Cập nhật phiên bản và rollback

Mỗi bản phát hành gắn **git tag** (ví dụ `v1.2.0`); image được đặt tag tương ứng (`TAG`) nên có thể quay lại nhanh.

Cập nhật:
```bash
cd /srv/tpn
$DC exec backup bash /backup/backup.sh          # 1. backup trước khi cập nhật (bắt buộc)
git fetch --tags && git checkout v1.2.0          # 2. lấy mã mới
# 3. sửa infra/.env.prod: TAG=v1.2.0, APP_COMMIT=$(git rev-parse --short HEAD)
$DC build api && $DC build web                   # 4. build image mới (tag mới, image cũ vẫn còn)
$DC up -d                                        # 5. thay container; api tự migrate
$DC ps && curl -fsS https://DOMAIN/api/v1/health # 6. kiểm tra
```

Rollback (khi bản mới lỗi):
```bash
# đặt lại TAG/APP_COMMIT của bản cũ trong infra/.env.prod, rồi:
git checkout v1.1.0
$DC up -d            # image cũ còn trong máy -> không cần build lại
```
- Migration Prisma chỉ đi tiến. Nếu bản mới đã chạy migration **không tương thích ngược**, rollback mã thôi là chưa đủ: khôi phục DB từ bản backup chụp ở bước 1 (mục 6.3) rồi mới chạy image cũ.
- Dọn image cũ định kỳ, giữ lại 2–3 bản gần nhất: `docker image ls tpn/*`, `docker image rm tpn/api:<tag cũ>`.

## 5. Lưu ý về migration

- Migration chạy tự động khi container `api` khởi động (`prisma migrate deploy`), chạy tuần tự và chỉ áp dụng migration chưa có.
- **Migration `20261215010000_perf_guest_recent`** tạo index `guest(updated_at DESC, id DESC) INCLUDE (...)`. `CREATE INDEX` (không `CONCURRENTLY`) **khóa ghi bảng `guest` trong lúc tạo index** — với dữ liệu khách sạn thường chỉ vài giây, nhưng nên cập nhật bản chứa migration này **ngoài giờ cao điểm check-in** (DECISIONS #49). Đọc dữ liệu vẫn bình thường.
- Nếu migration lỗi, container `api` thoát và khởi động lại liên tục: xem `$DC logs api`, sửa nguyên nhân, hoặc rollback (mục 4) + khôi phục backup.

## 6. Backup và khôi phục

### 6.1 Lịch backup tự động
Service `backup` (image `postgres:17`) chạy `infra/backup/backup-loop.sh`: mỗi ngày lúc `BACKUP_AT` (giờ Việt Nam) tạo file `tpn_<UTC>_<pid>.dump.gz` (pg_dump custom format, nén gzip) trong `BACKUP_HOST_DIR`, tự xóa bản cũ hơn `RETENTION_DAYS` ngày (chỉ xóa file `tpn_*.dump.gz`).

- Thông tin kết nối chỉ đi qua biến môi trường libpq (`PGHOST/PGUSER/PGPASSWORD/PGDATABASE`) — **không có mật khẩu/URL trên dòng lệnh** (DECISIONS #49). Khi chạy script với `DATABASE_URL`, script tự đổi sang biến `PG*` + file `PGPASSFILE` tạm (quyền 600, xóa khi xong).
- Backup thủ công: `$DC exec backup bash /backup/backup.sh`
- Xem lịch/ lỗi: `$DC logs backup`
- **Sao chép backup ra ngoài server** (ổ khác, máy khác hoặc cloud) hằng ngày, ví dụ `rsync`/`rclone` từ `BACKUP_HOST_DIR`. File chứa dữ liệu khách và tài chính: giới hạn quyền truy cập, mã hóa khi lưu ngoài.

### 6.2 Kiểm tra định kỳ (mỗi tháng)
Khôi phục thử bản backup mới nhất vào DB tạm rồi xóa (mục 6.3 với `tpn_restore_test`), so số dòng các bảng chính.

### 6.3 Khôi phục
Script `restore.sh` chỉ khôi phục vào **một DB đã tạo sẵn và đang rỗng**, tên phải khai báo rõ bằng `RESTORE_DB`; không bao giờ xóa DB nguồn; lỗi giữa chừng thì rollback toàn bộ (`--single-transaction`).

Khôi phục thử vào DB tạm:
```bash
$DC exec db psql -U tpn -d postgres -c "CREATE DATABASE tpn_restore_test"
$DC exec -e RESTORE_DB=tpn_restore_test -e PGDATABASE=tpn_restore_test backup \
  bash /backup/restore.sh /backups/tpn_YYYYMMDDTHHMMSSZ_NNN.dump.gz
# ... kiểm tra ...
$DC exec db psql -U tpn -d postgres -c "DROP DATABASE tpn_restore_test"
```

Khôi phục thật (thay DB đang chạy) — dừng ghi trước:
```bash
$DC stop caddy api web
$DC exec backup bash /backup/backup.sh                       # chụp trạng thái hiện tại phòng khi cần
$DC exec db psql -U tpn -d postgres -c "ALTER DATABASE tpn RENAME TO tpn_old_$(date +%Y%m%d)"
$DC exec db psql -U tpn -d postgres -c "CREATE DATABASE tpn"
$DC exec -e RESTORE_DB=tpn -e PGDATABASE=tpn backup bash /backup/restore.sh /backups/<file>.dump.gz
$DC up -d
# khi đã chắc chắn ổn: DROP DATABASE tpn_old_YYYYMMDD
```

Chạy từ máy Windows (PowerShell) hoặc Unix không dùng compose: xem `apps/api/docs/BE-13.md` (chế độ Docker `POSTGRES_CONTAINER`, hoặc `DATABASE_URL`/`PG*` + `PG_BIN`).

## 7. Kiểm tra sức khỏe

| Kiểm tra | Lệnh | Kết quả đúng |
|---|---|---|
| Trạng thái container | `$DC ps` | `api` **healthy**, `web` healthy, `db` healthy |
| API + DB | `curl -fsS https://DOMAIN/api/v1/health` | `{"status":"ok","db":"ok","version":"0.1.0","commit":"<APP_COMMIT>"}` |
| Web | mở `https://DOMAIN` | chuyển tới trang đăng nhập |
| Chứng chỉ | `curl -vI https://DOMAIN 2>&1 \| grep expire` | còn hạn (Caddy tự gia hạn) |

`/api/v1/health` là readiness: mất kết nối DB → HTTP 503. Docker `HEALTHCHECK` của image api dùng chính endpoint này.

## 8. Log

- `$DC logs -f api` (JSON Pino; đã che mật khẩu/cookie/số giấy tờ), `$DC logs -f web`, `$DC logs -f caddy` (access log JSON), `$DC logs backup`, `$DC logs db`.
- Log giới hạn 5 file × 20 MB mỗi container (json-file), không lo đầy đĩa.
- Mức log API: `LOG_LEVEL` (mặc định `info`), sửa trong `.env.prod` rồi `$DC up -d api`.

## 9. Tạo tài khoản quản trị đầu tiên (seed)

Seed tạo danh mục gốc (hạng phòng, phòng, công ty, phương thức thanh toán, ...) và các tài khoản mặc định (`admin` và nhân viên) **nếu chưa có**; chạy lại không ghi đè dữ liệu đã sửa. Mọi tài khoản tạo mới đều bắt buộc đổi mật khẩu ở lần đăng nhập đầu.

```bash
read -rs SEED_DEFAULT_PASSWORD && export SEED_DEFAULT_PASSWORD   # nhập mật khẩu tạm, không lưu vào file/lịch sử
$DC run --rm --no-deps -e SEED_DEFAULT_PASSWORD api node apps/api/dist/prisma/seed.js
unset SEED_DEFAULT_PASSWORD
```
Ở production seed **bắt buộc** có `SEED_DEFAULT_PASSWORD` (không có sẽ báo lỗi). Sau đó đăng nhập `admin` bằng mật khẩu tạm → hệ thống yêu cầu đổi mật khẩu. Báo từng nhân viên đăng nhập và tự đổi mật khẩu; khóa tài khoản không dùng. Hệ thống chưa có màn quản lý người dùng, nên khóa bằng SQL (thay `<ten>`):

```bash
$DC exec db psql -U tpn -d tpn -c "UPDATE \"user\" SET active = false WHERE username = '<ten>'"
```

Tài khoản bị khóa không đăng nhập được và mọi phiên đang mở bị từ chối ngay. Mở lại bằng `active = true`. Tài khoản chưa đổi mật khẩu tạm chỉ gọi được đăng nhập/đổi mật khẩu/đăng xuất (API trả 403 cho các chức năng khác).

## 10. Bật tính năng ẩn (feature flags, DECISIONS #46)

Mặc định **tắt** Khai báo lưu trú và Hóa đơn.

| Tính năng | Biến | Loại | Cách áp dụng |
|---|---|---|---|
| Hiện màn Khai báo lưu trú | `NEXT_PUBLIC_FEATURE_RESIDENCE=enabled` | Web, **lúc build** | `$DC build web && $DC up -d web` |
| Hiện Hóa đơn (VAT/MST, nút in, danh sách) | `NEXT_PUBLIC_FEATURE_INVOICES=enabled` | Web, **lúc build** | `$DC build web && $DC up -d web` |
| Bắt buộc đủ thông tin lưu trú khi check-in | `RESIDENCE_REQUIRED_ON_CHECKIN=true` | API, lúc chạy | `$DC up -d api` |
| Cho trả phòng khi còn nợ | `ALLOW_CHECKOUT_WITH_DEBT=true` | API, lúc chạy | `$DC up -d api` |

Biến `NEXT_PUBLIC_*` được nhúng vào mã web khi build: sửa `.env.prod` mà không build lại web thì **không có tác dụng**.

## 11. Xử lý sự cố

| Triệu chứng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Xuất **PDF** báo cáo trả **503** "PDF chưa sẵn sàng" | Image api thiếu Chromium (build lỗi bước `playwright install`, hoặc chạy API ngoài image) | Build lại image api từ `apps/api/Dockerfile`; kiểm tra `$DC exec api ls /ms-playwright`. Excel/JSON vẫn hoạt động |
| Đăng nhập thành công nhưng bị đẩy về trang login / mọi request 401 | Cookie không được gửi: web và API **không cùng site**, hoặc truy cập bằng `http://` (cookie `Secure`) | Truy cập đúng `https://DOMAIN`; giữ cấu hình 1 domain, API dưới `/api` (DECISIONS #35); không đặt API sang domain khác |
| POST/PUT/DELETE trả **403** | `WEB_ORIGIN` khác origin thật trên trình duyệt (CSRF Origin check) | `WEB_ORIGIN` phải đúng `https://DOMAIN` (thêm `:cổng` nếu dùng cổng khác 443); `$DC up -d api` |
| Đăng nhập trả 429 | Giới hạn 10 lần/phút/IP | Chờ 1 phút; tài khoản khóa 15 phút sau 5 lần sai mật khẩu |
| Caddy không cấp được chứng chỉ | DNS chưa trỏ đúng, cổng 80/443 bị chặn | `$DC logs caddy`; kiểm tra DNS, firewall |
| `api` restart liên tục | Sai `DATABASE_URL`/mật khẩu DB, migration lỗi | `$DC logs api`; mật khẩu DB chỉ chữ + số |
| `/api/v1/health` 503 | DB dừng/không kết nối được | `$DC ps db`, `$DC logs db`, dung lượng đĩa `df -h` |
| Hết dung lượng đĩa | Backup tích lũy, image cũ | Giảm `RETENTION_DAYS`, `docker image prune`, dời backup ra ngoài |
| Build web/api bị kill (exit 137) | Thiếu RAM | Build từng image một, thêm swap, hoặc build trên máy khác rồi đẩy registry |

## 12. Chạy thử trên máy cục bộ

Có thể dựng nguyên stack trên máy dev với chứng chỉ nội bộ của Caddy:

```bash
# file env riêng: DOMAIN=localhost, HTTP_PORT=8080, HTTPS_PORT=8443, WEB_ORIGIN=https://localhost:8443, COMPOSE_PROJECT_NAME=tpnprod
docker compose --env-file <env> -f infra/docker-compose.prod.yml up -d
curl -k https://localhost:8443/api/v1/health
docker compose --env-file <env> -f infra/docker-compose.prod.yml down -v
```
