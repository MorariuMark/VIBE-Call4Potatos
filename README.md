# ValleyYield

Cozy 3D stylized Play-to-Earn farming game (Vite + React + Three.js + Fastify + SQLite).

## Local Run

- Windows one-click launcher: `run.bat`
- Or via npm:
  ```bash
  npm install
  npm run dev
  ```
  Starts Fastify API on `http://127.0.0.1:3001` (SQLite persisted at `./data/valleyyield.db`) and Vite frontend on `http://127.0.0.1:5173`.

## Tests & Verification

- Typecheck all workspaces: `npm run typecheck`
- Unit & API integration tests (Vitest): `npm test`
- End-to-end browser suite (Playwright on isolated temp DB + ports 3011/5174): `npm run e2e`

## Roadmap & Progress

- Design specification: [SPEC.md](./SPEC.md)
- Gameplay completion plan (Agent-Loop Edition): [GAMEPLAY_PLAN.md](./GAMEPLAY_PLAN.md)
- Active progress & bug queue: [PROGRESS.md](./PROGRESS.md)
