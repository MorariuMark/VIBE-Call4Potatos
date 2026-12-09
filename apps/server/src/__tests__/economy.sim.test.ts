import {
  ANIMAL_PEN_DEFS,
  BARN_REPAIR_CONFIG,
  BUILDING_DEFS,
  CROP_CONFIGS,
  FARM_ZONES,
  MAX_GOLD_PER_WATER,
  ORCHARD_MAX_TREES,
  ORCHARD_TREE_DEFS,
  RAIN_BARREL_TIERS,
  SHED_UPGRADE_TIERS,
  getDirtPlotCostBucks,
  type AnimalPenKind,
  type BuildingKind,
  type CropId,
  type PlotBatchAction,
  type ProfileSnapshot,
  type ZoneId,
} from '@valleyyield/shared';
import { describe, expect, it } from 'vitest';
import { openSqliteDatabase } from '../db/sqlite.js';
import { AnimalRepository } from '../repositories/AnimalRepository.js';
import { FarmRepository } from '../repositories/FarmRepository.js';
import { MinigameRepository } from '../repositories/MinigameRepository.js';
import { OrchardRepository } from '../repositories/OrchardRepository.js';
import { PlotBatchRepository } from '../repositories/PlotBatchRepository.js';
import { ProductionRepository } from '../repositories/ProductionRepository.js';
import { QuestRepository } from '../repositories/QuestRepository.js';
import { RainBarrelRepository } from '../repositories/RainBarrelRepository.js';
import { WorkshopRepository } from '../repositories/WorkshopRepository.js';
import { createSeededRuntime } from '../runtime.js';

type Archetype = 'casual' | 'engaged' | 'minigame_heavy' | 'zero_minigame_control';

interface ArchetypeConfig {
  name: Archetype;
  sessionsPerDay: number;
  minigamesPerDay: number;
  maxTargetPlots: number;
  chopTrees: boolean;
  useProductionAndOrchard: boolean;
  seed: number;
}

interface SimDayMetrics {
  day: number;
  level: number;
  xp: number;
  bucks: number;
  harvestGold: number;
  goldMintedTotal: number;
  backedWaterSpent: number;
}

function run30DaySimulation(cfg: ArchetypeConfig): {
  session1Level: number;
  days: SimDayMetrics[];
  finalSnapshot: ProfileSnapshot;
} {
  const db = openSqliteDatabase(':memory:');
  try {
    const t0 = 1_700_000_000_000;
    const runtime = createSeededRuntime(cfg.seed, t0);
    const farmRepo = new FarmRepository(db, runtime);
    const batchRepo = new PlotBatchRepository(db, farmRepo, runtime);
    const barrelRepo = new RainBarrelRepository(db, farmRepo, runtime);
    const minigameRepo = new MinigameRepository(db, farmRepo, runtime);
    const questRepo = new QuestRepository(db, farmRepo, runtime);
    const prodRepo = new ProductionRepository(db, farmRepo, runtime);
    const animalRepo = new AnimalRepository(db, farmRepo, runtime);
    const workshopRepo = new WorkshopRepository(db, farmRepo, runtime);
    const orchardRepo = new OrchardRepository(db, farmRepo, runtime);

    let snap = farmRepo.createProfile(`Sim_${cfg.name}`, t0);
    let session1Level = snap.level;
    const days: SimDayMetrics[] = [];

    const safe = (fn: () => void) => {
      try {
        fn();
      } catch {
        // Expected capacity/resource/cooldown boundaries during greedy play
      }
    };

    const claimAllReadyQuests = () => {
      safe(() => {
        if (snap.quests.dailyStreak.canClaimToday) {
          snap = questRepo.claimDailyStreak(snap.id, runtime.now()).profile;
        }
      });
      for (const q of [...snap.quests.tutorial, ...snap.quests.daily, ...snap.quests.achievements]) {
        if (q.completed && !q.claimed) {
          safe(() => {
            snap = questRepo.claimQuest(snap.id, q.questId, q.periodKey, runtime.now()).profile;
          });
        }
      }
    };

    const sellExcessShedItems = (reserveRatio = 0.72) => {
      if (snap.shedUsed < snap.shedCapacity * reserveRatio) return;
      for (const [key, qty] of Object.entries(snap.inventory)) {
        if (qty <= 0 || key.startsWith('seed:') || key.startsWith('mat:') || key.startsWith('feed:')) {
          continue;
        }
        // Keep >= 4 of raw crops & fruits so Truck Orders and Crafting Stations stay active
        const reserve = key.startsWith('crop:') || key.startsWith('fruit:') ? 4 : 1;
        const sellQty = Math.max(0, qty - reserve);
        if (sellQty <= 0) continue;
        const useGold = snap.farmBucks >= 450 && snap.goldMintBudgetRemaining > 0.5;
        safe(() => {
          snap = farmRepo.sellItem(
            snap.id,
            key,
            sellQty,
            useGold ? 'gold' : 'bucks',
            runtime.now(),
          );
        });
      }
    };

    const pickCropForDuration = (targetGrowthMaxSec: number, plotSlots: number): CropId => {
      const unlocked = (Object.values(CROP_CONFIGS) as Array<(typeof CROP_CONFIGS)[CropId]>)
        .filter((c) => c.unlockLevel <= snap.level)
        .sort((a, b) => b.xpPerHarvest - a.xpPerHarvest);
      const waterBudgetPerPlot = snap.water / Math.max(1, Math.min(plotSlots, 4));
      const exactFit = unlocked.find(
        (c) =>
          c.growthSeconds <= targetGrowthMaxSec &&
          c.waterCost <= waterBudgetPerPlot &&
          (snap.farmBucks >= c.seedCostBucks || (snap.inventory[`seed:${c.id}`] ?? 0) > 0),
      );
      if (exactFit) return exactFit.id;
      const affordable = unlocked.find(
        (c) =>
          snap.water >= c.waterCost &&
          (snap.farmBucks >= c.seedCostBucks || (snap.inventory[`seed:${c.id}`] ?? 0) > 0),
      );
      return affordable ? affordable.id : 'wheat';
    };

    const runFarmCycle = (preferredGrowthSec: number) => {
      snap = farmRepo.getProfileSnapshot(snap.id, runtime.now());

      // Compost withered & harvest mature plots in a batch
      const harvestOrCompost: PlotBatchAction[] = [];
      for (const pl of snap.plots) {
        if (pl.stage === 'mature') harvestOrCompost.push({ plotId: pl.plotId, action: 'harvest' });
        else if (pl.stage === 'withered') harvestOrCompost.push({ plotId: pl.plotId, action: 'compost' });
      }
      if (harvestOrCompost.length > 0) {
        safe(() => {
          snap = batchRepo.runBatch(snap.id, harvestOrCompost, runtime.now()).profile;
        });
      }

      sellExcessShedItems(0.7);

      // Buy seeds and plant empty plots only up to what we can water so crops don't wither dry
      const emptyPlots = snap.plots.filter((p) => p.stage === 'empty');
      if (emptyPlots.length > 0 && snap.water >= 1.0) {
        const cropId = pickCropForDuration(preferredGrowthSec, emptyPlots.length);
        const maxWaterable = Math.max(1, Math.floor(snap.water / CROP_CONFIGS[cropId].waterCost));
        const plantCount = Math.min(emptyPlots.length, maxWaterable);
        const owned = snap.inventory[`seed:${cropId}`] ?? 0;
        const needBuy = Math.max(0, plantCount - owned);
        if (needBuy > 0) {
          const maxAffordable = Math.floor(
            snap.farmBucks / CROP_CONFIGS[cropId].seedCostBucks,
          );
          const toBuy = Math.min(needBuy, maxAffordable, 20);
          if (toBuy > 0) {
            safe(() => {
              snap = farmRepo.buySeeds(snap.id, cropId, toBuy, runtime.now());
            });
          }
        }
        const plantActions: PlotBatchAction[] = emptyPlots.slice(0, plantCount).map((p) => ({
          plotId: p.plotId,
          action: 'plant',
          cropId,
        }));
        safe(() => {
          snap = batchRepo.runBatch(snap.id, plantActions, runtime.now()).profile;
        });
      }

      // Water dry plots
      const dryPlots = snap.plots.filter((p) => p.stage === 'planted_dry');
      if (dryPlots.length > 0) {
        const waterActions: PlotBatchAction[] = dryPlots.map((p) => ({
          plotId: p.plotId,
          action: 'water',
        }));
        safe(() => {
          snap = batchRepo.runBatch(snap.id, waterActions, runtime.now()).profile;
        });
      }
    };

    const runOrdersAndBoat = () => {
      let deliveredAny = false;
      for (const order of snap.truckOrders) {
        if (order.status === 'loading') {
          safe(() => {
            snap = farmRepo.deliverTruckOrder(snap.id, order.id, undefined, runtime.now()).profile;
            deliveredAny = true;
          });
        }
      }
      for (let slot = 0; slot < snap.truckOrders.length; slot++) {
        const order = snap.truckOrders[slot];
        if (!order) continue;
        const canComplete = order.items.every((it) => {
          const owned = it.itemKey === 'wood' ? snap.wood : (snap.inventory[it.itemKey] ?? 0);
          return owned >= it.requiredQty - it.deliveredQty;
        });
        if (canComplete) {
          safe(() => {
            snap = farmRepo.deliverTruckOrder(snap.id, order.id, undefined, runtime.now()).profile;
            deliveredAny = true;
          });
        }
      }
      if (!deliveredAny) {
        const rerollTarget = snap.truckOrders.find((o) => o.status === 'open');
        if (rerollTarget) {
          safe(() => {
            snap = farmRepo.rerollTruckOrder(snap.id, rerollTarget.id, runtime.now());
          });
        }
      }

      if (snap.boatContract.status === 'docked') {
        for (const crate of snap.boatContract.crates) {
          if (crate.filled) continue;
          const owned =
            crate.itemKey === 'wood' ? snap.wood : (snap.inventory[crate.itemKey] ?? 0);
          if (owned >= crate.requiredQty - crate.deliveredQty) {
            safe(() => {
              snap = farmRepo.loadBoatCrate(snap.id, crate.crateIndex, runtime.now()).profile;
            });
          }
        }
      }
    };

    const runProductionAndInvestments = () => {
      if (cfg.chopTrees && snap.wood < snap.woodpileCapacity - 5) {
        for (const t of snap.forestTrees) {
          if (!t.isStanding) continue;
          safe(() => {
            snap = farmRepo.chopTree(snap.id, t.treeId, runtime.now()).snapshot;
          });
          if (snap.wood >= snap.woodpileCapacity - 5) break;
        }
      }

      // Upgrade Shed when needed
      const nextShed = SHED_UPGRADE_TIERS.find((t) => t.tier === snap.shedTier + 1);
      if (
        nextShed &&
        snap.farmBucks >= nextShed.costBucks + 80 &&
        snap.wood >= nextShed.costWood
      ) {
        safe(() => {
          snap = farmRepo.upgradeShed(snap.id, runtime.now());
        });
      }

      // Repair Barn at Lv 3+
      if (
        !snap.barnRepaired &&
        snap.level >= BARN_REPAIR_CONFIG.unlockLevel &&
        snap.farmBucks >= BARN_REPAIR_CONFIG.costBucks + 60 &&
        snap.wood >= BARN_REPAIR_CONFIG.costWood
      ) {
        safe(() => {
          snap = farmRepo.repairBarn(snap.id, runtime.now());
        });
      }

      // Unlock Zones as levels increase
      for (const zId of ['south_meadow', 'pasture_clearing', 'west_orchard'] as ZoneId[]) {
        if (snap.unlockedZones.includes(zId)) continue;
        const z = FARM_ZONES[zId];
        if (
          snap.level >= z.unlockLevel &&
          snap.farmBucks >= z.unlockBucks + 100 &&
          snap.wood >= z.unlockWood
        ) {
          safe(() => {
            snap = farmRepo.unlockZone(snap.id, zId, runtime.now());
          });
        }
      }

      // Buy extra plots cleanly inside starter_yard / south_meadow / west_orchard
      if (snap.plots.length < cfg.maxTargetPlots) {
        const cost = getDirtPlotCostBucks(snap.plots.length);
        if (snap.farmBucks >= cost + 60) {
          // Search grid tightly by 1-tile offsets so unlocked zones fill cleanly
          let placed = false;
          for (const zId of snap.unlockedZones) {
            const z = FARM_ZONES[zId];
            for (let gx = z.minX; gx <= z.maxX - 1 && !placed; gx++) {
              for (let gz = z.minZ; gz <= z.maxZ - 1 && !placed; gz++) {
                safe(() => {
                  snap = farmRepo.buyPlot(snap.id, gx, gz, runtime.now()).snapshot;
                  placed = true;
                });
              }
            }
          }
        }
      }

      // Rain Barrel upgrade
      const nextBarrel = RAIN_BARREL_TIERS.find((t) => t.tier === snap.rainBarrel.tier + 1);
      if (
        nextBarrel &&
        snap.farmBucks >= nextBarrel.costBucks + 150 &&
        snap.wood >= nextBarrel.costWood
      ) {
        safe(() => {
          snap = barrelRepo.upgrade(snap.id, runtime.now());
        });
      }

      if (!cfg.useProductionAndOrchard) return;

      // Mine Quarry
      if (snap.quarry.canMine) {
        safe(() => {
          snap = workshopRepo.mineQuarry(snap.id, runtime.now()).profile;
        });
      }

      // Build & run Sawmill, Feed Mill, Bakery, Preserves Kitchen
      for (const bKind of ['sawmill', 'feed_mill', 'bakery', 'preserves_kitchen'] as BuildingKind[]) {
        const b = snap.buildings.find((x) => x.kind === bKind);
        const def = BUILDING_DEFS[bKind];
        if (!b?.built) {
          if (
            snap.level >= def.unlockLevel &&
            (!def.requiresBarnRepaired || snap.barnRepaired) &&
            snap.farmBucks >= def.buildCostBucks + 100 &&
            snap.wood >= def.buildCostWood
          ) {
            safe(() => {
              snap = prodRepo.buildBuilding(snap.id, bKind, runtime.now());
            });
          }
          continue;
        }
        for (const job of b.jobs) {
          if (job.status === 'ready') {
            safe(() => {
              snap = prodRepo.collectJob(snap.id, job.id, runtime.now()).profile;
            });
          }
        }
      }

      // Start jobs in built stations when inputs available
      if (snap.buildings.find((b) => b.kind === 'sawmill')?.built && snap.wood >= 12) {
        safe(() => {
          snap = prodRepo.startJob(snap.id, 'sawmill', 'rec_oak_plank', runtime.now()).profile;
        });
      }
      if (snap.buildings.find((b) => b.kind === 'feed_mill')?.built) {
        safe(() => {
          snap = prodRepo.startJob(snap.id, 'feed_mill', 'rec_chicken_feed', runtime.now()).profile;
        });
      }
      if (snap.buildings.find((b) => b.kind === 'bakery')?.built) {
        for (const recId of ['rec_strawberry_tart', 'rec_tomato_pie', 'rec_country_bread']) {
          safe(() => {
            snap = prodRepo.startJob(snap.id, 'bakery', recId, runtime.now()).profile;
          });
        }
      }
      if (snap.buildings.find((b) => b.kind === 'preserves_kitchen')?.built) {
        for (const recId of ['rec_tomato_jam', 'rec_carrot_soup']) {
          safe(() => {
            snap = prodRepo.startJob(snap.id, 'preserves_kitchen', recId, runtime.now()).profile;
          });
        }
      }

      // Chicken Coop husbandry
      const coop = snap.animalPens.find((p) => p.kind === 'chicken_coop');
      const coopDef = ANIMAL_PEN_DEFS['chicken_coop' as AnimalPenKind];
      if (!coop?.built) {
        if (
          snap.barnRepaired &&
          snap.level >= coopDef.unlockLevel &&
          snap.farmBucks >= coopDef.buildCostBucks + 80
        ) {
          safe(() => {
            snap = animalRepo.buildPen(snap.id, 'chicken_coop', runtime.now());
          });
        }
      } else {
        if (coop.status === 'ready') {
          safe(() => {
            snap = animalRepo.collectPen(snap.id, 'chicken_coop', runtime.now()).profile;
          });
        } else if (coop.status === 'dormant') {
          safe(() => {
            snap = animalRepo.revivePen(snap.id, 'chicken_coop', runtime.now());
          });
        } else if (coop.status === 'idle') {
          safe(() => {
            snap = animalRepo.feedPen(snap.id, 'chicken_coop', runtime.now());
          });
        }
      }

      // West Orchard Trees (Apple & Cherry)
      if (snap.unlockedZones.includes('west_orchard')) {
        if (snap.orchardTrees.length < 3) {
          const kind = snap.level >= ORCHARD_TREE_DEFS.cherry.unlockLevel && snap.orchardTrees.length >= 1 ? 'cherry' : 'apple';
          const def = ORCHARD_TREE_DEFS[kind];
          if (
            snap.level >= def.unlockLevel &&
            snap.orchardTrees.length < ORCHARD_MAX_TREES &&
            snap.farmBucks >= def.plantCostBucks + 150 &&
            snap.wood >= def.plantCostWood
          ) {
            safe(() => {
              snap = orchardRepo.plantTree(snap.id, kind, runtime.now()).profile;
            });
          }
        }
        for (const t of snap.orchardTrees) {
          if (t.status === 'ready') {
            safe(() => {
              snap = orchardRepo.harvestTree(snap.id, t.id, runtime.now()).profile;
            });
          } else if (t.status === 'dry') {
            safe(() => {
              snap = orchardRepo.waterTree(snap.id, t.id, runtime.now()).profile;
            });
          }
        }
      }
    };

    const playMinigameRounds = (count: number) => {
      for (let i = 0; i < count; i++) {
        let roundId: string | null = null;
        try {
          roundId = minigameRepo.startRound(snap.id, 'crow_scare', runtime.now()).roundId;
        } catch {
          break;
        }
        runtime.advanceMs(15_000);
        safe(() => {
          snap = minigameRepo.completeRound(snap.id, roundId!, 80, runtime.now()).profile;
        });
        runtime.advanceMs(50_000);
      }
    };

    const DAY_MS = 86_400_000;
    for (let day = 1; day <= 30; day++) {
      const dayStartMs = t0 + (day - 1) * DAY_MS;
      const roundsPerSession = Math.ceil(cfg.minigamesPerDay / cfg.sessionsPerDay);
      let roundsPlayedToday = 0;

      for (let s = 0; s < cfg.sessionsPerDay; s++) {
        const sessionStartMs =
          dayStartMs + Math.floor((s * 14 * 3600 * 1000) / Math.max(1, cfg.sessionsPerDay));
        runtime.setNow(sessionStartMs);

        snap = farmRepo.getProfileSnapshot(snap.id, runtime.now());
        claimAllReadyQuests();

        // Collect Rain Barrel free water
        if (snap.rainBarrel.storedWater >= 0.5) {
          safe(() => {
            snap = barrelRepo.collect(snap.id, runtime.now()).profile;
          });
        }

        // Play mini-games in this session (staying inside daily cap & 45s cooldown)
        const roundsThisSession = Math.min(
          roundsPerSession,
          cfg.minigamesPerDay - roundsPlayedToday,
        );
        if (roundsThisSession > 0) {
          playMinigameRounds(roundsThisSession);
          roundsPlayedToday += roundsThisSession;
        }

        // Active 15-minute session: run fast Wheat loops + Truck/Boat + Investments
        const activeSubLoops = cfg.name === 'casual' ? 2 : 5;
        for (let loop = 0; loop < activeSubLoops; loop++) {
          runFarmCycle(loop < activeSubLoops - 1 ? 120 : s < cfg.sessionsPerDay - 1 ? 3600 : 28800);
          runOrdersAndBoat();
          runProductionAndInvestments();
          claimAllReadyQuests();
          if (loop < activeSubLoops - 1) {
            runtime.advanceMs(90_000);
          }
        }

        // Fallback liquidity if Bucks run low for seeds on next crop
        if (snap.farmBucks < 40) {
          sellExcessShedItems(0.2);
        }

        if (day === 1 && s === 0) {
          session1Level = snap.level;
        }
      }

      // End-of-day snapshot & strict daily solvency invariant
      runtime.setNow(dayStartMs + DAY_MS - 1000);
      snap = farmRepo.getProfileSnapshot(snap.id, runtime.now());
      expect(snap.goldMintedTotal).toBeLessThanOrEqual(
        MAX_GOLD_PER_WATER * snap.backedWaterSpent + 0.01,
      );

      days.push({
        day,
        level: snap.level,
        xp: snap.xp,
        bucks: snap.farmBucks,
        harvestGold: snap.harvestGold,
        goldMintedTotal: snap.goldMintedTotal,
        backedWaterSpent: snap.backedWaterSpent,
      });
    }

    return {
      session1Level,
      days,
      finalSnapshot: snap,
    };
  } finally {
    db.close();
  }
}

describe('30-Day Economy Simulation & Solvency Invariants (S4.3–S4.4)', () => {
  it(
    'achieves pacing targets, zero deadlocks, and 2.18 HG/W solvency across Casual, Engaged, and Minigame-Heavy archetypes',
    { timeout: 60_000 },
    () => {
      const casual = run30DaySimulation({
        name: 'casual',
        sessionsPerDay: 1,
        minigamesPerDay: 1,
        maxTargetPlots: 6,
        chopTrees: true,
        useProductionAndOrchard: true,
        seed: 101,
      });

      const engaged = run30DaySimulation({
        name: 'engaged',
        sessionsPerDay: 3,
        minigamesPerDay: 6,
        maxTargetPlots: 10,
        chopTrees: true,
        useProductionAndOrchard: true,
        seed: 202,
      });

      const heavy = run30DaySimulation({
        name: 'minigame_heavy',
        sessionsPerDay: 3,
        minigamesPerDay: 13,
        maxTargetPlots: 12,
        chopTrees: true,
        useProductionAndOrchard: true,
        seed: 303,
      });

      // Strictly 0 minigames control enforces Zero Free Fiat (starter backed water = 6.0 W)
      const zeroMinigame = run30DaySimulation({
        name: 'zero_minigame_control',
        sessionsPerDay: 1,
        minigamesPerDay: 0,
        maxTargetPlots: 4,
        chopTrees: false,
        useProductionAndOrchard: false,
        seed: 404,
      });

      for (const [label, sim] of [
        ['casual', casual],
        ['engaged', engaged],
        ['heavy', heavy],
        ['zero_minigame', zeroMinigame],
      ] as const) {
        const d1 = sim.days[0];
        const d7 = sim.days[6];
        const d21 = sim.days[20];
        const d30 = sim.days[29];
        console.log(
          `[SIM ${label}] S1=Lv${sim.session1Level} D1=Lv${d1.level}(${d1.xp}xp,${d1.bucks}B) D7=Lv${d7.level}(${d7.xp}xp) D21=Lv${d21.level}(${d21.xp}xp) D30=Lv${d30.level}(${d30.xp}xp,${d30.goldMintedTotal.toFixed(2)}/${d30.backedWaterSpent.toFixed(1)}W)`,
        );
      }

      // 1. Pacing assertions for Engaged & Minigame-Heavy
      for (const sim of [engaged, heavy]) {
        expect(sim.session1Level).toBeGreaterThanOrEqual(3);
        expect(sim.days[0].level).toBeGreaterThanOrEqual(6);
        expect(sim.days[6].level).toBeGreaterThanOrEqual(12);
        expect(sim.days[20].level).toBeGreaterThanOrEqual(20);
        expect(sim.days[29].level).toBeGreaterThanOrEqual(25);
      }

      // 2. Zero deadlocks & monotonic XP progression across Day 1 -> 7 -> 15 -> 30
      for (const sim of [casual, engaged, heavy]) {
        expect(sim.days[6].xp).toBeGreaterThan(sim.days[0].xp);
        expect(sim.days[14].xp).toBeGreaterThan(sim.days[6].xp);
        expect(sim.days[29].xp).toBeGreaterThan(sim.days[14].xp);
        expect(sim.days[29].goldMintedTotal).toBeLessThanOrEqual(
          MAX_GOLD_PER_WATER * sim.days[29].backedWaterSpent + 0.01,
        );
      }

      // 3. Zero Free Fiat check: 0-minigame account never exceeds 2.18 * starter backed water (6.0 W = 13.08 HG)
      expect(zeroMinigame.days[29].backedWaterSpent).toBeLessThanOrEqual(6.0001);
      expect(zeroMinigame.days[29].goldMintedTotal).toBeLessThanOrEqual(
        6.0 * MAX_GOLD_PER_WATER + 0.01,
      );
      // Verify 1,000 HG ($1.00 min cashout) is unreachable without ads/offerwalls/minigames
      expect(zeroMinigame.days[29].goldMintedTotal).toBeLessThan(100);
    },
  );
});
