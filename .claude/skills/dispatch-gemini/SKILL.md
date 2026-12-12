---
name: dispatch-gemini
description: Giao một task frontend cho Gemini trong Antigravity qua agentapi (không dùng Gemini CLI), chờ báo cáo trong .agents/outbox, gửi phản hồi rework vào đúng hội thoại. Dùng khi Lead giao task FE-xx.
---

# Giao việc cho Gemini (Antigravity)

Điều kiện: Antigravity đang mở; khách hàng đã bật auto-execution trong Antigravity (xem `docs/design/04-collaboration.md` mục 4).

1. **Viết task** `.agents/tasks/<ID>.md` (template). Ghi link Figma, các màn hình, route, endpoint contract, mock MSW, test component + e2e, yêu cầu ảnh chụp.
2. **Worktree:** `git worktree add ../tanphuongnam-wt/<ID> -b feat/<ID>-<slug> develop`.
3. **Gửi việc** (PowerShell): `./scripts/agents/gemini.ps1 new -Task <ID>`. Lệnh in ra `conversationId` và lưu vào `.agents/state/gemini-<ID>.json`.
4. **Chờ kết quả** (Bash, `run_in_background: true`):
   `until [ -f .agents/outbox/<ID>.md ]; do sleep 60; done; echo DONE <ID>`
   Khi được báo xong thì chạy skill `review-task`.
5. **Rework:** xóa `.agents/outbox/<ID>.md`, rồi `./scripts/agents/gemini.ps1 send -Task <ID> -Message "<phản hồi cụ thể; viết lại report khi xong>"`, rồi chờ lại như bước 4.
6. **Lỗi `agentapi`** (Unauthenticated / không tìm thấy hub): Antigravity có thể vừa khởi động lại. Chạy lại lệnh, vì script tự dò hub mới. Nếu Antigravity tắt hẳn, báo khách hàng mở lại.
7. **Gemini im lặng quá 1,5× thời lượng dự kiến:** gửi `send` hỏi tiến độ; quá 2× thì chia nhỏ task.

Agentapi không trả nội dung chat, nên mọi kết quả phải đi qua file report.
