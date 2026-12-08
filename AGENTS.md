# Project Invariants & Engineering Rules

## 1. Environment & Local Isolation (Strict)
- Everything runs locally first. Do not assume a GitHub remote exists; never run `git push`.
- Enforce strict project-directory isolation: install all Node packages, TypeScript tools, and local binaries strictly inside this project directory (`npm install` locally). NEVER run `npm install -g` or modify global system packages.
- Keep secrets in `.env.local` (gitignored) and maintain an up-to-date `.env.example` with placeholder keys.
- Provide a Windows local launcher (`run.bat` + root `npm run dev`) that starts both the Fastify backend API and Vite frontend and automatically opens the game in the default browser. Store local SQLite persistence strictly inside `./data/valleyyield.db` (gitignored).

## 2. Tech Stack & Architecture
- **Monorepo Layout:** `apps/web` (frontend), `apps/server` (API/economy), and `packages/shared` (shared types, constants, and deterministic validation schemas).
- **Frontend:** Vite + React + TypeScript + Tailwind CSS + Three.js (`0.162.0`, direct WebGL canvas, no Unity/Godot exports).
- **UI Layer:** Render all HUD bars, toolbars, modals, offerwalls, Edit Mode controls, and cashout menus in crisp 2D HTML/CSS (Tailwind or CSS Modules) overlaid on top of the `<canvas>`. Never build interactive economy UI as 3D in-world meshes.
- **Backend & Database:** Local-first Node.js/TypeScript Fastify API + SQLite (Node built-in `node:sqlite` `DatabaseSync` stored at `./data/valleyyield.db`, using `PRAGMA journal_mode = WAL` and `BEGIN IMMEDIATE` transactions), structured behind a clean repository abstraction designed for straightforward PostgreSQL migration.
- **Testing:** Every economy, RNG, decay, and timer module must have deterministic unit tests runnable via `npm test` (Vitest) and type-checked via `npm run typecheck`.

## 3. Financial & Security Non-Negotiables
- **100% Server-Authoritative State:** Never calculate crop maturity, decay/dormancy, wood respawns, water balance, currency payouts, mini-game rewards, or RNG outcomes on the client. The frontend only submits player intents and animates server-confirmed results.
- **Atomic Ledger Updates:** Every balance mutation (planting, harvesting, crafting, barn repair, shed upgrades, edit-mode saves, offerwall credit, withdrawal request) must execute inside a database transaction with row-level locking or idempotency keys to prevent double-spend race conditions.
- **Cryptographic RNG Only:** Use Node's `crypto.randomInt` / `crypto.randomBytes` on the server for harvest yield variance, wood drops, Harvest Wheel spins, Mystery Crates, and Golden Harvest procs. Never use `Math.random()` for rewards.
- **Zero Free Fiat:** Starter resources must never allow a player to reach minimum cashout without verified ad completions or offerwall postbacks.
- **Postback Verification:** All offerwall/survey S2S webhooks must validate cryptographic signatures (HMAC/secret) and deduplicate via unique `transaction_id`.
- **GPT Ad-Network Policy Compliance:** Never use Google AdSense or Google H5 Games Ads for cashout-eligible rewarded loops (Google bans cash, crypto, and gift-card incentivized traffic). Use GPT-compliant providers (e.g., Torox, Lootably, TimeWall, CPX Research, BitLabs) with S2S verification, server-enforced daily caps (`<=15` mini-game rounds/day per account & IP), and `45–60s` cooldowns between video requests.
- **Dev Tools Guardrail:** Dev-only Profile Inspector endpoints (`/api/dev/*`) must be strictly gated behind `NODE_ENV=development` + `DEV_TOOLS=true` in `.env.local` and completely disabled in production builds.

## 4. Three.js & Mobile Performance Caps
- Target smooth 60 FPS on mid-range mobile browsers alongside embedded video ads.
- Clamp renderer pixel ratio: `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))`.
- Match the reference visual pipeline: 4-step cel-shaded `MeshToonMaterial`, nearest-neighbor procedural canvas pixel textures + subtle bump maps, inverted-hull `BackSide` outlines, instanced meshes for repeated crops/fences/trees, dynamic Day/Sunset/Night + Rainstorm lighting, and the roaming camera-facing 2.5D sticker farmer avatar.
- Expose user-facing **Visual Filter Toggles** (Outlines, PS1 Pixelation/Color Quantization, Depth of Field, Bloom, Shadows, HUD) and auto-disable heavy post-processing (`BokehPass`, `UnrealBloomPass`) and heavy shadow maps on mobile viewports (`<768px`) to sustain 60 FPS.
- Always dispose of geometries, materials, and textures on unmount to prevent WebGL memory leaks.
- Keep desktop banner placeholders separated from the interactive game canvas by at least `16px–24px` padding to prevent accidental ad clicks.

## 5. Agent Workflow & Verification
- Before implementing any milestone, check `SPEC.md` and `PROGRESS.md`.
- Stay strictly within the requested milestone scope—do not refactor unrelated modules.
- Do not claim a task is complete until `npm run typecheck` and `npm test` pass and visual/UI tasks have been verified in the browser with zero console errors.
- **Token-Efficient Communication (Caveman Skills):** Use the `caveman` skill (`full` default) for chat responses and `cavecrew` for compressed subagent delegations across all sessions unless the user explicitly turns it off. Keep persisted code, comments, commit messages, and markdown documents in normal prose per skill boundaries.
- **Codebase Intelligence (`code-review-graph` MCP):** Use `code-review-graph` MCP tools (`build_or_update_graph_tool`, `query_graph_tool`, `get_impact_radius_tool`, `semantic_search_nodes_tool`, `detect_changes_tool`) for codebase lookup, impact analysis, and post-change indexing to minimize token usage.