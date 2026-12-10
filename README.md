# ValleyYield (v1.0.0)

Cozy 3D stylized Play-to-Earn farming game built with Vite, React, TypeScript, Tailwind CSS, Three.js (`0.162.0`), Fastify, and Node `node:sqlite`.

## Features (v1.0.0)

- **3D Valley & Cozy Farm Loop:** 11 crops (Lv 1–30), smart 1-tap & drag-swipe farming, Sprinklers, Rain Barrel passive free water, Broken Barn repair (Lv 3), Edit Mode grid rearrangement, Sawmill, Quarry & Tool Forge, West Orchard fruit trees, 4 Animal Pens, and 6 Craft Stations.
- **Orders & Living Valley:** Truck Orders (+25% Hot Streak), Boat Contracts, Farm Beauty Decor & Scarecrows, Villager Visitors, Roadside Stand, Diegetic World Events, and Real-Time Day/Night cycle with Lock-to-Day.
- **Retention & Mini-Games:** 6 server-validated Well mini-games (15/day cap, 45s cooldown, Geo/RPM water scaling, 20× Rainstorm speed boost), Offline Summary, Harvest Prize Wheel, Farm Bucks Mystery Crates, Farmer Wardrobe & Farm Sign, River Dock Fishing, and rotating 7-Day Seasonal Events.
- **Solvency & Monetization Rails (Local Stubs):** 100% server-authoritative SQLite `WAL` + `BEGIN IMMEDIATE` transactions, `goldMintedTotal <= 2.18 * backedWaterSpent` (Zero Free Fiat), GPT Offerwall/Survey S2S adapters with HMAC + `transaction_id` dedupe & 14-day `pending_gold`, `crypto.scrypt` local account binding, and atomic Cashout Queue with a 60% 24h Circuit Breaker.

## Controls & Shortcuts

- `1–9`: Equip Hotbar tool or seed slot
- `E`: Toggle Edit Mode (`R` to rotate placed items)
- `Esc`: Close open modal or exit Edit Mode

## Local Run

- Windows one-click launcher: `run.bat`
- Or via npm:
  ```bash
  npm install
  npm run dev
  ```
  Starts Fastify API on `http://127.0.0.1:3001` (SQLite persisted at `./data/valleyyield.db`) and Vite frontend on `http://127.0.0.1:5173`.

## Tests & Verification

- Production build: `npm run build`
- Typecheck all workspaces: `npm run typecheck`
- Unit & solvency simulation tests (Vitest): `npm test`
- End-to-end browser regression suite (Playwright on isolated temp DB + ports 3011/5174): `npm run e2e`

## Roadmap & Progress

- Design specification: [SPEC.md](./SPEC.md)
- Gameplay completion plan (Agent-Loop Edition): [GAMEPLAY_PLAN.md](./GAMEPLAY_PLAN.md)
- Active progress & bug queue: [PROGRESS.md](./PROGRESS.md)
