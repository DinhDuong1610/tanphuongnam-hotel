# Bộ thiết kế chờ duyệt — Hệ thống Lễ tân Tân Phương Nam Hotel

| File | Nội dung | Đọc để duyệt gì |
|---|---|---|
| `01-business-srs.md` | Các nhóm chức năng (F1–F16, F20), 9 quy tắc nghiệp vụ, vòng đời đặt phòng, yêu cầu phi chức năng (đã bỏ AI, mùa giá, nhật ký, night audit) | Có thiếu hoặc sai nghiệp vụ nào so với cách khách sạn đang làm không |
| `02-system-design.md` | Kiến trúc, monorepo, công nghệ, mô hình dữ liệu, API, danh sách màn hình, bảo mật | Cách xây |
| `03-plan.md` | 5 mốc trong 100 giờ, 28 task (BE/FE/PM), Definition of Done, rủi ro | Tiến độ và phân công |
| `04-collaboration.md` | Cách Claude giao việc cho Codex (CLI) và Gemini (Antigravity agentapi), review, nghiệm thu, chụp ảnh | Quy trình và quyền của agent |
| `../ai/QUESTIONS.md` | Câu hỏi cần khách hàng trả lời | Câu chặn M0 + câu trả lời dần |

Tài liệu tham chiếu hệ thống cũ: `../legacy/` (sơ đồ trang, form đặt phòng, thanh toán, báo cáo, mô hình dữ liệu).
Context cho agent: `/AGENTS.md`, `/GEMINI.md`, `/CLAUDE.md`, `.agents/templates/`, `scripts/agents/`, `.claude/skills/{scan-web,dispatch-codex,dispatch-gemini,review-task,pm-acceptance}`.
