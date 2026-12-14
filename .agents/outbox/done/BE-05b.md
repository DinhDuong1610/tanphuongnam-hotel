# Report BE-05b — Guest search và kiểm tra mã đoàn

- **Agent:** Codex
- **Branch / last commit:** `feat/BE-05b-guest-search` / `87ec1a91cda55079a26446434b8b61f056215436` (HEAD gốc; thay đổi chưa commit)
- **Status:** DONE (implementation và verification xong; cần Lead commit thay do quyền Git)

## What I did
- Thêm `GET /api/v1/guests?q=` yêu cầu session. Trim q, thiếu hoặc dưới 2 ký tự trả 400; tìm chuỗi con trong tên không phân biệt hoa/thường/dấu tiếng Việt, gồm Đ và Unicode decomposed; tìm điện thoại và giấy tờ theo exact/prefix, giấy tờ không phân biệt hoa/thường.
- Giới hạn 20, sắp xếp `updated_at DESC, id DESC`; parse kết quả bằng `GuestSearchResponse`; serialize ngày theo ISO date, không lệch múi giờ. Response `Cache-Control: no-store`.
- Escape `%`, `_`, backslash trong LIKE và bind tham số qua Prisma. Route không log q; logger hiện có bỏ query string, thêm test chống lộ giá trị tìm kiếm.
- Swagger mô tả query, cookie auth, response và lỗi 400/401.
- Migration `20261213000800_guest_search`: extension `unaccent`, hàm NFC/unaccent/lower bất biến, GIN array bigram cho tên và B-tree `text_pattern_ops` cho điện thoại/lower(id_number). Bigram hỗ trợ chuỗi con 2 ký tự, trong khi trigram không lọc tốt trường hợp này. LIKE kiểm tra lại thứ tự/độ liền của toàn bộ tên. Expression index tự cập nhật khi profile đổi; không cần đồng bộ cột normalized trong ứng dụng.
- Kiểm chứng bằng `EXPLAIN (ANALYZE, FORMAT JSON)` với 50.000 khách tạm: truy vấn `nguyen van`, `zx` (2 ký tự), phone prefix và ID prefix đều có Bitmap Index Scan, sử dụng cả ba index, không có Seq Scan. Fixture load được rollback trong `tpn_test`.
- Điều tra mã đoàn: seed đặt sẵn `["B", 2n]`, tương tự các mốc W/P/PC theo legacy; tài liệu `docs/legacy/modules/reservation.md` dòng mã đặt phòng cũng ghi `B000002`. Service trả `next_value` trước khi tăng; seed không gọi service và upsert không ghi đè bộ đếm hiện hữu. Đây là mốc khởi tạo legacy, không phải seed tiêu thụ B000001. Giữ nguyên hành vi, thêm chú thích và regression test: seed → B000002 → seed → B000003.

## Files changed
- `apps/api/src/guests/guest.controller.ts`
- `apps/api/src/guests/guest.service.ts`
- `apps/api/src/app.module.ts`
- `apps/api/prisma/migrations/20261213000800_guest_search/migration.sql`
- `apps/api/prisma/seed.ts`
- `apps/api/tests/guest.helpers.test.ts`
- `apps/api/tests/guests.test.ts`
- `apps/api/tests/code-sequence.test.ts`
- `apps/api/package.json` (thêm suite guests vào e2e)
- `apps/api/README.md` (API, migration, indexes, mã đoàn và handoff)

## Verification (paste the real command output summary)

Tất cả lệnh kiểm tra dưới đây chạy với PowerShell `$env:TZ='Pacific/Honolulu'`.

| Command | Result |
|---|---|
| `npm run lint -w @tpn/api` | PASS, exit 0 |
| `npm run typecheck -w @tpn/api` | PASS, Prisma Client generated + tsc --noEmit, exit 0 |
| `npm test -w @tpn/api -- --reporter=dot` | `Test Files 15 passed (15)`; `Tests 228 passed (228)`; `Duration 99.90s`; exit 0 |
| `npm run e2e -w @tpn/api -- --reporter=dot` | `Test Files 7 passed (7)`; `Tests 138 passed (138)`; `Duration 64.79s`; exit 0 |
| `git diff --check` | PASS |

Worktree mới thiếu artifact build của contracts, nên lượt typecheck/test đầu lỗi resolve `@tpn/contracts`. Đã chạy `npm run build -w @tpn/contracts` rồi chạy lại các kiểm tra trên thành công; không sửa source contracts. Có cảnh báo sẵn có từ Vite configLoader và pg deprecation; không có test fail ở lượt cuối. Global setup tự reset/migrate/seed database test riêng, không reset DB dev.

## Acceptance criteria
- [x] Auth bắt buộc; q trim/min 2; thiếu/repeated q không hợp lệ trả 400 — unit + HTTP e2e.
- [x] `nguyen van` tìm `Nguyễn Văn An`, hỗ trợ hoa/thường, dấu, Đ, Unicode decomposed và chuỗi con 2 ký tự — e2e.
- [x] Phone exact/prefix, ID exact/prefix, giới hạn 20 và thứ tự cập nhật — e2e, response parse contract.
- [x] Không log q, literal wildcard escaping — unit; e2e kiểm tra suffix/wildcard/injection không trả profile đích.
- [x] Migration có chỉ mục thực tế; không Seq Scan trong các truy vấn kiểm chứng 50.000 khách — EXPLAIN ANALYZE e2e, không tắt enable_seqscan.
- [x] Swagger + unit + e2e; đủ lint/typecheck/test/e2e xanh với TZ Honolulu.
- [x] Điều tra mã B, giải thích mốc legacy và thêm test không tiêu thụ/tua lại khi seed.

## Screenshots (frontend)
- Không áp dụng, task backend.

## Questions / Assumptions
- Không hỏi thêm theo yêu cầu. Schema query cục bộ bằng zod vì contracts hiện chỉ có `GuestSearchResponse`, chưa có request schema cho endpoint này.
- `isAdult` lưu trên reservation_guest, không nằm trên guest. Search dùng link cập nhật gần nhất; profile chưa có link mặc định true, phù hợp default contract. Unit kiểm tra trường hợp child và ngày dưới TZ Honolulu.
- Điện thoại dùng prefix nguyên văn, không tự bỏ dấu cách/ký tự định dạng; ID prefix không phân biệt hoa/thường.
- Hàm index giả định dictionary chuẩn `public.unaccent` giữ nguyên. Nếu thay rules phải reindex tên; tài khoản migration cần quyền cài extension trusted này.
- Chỉ sửa `apps/api/**` trong worktree và báo cáo được giao. Lead cập nhật `docs/ai/TASKS.md`: BE-05b DONE; `docs/ai/HANDOFF.md`: guest search hoàn tất, cần chạy migration trước khi bật API. Hai file shared này thuộc Lead và ngoài scope task.
- Trước khi chạy API: `npm run db:migrate -w @tpn/api`; worktree sạch mới cần `npm run build -w @tpn/contracts`. Chạy kiểm tra bằng bốn lệnh trong bảng sau khi đặt TZ.
- Không còn việc implementation hoặc test. Git add/commit bị từ chối filesystem: `fatal: Unable to create 'D:/IT/JOB/web/tanphuongnam/.git/worktrees/BE-05b/index.lock': Permission denied`. Không có commit mới, không push/merge/rebase. Lead có thể commit thay trong worktree: `git add apps/api` rồi `git commit -m "feat(api): add indexed guest profile search"`.

## Proposed contract changes (if any)
- Không thay đổi contracts. Có thể đưa `GuestSearchQuery = z.object({ q: z.string().trim().min(2) })` vào contracts trong task chung sau này.
