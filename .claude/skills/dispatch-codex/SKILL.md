---
name: dispatch-codex
description: Giao một task backend cho Codex CLI chạy nền trong git worktree riêng, theo dõi đến khi có báo cáo. Dùng khi Lead cần giao task BE-xx hoặc gửi phản hồi rework cho Codex.
---

# Giao việc cho Codex (backend)

1. **Viết task** `.agents/tasks/<ID>.md` theo `.agents/templates/task.md`. Bắt buộc có: allowed paths (`apps/api`, `tools/`), tiêu chí nghiệm thu đo được, test bắt buộc, link section SRS/design/contract. Task 1–4 giờ, nếu dài hơn thì chia nhỏ.
2. **Tạo worktree** từ `develop`:
   `git -C D:/IT/JOB/web/tanphuongnam worktree add ../tanphuongnam-wt/<ID> -b feat/<ID>-<slug> develop`
   Sau đó `npm install` trong worktree nếu task cần chạy code.
3. **Chạy nền** (Bash, `run_in_background: true`):
   `bash scripts/agents/codex.sh new <ID>`
   Log nằm ở `.agents/logs/<ID>.log`. Khi tiến trình kết thúc, Claude được báo, rồi chạy skill `review-task`.
4. **Rework:** `bash scripts/agents/codex.sh rework <ID> "<phản hồi cụ thể: lỗi gì, file nào, tiêu chí nào chưa đạt>"` (chạy nền).
5. **Sandbox chặn lệnh cần thiết** (Docker, mạng): chạy lại với `CODEX_BYPASS=1` cho đúng task đó, ghi chú lại trong `docs/ai/HANDOFF.md`.
6. **Hết quota hoặc lỗi 429:** ghi thời điểm vào HANDOFF, chuyển sang task FE/Lead khác, thử lại sau.
7. Cập nhật `docs/ai/TASKS.md`: trạng thái `IN_PROGRESS (Codex)`, giờ bắt đầu.

Không giao 2 task Codex cùng lúc nếu chúng sửa cùng module hoặc cùng file migration.
