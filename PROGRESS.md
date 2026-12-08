# Project Progress Log

## Next Task: S1.1

## Current Status
- **Active Phase:** Sprint 1 — First-5-Minutes Hook & Game Feel
- **Plan Reference:** `GAMEPLAY_PLAN.md` (Implementation Plan v2)
- **Last Verified Commit:** `phase-0-complete` (`368e456`)

## Existing Implemented Features (Post-Phase-0 Audit)
- **Phase 0 Foundation (100%):** Local git baseline, SQLite `WAL` + `BEGIN IMMEDIATE`, server-authoritative minigame round tokens (`start`/`complete`, `15/day` UTC cap, `45s` cooldown, score clamps, disabled stub loaders), strict HTTP 400 validation (`validation.ts`), injectable `ServerRuntime` clock/RNG (`runtime.ts`, zero `Math.random` in server), Playwright E2E harness + zero-console-error guard.
- **3D Valley & HUD (~45%):** Toon shading, outlines, day/sunset/night, roaming 2.5D sticker farmer, wooden HUD, graphics filter drawer, ad layout placeholders.
- **Core Crop Loop (~35%):** 7 crop tiers (Lv 1–10: buy seeds, plant, water, grow, harvest, wither, compost), forest woodcutting + Woodpile, Shed tiers 1–5, Broken Barn repair (Lv 3), 4 unlockable zones, plot/sprinkler buying, Edit Mode layout save, Auto-Farm, Truck Order Board, Weekly Boat Contract, Dev Inspector.
- **Mini-Games (~55%):** 4 playable client minigames (`CrowShooterGame`, `WhackAMoleGame`, `FarmMemoryGame`, `CropCrushGame`).

## Bug Queue
- [x] P0 BUG-001: Infinite free water exploit — fake stub loaders & unguarded `completeWellMinigame` (fixed in P0.2 `b619566`).
- [x] P1 BUG-002: Hard-coded `"Cap: 0 / 15 Today"` label in `WellMinigameModal.tsx` (fixed in P0.2 `b619566`).
- [x] P1 BUG-003: `zones/unlock` missing `zoneId` and invalid boat `crateIndex` return HTTP 200 `{ error: ... }` instead of HTTP 400 (fixed in P0.3 `b8e6738`).
- [ ] P2 BUG-004: Hotbar hard-codes 3 seed types instead of showing all unlocked seeds (addressed in S1.6).
- [x] P1 BUG-005: `FarmerStickerAvatar` and `crowShooterSvgs` `blob:` URLs revoked before decode under React StrictMode (fixed in P0.5 `0bd8c35`).
- [ ] P2 BUG-006: Toast banner (`top-16 z-50`) temporarily overlaps TopBar / modal headers on `390x844` mobile when active (addressed in S1.7).
- [ ] P1 BUG-007: Starter layout only creates 1 dirt plot (`plot_1`) instead of 3 per `SPEC.md` and Valley Map label `"3 Plots"` (addressed in S1.1).
- [ ] P1 BUG-008: Woodcutting uses a 60s client-side timer lost on refresh and stalls the farmer (addressed in S1.1).
- [ ] P2 BUG-009: TopBar `Shop` and `Farm` buttons both open `FarmModal('shop')`, while `MarketModal` has no TopBar button (addressed in S1.1).

## Task Checklist
### Phase 0 — Foundation, Exploit Fixes & Test Harness (Complete)
- [x] P0.1 Git baseline + PROGRESS resync + `/api/health` milestone bump (`cdcd4ef`)
- [x] P0.2 Minigame session security (`b619566`)
- [x] P0.3 API input hardening (`b8e6738`)
- [x] P0.4 Injectable RNG + clock (`6827d44`)
- [x] P0.5 Playwright local E2E harness + StrictMode avatar fix (`0bd8c35`)
- [x] P0.6 Bug Bash 0 + mobile Well modal grid fix + `phase-0-complete` (`368e456`)

### Sprint 1 — First-5-Minutes Hook & Game Feel
- [ ] S1.1 Starter pacing & friction fixes (3 starter plots, 60s wheat, 3s woodchop, clear TopBar Market/Build/Farm)
- [ ] S1.2 Procedural WebAudio SFX, cozy ambient/music & volume controls (`apps/web/src/audio/`)
- [ ] S1.3 Floating rewards & animated HUD counter feedback
- [ ] S1.4 Stylized 4-stage low-poly crop meshes & server 6% Golden Harvest procs
- [ ] S1.5 World status bubbles, countdown tooltips & `"X Ready"` HUD chip
- [ ] S1.6 1-tap smart farming, drag-swipe batching (`POST /plots/batch`) & dynamic hotbar (`BUG-004`)
- [ ] S1.7 Level-up celebration (`LEVEL_UNLOCKS`) & actionable error toasts (`BUG-006`)
- [ ] S1.8 Settings persistence (graphics, audio, camera preset)
- [ ] S1.9 Sprint 1 Bug Bash & Playtest A (`sprint-1-complete`)

### Sprint 2 — Goals, Onboarding & Passive Water
- [ ] S2.1 Backed-water solvency ledger (`backed_water_spent`, `gold_minted_total`)
- [ ] S2.2 Rain Barrel passive free water + upgrades
- [ ] S2.3 Server Quest Engine (`QuestRepository`, `emitGameEvent`, idempotent claim)
- [ ] S2.4 Guided 10-step tutorial chain (farmer speech bubble, highlight, skippable/resumable)
- [ ] S2.5 Quest HUD tracker, UTC daily tasks & 7-day login streak
- [ ] S2.6 Achievements (~30), Farm Almanac (Farmhouse landmark) & Bug Bash 2 (`sprint-2-complete`)

### Sprint 3 — Hay Day Production Core, Animals & Tools
- [ ] S3.1 Generalized Item Registry (`ITEM_DEFS`) & Shed/Market generalization
- [ ] S3.2 Recursive embedded water & gold ceiling for crafted goods
- [ ] S3.3 Production Building Framework (`ProductionRepository`, `buildings`, `production_jobs`)
- [ ] S3.4 Windmill → Feed Mill (Lv 3 + repaired barn)
- [ ] S3.5 Repaired Barn → Animal Husbandry (`AnimalRepository`, Coop/Pig/Sheep/Cow, Dormant/Tonic)
- [ ] S3.6 Crafting Stations (Bakery, Preserves Kitchen, Loom, Dairy)
- [ ] S3.7 Materials loop (Mine Quarry, Sawmill planks, Forge tool upgrades)
- [ ] S3.8 Full-graph Truck Orders & Boat + 3-order Hot Streak bonus
- [ ] S3.9 Sprint 3 Bug Bash & Playtest C (`sprint-3-complete`)

### Sprint 4 — Progression Ladder, Zone Identity & Economy Sim
- [ ] S4.1 Level ladder to 30 + 4 additional crops (Strawberry, Sugarcane, Cotton, Sunflower)
- [ ] S4.2 Zone identity (Meadow, Pasture, West Orchard perennial fruit trees)
- [ ] S4.3 30-day economy simulation (`economy.sim.test.ts`)
- [ ] S4.4 Balance tuning pass
- [ ] S4.5 Sprint 4 Bug Bash (`sprint-4-complete`)

### Sprint 5 — Full Mini-Game Hub & 20× Rainstorm Boost
- [ ] S5.1 Rain Catcher (10s reflex + tests + E2E)
- [ ] S5.2 Well Pump Rhythm (10s timing + tests + E2E)
- [ ] S5.3 Stub `AdProvider`, geo/RPM scaling & 2× post-game video token
- [ ] S5.4 Server-authoritative 20× Rainstorm Boost (`effectiveElapsed`, 3D rain, HUD timer)
- [ ] S5.5 Minigame meta (personal bests, daily bonus, featured game) & Bug Bash 5 (`sprint-5-complete`)

### Sprint 6 — Living Valley
- [ ] S6.1 Decor shop + Farm Beauty score + Scarecrow protection
- [ ] S6.2 Villager visitors (2.5D sticker NPCs at homestead gate)
- [ ] S6.3 Roadside stand (4 slots, deterministic NPC buyers)
- [ ] S6.4 Diegetic world events (Rain Cloud, Traveling Merchant, Crow Raid)
- [ ] S6.5 Real-time day/night + Lock to Day + fireflies/lanterns
- [ ] S6.6 Sprint 6 Bug Bash & Playtest D (`sprint-6-complete`)

### Sprint 7 — Retention & Cozy Meta
- [ ] S7.1 Offline summary modal ("While you were away")
- [ ] S7.2 Harvest Wheel (4h free + 3 ad spins/day, EV <= 60%)
- [ ] S7.3 Mystery crates (Bucks only, visible odds, 15-crate pity)
- [ ] S7.4 Farmer cosmetics (hat/shirt palettes, custom farm sign)
- [ ] S7.5 Sprint 7 Bug Bash (`sprint-7-complete`)

### Sprint 8 — Monetization & Payout Rails (Stubs)
- [ ] S8.1 Offerwall/survey adapters + mock S2S (`HMAC` + `transaction_id` dedupe + `pending_gold`)
- [ ] S8.2 Local account binding (`crypto.scrypt`)
- [ ] S8.3 Cashout UI + withdrawal ledger + admin review + 24h circuit breaker
- [ ] S8.4 Sprint 8 Bug Bash + full solvency sim (`sprint-8-complete`)

### Sprint 9 — Polish, Performance, Stretch & v1.0 Ship
- [ ] S9.1 Title screen & onboarding flow
- [ ] S9.2 Responsive mobile UX pass (`390x844`, `768x1024`, `1440x900`)
- [ ] S9.3 Performance & WebGL memory-leak pass (`>= 55 FPS`)
- [ ] S9.4 Accessibility (keyboard shortcuts, colorblind icons, reduced motion, ARIA)
- [ ] S9.5 Lv 1→10 Golden-Path regression E2E
- [ ] S9.6 *(Stretch)* Dock Fishing minigame + 7-day Seasonal Event framework
- [ ] S9.7 Final Docs & `v1.0.0` local tag

## Blocked
- None yet

## Discovered Work
- None yet
