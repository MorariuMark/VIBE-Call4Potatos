# Project Progress Log

## Next Task: P1.1

## Current Status
- **Active Phase:** Phase 1 — Game Feel & Clarity
- **Plan Reference:** `GAMEPLAY_PLAN.md`
- **Last Verified Commit:** `phase-0-complete`

## Existing Implemented Features (Pre-Plan Audit)
- 3D stylized valley (`ValleyWorld.ts`, `ValleySceneManager.ts`, toon shading, outlines, day/sunset/night, sticker farmer) + wooden HUD + graphics filter drawer.
- Server-authoritative crop loop (7 tiers Lv 1–10: buy seeds, plant, water, grow, harvest, wither, compost) in `FarmRepository.ts` + SQLite (`WAL` + `BEGIN IMMEDIATE`).
- Forest woodcutting with respawn timers + Woodpile storage; Shed upgrade tiers 1–5; Broken Barn repair (Lv 3).
- Unlockable farm zones, dirt plot purchasing, sprinklers (`1×1`), and interactive Edit Mode (move/rotate/validate/save layout).
- Auto-harvest and auto-plant (`AutoFarmModal.tsx`), Truck Order Board (6–9 slots with premium HG orders), and Weekly Boat Contract (`BoatDockModal.tsx`).
- 4 playable client minigames (`CrowShooterGame`, `WhackAMoleGame`, `FarmMemoryGame`, `CropCrushGame`).
- Dev Profile Inspector gated behind `NODE_ENV=development` and `DEV_TOOLS=true`.

## Bug Queue
- [x] P0 BUG-001: Infinite free water exploit — `rain_catcher` and `well_pump` fake loaders credit Water without gameplay, and `completeWellMinigame` lacks round tokens, min duration, daily cap, cooldown, and game whitelist (fixed in P0.2 `b619566`).
- [x] P1 BUG-002: Hard-coded `"Cap: 0 / 15 Today"` label in `WellMinigameModal.tsx` (fixed in P0.2 `b619566`).
- [x] P1 BUG-003: `zones/unlock` missing `zoneId` and invalid boat `crateIndex` return HTTP 200 `{ error: ... }` instead of HTTP 400 (fixed in P0.3 `b8e6738`).
- [ ] P2 BUG-004: Hotbar hard-codes 3 seed types instead of showing all unlocked seeds (addressed in P1.6).
- [x] P1 BUG-005: `FarmerStickerAvatar` and `crowShooterSvgs` `blob:` URLs revoked before decode under React StrictMode, emitting `ERR_FILE_NOT_FOUND` console errors (fixed in P0.5 `0bd8c35`).
- [ ] P2 BUG-006: Toast banner (`top-16 z-50`) temporarily overlaps TopBar / modal headers on `390x844` mobile when active (found in Phase 0 Bug Bash; address in P1.7).

## Task Checklist
### Phase 0 — Foundation, Exploit Fixes & Test Harness
- [x] P0.1 Git baseline + PROGRESS resync + `/api/health` milestone bump (`cdcd4ef`)
- [x] P0.2 Minigame session security (`start`/`complete`, round token, min duration, 15/day cap, 45s cooldown, disable stub loaders) (`b619566`)
- [x] P0.3 API input hardening (400 via `DomainError`, strict numeric/ID validation) (`b8e6738`)
- [x] P0.4 Injectable RNG + clock (`ServerRuntime`, deterministic tests, ban `Math.random` in server) (`6827d44`)
- [x] P0.5 Playwright local E2E harness (`PLAYWRIGHT_BROWSERS_PATH=0`, console-error guard, smoke tests, README) (`0bd8c35`)
- [x] P0.6 Bug Bash 0 + mobile Well modal grid fix + `phase-0-complete` tag

### Phase 1 — Game Feel & Clarity
- [ ] P1.1 Audio engine (procedural WebAudio SFX, ambient, music, settings)
- [ ] P1.2 Floating rewards & particles (projected labels + fly-to-HUD animations)
- [ ] P1.3 Crop stage visuals (4 stages, dry/wet tint, withered, mature sparkle)
- [ ] P1.4 Status bubbles + tooltips + "X ready" HUD chip
- [ ] P1.5 Level-up moment (`LEVEL_UNLOCKS` table + modal + animated XP bar)
- [ ] P1.6 Smart tap + swipe farming + `POST /plots/batch` + dynamic hotbar
- [ ] P1.7 Helpful errors (DomainError -> actionable toast mapping)
- [ ] P1.8 Settings persistence (graphics, audio, camera preset)
- [ ] P1.9 Bug Bash 1 + playtest script A

### Phase 2 — Goals & Onboarding
- [ ] P2.1 Quest engine (server `QUEST_DEFS`, `QuestRepository`, `emitGameEvent`, idempotent claim)
- [ ] P2.2 Tutorial chain (10 quests, farmer speech bubble, highlight, skippable/resumable)
- [ ] P2.3 Quest log + HUD tracker
- [ ] P2.4 Daily tasks + 7-day login streak
- [ ] P2.5 Achievements (~30) + Farm Almanac
- [ ] P2.6 Bug Bash 2 + playtest script B

### Phase 3 — Production Depth
- [ ] P3.1 Item registry (`ITEM_DEFS`, generalized shed/sell/orders)
- [ ] P3.2 Embedded water & gold ceiling for crafted goods
- [ ] P3.3 Production building framework (`buildings`, `production_jobs`, station UI)
- [ ] P3.4 Feed Mill (Lv 3 + repaired barn)
- [ ] P3.5 Animals (Coop/Pig/Sheep/Cow, dormant/sick + Recovery Tonic)
- [ ] P3.6 Crafting stations (Bakery, Preserves Kitchen, Loom, Dairy)
- [ ] P3.7 Orders & boat use full item graph + streak bonus
- [ ] P3.8 Materials loop (Sawmill planks + Quarry stone)
- [ ] P3.9 Bug Bash 3 + playtest script C

### Phase 4 — Economy, Progression & Balance
- [ ] P4.1 Backed-water solvency ledger (`backed_water_spent`, `gold_minted_total`)
- [ ] P4.2 Rain Barrel (passive free water + upgrades)
- [ ] P4.3 Level ladder to 30 + 4 additional crops
- [ ] P4.4 Zone identity (Meadow, Pasture, West Orchard fruit trees)
- [ ] P4.5 30-day economy simulation & balance tuning
- [ ] P4.6 Bug Bash 4 + playtest script C re-run

### Phase 5 — Mini-Game Hub & Boosts
- [ ] P5.1 Rain Catcher (10s reflex + tests)
- [ ] P5.2 Well Pump Rhythm (10s timing + tests)
- [ ] P5.3 Stub AdProvider interface, geo/RPM scaling, optional 2x reward
- [ ] P5.4 Rainstorm Boost (20x speed-only `effectiveElapsed`, 3D rain + HUD timer)
- [ ] P5.5 Minigame meta (personal bests, first-play-of-day bonus, featured game)
- [ ] P5.6 Bug Bash 5

### Phase 6 — Living World
- [ ] P6.1 Decor shop + Farm Beauty bonus + scarecrow protection
- [ ] P6.2 Villager visitors (2.5D sticker NPCs at farm gate)
- [ ] P6.3 Roadside stand (4 slots, NPC buyer schedule)
- [ ] P6.4 World events (Passing Rain Cloud, Traveling Merchant, Crow Raid)
- [ ] P6.5 Atmosphere (real-time day/night + lock-to-day, weekly weather, fireflies)
- [ ] P6.6 *(Stretch)* Fishing at dock
- [ ] P6.7 Bug Bash 6 + playtest script D

### Phase 7 — Retention & Meta
- [ ] P7.1 Offline summary ("While you were away" modal)
- [ ] P7.2 Harvest Wheel (4h free + 3 ad spins/day, EV <= 60%)
- [ ] P7.3 Mystery crates (Bucks only, visible odds, 15-crate pity)
- [ ] P7.4 Cosmetics (farmer hat/shirt colors, farm sign)
- [ ] P7.5 *(Stretch)* Seasonal event framework
- [ ] P7.6 Bug Bash 7

### Phase 8 — Monetization Rails
- [ ] P8.1 Offerwall/survey adapter + mock simulator + S2S HMAC/idempotency + `pending_gold`
- [ ] P8.2 Local account binding (`crypto.scrypt`)
- [ ] P8.3 Cashout UI + withdrawal ledger + admin review + 24h circuit breaker
- [ ] P8.4 Bug Bash 8 + full solvency sim

### Phase 9 — Polish & Ship
- [ ] P9.1 Title screen & onboarding flow
- [ ] P9.2 Mobile UX pass (390x844, 768x1024, 1440x900)
- [ ] P9.3 Performance pass (lazy-load, instancing, dispose audit, FPS >= 55)
- [ ] P9.4 Accessibility (keyboard shortcuts, colorblind icons, reduced motion, aria)
- [ ] P9.5 Golden-path Lv 1->10 regression e2e + economy sim
- [ ] P9.6 Docs (README, SPEC, PROGRESS, `.env.example`) + `v1.0.0` tag

## Blocked
- None yet

## Discovered Work
- None yet

## Locked Architecture Decisions (from /grill-me & Gameplay Plan)
- **Hybrid Dual Currency:** **Farm Bucks** (soft, non-withdrawable) vs **Harvest Gold** (hard, `1,000 HG = $1.00`), with `2.18 HG/W` ceiling on revenue-backed water (`backed_water_spent`).
- **D1 (Free Water):** Rain barrel, daily login rewards, and rain cloud events are allowed; Harvest Gold minting is strictly capped by `backed_water_spent` so Zero Free Fiat holds.
- **D2 (Monetization):** Stub-only ad/offerwall providers for v1.0.
- **D3 (Stretch):** Fishing (P6.6) and Seasonal events (P7.5) included as optional tasks after P9.5.
- **D4 (Day/Night):** Real-time local clock with a "Lock to Day" option.
- **Token-Saving Workflow:** Use `caveman` (`full` default) and `cavecrew` in chat/subagents; keep persisted code, docs, and commits in normal prose. Use `code-review-graph` MCP tools for lookup, impact analysis, and indexing.
