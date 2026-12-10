# Project Specification: 3D Browser GPT Farming Game (Working Title: ValleyYield)

## 1. Core Concept & Starting State
A browser-based 3D stylized Play-to-Earn farming game (*Hay Day* meets GPT monetization) where players cultivate crops, chop forest wood, craft feed/seeds, repair buildings, raise animals, and arrange their farm on a *Clash of Clans*-style tile grid. Ad views, skill mini-games, surveys, and offerwalls supply **Water**, powering farm output and a dual-currency economy where verified players redeem earned Hard Currency for real-world payouts while preserving a guaranteed **45%–50% platform gross margin**.

### Starting State (Level 1)
- **Main Farmhouse:** Fixed starter landmark on the central homestead.
- **Unlocked Dirt Plots:** **3 starter dirt plots** (`2×2` tiles each) ready to plant.
- **Starter Resources:** `5` Wheat Seeds, `20` Farm Bucks, `6.0` Water, `0` Wood, `0` Harvest Gold (strictly `<1%` of minimum cashout — Zero Free Fiat enforced).
- **Broken Barn:** Visible damaged barn landmark near the homestead; unlockable/repairable at **Level 3** for `250 Farm Bucks + 40 Wood`.
- **Starter Shed:** `25` storage capacity (upgradeable with Farm Bucks + Wood).
- **Choppable Pine Forest:** Western/fringe pine trees that yield Wood on server-tracked respawn timers (no Water cost).
- **Locked Expansions & Animals:** **0 animals unlocked at start**; locked farm zones (South Meadow, Pasture Clearing, West Orchard Terrace) and animal pens unlock via Level + Farm Bucks + Wood.

---

## 2. Visual Direction, Art Style & UI
- **3D Scene (Reference HTML Match):** Low-poly Three.js (`0.162.0`) valley using 4-step quantized cel-shaded `MeshToonMaterial`, nearest-neighbor procedural pixel textures + subtle bump maps, inverted-hull `BackSide` ink outlines, dynamic **Day / Sunset / Night** lighting + **Rainstorm** particles, subtle world animations (swaying crops/trees, rotating windmill sails & watermill wheel, scrolling river/waterfall, chimney smoke, campfire/furnace embers, fireflies), and the **roaming camera-facing 2.5D white-sticker SVG farmer avatar**.
- **HUD Style:** Cozy wooden Stardew/PS1-styled 2D HTML/CSS overlay (`Silkscreen` display font + `Inter` body font) rendered over the `<canvas>`, with responsive mobile thumb-tap targets.
- **Visual Filter Toggles:** Collapsible **Settings / Graphics** drawer allowing players to toggle:
  - **Outlines** (inverted-hull ink borders)
  - **PS1 Pixelation & Color Quantization** (`ShaderPass`)
  - **Depth of Field** (`BokehPass` — **defaults to OFF on mobile viewports `<768px`**, user-toggleable)
  - **Bloom** (`UnrealBloomPass` — **defaults to OFF on mobile viewports `<768px`**, user-toggleable)
  - **Shadows** (`PCFSoftShadowMap` — auto-capped/disabled on `<768px` mobile viewports, user-toggleable)
  - **HUD Visibility**
- **Ad Layout (Non-Intrusive):**
  - Desktop (`>=1024px`): 1 sidebar skyscraper (`300x600` or `160x600`) + 1 top/bottom leaderboard (`728x90`), separated from the interactive `<canvas>` by `>=20px` padding.
  - Mobile (`<768px`): 1 sticky bottom anchor (`320x50`) only. No surrounding 4-sided banners.
  - Never reward users for closing pop-ups.

---

## 3. Clash of Clans-Style Tile Grid & Edit Mode
- **Logical Tile Grid (Grid-First from M1 & M2):** Invisible coordinate grid (`TILE_SIZE = 2.0` world units, shared `gridToWorld` / `worldToGrid` helpers in `packages/shared`) spanning the valley. All starter dirt plots (`2×2` tiles), Main Farmhouse, Broken Barn, Starter Shed, Forest trees, and landmarks **must snap to `TILE_SIZE = 2.0` starting in M1**, and **M2's SQLite schema** must include `(grid_x, grid_z, footprint_w, footprint_d, rotation, zone_id)` columns from day one. Only the interactive **Edit Mode UI** waits until M3.
- **Fixed World Landmarks vs. Buildable Zones:**
  - Scenic landmarks (Main Farmhouse, Barn foundation, Western Pine Forest, River/Waterfall/Dock, Quarry/Mine, Windmill Hill, Market Square) frame **unlockable buildable farm zones** (Starter Yard, South Meadow, Pasture Clearing, West Orchard Terrace).
- **Placeable Footprints:**
  - Dirt Plot: `2×2` tiles (`4.0×4.0` world units, matching the reference modular furrow plots)
  - Shed / Crafting Stations (Seed Bench, Feed Mill): `2×2` tiles
  - Animal Pens (Chicken Coop, Pig Pen, Sheep Pasture, Cow Stall): `2×2` to `3×3` tiles
  - Sprinklers & Farm Decor (fences, lanterns, paths, scarecrows): `1×1` tile
- **Dedicated Edit Mode:**
  - Toggleable **Edit Mode** displays crisp tile grid lines across unlocked zones and dims/locks non-editable landmarks.
  - Players can **pick up, move** (green valid / red collision preview), **rotate 90°**, **stash** items into a temporary Edit Tray, and **place** new plots/pens/decor.
  - Clicking **Save Layout** submits the updated placement array to the server, which atomically validates item ownership, unlocked zone bounds, and non-overlapping footprints before persisting.

---

## 4. Hybrid Dual-Currency & Profitability-First Water Economy
### Accounting Peg & Solvency Target
- **Peg:** `1,000 Harvest Gold (HG) = $1.00 USD` (`1 HG = $0.001`).
- **Solvency Rule:** Total Harvest Gold minted from all Water-backed actions must stay at **≤ 50%–55%** of verified realized ad/offerwall revenue (guaranteeing **45%–50% gross margin**).

### Currencies & Resources
1. **Farm Bucks (Soft Currency — Non-Withdrawable):**
   - **Sources:** Mini-game completion bonuses, daily login streaks, wood/compost tasks, selling produce for Bucks, or **converting Harvest Gold → Farm Bucks at a 1.25× reinvestment bonus** (reduces cashout liability while accelerating farm expansion).
   - **Sinks:** Purchasing new Dirt Plots, Seeds, Shed upgrades, Broken Barn repair, Animal Pens, Crafting Stations, Land Zone expansions, and Decor.
2. **Harvest Gold (Hard Currency — Cashout-Eligible):**
   - **Sources (No Double-Credit):** Earned **ONLY** by selling/harvesting **Water-backed crops** and **Water+Feed-backed animal goods**. Offerwalls and surveys credit **Water ONLY** (never both Water and direct Harvest Gold for the same revenue event), which players convert into Harvest Gold through farming.
   - **Pending vs. Available Split:** Harvest Gold generated from Water sourced via high-value Offerwalls (`>$0.50`) is tagged into `pending_gold` for **14–30 days** (cannot be cashed out until clearance, though players may convert it to Farm Bucks at 1.25× immediately to grow faster).
3. **Water (Primary Revenue-Backed Fuel):**
   - Required to water planted crops, water/feed animals, and brew Recovery Tonics.
   - **Video Ad Economics & Geo/RPM Scaling:** Against the fixed `1,000 HG = $1.00` peg and `2.18 HG/W` endgame efficiency ceiling, keeping payout share `<= 50%` caps a single `$0.0035` Tier-1/blended video view (`1.75 HG` max payout budget) at **`<= 0.80 W`** (`0.80 × 2.18 = 1.744 HG <= 1.75 HG`). Video-ad Water rewards scale dynamically by user geo/RPM tier using `maxWaterPerView = (realizedRevenuePerView * 0.50) / 2.18`:
     - **Tier 1 (`$0.0035`/view):** `<= 0.80 W/view`
     - **Tier 2 (`$0.0018`/view):** `<= 0.41 W/view`
     - **Tier 3 (`$0.0008`/view):** `<= 0.18 W/view`
   - **Offerwall Baseline:** Offerwalls credit **Water ONLY** at `~220 W` per `$1.00` realized S2S revenue (+ optional non-withdrawable Farm Bucks bonus), keeping maximum downstream Harvest Gold cashout `<= $0.48` (`220 × 2.18 = 479.6 HG`).

---

## 5. Progression Ladders, Storage, Crafting & Decay

### 5.1 Crop Progression Ladder (7 Tiers)
| Tier | Crop | Unlock Lv | Seed Cost (Bucks) | Water Cost | Growth Time | Yield (RNG) | Shed Slots / Unit | Post-Maturity Grace | Effective Max HG / Water |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | **Wheat** | 1 | 5 B | `1.0 W` | 5 min | 2–4 | 1 | 12 h | ~`1.20 HG/W` |
| 2 | **Potato** | 1 | 10 B | `1.5 W` | 15 min | 2–3 | 1 | 16 h | ~`1.33 HG/W` |
| 3 | **Tomato** | 2 | 18 B | `2.0 W` | 30 min | 2–3 | 1 | 18 h | ~`1.44 HG/W` |
| 4 | **Carrot** | 3 | 28 B | `2.5 W` | 60 min | 3–4 | 1 | 24 h | ~`1.54 HG/W` |
| 5 | **Corn** | 5 | 45 B | `3.5 W` | 2 h | 3–5 | 1 | 24 h | ~`1.66 HG/W` |
| 6 | **Pumpkin** | 7 | 80 B | `5.0 W` | 4 h | 2–3 | 2 | 36 h | ~`1.78 HG/W` |
| 7 | **Golden Berry** | 10 | 150 B | `8.0 W` | 8 h | 2–4 | 1 | 48 h | ~`1.91 HG/W` |

*(Yield rolls use server-side `crypto.randomInt`. Sale value scales cleanly so even top-tier crops remain well under the `2.33 HG/W` solvency ceiling.)*

### 5.2 Forest Woodcutting & Broken Barn Repair
- **Pine Forest:** Choppable trees along the western forest yield `2–4 Wood` per chop on a **15-minute server respawn timer** (costs energy/stamina cooldown or short chop timer, **0 Water cost**).
- **Broken Barn:** Starts damaged on the homestead; repairing it (**Lv 3 + 250 Farm Bucks + 40 Wood**) unlocks Animal Husbandry and grants `+15` Shed capacity bonus.

### 5.3 Shed Storage & Upgrades
- All harvested crops, wood, crafted feeds, and animal products occupy Shed slots. Harvesting pauses when the Shed is full (prompting the player to sell, craft, or upgrade).
- **Upgrade Tiers:** `25` (Starter) → `50` (`150 B + 20 Wood`) → `85` (`400 B + 45 Wood`) → `130` (`950 B + 85 Wood`) → `200` (`2,200 B + 140 Wood`).

### 5.4 Hay Day Crafting & Utility Stations
- **Seed Bench (Lv 2):** Convert harvested crops back into seeds (e.g., `1 Tomato + 5 B → 2 Tomato Seeds`), reducing Farm Bucks drain.
- **Feed Mill (Lv 3, after Barn repair):** Combine harvested crops into Animal Feed (`Chicken Feed`, `Pig Mash`, `Sheep Feed`, `Cow Fodder`).
- **Market / Shipping Bin:** Choose at sale time to sell goods for **Harvest Gold** (cashout-eligible) or **Farm Bucks** (1.25× value for faster expansion).

### 5.5 Animal Progression Ladder (Requires Repaired Barn)
| Animal Pen | Unlock Req | Pen Cost | Inputs / Cycle | Cycle Time | Output | Grace Window | Effective Max HG / Total Water |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **Chicken Coop** | Lv 3 + Barn | 300 B + 30 Wood | 1 Chicken Feed + `2.0 W` | 6 h | 2 Eggs | 24 h | ~`1.98 HG/W` |
| **Pig Pen** | Lv 5 + Barn | 700 B + 60 Wood | 1 Pig Mash + `3.5 W` | 12 h | 2 Truffles | 30 h | ~`2.05 HG/W` |
| **Sheep Pasture** | Lv 7 + Barn | 1,400 B + 100 Wood | 1 Sheep Feed + `5.0 W` | 18 h | 2 Wool | 36 h | ~`2.10 HG/W` |
| **Dairy Cow Stall** | Lv 10 + Barn | 2,800 B + 160 Wood | 1 Cow Fodder + `8.0 W` | 24 h | 3 Milk | 48 h | ~`2.18 HG/W` |

*(Because feed crops also consumed Water when grown, total Water invested per animal cycle keeps combined platform payout strictly `<= 54%` of ad/offer revenue.)*

### 5.6 Decay & Dormancy Rules
- **Crops (Wither & Compost):**
  - Newly planted crops must be watered within a **2-hour planting window** or they wither.
  - Mature crops left unharvested past their **Post-Maturity Grace Window** (12h–48h by tier) wither into **Withered Crops**.
  - Players clear withered plots into **Compost**, recovering a small Farm Bucks salvage + 1 basic seed (zero Harvest Gold).
- **Animals (Dormant / Sick State — No Permadeath):**
  - Animals left unfed/unwatered past their grace window (24h–48h) pause production, lose active care streak bonuses, and enter a visually distinct **Dormant / Sick** state.
  - Players revive dormant animals using a **Recovery Tonic** crafted from `1 Animal Feed + 1.0 Water` (preserving expensive pen investments while enforcing active care).

---

## 6. Monetization, Mini-Games, Ad Compliance & Anti-Fraud

### 6.1 Water Mini-Games (Pre-Game + Optional 2× Post-Game)
- **Dedicated Mini-Game Hub:** Sub-12-second one-tap browser games (*Rain Catcher*, *Well Pump Rhythm*, *Crow Scaring*).
- **Loop Flow (Geo/RPM-Scaled):** Mandatory short pre-game video ad (unlocks round) → 10s skill mini-game (Tier-1 baseline `0.55` base to `0.75` high-score Water + Farm Bucks, strictly `<= 0.80 W` for 1 ad view and scaled down for lower geo/RPM tiers) → Optional post-game rewarded video ad to **2× Water (Tier-1 `1.10–1.50 W`, strictly `<= 1.60 W` across 2 views) + 10% active crop growth speedup**.
- **Safe Daily Caps & Anti-IVT Controls (Server-Enforced):**
  - **Daily Cap:** **15 mini-game rounds/day** per account and IP/device cluster (`<=30` video impressions/day), protecting eCPM and funneling heavy earners to Offerwalls/Surveys.
  - **Cooldown:** Mandatory **45–60 seconds** between consecutive video ad requests.
  - **Anti-Cheat & Policy:** Server records `round_started_at` and rejects submissions faster than minimum play duration; game & audio pause during ad playback; tab-blur detection flags backgrounded views; UI rewards **watching** video completion only (never incentivize ad clicks).

### 6.2 20× Rainstorm Boost (Speed-Only Solvency Lock)
- Watching 1 rewarded video ad activates a **20× Crop & Animal Growth/Production Speed Boost for 30 minutes** (stackable up to 8 hours).
- **Solvency Lock:** The Rainstorm Boost **ONLY accelerates growth/production timers** — it **never** multiplies Harvest Gold yield per Water and **never** mints free Water, ensuring the `<= 2.18 HG/W` solvency ceiling can never be breached. Triggers 3D rain particles and cozy warm window lights across the valley.

### 6.3 GPT-Compliant Ad, Survey & Offerwall Stack (Stubbed First, S2S-Ready)
> **Policy Red Line:** Google AdSense / Google H5 Games Ads strictly ban rewarding users with cash, crypto, or gift cards. ValleyYield uses **GPT-compliant networks** behind clean provider adapter interfaces (mocked/stubbed locally until live keys are added):
- **Offerwalls (High-Payout Games & CPA):** **Torox**, **Lootably**, **AyeT-Studios / Monlix**
- **Surveys (Global Daily Fill):** **CPX Research**, **BitLabs**, **TheoremReach**
- **Micro-Tasks & Incentivized Web Video:** **TimeWall**, **HideoutTV / PixelPointTV**, **Adsterra / Adsgram**

### 6.4 Anti-Fraud, Payouts & Circuit Breaker
- **Auth & Onboarding:** Instant local guest/profile play; seamless account binding required before first offerwall credit or withdrawal.
- **Fraud Defense:** Block VPN/proxy/datacenter IPs at signup and cashout; 1 account per IP/device fingerprint; HMAC-verified & `transaction_id`-deduplicated S2S postbacks; manual withdrawal review queue at launch.
- **Payout Thresholds:** `$1.00` minimum (`1,000 HG`) via micro-crypto rails (FaucetPay / Polygon USDC / LTC); `$5.00` minimum (`5,000 HG`) for PayPal / Gift Cards (small-payout processor fees passed through or tiered by region).
- **Global 24h Circuit Breaker:** Automatically pauses withdrawal approvals and raises an admin alert if `24h Total Withdrawals > 0.60 × 24h Verified Ad/Offer Revenue`.

---

## 7. Local Execution & Dev Testing Tools
- **One-Click Local Launcher:** `run.bat` (and root `npm run dev`) starts the Fastify API + Vite frontend in a single flow and opens the browser automatically.
- **Local Persistence & SQLite Atomicity:** SQLite database stored inside `./data/valleyyield.db` via a clean repository interface built for straightforward PostgreSQL migration. Enables `PRAGMA journal_mode = WAL;` + `PRAGMA foreign_keys = ON;` and wraps every balance, ledger, inventory, harvest, crafting, and layout mutation in `BEGIN IMMEDIATE` transactions.
- **Dev Profile Inspector (Dev-Only):** Gated behind `NODE_ENV=development` + `DEV_TOOLS=true`; allows creating, switching, resetting, or deleting local profiles and live-editing Water, Farm Bucks, Harvest Gold, Wood, Level, Shed Capacity, and active crop/animal/boost timers during testing.

---

## 8. Milestone Roadmap (M1–M7)
- **M1:** Monorepo scaffold (`apps/web`, `apps/server`, `packages/shared`), `run.bat` + `npm run dev` auto-launch, `TILE_SIZE = 2.0` grid coordinate foundation, Three.js 3D Valley matching reference HTML (4-step cel-shaded pixel textures, outlines, Day/Sunset/Night cycle, roaming 2.5D sticker farmer, grid-snapped starter 3 plots + Broken Barn + Starter Shed + Forest), Wooden PS1 HUD, Visual Filter toggles (`DoF` & `Bloom` defaulting OFF on `<768px` mobile), and ad layout placeholders.
- **M2:** Fastify + SQLite (`WAL` + `BEGIN IMMEDIATE`) server-authoritative backend with `(grid_x, grid_z, footprint_w, footprint_d, rotation, zone_id)` placement columns, persistent local player profiles, Dev Profile Inspector, server-tracked planting/watering/harvesting timers, and crop decay/compost salvage — plus Forest woodcutting, Shed storage upgrades, and Broken Barn repair (splittable into **M2a** core backend/crops/profiles and **M2b** woodcutting/shed/barn if needed to keep diffs clean).
- **M3:** Interactive *Clash of Clans*-style Edit Mode UI (grid overlay, pick up/move/rotate/stash + server-validated atomic layout save), unlockable farm zones, *Hay Day* crafting (Seed Bench, Feed Mill, Market/Shipping Bin with 1.25× Gold→Bucks bonus), and Animal Husbandry (Coop/Pig/Sheep/Cow + Dormant/Sick revival).
- **M4:** Dedicated Mini-Game Hub (*Rain Catcher*, *Well Pump Rhythm*, *Crow Scaring*), stubbed Pre-Game/Post-Game 2× ad hooks with geo/RPM-scaled Water (`<= 0.80 W/view` Tier-1), server-enforced `15/day` cap + `45–60s` cooldown + `round_started_at` anti-cheat, and speed-only 20× Rainstorm Boost with 3D rain particles.
- **M5:** GPT-safe Offerwall/Survey provider adapters & local mock simulators (Torox, Lootably, TimeWall, CPX Research, BitLabs), Water-only S2S postback credits (`~220 W/$1.00`) with HMAC + `transaction_id` idempotency, 14-day `pending_gold` ledger tracking for `>$0.50` offerwall Water, VPN/rate-limit middleware, and full deterministic solvency unit test suite.
- **M6:** Cashout UI & atomic withdrawal ledger (`$1` crypto / `$5` PayPal-GC), guest-to-account binding, Admin Withdrawal Review Queue, 24h Global Circuit Breaker, and PostgreSQL migration/deployment configuration.
- **M7 (Post-Core Retention & Lite RNG):** Harvest Wheel (4h free + 3 ad spins/day, EV `<=60%`), Mystery Seed/Animal Crates (Farm Bucks only, visible drop table & 15-crate pity counter), and Diegetic 3D World Events (Passing Rain Cloud, Traveling Merchant).

---

## 9. v1.0.0 Shipped Implementation Status
All Phase 0 and Sprints 1–9 milestones from `GAMEPLAY_PLAN.md` (`S1.1`–`S9.7`) are implemented locally using stubbed GPT partner adapters (`StubAdProvider`, local offerwall HMAC simulators, and manual dev-gated payout review queue), verified with shared/server/web Vitest suites and Playwright E2E regression tests (`smoke`, `sprint1`–`sprint9`).
