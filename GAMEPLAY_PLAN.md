# ValleyYield — Gameplay Completion Plan (Agent-Loop Edition)

Goal: take ValleyYield from "tech demo with a crop loop" to a **finished, fun, cozy farming game**, executed by an autonomous agent loop that implements → tests → verifies in browser → bug-sweeps → commits → moves on.

---

## 1. Diagnosis — Where the Game Stands Today

### What already works (baseline: `npm run typecheck` ✅, `npm test` ✅ 33 tests)
- 3D valley (toon shading, outlines, day/sunset/night, sticker farmer), wooden HUD, graphics drawer.
- Server-authoritative crops: buy seeds, plant, water, grow, harvest, wither, compost (7 crops, Lv 1–10).
- Woodcutting + woodpile, shed upgrades, barn repair, zone unlock, plot/sprinkler purchase, edit-mode layout save.
- Truck order board (6–9 slots, premium HG orders), weekly boat contract, auto-harvest/auto-plant.
- 4 playable client minigames (Crow Shooter, Whack-a-Mole, Farm Memory, Crop Crush).

### Why it is not fun yet
| Gap | Effect on player |
|---|---|
| **No goals / onboarding** — no tutorial, quests, or "what next" | Player lands on a farm with 6 water, 5 seeds and no direction. Quits within minutes. |
| **Single production layer** — only crops → sell / orders | No decisions, no chains, no juggling. The heart of Hay Day (crops → feed → animals → crafted goods → orders) is missing. |
| **Hollow unlocks** — barn repair unlocks nothing, zones only add space, level cap 10 | Progress feels pointless; long-term goals stop at ~day 2. |
| **Water starvation** — water only from minigames, zero passive source | Farm stalls constantly; the farm becomes a chore gate in front of minigames. |
| **No juice** — no farm SFX/music, no floating rewards, no level-up moment, no ready indicators | Actions feel like spreadsheet edits. |
| **No reason to return** — no daily rewards, offline summary, events, visitors | No habit loop. |
| **Static world** — no decor, no NPCs, no events | Valley looks pretty but feels empty. |

### Bugs / exploits found during survey (fix first)
1. **P0 – Infinite free water:** `rain_catcher` and `well_pump` thumbnails in `WellMinigameModal.tsx` run a fake loader that calls `completeWellMinigame` with no gameplay. Server `completeWellMinigame` has **no round token, no daily cap, no cooldown, no min duration**, and trusts the client score. Repeated clicks mint unlimited Water, and through farming, Harvest Gold.
2. **P1 – Hard-coded cap label** `"Cap: 0 / 15 Today"` (`WellMinigameModal.tsx`).
3. **P1 – Error responses return HTTP 200:** `zones/unlock` without `zoneId` and invalid boat `crateIndex` (`app.ts`).
4. **P2 – Hotbar hard-codes 3 seed types**, so higher-tier crops are not quick-selectable.
5. **P2 – `PROGRESS.md` is out of sync**: it says M3 is "ready to plan", but orders, boat, sprinklers, auto-farm, edit mode and minigames already exist. `/api/health` still reports `milestone: 'M2'`.
6. **Process – no git commits exist**, so there is no rollback point for an autonomous loop.

---

## 2. Design Pillars (every task must serve at least one)
1. **Always a next goal**: the player can see 1 short goal (<5 min), 1 medium goal (<1 h) and 1 long goal (days) at all times.
2. **Meaningful chains**: most valuable items need 2–3 production steps, and orders force tradeoffs.
3. **Tactile feedback**: every confirmed server action gets sound, motion, and a number.
4. **Cozy, not punishing**: decay exists but is forgiving and clearly telegraphed, and there is never a dead end without water.
5. **Solvency invariant is sacred**: HG minted ≤ 2.18 × revenue-backed water, enforced on the server and covered by tests.

---

## 3. The Agent Loop Protocol

Every iteration follows this exact loop. No task is "done" until all gates pass.

```mermaid
flowchart TD
    A["Read PROGRESS.md: Bug Queue + Next Task"] --> B{"Open P0/P1 bug?"}
    B -- yes --> C["Fix bug + regression test"]
    B -- no --> D["Load next task card from this plan"]
    D --> E["code-review-graph: impact radius of touched modules"]
    E --> F["Write failing tests: shared + server logic first"]
    F --> G["Implement minimal scope"]
    C --> H["Gates: typecheck, test, e2e"]
    G --> H
    H -- fail --> I{"Attempt count < 3?"}
    I -- yes --> G
    I -- no --> J["Mark BLOCKED in PROGRESS.md with reason, move to next independent task"]
    H -- pass --> K["Browser verify: desktop 1440 + mobile 390x844, zero console errors, screenshot"]
    K --> L["5-min bug sweep: checklist in section 6"]
    L --> M["Log new bugs to Bug Queue with P0/P1/P2"]
    M --> N["Update PROGRESS.md + build_or_update_graph_tool"]
    N --> O["git commit locally: feat(P3.4): ... (never push)"]
    O --> A
```

### Rules for the loop
- **Bug priority**: P0 (exploit, crash, data loss, solvency break) is fixed immediately. P1 (broken feature) is fixed before the next task. P2 (cosmetic, minor) is batched at the phase-end Bug Bash.
- **Scope lock**: implement only the task card. If you find scope creep, log it as a new task in `PROGRESS.md` → "Discovered Work".
- **New features go into new modules.** Do not grow `App.tsx` (58 KB) or `FarmRepository.ts` (85 KB) further. Add new repositories (`QuestRepository`, `ProductionRepository`, `AnimalRepository`) and new components, and wire them in with thin glue.
- **Server first**: shared pure logic + tests → repository + tests → route → client API → UI.
- **Every balance mutation** runs in `BEGIN IMMEDIATE`, writes a `ledger_events` row, and has a test for insufficient funds, bad input (negative/NaN/huge), and the happy path.
- **Phase gate**: at the end of each phase, run the Bug Bash + the phase playtest script, then tag a local commit `phase-N-complete`.
- **PROGRESS.md format** (the loop maintains this):
  ```
  ## Next Task: P3.4
  ## Bug Queue
  - [ ] P1 BUG-012: Coop feed button stays disabled after refill (found in P3.5)
  ## Task Checklist
  - [x] P0.1 ... (commit abc123)
  ## Blocked
  ## Discovered Work
  ```

### Test layers (built in Phase 0, used thereafter)
| Layer | Tool | Must cover |
|---|---|---|
| Shared pure logic | Vitest | Timers, boost math, recipes, embedded water, reward formulas, quest evaluation |
| Server repository/routes | Vitest + Fastify `inject`, temp SQLite | Every endpoint: happy, insufficient, invalid, idempotency/race |
| Economy simulation | Vitest, seeded RNG + fake clock | 30-day bot playthrough: pacing targets + solvency invariant |
| E2E | Playwright (local install) | Golden path + per-feature smoke, fails on any console error |
| Visual | Browser subagent / Playwright screenshots | Desktop + mobile per UI task |

---

## 4. Phases & Task Cards

Each card lists **acceptance criteria (AC)** and **required tests (T)**. Order is the dependency order.

### Phase 0 — Foundation, Exploit Fixes & Test Harness
| ID | Task | AC / T |
|---|---|---|
| P0.1 | **Git baseline + PROGRESS resync.** Initial local commit. Rewrite `PROGRESS.md` into the loop format and record the features that actually exist. Bump the health milestone string. | AC: `git log` shows a baseline commit, and PROGRESS reflects reality. |
| P0.2 | **Minigame session security.** `POST /minigames/start {gameId}` returns `roundId` (server stores `started_at`). `complete` requires `roundId`, enforces a per-game min duration, single-use rounds, 15 rounds/day per profile, a 45 s cooldown, a whitelist of game IDs, and per-game score clamps. Snapshot exposes `minigameRoundsToday` + `nextMinigameAvailableAtMs`. Replace the fake loaders for `rain_catcher`/`well_pump` with "Coming soon" (until P5). The real cap counter and cooldown timer show in the modal. | T: replayed roundId rejected, too-fast rejected, 16th round rejected, cooldown rejected, unknown game rejected. E2E: the cap counter increments. |
| P0.3 | **API input hardening.** Audit every mutating route: proper 400s via `DomainError`, integer/positive/max-bound quantities, unknown crop/item IDs rejected. | T: a table-driven test hits each route with `-1`, `NaN`, `1e9`, and missing fields. |
| P0.4 | **Injectable RNG + clock** in repositories (default `crypto.randomInt` and `Date.now`, seeded/fake in tests). | T: deterministic harvest yields under seed. Production code still uses crypto (grep test bans `Math.random` in server). |
| P0.5 | **Playwright harness**: `npm i -D @playwright/test` with `PLAYWRIGHT_BROWSERS_PATH=0` (browsers stay inside `node_modules`). `npm run e2e` boots the server on a temp DB with dev tools, plus Vite. A shared fixture fails a test on any `console.error`/`pageerror`. Smoke: create profile → plant → water → dev fast-forward → harvest → sell. | AC: `npm run e2e` is green and documented in the README. |
| P0.6 | **Bug Bash 0** + `phase-0-complete` tag. | — |

### Phase 1 — Game Feel & Clarity ("make what exists satisfying")
| ID | Task | AC / T |
|---|---|---|
| P1.1 | **Audio engine** (`apps/web/src/audio/`): procedural WebAudio SFX for plant, water, harvest pop, coin, chop, level-up, UI click, error, order complete. Gentle ambient loop (birds/wind by day, crickets at night) plus a simple chiptune music track. Master/SFX/music sliders + mute, persisted to localStorage, auto-paused on tab hide and during minigames/ads. | T: unit-test the settings store. Browser: no autoplay errors (audio starts on first gesture). |
| P1.2 | **Floating rewards & particles**: on server-confirmed results, projected HTML labels ("+3 Wheat", "+12 XP", "+40 B") and a coin/icon fly-to-HUD-counter animation. Counters tick up. | AC: harvest, sell, chop and order completion all show feedback. Respect reduced-motion. |
| P1.3 | **Crop stage visuals**: 4 growth stages per crop (instanced), dry vs wet soil tint, withered look, mature bob/sparkle. Verify against the existing ValleyWorld code first and only fill the gaps. | Visual check of all 7 crops × stages via the dev inspector. Dispose audit. |
| P1.4 | **Status bubbles + tooltips**: non-interactive sprite icons above plots/trees (needs water / ready / withered / chop ready). The hover/tap tooltip shows the crop name, a live countdown and the wither deadline. HUD shows a "X ready" chip that pans the camera to the ready plots. | E2E: the tooltip countdown decreases. |
| P1.5 | **Level-up moment**: shared `LEVEL_UNLOCKS` table. A modal shows the new level and the unlocked crops/buildings/slots with icons. The XP bar animates. | T: `LEVEL_UNLOCKS` is consistent with crop/building unlock levels (test cross-checks configs). |
| P1.6 | **Smart tap + swipe farming**: the context action auto-picks (empty → seed picker with all unlocked seeds, dry → water, mature → harvest, withered → compost). Drag across plots to water/harvest/plant many. New `POST /plots/batch` runs all actions in one transaction and returns per-plot results. Dynamic hotbar lists unlocked seeds. | T: batch partial failure (shed full mid-batch) is handled atomically per action with the correct results. E2E: swipe-harvest 3 plots. |
| P1.7 | **Helpful errors**: map `DomainError` codes to friendly toasts with a fix action ("Shed full — [Sell] [Upgrade]", "Not enough water — [Well]"). | T: every DomainError code has a message mapping (test enumerates codes). |
| P1.8 | **Settings persistence** for graphics filters, audio and camera preset. | — |
| P1.9 | **Bug Bash 1** + playtest script A (section 6). | — |

### Phase 2 — Goals & Onboarding
| ID | Task | AC / T |
|---|---|---|
| P2.1 | **Quest engine (server)**: shared `QUEST_DEFS` (id, prerequisites, objectives such as `plant:wheat x3`, `harvest:any x10`, `sell`, `chop`, `deliver_order`, `reach_level`, `build:<kind>`, `feed_animal`, `craft:<item>`, plus rewards). New `QuestRepository` with an `emitGameEvent(tx, profileId, event)` hook called **inside existing transactions** by all repositories. `POST /quests/:id/claim` is idempotent. | T: progress increments are atomic with the action, a claim cannot happen twice, and prerequisites gate visibility. |
| P2.2 | **Tutorial chain** (≈10 quests, first ~10 min, reaches Lv 3): plant → water → harvest → sell → buy seeds → chop tree → deliver first truck order → upgrade shed → play a minigame → buy a plot. UI: farmer speech bubble, a pulsing highlight on the target element/world object, skippable, and resumable after reload. Tutorial rewards are generous Bucks/seeds/XP and never HG. | E2E: complete the tutorial from a fresh profile with dev fast-forward. |
| P2.3 | **Quest log + HUD tracker** (top 3 active quests, tap to pan the camera to the target). | Mobile layout check. |
| P2.4 | **Daily tasks + login streak**: 3 rotating daily tasks (server reset at 00:00 UTC, seeded per profile/day), 7-day streak calendar with escalating rewards (Bucks, seeds, decor, and Water per decision D1). | T: day rollover, streak break, double-claim protection with a fake clock. |
| P2.5 | **Achievements (~30) + Farm Almanac** (discovered items, lifetime stats, badges). Achievement rewards include cosmetics (used in P7.4). | T: retroactive evaluation from lifetime counters. |
| P2.6 | **Bug Bash 2** + playtest script B. | — |

### Phase 3 — Production Depth (the Hay Day core)
| ID | Task | AC / T |
|---|---|---|
| P3.1 | **Item registry**: shared `ITEM_DEFS` (key, name, category `crop/seed/feed/animal_product/crafted/material`, shed slots, sell Bucks, icon). Generalize `calculateShedUsed`, sell, orders and inventory UI to any item. Woodpile stays separate. | T: all existing tests still pass, and the shed calc covers new categories. |
| P3.2 | **Embedded water & gold ceiling for crafted goods**: recursive `embeddedWater(item)` = Σ inputs + direct water. `maxGold(item) ≤ 2.18 × embeddedWater`. All HG sale paths use it. | T: property test over every recipe asserts the ceiling. A solvency sim covers chains. |
| P3.3 | **Production building framework**: tables `buildings`, `production_jobs`. New PlacementKinds placed via edit mode + shop "Build" tab. Queue of 2 slots (upgradable to 5 with Bucks/planks). Start a job (consumes inputs atomically), collect when done, timers boost-aware (via P5.4 helper; stub as 1× until then). UI: station modal with recipes, queue, timers, a collect-all button and ready bubbles. | T: concurrency (double-collect), queue full, missing inputs, shed full on collect (job waits). |
| P3.4 | **Feed Mill** (Lv 3, requires the repaired barn): Chicken Feed (wheat+corn… adjusted to early crops), Pig Mash, Sheep Feed, Cow Fodder. | T: recipe table tests. |
| P3.5 | **Animals**: the repaired barn unlocks pens (Coop Lv 3, Pig Lv 5, Sheep Lv 7, Cow Lv 10 per SPEC). Pens hold 3→6 animals (buy each). Tap animal + feed (feed + water) → cycle → collect product. Dormant/Sick after grace, revived with a Recovery Tonic (craftable at the Feed Mill). Low-poly toon animals wander inside pens, sick ones get a visual. | T: full lifecycle, dormant transition timing, tonic revive, and no permadeath. E2E: buy coop → feed → fast-forward → collect eggs. |
| P3.6 | **Crafting stations**: Bakery (Lv 4: bread, corn bread, pumpkin pie), Preserves Kitchen (Lv 6: tomato sauce, carrot juice, berry jam), Loom (Lv 8: wool → sweater, cotton fabric), Dairy (Lv 10: butter, cheese). ~16 recipes total. | T: every recipe is valid against ITEM_DEFS and its unlock level is ≤ the unlock level of all inputs. |
| P3.7 | **Orders & boat use the whole item graph**: the generator picks from unlocked items weighted by level and current production capacity (never requests impossible items). Rebalance rewards. Add order expiry/refresh timer and a "complete 3 orders" streak bonus. | T: generator never picks locked items (fuzz 1,000 seeds × levels). |
| P3.8 | **Materials loop**: Sawmill (wood → planks) and Quarry at the existing mine landmark (stone on a timer, pickaxe tool). Shed tiers 3+, zone unlocks and station upgrades require planks/stone. This gives woodcutting a purpose. | T: upgrade costs validated, insufficient materials rejected. |
| P3.9 | **Bug Bash 3** + playtest script C. | — |

### Phase 4 — Economy, Progression & Balance
| ID | Task | AC / T |
|---|---|---|
| P4.1 | **Backed-water solvency ledger** *(decision D1)*: profile tracks `backed_water_spent` (only revenue-sourced water: ads/minigames/offerwalls) and `gold_minted_total`. Every HG mint checks `gold_minted + amount ≤ 2.18 × backed_water_spent`. If over the limit, the sale is offered in Bucks only. This makes free water sources safe. | T: a sim with large free-water inflow never breaches the ceiling, and cashout min stays unreachable without revenue water (Zero Free Fiat). |
| P4.2 | **Rain Barrel**: passive free water (≈1 W / 20 min, cap 6, upgradable to 12 / 15 min). Collect by tapping the barrel. | T: regen math with the fake clock. |
| P4.3 | **Level ladder to 30** + complete `LEVEL_UNLOCKS` (something new every level). Add 4 crops to fill tiers: Strawberry (Lv 4), Sugarcane (Lv 8), Cotton (Lv 12, for the Loom), Sunflower (Lv 15). | T: every level 2–30 unlocks ≥1 thing, and the XP curve is monotonic. |
| P4.4 | **Zone identity**: South Meadow (animal pen area), Pasture Clearing (large animals, sheep/cow), West Orchard Terrace (fruit trees: apple and cherry, multi-harvest perennials that regrow). Each zone unlock gets a reveal camera move + celebration. | T: fruit tree regrow cycles, zone placement bounds. |
| P4.5 | **Economy simulation & tuning**: `sim/economy.sim.test.ts` runs 3 player archetypes (casual 3×10 min/day, engaged 6×15 min/day, minigame-heavy) for 30 days. Assert the pacing targets below + solvency + no negative balances + shed never deadlocks. Tune config numbers until green. | Pacing targets: Lv 3 in session 1 (~10 min), Lv 6 by day 1, Lv 12 by day 7, Lv 20 by day 21, Lv 25+ by day 30. |
| P4.6 | **Bug Bash 4** + playtest script C (re-run with new balance). | — |

### Phase 5 — Mini-Game Hub & Boosts (SPEC M4)
| ID | Task | AC / T |
|---|---|---|
| P5.1 | **Rain Catcher** (10 s reflex, catch drops in a bucket): pure logic module + tests, matching the existing minigame structure. | T: logic tests. E2E: play a round via the test hook. |
| P5.2 | **Well Pump Rhythm** (10 s timing). | Same. |
| P5.3 | **Stub ad provider interface** (`AdProvider` with `showPreRoll`/`showRewarded`, mock implementation with a fake 5 s video overlay). Geo-tier mock config scales water per SPEC. Optional 2× post-game reward. Cooldown UI. No Google ad SDKs. | T: server rejects a 2× claim without a completed mock ad token, and the tier cap is enforced. |
| P5.4 | **Rainstorm Boost (speed-only)**: shared `effectiveElapsed(start, now, boostWindows)` used by crops, animals and production. 30-min windows stack up to 8 h. 3D rain + HUD timer. | T: boost math edge cases (window overlaps, partial windows, stacking cap). Yield/HG unchanged under boost. |
| P5.5 | **Minigame meta**: personal bests, first-play-of-day Bucks bonus, rotating "featured game" with a cosmetic reward. | — |
| P5.6 | **Bug Bash 5**. | — |

### Phase 6 — Living World
| ID | Task | AC / T |
|---|---|---|
| P6.1 | **Decor shop** (fences, paths, lanterns, scarecrow, flower beds, benches; 1×1 instanced). **Farm Beauty score** gives small bonuses (e.g., +1% XP per 50 beauty, capped at 10%). Scarecrow reduces crow events. | T: beauty calc, bonus cap, layout validation for decor. |
| P6.2 | **Villager visitors**: 2.5D sticker NPCs walk to the farm gate with an item request (Bucks + XP, sometimes a decor reward). Max 3 waiting, spawn timer server-side. | T: spawn schedule, reject-and-replace, reward calc. |
| P6.3 | **Roadside stand**: list up to 4 items at chosen prices (within ±50% of base). NPC buyers purchase over time (server evaluates on read using the deterministic schedule + RNG). | T: price bounds, sale timing, items return on cancel. |
| P6.4 | **World events**: Passing Rain Cloud (waters dry plots for free and counts as non-backed water), Traveling Merchant (rare seeds/decor for Bucks, 2 h window), Crow Raid (tap crows within 20 s or lose 1 crop from an unprotected plot; scarecrows protect). | T: event scheduler, event outcomes server-side. |
| P6.5 | **Atmosphere**: time of day follows real-world local time (option to lock to Day), weekly weather rotation, night lantern glow, fireflies. Verify mobile perf. | FPS gate. |
| P6.6 | *(Stretch)* **Fishing at dock**: timing minigame for fish → Preserves recipes. | — |
| P6.7 | **Bug Bash 6** + playtest script D. | — |

### Phase 7 — Retention & Meta (SPEC M7)
| ID | Task | AC / T |
|---|---|---|
| P7.1 | **Offline summary**: "While you were away" modal (crops ready, withered, animals hungry, jobs finished, boat arrived, visitors). Computed server-side from timestamps. | T: summary from a fake-clock scenario. |
| P7.2 | **Harvest Wheel** (free every 4 h + 3 ad spins/day, EV ≤ 60%, crypto RNG, visible odds). | T: EV computed from the table ≤ cap, spin cooldown, RNG distribution test with seeded RNG. |
| P7.3 | **Mystery crates** (Bucks only, visible drop table, 15-crate pity). | T: pity guarantee. |
| P7.4 | **Cosmetics**: farmer hat/shirt colors, farm name sign, unlocked via achievements/streaks. | — |
| P7.5 | *(Stretch)* **Seasonal event framework**: 7-day event with an event item, a reward track and themed decor. | — |
| P7.6 | **Bug Bash 7**. | — |

### Phase 8 — Monetization Rails (SPEC M5–M6, stubbed providers)
| ID | Task | AC / T |
|---|---|---|
| P8.1 | Offerwall/survey adapter interface + local mock simulator page. Water-only S2S postback route with HMAC + `transaction_id` dedupe + `pending_gold` holds per SPEC. | T: bad signature, replay, pending clearance. |
| P8.2 | Local account binding (email+password hashed with `crypto.scrypt`), required before offer credit/withdrawal. | T: auth tests. |
| P8.3 | Cashout UI + atomic withdrawal ledger + admin review page (dev-gated) + 24 h circuit breaker. | T: breaker trips at 0.60 × revenue, and there is no double-spend under concurrent requests. |
| P8.4 | **Bug Bash 8** + full solvency sim including offer revenue. | — |

### Phase 9 — Polish & Ship
| ID | Task | AC / T |
|---|---|---|
| P9.1 | **Title screen & flow**: main menu, profile select/create, loading screen with tips, credits, How-to-Play. | E2E: cold start → play. |
| P9.2 | **Mobile UX pass** at 390×844, 768×1024, 1440×900: thumb targets ≥44 px, modals scroll, no HUD overlap, 16–24 px ad gutter preserved. | Screenshots for every modal at 3 sizes. |
| P9.3 | **Performance pass**: lazy-load minigames (code split), instancing audit, dispose audit (open/close every modal and minigame 20× and check that `renderer.info` memory is stable), FPS ≥55 on desktop and mobile emulation with shadows/bloom off. | Automated perf test via `renderer.info` in e2e. |
| P9.4 | **Accessibility**: keyboard shortcuts (1–9 hotbar, E edit, Esc close), colorblind-safe status icons (shape + color), reduced motion, aria labels on HUD. | — |
| P9.5 | **Golden-path regression**: e2e plays Lv 1 → Lv 10 with dev fast-forward, touching every system (crops, animals, 2 stations, orders, boat, minigame, quests, daily, decor, wheel). Plus the economy sim. Zero console errors. | Must be green. |
| P9.6 | **Docs**: README (run, play, test), update SPEC/PROGRESS, `.env.example`. Final `v1.0.0` local tag. | — |

---

## 5. Dependency Map

```mermaid
flowchart LR
    P0["P0 Foundation"] --> P1["P1 Game Feel"]
    P0 --> P2["P2 Goals"]
    P1 --> P2
    P2 --> P3["P3 Production"]
    P3 --> P4["P4 Economy & Balance"]
    P0 --> P5["P5 Minigames & Boost"]
    P4 --> P6["P6 Living World"]
    P5 --> P6
    P6 --> P7["P7 Retention"]
    P4 --> P8["P8 Monetization Rails"]
    P7 --> P9["P9 Polish & Ship"]
    P8 --> P9
```

> P5 only depends on P0, so if a P3 task is BLOCKED the loop can pull P5 tasks forward.

---

## 6. Bug Sweep & Playtest Scripts

### Per-task 5-minute sweep checklist
- [ ] Reload the page: state persists and nothing duplicates.
- [ ] Double-click every new button fast: no double spend (server idempotency).
- [ ] Try the action with insufficient resources: friendly error, no state change.
- [ ] Open/close the new modal 5× and check the console (no errors, no warnings flood).
- [ ] Mobile 390×844: the new UI fits, scrolls, and has tappable targets.
- [ ] Existing golden-path e2e still green.

### Phase playtest scripts (run via browser subagent or Playwright with screenshots)
- **A (feel)**: new profile → plant 3 → water → fast-forward → swipe-harvest → sell. Expect sounds, floating numbers, bubbles, and level-up modal.
- **B (onboarding)**: fresh profile completes the tutorial without dev tools except fast-forward. Time it (target ≤ 12 real minutes of interaction).
- **C (production)**: Lv 3 → repair barn → coop → feed mill → chicken feed → eggs → bakery → deliver an order containing a crafted item → boat crate.
- **D (world)**: place decor, see the beauty bonus, serve a visitor, sell at the stand, trigger each world event via the dev inspector.

Each script ends with: console error count = 0, screenshots saved to `scratch/playtests/<phase>/`.

---

## 7. Definition of "Finished Game"
- [ ] A new player knows what to do at every moment (tutorial → quests → dailies → long goals).
- [ ] ≥ 3 production layers (crops → feed/animals → crafted goods) feeding orders, boat, visitors and the stand.
- [ ] 30 levels, each unlocking something. 4 zones with distinct content.
- [ ] Every action has audio + visual feedback. Ready states are visible at a glance.
- [ ] 6 playable minigames with server-enforced caps/cooldowns/round tokens.
- [ ] Daily login, daily tasks, achievements, offline summary, wheel and crates.
- [ ] Solvency invariant enforced on the server and proven by a 30-day simulation.
- [ ] `npm run typecheck`, `npm test`, `npm run e2e` are green, the golden path runs Lv 1→10, and there are zero console errors.
- [ ] Mobile and desktop verified, FPS targets met, no WebGL leaks.

---

## 8. Locked Decisions

| # | Decision | Status | Resolution |
|---|---|---|---|
| **D1** | Allow **free water** (rain barrel, daily rewards, rain cloud events) protected by the backed-water solvency ledger (P4.1)? | **Locked** | **Yes.** HG stays revenue-backed via `backed_water_spent`, so Zero Free Fiat holds. |
| **D2** | Phase 8 monetization: stub-only (mock providers) or wire real provider sandboxes? | **Locked** | **Stub-only** for v1.0. Real provider keys come later. |
| **D3** | Include stretch items (P6.6 Fishing, P7.5 Seasonal events)? | **Locked** | Included as optional tasks after P9.5. |
| **D4** | Real-time day/night tied to the clock vs the current cycle? | **Locked** | Real-time local clock, with a "Lock to Day" option. |

> Suggested loop kickoff prompt (paste with `/goal`): *"Execute GAMEPLAY_PLAN.md using the Agent Loop Protocol in section 3. Start at PROGRESS.md 'Next Task'. Do not stop until section 7 is fully checked or every remaining task is BLOCKED with a reason."*
