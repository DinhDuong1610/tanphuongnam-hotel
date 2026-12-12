# 04 — Quy trình phối hợp Claude ↔ Codex ↔ Gemini (Antigravity)

## 1. Kênh giao việc (đã kiểm thử 2026-12-13)
| Agent | Gửi việc | Nhận kết quả | Đã kiểm thử |
|---|---|---|---|
| Codex | `codex exec -s workspace-write -C <worktree> - < .agents/tasks/<ID>.md` chạy nền; tiếp tục hội thoại bằng `codex exec resume --last` | file `.agents/outbox/<ID>.md` + exit code; Claude được báo khi tiến trình nền kết thúc | ✅ `CODEX_OK` |
| Gemini (Antigravity) | `scripts/agents/gemini.ps1 new -Task <ID>` → `agentapi new-conversation --model=pro`; phản hồi rework → `agentapi send-message <conversationId>` | file `.agents/outbox/<ID>.md`; tiến trình nền chờ file xuất hiện thì báo Claude | ✅ `GEMINI_OK` qua `agentapi` |

`agentapi` cần `ANTIGRAVITY_LS_ADDRESS` và `ANTIGRAVITY_CSRF_TOKEN`, lấy từ `~/.gemini/antigravity/daemon/hub_<port>.json` của tiến trình `language_server` đang chạy. Script tự dò file đúng. **Antigravity phải đang mở.**

## 2. Vòng đời một task
```mermaid
sequenceDiagram
  participant L as Claude Lead/BA
  participant X as Codex / Gemini
  participant P as Claude PM
  participant K as Khách hàng
  L->>L: Viết .agents/tasks/ID.md (mục tiêu, contract, file được sửa, tiêu chí, test)
  L->>L: git worktree add ../wt/ID -b feat/ID develop
  L->>X: Giao việc (codex exec / agentapi)
  X->>X: Code + test + tự chạy test
  X->>L: .agents/outbox/ID.md (+ ảnh FE)
  L->>L: Review diff, chạy lint/typecheck/test, đối chiếu SRS
  alt Đạt
    L->>L: Merge feat/ID → develop, xóa worktree
  else Chưa đạt
    L->>X: Phản hồi cụ thể (send-message / resume)
  end
  Note over L,P: Hết mốc
  P->>P: Chạy app, chụp ảnh từng màn hình, đối chiếu tiêu chí
  P->>K: Báo cáo mốc + ảnh
  K-->>L: Câu hỏi / yêu cầu chỉnh
```

## 3. Quy ước
- Nhánh: `main` (chỉ merge khi xong mốc) ← `develop` ← `feat/<ID>-<slug>`. Commit theo Conventional Commits, viết tiếng Anh.
- Worktree: `D:\IT\JOB\web\tanphuongnam-wt\<ID>`.
- Mỗi agent chỉ sửa thư mục được giao trong task. `packages/contracts` chỉ Claude Lead sửa.
- Agent không push, không merge, không sửa `main`/`develop`; chỉ Claude Lead làm.
- Câu hỏi của agent ghi vào mục "Câu hỏi" trong báo cáo. Claude trả lời ngay nếu tự quyết được; còn lại gom lại hỏi khách hàng một lần.
- Trạng thái chung: `docs/ai/TASKS.md` (bảng task), `docs/ai/HANDOFF.md`, `docs/ai/DECISIONS.md`.
- Ảnh nghiệm thu: `docs/reports/<mốc>/*.png`, chụp bằng Playwright, rồi gửi khách hàng.

## 4. Quyền của agent (khách hàng đã cho phép "full quyền, không hỏi lại")
- Codex: `-s workspace-write`, tức sandbox chỉ ghi trong worktree, và `codex exec` không hỏi xác nhận. Nếu sandbox trên Windows chặn lệnh cần thiết (Docker, cài gói) thì Claude chuyển sang `--dangerously-bypass-approvals-and-sandbox` cho đúng task đó và ghi lại trong báo cáo.
- Gemini (Antigravity): **khách hàng cần tự bật trong Antigravity:** Settings → Agent → *Terminal command auto execution* = **Always proceed** (hoặc Turbo), và *Review policy* = **Always proceed**. Claude không tự sửa cấu hình bảo mật của ứng dụng khác.
- Claude Lead chạy các lệnh git, docker, npm trong phạm vi dự án.

## 5. Giữ nhịp 100 giờ
- Codex và Gemini chạy nền. Khi task xong, Claude Lead được báo và review ngay, rồi giao task kế tiếp theo WBS.
- Nếu một agent im lặng quá thời lượng dự kiến × 1,5 thì kiểm tra; quá × 2 thì dừng và chia nhỏ task.
- Khi phiên Claude bị nén ngữ cảnh hoặc khởi động lại: đọc `docs/ai/HANDOFF.md` + `TASKS.md` rồi tiếp tục.
