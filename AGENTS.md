# AGENTS.md — Tan Phuong Nam Hotel Front-Office System

Shared rules for every AI agent on this repo (Claude, Codex, Gemini/Antigravity). Read this file first, then your task file.

## Product
A replacement for the hotel's rented "One Hotel" PMS, covering **front desk + cashier only**. Users are front-desk staff (one role). Vietnamese UI by default, English available.
- Business spec: `docs/design/01-business-srs.md`
- System design (architecture, DB, API, screens): `docs/design/02-system-design.md`
- Plan & task list: `docs/design/03-plan.md`, live status in `docs/ai/TASKS.md`
- Final decisions (do not re-argue): `docs/ai/DECISIONS.md`
- Legacy system reference: `docs/legacy/`

## Repo layout & ownership
| Path | Owner | Others |
|---|---|---|
| `apps/api`, `tools/` | Codex | read-only |
| `apps/web`, `packages/ui` | Gemini | read-only |
| `packages/contracts` | Claude Lead | read-only; propose changes in your report |
| `docs/`, `.agents/`, `infra/`, `.github/` | Claude Lead | read-only |

## Workflow for agents
1. You get a task file `.agents/tasks/<ID>.md` and a git worktree on branch `feat/<ID>-…`. Work **only** inside that worktree and only in the paths the task allows.
2. Do not push, merge, rebase shared branches, or touch `main`/`develop`. Commit on your branch with Conventional Commits in English.
3. Before reporting: run `npm run lint`, `npm run typecheck`, `npm test` for your workspace (and e2e if the task says so). All must pass.
4. Write your report to `.agents/outbox/<ID>.md` **in the main repo folder** using `.agents/templates/report.md`. Your report file is the "done" signal: write it last.
5. If blocked or unsure, make the smallest reasonable assumption, note it under "Questions/Assumptions", and continue.

## Engineering rules
- TypeScript strict, no `any` without a comment. Validate all input with zod schemas from `packages/contracts`.
- Money: integer VND (`bigint`/`number` of đồng), USD as decimal(12,2). Never use float math for money.
- Dates: store `timestamptz`, business timezone `Asia/Ho_Chi_Minh`, display `dd/MM/yyyy`, currency `1.090.000`.
- Never hard-delete financial records; cancel or soft-delete with user + time.
- Out of scope (do not build): AI features, seasonal pricing, audit-log screen, night audit, services/minibar/laundry/damage.
- Do not log personal ID numbers. No secrets in code; use `.env` (never committed).
- Code, identifiers, commits in English. UI text through i18n (vi default, en).

## Commands (root)
- `docker compose -f infra/docker-compose.dev.yml up -d` — Postgres for dev/test
- `npm install` · `npm run dev` · `npm run lint` · `npm run typecheck` · `npm test` · `npm run e2e`
