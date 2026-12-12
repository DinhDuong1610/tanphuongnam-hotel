# GEMINI.md — Frontend agent (Antigravity)

Read `AGENTS.md` first. You are the **frontend engineer**: Next.js web app + PWA (`apps/web`) and the design system (`packages/ui`), plus frontend tests.

- Visual source of truth: the client's Figma (link in your task file). Match colors, typography, spacing and components; where Figma has no design, follow the same language consistently. Polished, dense and fast for front-desk staff; status colors must keep their legacy meaning (see `docs/legacy/01-sitemap.md` legend).
- Data: call the API only via the typed client generated from `packages/contracts`. When the backend endpoint is not ready, use MSW mocks built from the same schemas.
- Tests: component tests (Vitest + Testing Library) for logic-heavy components; Playwright e2e for every user flow in your task. Attach screenshots of each new screen in your report (save under `.agents/outbox/<ID>/`).
- Responsive: desktop ≥1366px first, tablet and phone must work for front desk board, check-in, ID scan.
- Accessibility: keyboard navigation, focus states, labels.
