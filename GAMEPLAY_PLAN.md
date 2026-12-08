# ValleyYield — Feature Audit & Implementation Plan v2

Goal: evolve ValleyYield from a Phase-0 tech demo into a finished, cozy, profitable farming game, executed by an autonomous agent loop that implements → tests → verifies in browser → bug-sweeps → commits → moves on.

---

## 1. Post-Phase-0 Audit: Where the Game Stands

Only **Phase 0** (foundation, minigame session security, API input hardening, deterministic runtime injection, Playwright E2E harness, and zero-console-error guard) is complete (`phase-0-complete`). Roughly **15–20%** of the full game exists today.

### Newly Uncovered Gameplay Killers
1. **Only 1 Starter Plot (`starterLayout.ts`) + 5-Minute First Crop:** Despite `SPEC.md` specifying 3 starter plots (and the Valley Map reading `"3 Plots"`), new profiles start with only `plot_1`. Waiting 5 minutes on 1 wheat stalls session 1 immediately.
2. **60-Second Client-Only Woodchop Timer (`App.tsx`):** Chopping a pine tree waits 60 seconds client-side, freezes the farmer, vanishes on reload, and yields 2–4 wood. Needs a snappy 3s chop while keeping the 15-minute server respawn.
3. **Modal Tax on Every Farm Action:** Clicking a plot always opens `PlotResourceModal`. Farming needs 1-tap context actions + click-drag swipe batching.
4. **Uniform Box Crops (`ValleyWorld.ts`):** All crops render as plain boxes across limited stages; crops need distinct 4-stage low-poly silhouettes.
5. **Dead 3D Landmarks:** Windmill, Mine/Falls, Forge, Main Farmhouse, and Repaired Barn exist visually with zero gameplay hooks.
6. **TopBar Button Confusion (`TopBar.tsx`):** `Shop` and `Farm` both open `FarmModal('shop')`, while `MarketModal` (Seeds & Sell) has no TopBar button.
7. **Early Water Starvation:** Pulling the Backed-Water Solvency Ledger + Rain Barrel forward into Sprint 2 prevents water deadlocks without violating Zero Free Fiat.

---

## 2. Design Pillars (every task serves at least one)
1. **Hook in 2 Minutes, Always a Next Goal:** 3 starter plots, fast starter Wheat, guided quests, and visible short/medium/long goals.
2. **Meaningful Chains & Active Landmarks:** 3+ interconnected layers (crops → feed/animals/materials → crafted goods → orders/tools) using every landmark in the valley.
3. **Tactile Feedback:** Every confirmed server action gets procedural SFX, floating numbers, particles, and clear world status cues.
4. **Cozy, Not Punishing:** Forgiving decay, passive Rain Barrel water, and zero permadeath.
5. **Solvency Invariant Is Sacred:** `gold_minted_total <= 2.18 * backed_water_spent`, enforced atomically in SQLite and proven by a 30-day simulation.

---

## 3. The Agent Loop Protocol

Every iteration follows this exact loop. No task is done until all gates pass.

1. Read `PROGRESS.md` (`Bug Queue` + `Next Task`). Fix any open P0 before new tasks; fix P1 before advancing sprints.
2. Check impact radius with `code-review-graph` (`get_impact_radius_tool` / `query_graph_tool`).
3. Write failing tests first (shared pure logic → server repository/routes).
4. Implement minimal scope in new modular files (avoid bloating `App.tsx` or `FarmRepository.ts`).
5. Run gates: `npm run typecheck`, `npm test`, `npm run e2e`. If failing 3 times, mark `BLOCKED` in `PROGRESS.md` and advance to the next independent task.
6. Verify visually in browser (desktop `1440×900` + mobile `390×844`, zero console/page errors, screenshots saved).
7. Run the 5-minute bug sweep (reload persistence, rapid double-click idempotency, insufficient resources error handling, 5× modal open/close, mobile layout). Log new bugs to `PROGRESS.md` Bug Queue (`P0`/`P1`/`P2`).
8. Update `PROGRESS.md` + refresh `code-review-graph` (`build_or_update_graph_tool`) + local `git commit` (never `git push`).

---

## 4. 9-Sprint Vertical-Slice Roadmap

### Sprint 1 — First-5-Minutes Hook & Game Feel
| ID | Task | Acceptance Criteria & Tests |
|---|---|---|
| S1.1 | **Starter Pacing & Friction Fixes.** Restore 3 starter plots (`plot_1`–`plot_3`) in `starterLayout.ts`; set starter Wheat `growthSeconds = 60`; shorten woodchop wait to 3s; clarify TopBar buttons (`Market`, `Build`, `Farm`). | T: starter layout overlap/count test, 60s wheat timer test, updated repo tests. |
| S1.2 | **Procedural Audio Engine (`apps/web/src/audio/`).** WebAudio SFX (plant, water, harvest, golden harvest, coin, chop, level-up, order, click, error), gentle ambient/chiptune loop, Mute + Master/SFX/Music sliders in `GraphicsDrawer`, persisted in `localStorage`, auto-paused on tab hide & minigames. | T: `audioSettings.test.ts`; browser zero autoplay errors. |
| S1.3 | **Floating Rewards & HUD Juice.** Non-interactive floating labels (`+3 Wheat`, `+10 XP`, `+24 B`, `✨ GOLDEN HARVEST!`) + animated HUD counter pulse on gain; respects `prefers-reduced-motion`. | AC: harvest, sell, chop, order, boat, and minigame show feedback. |
| S1.4 | **Stylized 4-Stage Crop Meshes & Golden Harvest Procs.** Distinct 4-stage instanced low-poly meshes per crop + wet/dry soil + mature sway. Server `crypto.randomInt` 6% Golden Harvest proc awards bonus Farm Bucks + XP (0 HG). | T: Golden Harvest math/solvency & deterministic seeded test; dispose audit on world meshes. |
| S1.5 | **World Status Bubbles, Tooltips & "Ready" Chip.** ~6 Hz projected status bubbles above plots (`💧`, `🌾`, `♻`, countdown badge), hover/tap countdown tooltip, TopBar `"🌾 X Ready"` chip panning to plots. | E2E: Ready chip & bubbles visible with zero console errors. |
| S1.6 | **1-Tap Smart Farming, Swipe Batching & Dynamic Hotbar (`BUG-004`).** Equipped-tool single tap on plots, drag-swipe farming via atomic `POST /api/profiles/:id/plots/batch`, dynamic hotbar listing all unlocked seeds. | T: batch partial-failure (shed full mid-batch) atomic test; E2E swipe/batch harvest. |
| S1.7 | **Level-Up Celebration & Actionable Error Toasts (`BUG-006`).** Shared `LEVEL_UNLOCKS` table + celebratory Level-Up modal + animated XP bar. Map every `DomainError` code to actionable friendly toast positioned cleanly on mobile. | T: `LEVEL_UNLOCKS` consistency test + error code coverage test. |
| S1.8 | **Settings Persistence.** Persist graphics filters, audio settings, and camera preset in `localStorage`. | T: unit test for settings store. |
| S1.9 | **Sprint 1 Bug Bash & Playtest A.** Full E2E + desktop/mobile screenshots + tag `sprint-1-complete`. | Zero console errors. |

### Sprint 2 — Goals, Onboarding & Passive Water
| ID | Task | Acceptance Criteria & Tests |
|---|---|---|
| S2.1 | **Backed-Water Solvency Ledger (D1).** Track `backed_water_spent` (ads/minigames/offerwalls) and `gold_minted_total`; enforce `gold_minted_total + amount <= 2.18 * backed_water_spent` on every HG mint (falling back to Bucks when capped). | T: free-water inflow simulation never breaches ceiling or Zero Free Fiat. |
| S2.2 | **Rain Barrel (Passive Free Water).** Regenerates `1.0 W / 20 min` (cap `6 W`, upgradable to `12 W` / `15 min`), tap-to-collect with ready bubble. | T: deterministic regen math with fake clock. |
| S2.3 | **Server Quest Engine (`QuestRepository`).** Shared `QUEST_DEFS`, atomic `emitGameEvent` inside repository transactions, idempotent `POST /quests/:id/claim`. | T: atomic progress, prerequisite gating, double-claim rejection. |
| S2.4 | **Guided 10-Step Tutorial Chain.** First ~8 min to Lv 3 (plant → water → harvest → sell → buy seeds → chop → Rain Barrel → truck order → Well minigame → buy plot/upgrade shed). Farmer speech bubble, pulsing highlight, skippable, reload-resumable. Bucks/seeds/XP only. | E2E: fresh profile completes tutorial with dev fast-forward. |
| S2.5 | **Daily Tasks, 7-Day Login Streak & Quest HUD Tracker.** Top 3 active quests pinned to HUD (tap to pan), 3 rotating UTC daily tasks, 7-day escalating streak calendar. | T: UTC rollover, streak break, double-claim protection. |
| S2.6 | **Achievements (~30), Farm Almanac (Farmhouse Landmark) & Bug Bash 2.** Click Main Farmhouse for Homestead Hub (Daily Streak, Almanac, Stats, Achievements unlocking cosmetics). Tag `sprint-2-complete`. | T: retroactive evaluation from lifetime stats; Playtest B. |

### Sprint 3 — Hay Day Production Core, Animals & Tools
| ID | Task | Acceptance Criteria & Tests |
|---|---|---|
| S3.1 | **Generalized Item Registry (`ITEM_DEFS`).** Unified crops, seeds, feeds, animal products, crafted goods, materials; generalized Shed, Market sell, Inventory UI. | T: shed slot calculation across all categories. |
| S3.2 | **Recursive Embedded Water & Gold Ceiling.** Recursive `embeddedWater(itemKey)` enforcing `maxGold <= 2.18 * embeddedWater` across multi-step recipes. | T: property test over every recipe. |
| S3.3 | **Production Building Framework (`ProductionRepository`).** `buildings` & `production_jobs` tables, 2→5 queue slots, atomic start/collect, boost-aware timer hook, station UI. | T: double-collect, full queue, missing inputs, full shed on collect. |
| S3.4 | **Windmill → Feed Mill (Lv 3 + Repaired Barn).** Chicken Feed, Pig Mash, Sheep Feed, Cow Fodder, Recovery Tonic. | T: recipe validation tests. |
| S3.5 | **Repaired Barn → Animal Husbandry (`AnimalRepository`).** Coop (Lv 3), Pig Pen (Lv 5), Sheep Pasture (Lv 7), Cow Stall (Lv 10); 3→6 animals/pen wandering in 3D, feed + water → cycle → collect; Dormant/Sick revival via Recovery Tonic (no permadeath). | T: lifecycle, dormant transition, tonic revive; E2E coop → eggs. |
| S3.6 | **Crafting Stations (4 Stations, ~16 Recipes).** Bakery (Lv 4), Preserves Kitchen (Lv 6), Loom (Lv 8), Dairy (Lv 10). | T: recipe unlock levels consistent with input unlock levels. |
| S3.7 | **Materials Loop & Forge Tool Upgrades.** Mine → Quarry (stone), Sawmill (wood → planks), Forge tool upgrades (`Copper → Iron → Gold` Hoe/Can/Axe). | T: upgrade costs, insufficient materials, AoE/bonus mechanics. |
| S3.8 | **Full-Graph Orders & Boat + Streak Bonus.** Unlocked & buildable item weighting, order refresh timer, 3-order Hot Streak bonus. | T: 1,000-seed fuzz test across Lv 1–30 never generates impossible orders. |
| S3.9 | **Sprint 3 Bug Bash & Playtest C.** E2E production chain + tag `sprint-3-complete`. | Zero console errors. |

### Sprint 4 — Progression Ladder, Zone Identity & Economy Sim
| ID | Task | Acceptance Criteria & Tests |
|---|---|---|
| S4.1 | **Level Ladder to 30 + 4 Crops.** Strawberry (Lv 4), Sugarcane (Lv 8), Cotton (Lv 12), Sunflower (Lv 15); every level 2–30 unlocks ≥1 item/perk. | T: monotonic XP curve & non-empty `LEVEL_UNLOCKS` per level. |
| S4.2 | **Zone Identity & Perennial Fruit Trees.** South Meadow (livestock), Pasture Clearing (large pens), West Orchard Terrace (Apple & Cherry regrowing trees) + camera reveal celebration. | T: perennial regrow cycles & zone bounds. |
| S4.3 | **30-Day Economy Simulation (`economy.sim.test.ts`).** 3 archetypes (casual, engaged, minigame-heavy) asserting pacing targets (Lv 3 session 1, Lv 6 day 1, Lv 12 day 7, Lv 20 day 21, Lv 25+ day 30), no deadlocks, strict solvency. | Simulation green. |
| S4.4 | **Balance Tuning Pass.** Adjust costs/timers/rewards until all simulation assertions pass. | — |
| S4.5 | **Sprint 4 Bug Bash & Tag `sprint-4-complete`.** | — |

### Sprint 5 — Full Mini-Game Hub & 20× Rainstorm Boost
| ID | Task | Acceptance Criteria & Tests |
|---|---|---|
| S5.1 | **Rain Catcher (10s reflex)** + pure logic tests + E2E hook. | Logic & E2E green. |
| S5.2 | **Well Pump Rhythm (10s timing)** + pure logic tests + E2E hook (retire `Bucket Splash` placeholder so 6/6 tiles are playable). | Logic & E2E green. |
| S5.3 | **Stub `AdProvider` & Geo/RPM Scaling.** Clean pre-roll/rewarded video mock (5s overlay, zero Google ad SDKs), Tier 1/2/3 water caps (`<= 0.80 / 0.41 / 0.18 W`), optional 2× post-game video token. | T: unverified 2× rejected, tier caps enforced. |
| S5.4 | **Server-Authoritative 20× Rainstorm Boost (Speed-Only).** Shared `effectiveElapsed(start, now, boostWindows)` across crops/animals/stations (30m stackable to 8h, zero extra HG/Water), 3D rain particles + HUD timer. | T: overlap/partial/cap boost math; yield/HG unchanged. |
| S5.5 | **Minigame Meta & Bug Bash 5 (`sprint-5-complete`).** Personal bests, first-play-of-day Bucks bonus, daily featured game. | — |

### Sprint 6 — Living Valley
| ID | Task | Acceptance Criteria & Tests |
|---|---|---|
| S6.1 | **Decor Shop & Farm Beauty Score.** Instanced 1×1 decor + up to `+10% XP` beauty bonus + Scarecrow crow protection. | T: beauty calc, cap, placement validation. |
| S6.2 | **Villager Visitors.** 2.5D sticker NPCs at homestead gate with requests (max 3 waiting). | T: spawn schedule, reject/replace, rewards. |
| S6.3 | **Roadside Stand.** List up to 4 stacks (`±50%` price range), deterministic server-evaluated NPC buyers. | T: price bounds, sale timing, cancel refund. |
| S6.4 | **Diegetic World Events.** Passing Rain Cloud (free non-backed water), Traveling Merchant (2h rare stock), Crow Raid (20s tap defense). | T: event scheduler & outcomes. |
| S6.5 | **Real-Time Day/Night & Atmosphere (D4).** Local clock day/sunset/night + "Lock to Day" toggle, night lantern glow, fireflies. | FPS gate. |
| S6.6 | **Sprint 6 Bug Bash & Playtest D (`sprint-6-complete`).** | — |

### Sprint 7 — Retention & Cozy Meta
| ID | Task | Acceptance Criteria & Tests |
|---|---|---|
| S7.1 | **Offline Summary Modal.** Server-computed digest from timestamps ("While you were away"). | T: fake-clock digest test. |
| S7.2 | **Harvest Wheel.** Free every 4h + 3 ad spins/day, crypto RNG, visible odds, EV `<= 60%`. | T: EV math, cooldown, seeded RNG distribution. |
| S7.3 | **Mystery Crates.** Farm Bucks only, visible drop table, 15-crate pity guarantee. | T: pity guarantee test. |
| S7.4 | **Farmer Cosmetics.** Hat/shirt palettes + custom farm name sign unlocked via achievements/streaks. | — |
| S7.5 | **Sprint 7 Bug Bash (`sprint-7-complete`).** | — |

### Sprint 8 — Monetization & Payout Rails (Stubbed S2S, SPEC M5–M6)
| ID | Task | Acceptance Criteria & Tests |
|---|---|---|
| S8.1 | **Offerwall/Survey Adapters & S2S Mock.** Torox/Lootably/TimeWall/CPX/BitLabs interfaces + local simulator, Water-only credits (`~220 W/$1`), HMAC + `transaction_id` dedupe, 14-day `pending_gold` (`>$0.50`). | T: bad HMAC, replay, pending clearance. |
| S8.2 | **Local Account Binding.** Email + password hashed with `crypto.scrypt`, required before offer credit or cashout. | T: auth tests. |
| S8.3 | **Cashout Queue & 24h Circuit Breaker.** Atomic withdrawal ledger (`$1` crypto / `$5` PayPal-GC), dev-gated admin queue, auto-pause at `24h Withdrawals > 0.60 * 24h Revenue`. | T: breaker trigger & concurrent double-spend prevention. |
| S8.4 | **Sprint 8 Bug Bash + Full Solvency Sim (`sprint-8-complete`).** | — |

### Sprint 9 — Polish, Performance, Stretch & v1.0 Ship
| ID | Task | Acceptance Criteria & Tests |
|---|---|---|
| S9.1 | **Title Screen & Flow.** Main menu, profile selector/creator, loading tips, How-to-Play guide. | E2E: cold start → play. |
| S9.2 | **Responsive Mobile UX Pass.** `390×844`, `768×1024`, `1440×900` screenshots, `>= 44px` tap targets, `>= 20px` ad gutter, zero HUD overlap. | Screenshots verified. |
| S9.3 | **Performance & Memory-Leak Pass.** Code-split minigames, instancing audit, open/close 20× `renderer.info` leak test, `>= 55 FPS`. | Automated E2E perf test. |
| S9.4 | **Accessibility.** Keyboard shortcuts (`1–9`, `E`, `Esc`), shape+color status icons, `prefers-reduced-motion`, ARIA labels. | — |
| S9.5 | **Lv 1→10 Golden-Path Regression E2E.** Full playthrough touching every core system + economy sim, zero console errors. | Green. |
| S9.6 | **Optional Stretch (D3).** Dock Fishing minigame + 7-day Seasonal Event framework. | Logic & E2E green. |
| S9.7 | **Final Docs & `v1.0.0` Local Tag.** Update README, SPEC, PROGRESS, `.env.example`, tag `v1.0.0`. | Clean working tree. |

---

## 5. Locked Decisions

| # | Decision | Status | Resolution |
|---|---|---|---|
| **D1** | Allow **free water** (rain barrel, daily rewards, rain cloud events) protected by the backed-water solvency ledger? | **Locked** | **Yes.** HG stays revenue-backed via `backed_water_spent`, so Zero Free Fiat holds. |
| **D2** | Monetization providers in v1.0: stub-only vs live keys? | **Locked** | **Stub-only** for v1.0. Real provider keys added later. |
| **D3** | Include stretch items (Dock Fishing, Seasonal Events)? | **Locked** | Included as optional tasks (`S9.6`) after `S9.5`. |
| **D4** | Real-time day/night tied to clock vs manual cycle? | **Locked** | Real-time local clock, with a "Lock to Day" option. |

> Suggested loop kickoff prompt (paste with `/goal`): *"Execute GAMEPLAY_PLAN.md using the Agent Loop Protocol in section 3. Start at PROGRESS.md 'Next Task'. Do not stop until Sprint 9 is complete or every remaining task is BLOCKED with a reason."*
