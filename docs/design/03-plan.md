# 03 — Kế hoạch triển khai & phân công (100 giờ)

> Trạng thái: **CHỜ DUYỆT** · v0.2 (đã bỏ AI, mùa giá, nhật ký, night audit, popup quá hạn) · bắt đầu tính giờ sau khi khách hàng duyệt.

## 1. Đội ngũ
| Thành viên | Công cụ | Vai trò | Được sửa |
|---|---|---|---|
| **Claude — Lead/BA** (phiên điều phối chính) | Claude Code, Opus 5.5 | Phân tích, chia task, viết contract, giao việc, review code, chạy test, merge, quyết định kỹ thuật, trả lời agent | `packages/contracts`, `docs/`, `.agents/`, `infra/`, CI |
| **Claude — PM nghiệm thu** (agent phụ, chạy cuối mỗi mốc) | Claude Code subagent | Đối chiếu SRS, chạy app, chụp màn hình, viết biên bản nghiệm thu, báo cáo khách hàng | chỉ `docs/reports/` |
| **Codex** | Codex CLI, gói Plus | Backend NestJS + DB + test backend, tự test trước khi nộp | `apps/api`, `tools/` |
| **Gemini** | Antigravity | Frontend web/PWA, design system theo Figma, test frontend (unit + e2e) | `apps/web`, `packages/ui` |
| **Khách hàng** | — | Đưa yêu cầu, trả lời câu hỏi, duyệt thiết kế, nhận sản phẩm | — |

## 2. Nguyên tắc chạy song song
- Có contract trước (zod/OpenAPI), rồi BE và FE mới làm cùng lúc: FE dùng mock (MSW) sinh từ contract, BE viết theo đúng contract.
- Mỗi task chạy trên **một nhánh và một git worktree riêng**; mỗi thư mục chỉ có một bên sửa.
- Thông thường chạy cùng lúc 1 task Codex + 1 task Gemini. Nếu quota cho phép, Codex chạy 2 task song song ở các module độc lập.
- Mỗi task có thời lượng 1–4 giờ, có tiêu chí nghiệm thu đo được, và phải nộp kèm test.

## 3. Lộ trình theo mốc (giờ tính từ khi bắt đầu)
| Mốc | Giờ | Kết quả nghiệm thu (kèm ảnh màn hình) |
|---|---|---|
| **M0 Nền móng** | 0–8 | Monorepo, CI xanh, Postgres Docker, schema + seed đầy đủ danh mục/phòng/giá, đăng nhập chạy thật, khung giao diện theo Figma |
| **M1 Đặt phòng** | 8–36 | Sơ đồ Tiền sảnh với dữ liệu thật; tạo/sửa/hủy đặt lẻ và đoàn; gán phòng; tìm kiếm; tìm phòng trống; màn hình sửa giá hạng phòng; đánh dấu no-show; chặn trùng phòng |
| **M2 Lưu trú & thu ngân** | 36–66 | Check-in/out (lẻ, đoàn, khôi phục), chuyển phòng, đổi giá từ ngày X, đặt cọc, thanh toán/CO bill (VNĐ + USD, nhiều lần, chuyển thanh toán), in hóa đơn, phiếu chi, buồng phòng |
| **M3 Báo cáo & khai báo** | 66–84 | 9 báo cáo (xem, in, Excel, PDF), khai báo lưu trú + xuất file |
| **M4 Hoàn thiện & bàn giao** | 84–100 | E2E toàn luồng, hiệu năng, bảo mật, responsive/PWA, Docker production + backup, tài liệu, khách hàng nghiệm thu (UAT) |
| GĐ2 (ngoài 100h) | — | Import dữ liệu cũ (bắt request web cũ), app native (nếu cần) |

Phạm vi đã nhỏ hơn bản đầu, nên các mốc có thêm thời gian dự phòng cho rework và tinh chỉnh giao diện.

## 4. Danh sách task (WBS)
Task nào không ghi phụ thuộc thì chạy song song được.

### M0
| ID | Ai | Việc | Phụ thuộc |
|---|---|---|---|
| PM-01 | Claude | Khởi tạo monorepo (npm workspaces, Turborepo), chuyển `app/` thành `apps/web`, AGENTS.md, CI, docker-compose Postgres, `packages/contracts` v0 (auth, catalog, board, reservation) | — |
| BE-01 | Codex | Prisma schema đầy đủ mục 4 của thiết kế + migration + exclusion constraint + seed (danh mục, 44 phòng, giá hạng, user) + test seed | PM-01 |
| BE-02 | Codex | NestJS khung: config, logger, error format, session auth, login/logout/me/change-password, sinh mã (code_sequence) + test | BE-01 |
| FE-01 | Gemini | Design system từ Figma (`packages/ui`: màu, chữ, Button, Input, Select, DatePicker, Table, Dialog, Tabs, Badge trạng thái…) + trang `/dev/ui` | PM-01 |
| FE-02 | Gemini | App shell (menu như hệ thống cũ, header, i18n vi/en, PWA manifest), trang login, API client sinh từ contract, MSW mock | FE-01 |
| PM-02 | Claude-PM | Nghiệm thu M0 + ảnh | tất cả M0 |

### M1
| ID | Ai | Việc |
|---|---|---|
| BE-03 | Codex | Catalog API, room-classes (xem + sửa giá), pricing quote (giá hạng × đêm, giá tay), unit test |
| BE-04 | Codex | Board API (phòng × ngày, đoạn đặt phòng, trạng thái tính toán, bộ đếm) |
| BE-05 | Codex | Reservation API: tạo/sửa/hủy lẻ và đoàn, khách trong phòng, gán phòng, tự gán, confirm, no-show/hoàn tác, availability, tìm kiếm F5, thêm nhanh công ty/liên hệ |
| FE-03 | Gemini | **Tiền sảnh**: lưới Gantt 2w/3w/month, màu trạng thái, tooltip, chọn ô, thanh thao tác, kéo chọn ô trống để đặt |
| FE-04 | Gemini | Form đặt phòng lẻ (thông tin, khách, giá theo đêm, cọc) |
| FE-05 | Gemini | Form đặt phòng đoàn + tab gán phòng + tìm kiếm đặt phòng + tìm phòng trống + màn hình **Giá phòng** (sửa giá hạng) |
| PM-03 | Claude | Contract M2, ráp FE↔BE thật, e2e "đặt phòng", nghiệm thu M1 + ảnh |

### M2
| ID | Ai | Việc |
|---|---|---|
| BE-06 | Codex | Check-in/out (lẻ, đoàn, nhiều phòng), khôi phục, chuyển phòng, đổi giá từ ngày X, trạng thái buồng tự đổi |
| BE-07 | Codex | Tài chính: đặt cọc (thu/trả/hủy), folio, hóa đơn nhiều PT + đa tiền tệ, hủy HĐ, chuyển thanh toán, phiếu chi, công nợ (nếu được duyệt) |
| BE-08 | Codex | Housekeeping API, mẫu in hóa đơn/phiếu cọc/phiếu chi/phiếu đăng ký (HTML) |
| FE-06 | Gemini | Màn hình check-in, check-out, chuyển phòng, đổi giá |
| FE-07 | Gemini | Thanh toán/CO bill, đặt cọc, danh sách thanh toán, phiếu chi, bản in |
| FE-08 | Gemini | Buồng phòng |
| PM-04 | Claude-PM | Nghiệm thu M2, e2e "đặt → nhận phòng → thu cọc → thanh toán → trả phòng" |

### M3
| ID | Ai | Việc |
|---|---|---|
| BE-09 | Codex | 9 báo cáo (JSON + Excel + PDF), số liệu đối chiếu bằng fixture |
| BE-10 | Codex | Khai báo lưu trú: kiểm tra thiếu trường, xuất file theo mẫu, đánh dấu đã khai báo |
| FE-09 | Gemini | Trang báo cáo + bản in A4 |
| FE-10 | Gemini | Màn hình khai báo lưu trú |
| PM-05 | Claude-PM | Nghiệm thu M3 |

### M4
| ID | Ai | Việc |
|---|---|---|
| BE-11 | Codex | Hiệu năng (index, truy vấn sơ đồ), bảo mật (rate limit, khóa đăng nhập), backup/restore script |
| FE-11 | Gemini | Responsive/tablet, PWA, accessibility, e2e toàn bộ, tinh chỉnh giao diện |
| PM-06 | Claude | Docker production, tài liệu vận hành, hướng dẫn sử dụng, UAT cùng khách hàng |

## 5. Định nghĩa "xong" (Definition of Done) cho mỗi task
1. Đúng phạm vi file được giao; không sửa contract (nếu cần đổi thì đề xuất trong báo cáo).
2. `npm run lint && npm run typecheck && npm test` xanh trong workspace của mình; có test mới cho mọi logic mới (BE: unit + integration với Postgres thật; FE: component test + e2e cho luồng chính).
3. Báo cáo ở `.agents/outbox/<ID>.md` theo mẫu: đã làm gì, file nào, lệnh test và kết quả, ảnh (FE), vướng mắc, đề xuất.
4. Claude Lead review: đọc diff, chạy lại test, đối chiếu SRS/contract → **ACCEPT** (merge vào `develop`) hoặc **REWORK** (gửi phản hồi cụ thể, giao lại).
5. Cuối mỗi mốc: Claude PM nghiệm thu, chụp ảnh từng màn hình, gửi khách hàng; merge `develop` → `main` và gắn tag `m0`, `m1`…

## 6. Rủi ro & cách xử lý
| Rủi ro | Xử lý |
|---|---|
| Hết quota Codex Plus hoặc Gemini Pro | Xếp task theo ưu tiên; khi một bên bị giới hạn thì bên kia làm việc độc lập; Claude Lead tự làm task gấp; ghi lại thời điểm bị giới hạn |
| 100 giờ liên tục cần máy luôn bật, ứng dụng Claude và Antigravity luôn mở | Khách hàng tắt chế độ ngủ của máy; trạng thái lưu trong `docs/ai/*` để tiếp tục được sau khi mất phiên |
| Lệch giữa FE và BE | Contract là nguồn sự thật; e2e ráp thật cuối mỗi mốc |
| Thiếu dữ liệu từ khách hàng (mẫu khai báo, Figma) | Dùng giá trị tạm (đánh dấu TODO), không chặn tiến độ |
| Agent chạy quyền cao làm hỏng máy | Mỗi agent chỉ làm trong worktree riêng; Codex chạy `-s workspace-write`, chỉ dùng bypass khi thật cần; không agent nào được đẩy lên `main` |
