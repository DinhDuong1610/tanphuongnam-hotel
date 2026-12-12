#!/usr/bin/env bash
# Dispatch a backend task to Codex CLI (run in background by Claude Lead).
# Usage: scripts/agents/codex.sh new <TASK_ID>            # fresh run from .agents/tasks/<ID>.md
#        scripts/agents/codex.sh rework <TASK_ID> "<feedback>"   # resume last session with feedback
# Env:   CODEX_BYPASS=1 to run without sandbox (only when the sandbox blocks required commands)
set -euo pipefail
ACTION="$1"; TASK="$2"; FEEDBACK="${3:-}"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
WT="$(cd "$REPO/.." && pwd)/tanphuongnam-wt/$TASK"
LOG="$REPO/.agents/logs/$TASK.log"
mkdir -p "$REPO/.agents/logs" "$REPO/.agents/outbox"
[ -d "$WT" ] || { echo "Worktree $WT missing (create it first)"; exit 2; }

MODE=(-s workspace-write -c sandbox_workspace_write.network_access=true)
[ "${CODEX_BYPASS:-0}" = "1" ] && MODE=(--dangerously-bypass-approvals-and-sandbox)

HEADER="You are the BACKEND engineer of the Tan Phuong Nam Hotel project. The PM/Lead (Claude) assigns you task $TASK.
Main repo: $REPO. Your worktree (cwd): $WT. Read AGENTS.md, then follow the task below exactly.
Run the required tests yourself; all must pass. Then write your report to $REPO/.agents/outbox/$TASK.md (template .agents/templates/report.md) — write it last.
Do not stop to ask questions: record assumptions in the report and continue."

case "$ACTION" in
  new)
    { echo "$HEADER"; echo; cat "$REPO/.agents/tasks/$TASK.md"; } |
      codex exec "${MODE[@]}" --skip-git-repo-check -C "$WT" --add-dir "$REPO/.agents" --add-dir "$REPO/.git" - >>"$LOG" 2>&1 ;;
  rework)
    rm -f "$REPO/.agents/outbox/$TASK.md"
    (cd "$WT" && echo "Review feedback from the Lead — fix everything, re-run tests, then rewrite the report: $FEEDBACK" |
      codex exec "${MODE[@]}" --skip-git-repo-check --add-dir "$REPO/.agents" --add-dir "$REPO/.git" resume --last - >>"$LOG" 2>&1) ;;
  *) echo "unknown action"; exit 2 ;;
esac
echo "EXIT $? $TASK" >>"$LOG"
