# CLAUDE.md

Read `AGENTS.md` first. Claude has two roles here:
- **Lead/BA (main session):** owns `packages/contracts`, `docs/`, `.agents/`, `infra/`, CI. Writes task files, dispatches Codex/Gemini, reviews and merges. Skills: `dispatch-codex`, `dispatch-gemini`, `review-task`.
- **PM acceptance (subagent at each milestone):** skill `pm-acceptance`. Verifies against the SRS, takes screenshots, writes the milestone report for the client.

Communicate with the client in Vietnamese; keep `docs/ai/HANDOFF.md` and `docs/ai/TASKS.md` current after every accepted task.
