import type { DatabaseSync } from 'node:sqlite';
import {
  ANIMAL_PEN_DEFS,
  BARN_REPAIR_CONFIG,
  BOAT_CONTRACT_DURATION_SECONDS,
  BOAT_CONTRACT_TITLES,
  BOAT_RETURN_COOLDOWN_SECONDS,
  COMPOST_SALVAGE_CONFIG,
  CROP_CONFIGS,
  FARM_ZONES,
  FOREST_WOOD_CONFIG,
  GOLDEN_HARVEST_CHANCE_PCT,
  ITEM_DEFS,
  LEVEL_XP_THRESHOLDS,
  MINIGAME_DAILY_CAP,
  MINIGAME_COOLDOWN_SECONDS,
  ORDER_BOARD_PREMIUM_COUNT,
  ORDER_BUYER_NAMES,
  ORCHARD_TREE_DEFS,
  RECIPE_DEFS,
  SHED_UPGRADE_TIERS,
  SPRINKLER_CONFIG,
  STARTER_FOREST_TREES,
  STARTER_PLACEMENTS,
  STARTER_RESOURCES,
  WOODPILE_CAPACITY,
  applyBeautyXpBonus,
  applyGoldMintCap,
  calculateBoatContractRewards,
  calculateCropToSeedConversion,
  calculateFarmBeauty,
  calculateGoldenHarvestBonus,
  calculateOrderRewards,
  calculateShedCapacity,
  calculateShedUsed,
  computeOfflineSummary,
  doesSprinklerCoverPlot,
  evaluatePlotState,
  evaluateQuarryStatus,
  evaluateRainBarrel,
  evaluateRainstormBoostStatus,
  footprintsOverlap,
  getAxeWoodBonus,
  getBoatCrateCount,
  getDailyFeaturedMinigameId,
  getDirtPlotCostBucks,
  getHoeGoldenBonusPct,
  getItemBaseValues,
  getOrderBoardSlotCount,
  getUtcDayBoundsMs,
  isPlacementInsideZone,
  levelForXp,
  nextLevelXpForLevel,
  normalizeGeoRpmTier,
  xpFloorForLevel,
  type AnimalPenKind,
  type AutoFarmHarvestedDetail,
  type AutoFarmRunResult,
  type AutoPlantMode,
  type BoatContractSnapshot,
  type BoatCrateSnapshot,
  type CropId,
  type DeliverTruckOrderResult,
  type DevPatchProfileRequest,
  type ForestTreeSnapshot,
  type GridRotation,
  type LayoutPlacementUpdate,
  type LoadBoatCrateResult,
  type OrchardTreeKind,
  type OrderItemSpec,
  type PlacementKind,
  type PlacementRecord,
  type PlayableMinigameId,
  type PlotSnapshot,
  type ProfileSnapshot,
  type ProfileSummary,
  type SprinklerSnapshot,
  type TruckOrderSnapshot,
  type UpdateAutoFarmRequest,
  type ZoneId,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { emitGameEventInTx, loadQuestStateSnapshot } from './QuestRepository.js';
import { loadAnimalPensSnapshot } from './AnimalRepository.js';
import { loadOrchardTreesSnapshot } from './OrchardRepository.js';
import { loadBuildingsSnapshot } from './ProductionRepository.js';
import { loadBoostWindows } from './RainstormRepository.js';
import { loadMonetizationSnapshot } from './MonetizationRepository.js';
import {
  loadFarmerCosmeticsSnapshot,
  loadHarvestWheelSnapshot,
  loadMysteryCrateSnapshot,
} from './RetentionRepository.js';
import {
  addSeasonalPointsInTx,
  loadFishingSnapshot,
  loadSeasonalEventSnapshot,
} from './StretchRepository.js';
import { syncPendingGoldLotsInTx } from './solvency.js';
import {
  loadBeautyXpBonusPct,
  loadRoadsideStandSnapshot,
  syncAndLoadActiveWorldEvent,
  syncAndLoadVisitors,
  triggerWorldEventInTx,
} from './LivingValleyRepository.js';
import {
  mintGoldWithCapInTx,
  spendWaterInTx,
  transferWaterToSprinklerInTx,
} from './solvency.js';

export class DomainError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export class FarmRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  listProfiles(nowMs = this.runtime.now()): ProfileSummary[] {
    let rows = this.db
      .prepare(
        `SELECT id, name, level, water, farm_bucks, harvest_gold, wood, barn_repaired, updated_at_ms
         FROM profiles ORDER BY created_at_ms ASC`,
      )
      .all();

    if (rows.length === 0) {
      this.createProfile('Starter Farm', nowMs);
      rows = this.db
        .prepare(
          `SELECT id, name, level, water, farm_bucks, harvest_gold, wood, barn_repaired, updated_at_ms
           FROM profiles ORDER BY created_at_ms ASC`,
        )
        .all();
    }

    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      level: Number(r.level),
      water: Number(r.water),
      farmBucks: Number(r.farm_bucks),
      harvestGold: Number(r.harvest_gold),
      wood: Number(r.wood),
      barnRepaired: Boolean(r.barn_repaired),
      updatedAtMs: Number(r.updated_at_ms),
    }));
  }

  createProfile(name: string, nowMs = this.runtime.now()): ProfileSnapshot {
    const cleanName = name.trim().slice(0, 32) || 'Starter Farm';
    const profileId = this.runtime.randomUUID();

    runImmediateTransaction(this.db, () => {
      this.seedProfileRows(profileId, cleanName, nowMs);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  resetProfile(profileId: string, nowMs = this.runtime.now()): ProfileSnapshot {
    runImmediateTransaction(this.db, () => {
      const row = this.requireProfileRow(profileId);
      const existingName = String(row.name);
      this.db.prepare('DELETE FROM unlocked_zones WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM placements WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM plot_crops WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM sprinklers WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM inventory_items WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM forest_trees WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM ledger_events WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM truck_orders WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM boat_contracts WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM minigame_rounds WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM quest_progress WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM profile_stats WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM daily_streaks WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM unlocked_cosmetics WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM production_jobs WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM production_buildings WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM animal_pens WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM orchard_trees WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM ad_video_tokens WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM rainstorm_boosts WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM villager_visitors WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM roadside_listings WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM world_events WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM wheel_spins WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM crate_openings WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM offerwall_postbacks WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM pending_gold_lots WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM revenue_events WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM profile_accounts WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM withdrawals WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM fishing_catches WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM seasonal_event_progress WHERE profile_id = ?').run(profileId);
      this.db.prepare('DELETE FROM profiles WHERE id = ?').run(profileId);
      this.seedProfileRows(profileId, existingName, nowMs);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  deleteProfile(profileId: string): void {
    runImmediateTransaction(this.db, () => {
      const res = this.db.prepare('DELETE FROM profiles WHERE id = ?').run(profileId);
      if (Number(res.changes) === 0) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }
    });
  }

  getProfileSnapshot(profileId: string, nowMs = this.runtime.now()): ProfileSnapshot {
    const duePending = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM pending_gold_lots
         WHERE profile_id = ? AND status = 'pending' AND clears_at_ms <= ?`,
      )
      .get(profileId, nowMs) as { cnt?: number } | undefined;
    if (Number(duePending?.cnt ?? 0) > 0) {
      runImmediateTransaction(this.db, () => {
        syncPendingGoldLotsInTx(this.db, profileId, nowMs);
      });
    }
    const p = this.requireProfileRow(profileId);

    const zones = this.db
      .prepare('SELECT zone_id FROM unlocked_zones WHERE profile_id = ? ORDER BY unlocked_at_ms ASC')
      .all(profileId)
      .map((r) => String(r.zone_id) as ZoneId);

    const placements = this.db
      .prepare(
        `SELECT id, kind, grid_x, grid_z, footprint_w, footprint_d, rotation, zone_id, movable
         FROM placements WHERE profile_id = ? ORDER BY id ASC`,
      )
      .all(profileId)
      .map(
        (r): PlacementRecord => ({
          id: String(r.id),
          kind: String(r.kind) as PlacementKind,
          gridX: Number(r.grid_x),
          gridZ: Number(r.grid_z),
          footprintW: Number(r.footprint_w),
          footprintD: Number(r.footprint_d),
          rotation: Number(r.rotation) as GridRotation,
          zoneId: r.zone_id ? (String(r.zone_id) as ZoneId) : undefined,
          movable: Boolean(r.movable),
        }),
      );

    const placementById = new Map(placements.map((pl) => [pl.id, pl]));
    const boostWindows = loadBoostWindows(this.db, profileId);

    const plots: PlotSnapshot[] = this.db
      .prepare(
        `SELECT plot_id, crop_id, planted_at_ms, watered_at_ms, water_spent
         FROM plot_crops WHERE profile_id = ? ORDER BY plot_id ASC`,
      )
      .all(profileId)
      .map((r) => {
        const plotId = String(r.plot_id);
        const cropId = r.crop_id ? (String(r.crop_id) as CropId) : null;
        const plantedAtMs = r.planted_at_ms !== null ? Number(r.planted_at_ms) : null;
        const wateredAtMs = r.watered_at_ms !== null ? Number(r.watered_at_ms) : null;
        const evalState = evaluatePlotState(
          { cropId, plantedAtMs, wateredAtMs },
          nowMs,
          boostWindows,
        );
        const pl = placementById.get(plotId);
        return {
          plotId,
          gridX: pl ? pl.gridX : 0,
          gridZ: pl ? pl.gridZ : 0,
          cropId,
          plantedAtMs,
          wateredAtMs,
          waterSpent: Number(r.water_spent),
          ...evalState,
        };
      });

    const respawnMs = FOREST_WOOD_CONFIG.respawnSeconds * 1000;
    const forestTrees: ForestTreeSnapshot[] = this.db
      .prepare(
        `SELECT tree_id, grid_x, grid_z, scale, chopped_at_ms
         FROM forest_trees WHERE profile_id = ? ORDER BY tree_id ASC`,
      )
      .all(profileId)
      .map((r) => {
        const choppedAtMs = r.chopped_at_ms !== null ? Number(r.chopped_at_ms) : null;
        const respawnAtMs = choppedAtMs !== null ? choppedAtMs + respawnMs : null;
        const isStanding = respawnAtMs === null || nowMs >= respawnAtMs;
        return {
          treeId: String(r.tree_id),
          gridX: Number(r.grid_x),
          gridZ: Number(r.grid_z),
          scale: Number(r.scale),
          choppedAtMs: isStanding ? null : choppedAtMs,
          respawnAtMs: isStanding ? null : respawnAtMs,
          isStanding,
        };
      });

    const inventory = this.loadInventory(profileId);
    const sprinklers: SprinklerSnapshot[] = this.db
      .prepare(
        `SELECT sprinkler_id, water_stored
         FROM sprinklers WHERE profile_id = ? ORDER BY sprinkler_id ASC`,
      )
      .all(profileId)
      .map((r) => {
        const sprinklerId = String(r.sprinkler_id);
        const pl = placementById.get(sprinklerId);
        const insufficientWater = pl
          ? plots.some((plot) => {
              if (plot.stage !== 'planted_dry' || !plot.cropId) return false;
              const plotPl = placementById.get(plot.plotId);
              return plotPl ? doesSprinklerCoverPlot(pl, plotPl) : false;
            })
          : false;
        return {
          sprinklerId,
          gridX: pl ? pl.gridX : 0,
          gridZ: pl ? pl.gridZ : 0,
          waterStored: round4(Number(r.water_stored)),
          insufficientWater,
        };
      });
    const wood = Number(p.wood);
    const shedTier = Number(p.shed_tier);
    const barnRepaired = Boolean(p.barn_repaired);
    const level = Number(p.level);
    const rawAutoPlantMode = String(p.auto_plant_mode ?? 'none');
    const autoPlantMode: AutoPlantMode =
      rawAutoPlantMode === 'same' || rawAutoPlantMode === 'selected' ? rawAutoPlantMode : 'none';
    const autoPlantCropId = p.auto_plant_crop_id ? (String(p.auto_plant_crop_id) as CropId) : null;

    const { truckOrders, boatContract } = this.loadAndEnsureOrdersAndBoat(profileId, level, nowMs);
    const minigameStatus = this.loadMinigameStatus(profileId, nowMs);
    const rainBarrel = evaluateRainBarrel(
      Number(p.rain_barrel_tier ?? 1),
      Number(p.rain_barrel_collected_at_ms ?? nowMs),
      nowMs,
    );
    const backedWaterBalance = round4(Number(p.backed_water_balance ?? 0));
    const backedWaterSpent = round4(Number(p.backed_water_spent ?? 0));
    const goldMintedTotal = round4(Number(p.gold_minted_total ?? 0));
    const goldMintBudgetRemaining = applyGoldMintCap({
      requestedGold: 0,
      backedWaterSpent,
      goldMintedTotal,
    }).remainingGoldBudget;
    const buildings = loadBuildingsSnapshot(this.db, profileId, nowMs, boostWindows);
    const animalPens = loadAnimalPensSnapshot(this.db, profileId, nowMs, boostWindows);
    const orchardTrees = loadOrchardTreesSnapshot(this.db, profileId, nowMs, boostWindows);
    const roadsideStand = loadRoadsideStandSnapshot(this.db, profileId, nowMs);
    const lastSeenAtMs =
      p.last_seen_at_ms !== null && p.last_seen_at_ms !== undefined
        ? Number(p.last_seen_at_ms)
        : Number(p.created_at_ms ?? nowMs);

    return {
      id: String(p.id),
      name: String(p.name),
      xp: Number(p.xp),
      level,
      nextLevelXp: nextLevelXpForLevel(level),
      water: round4(Number(p.water)),
      backedWaterBalance,
      backedWaterSpent,
      farmBucks: Number(p.farm_bucks),
      harvestGold: round4(Number(p.harvest_gold)),
      goldMintedTotal,
      goldMintBudgetRemaining,
      pendingGold: round4(Number(p.pending_gold)),
      wood,
      woodpileCapacity: WOODPILE_CAPACITY,
      shedTier,
      shedUsed: calculateShedUsed(wood, inventory),
      shedCapacity: calculateShedCapacity(shedTier, barnRepaired),
      barnRepaired,
      autoHarvest: Boolean(p.auto_harvest),
      autoPlantMode,
      autoPlantCropId,
      unlockedZones: zones,
      placements,
      plots,
      sprinklers,
      forestTrees,
      inventory,
      truckOrders,
      boatContract,
      minigameRoundsToday: minigameStatus.roundsToday,
      minigameDailyCap: minigameStatus.dailyCap,
      nextMinigameAvailableAtMs: minigameStatus.nextAvailableAtMs,
      minigameMeta: {
        geoTier: normalizeGeoRpmTier(p.geo_tier ? String(p.geo_tier) : undefined),
        featuredGameId: getDailyFeaturedMinigameId(nowMs),
        firstPlayBonusAvailable: minigameStatus.roundsToday === 0,
        personalBests: this.loadPersonalBests(profileId),
      },
      rainstormBoost: evaluateRainstormBoostStatus(boostWindows, nowMs),
      farmBeauty: calculateFarmBeauty(placements),
      visitors: syncAndLoadVisitors(this.db, profileId, level, nowMs, this.runtime),
      roadsideStand,
      worldEvent: syncAndLoadActiveWorldEvent(
        this.db,
        profileId,
        Number(p.created_at_ms ?? nowMs),
        nowMs,
        this.runtime,
      ),
      offlineSummary: computeOfflineSummary(
        {
          plots,
          buildings,
          animalPens,
          orchardTrees,
          roadsideStand,
          rainBarrel,
        },
        lastSeenAtMs,
        nowMs,
      ),
      harvestWheel: loadHarvestWheelSnapshot(this.db, profileId, nowMs),
      mysteryCrate: loadMysteryCrateSnapshot(this.db, profileId),
      cosmetics: loadFarmerCosmeticsSnapshot(this.db, profileId, level),
      monetization: loadMonetizationSnapshot(this.db, profileId, nowMs),
      fishing: loadFishingSnapshot(this.db, profileId, nowMs),
      seasonalEvent: loadSeasonalEventSnapshot(this.db, profileId, nowMs),
      rainBarrel,
      quests: loadQuestStateSnapshot(this.db, profileId, nowMs),
      buildings,
      animalPens,
      orchardTrees,
      tools: {
        hoeTier: Number(p.hoe_tier ?? 1),
        canTier: Number(p.can_tier ?? 1),
        axeTier: Number(p.axe_tier ?? 1),
      },
      quarry: evaluateQuarryStatus(
        level,
        p.quarry_last_mined_at_ms !== null && p.quarry_last_mined_at_ms !== undefined
          ? Number(p.quarry_last_mined_at_ms)
          : null,
        nowMs,
      ),
      orderStreak: Number(p.order_streak ?? 0),
      serverTimeMs: nowMs,
    };
  }

  buySeeds(profileId: string, cropId: CropId, quantity: number, nowMs = this.runtime.now()): ProfileSnapshot {
    const crop = CROP_CONFIGS[cropId];
    if (!crop) throw new DomainError(400, 'INVALID_CROP', 'Unknown crop');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      throw new DomainError(400, 'INVALID_QUANTITY', 'Quantity must be between 1 and 99');
    }

    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      const level = Number(p.level);
      if (level < crop.unlockLevel) {
        throw new DomainError(
          400,
          'LEVEL_LOCKED',
          `${crop.name} unlocks at Level ${crop.unlockLevel}`,
        );
      }

      const totalCost = crop.seedCostBucks * quantity;
      const bucks = Number(p.farm_bucks);
      if (bucks < totalCost) {
        throw new DomainError(400, 'INSUFFICIENT_BUCKS', `Need ${totalCost} Farm Bucks`);
      }

      this.db
        .prepare('UPDATE profiles SET farm_bucks = farm_bucks - ?, updated_at_ms = ? WHERE id = ?')
        .run(totalCost, nowMs, profileId);
      this.adjustInventory(profileId, `seed:${cropId}`, quantity);
      this.insertLedger(profileId, 'buy_seeds', 0, -totalCost, 0, 0, { cropId, quantity }, nowMs);
      emitGameEventInTx(this.db, profileId, 'buy_seed', quantity, nowMs);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  plantCrop(profileId: string, plotId: string, cropId: CropId, nowMs = this.runtime.now()): ProfileSnapshot {
    const crop = CROP_CONFIGS[cropId];
    if (!crop) throw new DomainError(400, 'INVALID_CROP', 'Unknown crop');

    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      if (Number(p.level) < crop.unlockLevel) {
        throw new DomainError(
          400,
          'LEVEL_LOCKED',
          `${crop.name} unlocks at Level ${crop.unlockLevel}`,
        );
      }

      const plotRow = this.requirePlotRow(profileId, plotId);
      const boostWindows = loadBoostWindows(this.db, profileId);
      const state = evaluatePlotState(
        {
          cropId: plotRow.crop_id ? (String(plotRow.crop_id) as CropId) : null,
          plantedAtMs: plotRow.planted_at_ms !== null ? Number(plotRow.planted_at_ms) : null,
          wateredAtMs: plotRow.watered_at_ms !== null ? Number(plotRow.watered_at_ms) : null,
        },
        nowMs,
        boostWindows,
      );

      if (state.stage !== 'empty') {
        throw new DomainError(409, 'PLOT_NOT_EMPTY', `Plot is currently ${state.stage}`);
      }

      const seedCount = this.getInventoryQty(profileId, `seed:${cropId}`);
      if (seedCount < 1) {
        throw new DomainError(400, 'NO_SEEDS', `No ${crop.name} seeds in inventory`);
      }

      this.adjustInventory(profileId, `seed:${cropId}`, -1);
      this.db
        .prepare(
          `UPDATE plot_crops
           SET crop_id = ?, planted_at_ms = ?, watered_at_ms = NULL, water_spent = 0
           WHERE profile_id = ? AND plot_id = ?`,
        )
        .run(cropId, nowMs, profileId, plotId);
      this.db.prepare('UPDATE profiles SET updated_at_ms = ? WHERE id = ?').run(nowMs, profileId);
      this.insertLedger(profileId, 'plant_crop', 0, 0, 0, 0, { plotId, cropId }, nowMs);
      emitGameEventInTx(this.db, profileId, 'plant_crop', 1, nowMs);
      this.distributeSprinklerWaterInternal(profileId, nowMs);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  waterPlot(profileId: string, plotId: string, nowMs = this.runtime.now()): ProfileSnapshot {
    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      const plotRow = this.requirePlotRow(profileId, plotId);
      const cropId = plotRow.crop_id ? (String(plotRow.crop_id) as CropId) : null;
      const boostWindows = loadBoostWindows(this.db, profileId);

      const state = evaluatePlotState(
        {
          cropId,
          plantedAtMs: plotRow.planted_at_ms !== null ? Number(plotRow.planted_at_ms) : null,
          wateredAtMs: plotRow.watered_at_ms !== null ? Number(plotRow.watered_at_ms) : null,
        },
        nowMs,
        boostWindows,
      );

      if (state.stage !== 'planted_dry' || !cropId) {
        throw new DomainError(409, 'CANNOT_WATER', `Plot cannot be watered in stage: ${state.stage}`);
      }

      const crop = CROP_CONFIGS[cropId];
      const { backedUsed } = spendWaterInTx(this.db, profileId, crop.waterCost, nowMs);
      this.db
        .prepare(
          'UPDATE plot_crops SET watered_at_ms = ?, water_spent = ? WHERE profile_id = ? AND plot_id = ?',
        )
        .run(nowMs, crop.waterCost, profileId, plotId);
      this.insertLedger(
        profileId,
        'water_plot',
        -crop.waterCost,
        0,
        0,
        0,
        { plotId, cropId, backedUsed },
        nowMs,
      );
      emitGameEventInTx(this.db, profileId, 'water_plot', 1, nowMs);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  harvestPlot(
    profileId: string,
    plotId: string,
    nowMs = this.runtime.now(),
  ): {
    snapshot: ProfileSnapshot;
    cropId: CropId;
    quantity: number;
    xpGained: number;
    goldenHarvest: boolean;
    bonusBucks: number;
  } {
    let harvestedCrop: CropId = 'wheat';
    let yieldQty = 0;
    let xpGained = 0;
    let goldenHarvest = false;
    let bonusBucks = 0;

    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      const plotRow = this.requirePlotRow(profileId, plotId);
      const cropId = plotRow.crop_id ? (String(plotRow.crop_id) as CropId) : null;
      const boostWindows = loadBoostWindows(this.db, profileId);
      const state = evaluatePlotState(
        {
          cropId,
          plantedAtMs: plotRow.planted_at_ms !== null ? Number(plotRow.planted_at_ms) : null,
          wateredAtMs: plotRow.watered_at_ms !== null ? Number(plotRow.watered_at_ms) : null,
        },
        nowMs,
        boostWindows,
      );

      if (state.stage !== 'mature' || !cropId) {
        throw new DomainError(409, 'NOT_MATURE', `Plot is ${state.stage}, not ready to harvest`);
      }

      const crop = CROP_CONFIGS[cropId];
      yieldQty = this.runtime.randomInt(crop.minYield, crop.maxYield + 1);
      const inventory = this.loadInventory(profileId);
      const shedUsed = calculateShedUsed(Number(p.wood), inventory);
      const shedCap = calculateShedCapacity(Number(p.shed_tier), Boolean(p.barn_repaired));
      const slotsNeeded = yieldQty * crop.shedSlotsPerUnit;

      if (shedUsed + slotsNeeded > shedCap) {
        throw new DomainError(
          409,
          'SHED_FULL',
          `Shed full (${shedUsed}/${shedCap}). Sell crops or upgrade Shed.`,
        );
      }

      harvestedCrop = cropId;
      const hoeTier = Number(p.hoe_tier ?? 1);
      const goldenChance = GOLDEN_HARVEST_CHANCE_PCT + getHoeGoldenBonusPct(hoeTier);
      goldenHarvest = this.runtime.randomInt(0, 100) < goldenChance;
      const bonus = goldenHarvest ? calculateGoldenHarvestBonus(cropId) : { bonusBucks: 0, bonusXp: 0 };
      const beautyPct = loadBeautyXpBonusPct(this.db, profileId);
      xpGained = applyBeautyXpBonus(crop.xpPerHarvest + bonus.bonusXp, beautyPct);
      bonusBucks = bonus.bonusBucks;
      const nextXp = Number(p.xp) + xpGained;
      const nextLevel = levelForXp(nextXp);

      this.adjustInventory(profileId, `crop:${cropId}`, yieldQty);
      this.db
        .prepare(
          `UPDATE plot_crops
           SET crop_id = NULL, planted_at_ms = NULL, watered_at_ms = NULL, water_spent = 0
           WHERE profile_id = ? AND plot_id = ?`,
        )
        .run(profileId, plotId);
      this.db
        .prepare(
          'UPDATE profiles SET farm_bucks = farm_bucks + ?, xp = ?, level = ?, updated_at_ms = ? WHERE id = ?',
        )
        .run(bonusBucks, nextXp, nextLevel, nowMs, profileId);
      this.insertLedger(
        profileId,
        'harvest_crop',
        0,
        bonusBucks,
        0,
        0,
        { plotId, cropId, quantity: yieldQty, xpGained, goldenHarvest, bonusBucks },
        nowMs,
      );
      emitGameEventInTx(this.db, profileId, 'harvest_crop', 1, nowMs);
      if (goldenHarvest) {
        emitGameEventInTx(this.db, profileId, 'golden_harvest', 1, nowMs);
      }
      addSeasonalPointsInTx(this.db, profileId, 1, nowMs);
    });

    return {
      snapshot: this.getProfileSnapshot(profileId, nowMs),
      cropId: harvestedCrop,
      quantity: yieldQty,
      xpGained,
      goldenHarvest,
      bonusBucks,
    };
  }

  updateAutoFarmSettings(
    profileId: string,
    settings: UpdateAutoFarmRequest,
    nowMs = this.runtime.now(),
  ): ProfileSnapshot {
    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      const nextAutoHarvest =
        settings.autoHarvest !== undefined ? Boolean(settings.autoHarvest) : Boolean(p.auto_harvest);

      const currentMode = String(p.auto_plant_mode ?? 'none') as AutoPlantMode;
      const nextMode = settings.autoPlantMode !== undefined ? settings.autoPlantMode : currentMode;
      if (nextMode !== 'none' && nextMode !== 'same' && nextMode !== 'selected') {
        throw new DomainError(400, 'INVALID_AUTO_PLANT_MODE', 'Invalid auto-plant mode');
      }

      let nextCropId: CropId | null = p.auto_plant_crop_id
        ? (String(p.auto_plant_crop_id) as CropId)
        : null;
      if (settings.autoPlantCropId !== undefined) {
        if (settings.autoPlantCropId === null) {
          nextCropId = null;
        } else {
          if (!CROP_CONFIGS[settings.autoPlantCropId]) {
            throw new DomainError(400, 'INVALID_CROP', 'Unknown auto-plant crop');
          }
          nextCropId = settings.autoPlantCropId;
        }
      }
      if (nextMode === 'selected' && !nextCropId) {
        nextCropId = 'wheat';
      }

      this.db
        .prepare(
          `UPDATE profiles
           SET auto_harvest = ?, auto_plant_mode = ?, auto_plant_crop_id = ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(nextAutoHarvest ? 1 : 0, nextMode, nextCropId, nowMs, profileId);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  /**
   * Atomically harvests all mature plots when auto-harvest is enabled and optionally
   * replants the same or selected seed (left unwatered / planted_dry).
   */
  runAutoFarm(profileId: string, nowMs = this.runtime.now()): AutoFarmRunResult {
    let harvestedCount = 0;
    let plantedCount = 0;
    let shedFull = false;
    let outOfSeeds = false;
    const harvestedDetails: AutoFarmHarvestedDetail[] = [];

    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      if (!Boolean(p.auto_harvest)) {
        return;
      }

      const rawMode = String(p.auto_plant_mode ?? 'none');
      const autoPlantMode: AutoPlantMode =
        rawMode === 'same' || rawMode === 'selected' ? rawMode : 'none';
      const selectedCropId = p.auto_plant_crop_id ? (String(p.auto_plant_crop_id) as CropId) : null;

      const plotRows = this.db
        .prepare(
          `SELECT plot_id, crop_id, planted_at_ms, watered_at_ms
           FROM plot_crops WHERE profile_id = ? ORDER BY plot_id ASC`,
        )
        .all(profileId);

      const inventory = this.loadInventory(profileId);
      let currentShedUsed = calculateShedUsed(Number(p.wood), inventory);
      const shedCap = calculateShedCapacity(Number(p.shed_tier), Boolean(p.barn_repaired));
      let currentXp = Number(p.xp);
      let currentLevel = Number(p.level);

      const boostWindows = loadBoostWindows(this.db, profileId);
      const beautyPct = loadBeautyXpBonusPct(this.db, profileId);
      for (const row of plotRows) {
        const plotId = String(row.plot_id);
        const cropId = row.crop_id ? (String(row.crop_id) as CropId) : null;
        const state = evaluatePlotState(
          {
            cropId,
            plantedAtMs: row.planted_at_ms !== null ? Number(row.planted_at_ms) : null,
            wateredAtMs: row.watered_at_ms !== null ? Number(row.watered_at_ms) : null,
          },
          nowMs,
          boostWindows,
        );

        if (state.stage !== 'mature' || !cropId) continue;

        const crop = CROP_CONFIGS[cropId];
        const yieldQty = this.runtime.randomInt(crop.minYield, crop.maxYield + 1);
        const slotsNeeded = yieldQty * crop.shedSlotsPerUnit;

        if (currentShedUsed + slotsNeeded > shedCap) {
          shedFull = true;
          continue;
        }

        currentShedUsed += slotsNeeded;
        const xpGained = applyBeautyXpBonus(crop.xpPerHarvest, beautyPct);
        currentXp += xpGained;
        currentLevel = levelForXp(currentXp);
        harvestedCount += 1;

        this.adjustInventory(profileId, `crop:${cropId}`, yieldQty);
        this.insertLedger(
          profileId,
          'auto_harvest_crop',
          0,
          0,
          0,
          0,
          { plotId, cropId, quantity: yieldQty, xpGained },
          nowMs,
        );

        let targetReplantCropId: CropId | null = null;
        if (autoPlantMode === 'same') {
          targetReplantCropId = cropId;
        } else if (autoPlantMode === 'selected') {
          targetReplantCropId = selectedCropId;
        }

        let replantedCropId: CropId | null = null;
        if (targetReplantCropId && CROP_CONFIGS[targetReplantCropId]) {
          const targetCrop = CROP_CONFIGS[targetReplantCropId];
          const seedCount = this.getInventoryQty(profileId, `seed:${targetReplantCropId}`);
          if (currentLevel >= targetCrop.unlockLevel && seedCount >= 1) {
            this.adjustInventory(profileId, `seed:${targetReplantCropId}`, -1);
            this.db
              .prepare(
                `UPDATE plot_crops
                 SET crop_id = ?, planted_at_ms = ?, watered_at_ms = NULL, water_spent = 0
                 WHERE profile_id = ? AND plot_id = ?`,
              )
              .run(targetReplantCropId, nowMs, profileId, plotId);
            this.insertLedger(
              profileId,
              'auto_plant_crop',
              0,
              0,
              0,
              0,
              { plotId, cropId: targetReplantCropId },
              nowMs,
            );
            replantedCropId = targetReplantCropId;
            plantedCount += 1;
          } else {
            outOfSeeds = true;
          }
        }

        if (!replantedCropId) {
          this.db
            .prepare(
              `UPDATE plot_crops
               SET crop_id = NULL, planted_at_ms = NULL, watered_at_ms = NULL, water_spent = 0
               WHERE profile_id = ? AND plot_id = ?`,
            )
            .run(profileId, plotId);
        }

        harvestedDetails.push({
          plotId,
          cropId,
          quantity: yieldQty,
          xpGained,
          replantedCropId,
        });
      }

      if (harvestedCount > 0) {
        this.db
          .prepare('UPDATE profiles SET xp = ?, level = ?, updated_at_ms = ? WHERE id = ?')
          .run(currentXp, currentLevel, nowMs, profileId);
        emitGameEventInTx(this.db, profileId, 'harvest_crop', harvestedCount, nowMs);
      }
      if (plantedCount > 0) {
        emitGameEventInTx(this.db, profileId, 'plant_crop', plantedCount, nowMs);
        this.distributeSprinklerWaterInternal(profileId, nowMs);
      }
    });

    return {
      profile: this.getProfileSnapshot(profileId, nowMs),
      harvestedCount,
      plantedCount,
      shedFull,
      outOfSeeds,
      harvestedDetails,
    };
  }

  compostPlot(profileId: string, plotId: string, nowMs = this.runtime.now()): ProfileSnapshot {
    runImmediateTransaction(this.db, () => {
      this.requireProfileRow(profileId);
      const plotRow = this.requirePlotRow(profileId, plotId);
      const cropId = plotRow.crop_id ? (String(plotRow.crop_id) as CropId) : null;
      const boostWindows = loadBoostWindows(this.db, profileId);
      const state = evaluatePlotState(
        {
          cropId,
          plantedAtMs: plotRow.planted_at_ms !== null ? Number(plotRow.planted_at_ms) : null,
          wateredAtMs: plotRow.watered_at_ms !== null ? Number(plotRow.watered_at_ms) : null,
        },
        nowMs,
        boostWindows,
      );

      if (state.stage !== 'withered') {
        throw new DomainError(409, 'NOT_WITHERED', 'Only withered plots can be composted');
      }

      this.db
        .prepare(
          `UPDATE plot_crops
           SET crop_id = NULL, planted_at_ms = NULL, watered_at_ms = NULL, water_spent = 0
           WHERE profile_id = ? AND plot_id = ?`,
        )
        .run(profileId, plotId);

      // Zero Harvest Gold on compost salvage; small Farm Bucks + 1 Wheat Seed
      this.db
        .prepare('UPDATE profiles SET farm_bucks = farm_bucks + ?, updated_at_ms = ? WHERE id = ?')
        .run(COMPOST_SALVAGE_CONFIG.bucksReward, nowMs, profileId);
      this.adjustInventory(
        profileId,
        `seed:${COMPOST_SALVAGE_CONFIG.returnCropSeed}`,
        COMPOST_SALVAGE_CONFIG.returnSeedQty,
      );
      this.insertLedger(
        profileId,
        'compost_withered',
        0,
        COMPOST_SALVAGE_CONFIG.bucksReward,
        0,
        0,
        { plotId },
        nowMs,
      );
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  sellCrop(
    profileId: string,
    cropId: CropId,
    quantity: number,
    currency: 'bucks' | 'gold',
    nowMs = this.runtime.now(),
  ): ProfileSnapshot {
    const crop = CROP_CONFIGS[cropId];
    if (!crop) throw new DomainError(400, 'INVALID_CROP', 'Unknown crop');
    return this.sellItem(profileId, `crop:${cropId}`, quantity, currency, nowMs);
  }

  sellItem(
    profileId: string,
    itemKey: string,
    quantity: number,
    currency: 'bucks' | 'gold',
    nowMs = this.runtime.now(),
  ): ProfileSnapshot {
    const def = ITEM_DEFS[itemKey];
    if (!def || !def.sellable) {
      throw new DomainError(400, 'INVALID_ITEM', `Item cannot be sold: ${itemKey}`);
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new DomainError(400, 'INVALID_QUANTITY', 'Quantity must be >= 1');
    }
    if (currency === 'gold' && def.sellGoldPerUnit <= 0) {
      throw new DomainError(
        400,
        'GOLD_NOT_SUPPORTED',
        `${def.name} has no embedded water and can only be sold for Farm Bucks`,
      );
    }

    runImmediateTransaction(this.db, () => {
      this.requireProfileRow(profileId);
      const owned = this.getInventoryQty(profileId, itemKey);
      if (owned < quantity) {
        throw new DomainError(400, 'INSUFFICIENT_CROPS', `Only have ${owned} ${def.name}`);
      }

      this.adjustInventory(profileId, itemKey, -quantity);

      if (currency === 'bucks') {
        const gainedBucks = quantity * def.sellBucksPerUnit;
        this.db
          .prepare('UPDATE profiles SET farm_bucks = farm_bucks + ?, updated_at_ms = ? WHERE id = ?')
          .run(gainedBucks, nowMs, profileId);
        this.insertLedger(
          profileId,
          'sell_crop_bucks',
          0,
          gainedBucks,
          0,
          0,
          { itemKey, quantity },
          nowMs,
        );
      } else {
        const requestedGold = round4(quantity * def.sellGoldPerUnit);
        const minted = mintGoldWithCapInTx(this.db, profileId, requestedGold, nowMs);
        this.insertLedger(
          profileId,
          'sell_crop_gold',
          0,
          minted.fallbackBucks,
          minted.mintedGold,
          0,
          { itemKey, quantity, requestedGold, cappedGold: minted.cappedGold },
          nowMs,
        );
      }
      emitGameEventInTx(this.db, profileId, 'sell_crop', quantity, nowMs);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  convertCropToSeeds(
    profileId: string,
    cropId: CropId,
    batches: number,
    nowMs = this.runtime.now(),
  ): { snapshot: ProfileSnapshot; cropsConsumed: number; seedsProduced: number } {
    const crop = CROP_CONFIGS[cropId];
    if (!crop) throw new DomainError(400, 'INVALID_CROP', 'Unknown crop');
    if (!Number.isInteger(batches) || batches < 1) {
      throw new DomainError(400, 'INVALID_QUANTITY', 'Batches must be >= 1');
    }

    const { cropsConsumed, seedsProduced } = calculateCropToSeedConversion(cropId, batches);

    runImmediateTransaction(this.db, () => {
      this.requireProfileRow(profileId);
      const owned = this.getInventoryQty(profileId, `crop:${cropId}`);
      if (owned < cropsConsumed) {
        throw new DomainError(
          400,
          'INSUFFICIENT_CROPS',
          `Need ${cropsConsumed} ${crop.name} (have ${owned})`,
        );
      }

      this.adjustInventory(profileId, `crop:${cropId}`, -cropsConsumed);
      this.adjustInventory(profileId, `seed:${cropId}`, seedsProduced);
      this.db.prepare('UPDATE profiles SET updated_at_ms = ? WHERE id = ?').run(nowMs, profileId);
      this.insertLedger(
        profileId,
        'convert_crop_to_seeds',
        0,
        0,
        0,
        0,
        { cropId, batches, cropsConsumed, seedsProduced },
        nowMs,
      );
    });

    return {
      snapshot: this.getProfileSnapshot(profileId, nowMs),
      cropsConsumed,
      seedsProduced,
    };
  }

  chopTree(
    profileId: string,
    treeId: string,
    nowMs = this.runtime.now(),
  ): { snapshot: ProfileSnapshot; woodGained: number } {
    let woodGained = 0;

    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      const tree = this.db
        .prepare('SELECT tree_id, chopped_at_ms FROM forest_trees WHERE profile_id = ? AND tree_id = ?')
        .get(profileId, treeId);
      if (!tree) throw new DomainError(404, 'TREE_NOT_FOUND', 'Tree not found');

      const respawnMs = FOREST_WOOD_CONFIG.respawnSeconds * 1000;
      const choppedAt = tree.chopped_at_ms !== null ? Number(tree.chopped_at_ms) : null;
      if (choppedAt !== null && nowMs < choppedAt + respawnMs) {
        const minsLeft = Math.ceil((choppedAt + respawnMs - nowMs) / 60000);
        throw new DomainError(409, 'TREE_RESPAWNING', `Tree regrowing (~${minsLeft}m left)`);
      }

      const axeTier = Number(p.axe_tier ?? 1);
      woodGained =
        this.runtime.randomInt(
          FOREST_WOOD_CONFIG.minWood,
          FOREST_WOOD_CONFIG.maxWood + 1,
        ) + getAxeWoodBonus(axeTier);
      const currentWood = Number(p.wood);

      if (currentWood + woodGained > WOODPILE_CAPACITY) {
        throw new DomainError(
          409,
          'WOODPILE_FULL',
          `Woodpile full (${currentWood}/${WOODPILE_CAPACITY}). Spend wood before chopping more.`,
        );
      }

      const nextXp = Number(p.xp) + FOREST_WOOD_CONFIG.xpPerChop;
      const nextLevel = levelForXp(nextXp);

      this.db
        .prepare(
          'UPDATE forest_trees SET chopped_at_ms = ? WHERE profile_id = ? AND tree_id = ?',
        )
        .run(nowMs, profileId, treeId);
      this.db
        .prepare(
          'UPDATE profiles SET wood = wood + ?, xp = ?, level = ?, updated_at_ms = ? WHERE id = ?',
        )
        .run(woodGained, nextXp, nextLevel, nowMs, profileId);
      this.insertLedger(
        profileId,
        'chop_wood',
        0,
        0,
        0,
        woodGained,
        { treeId, xpGained: FOREST_WOOD_CONFIG.xpPerChop },
        nowMs,
      );
      emitGameEventInTx(this.db, profileId, 'chop_tree', 1, nowMs);
    });

    return { snapshot: this.getProfileSnapshot(profileId, nowMs), woodGained };
  }

  upgradeShed(profileId: string, nowMs = this.runtime.now()): ProfileSnapshot {
    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      const curTier = Number(p.shed_tier);
      const nextTier = SHED_UPGRADE_TIERS.find((t) => t.tier === curTier + 1);
      if (!nextTier) {
        throw new DomainError(409, 'SHED_MAX_TIER', 'Shed is already at maximum tier');
      }
      if (Number(p.farm_bucks) < nextTier.costBucks) {
        throw new DomainError(400, 'INSUFFICIENT_BUCKS', `Need ${nextTier.costBucks} Farm Bucks`);
      }
      if (Number(p.wood) < nextTier.costWood) {
        throw new DomainError(400, 'INSUFFICIENT_WOOD', `Need ${nextTier.costWood} Wood`);
      }

      this.db
        .prepare(
          `UPDATE profiles
           SET shed_tier = ?, farm_bucks = farm_bucks - ?, wood = wood - ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(nextTier.tier, nextTier.costBucks, nextTier.costWood, nowMs, profileId);
      this.insertLedger(
        profileId,
        'upgrade_shed',
        0,
        -nextTier.costBucks,
        0,
        -nextTier.costWood,
        { newTier: nextTier.tier, capacity: nextTier.capacity },
        nowMs,
      );
      emitGameEventInTx(this.db, profileId, 'upgrade_shed', 1, nowMs);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  repairBarn(profileId: string, nowMs = this.runtime.now()): ProfileSnapshot {
    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      if (Boolean(p.barn_repaired)) {
        throw new DomainError(409, 'BARN_ALREADY_REPAIRED', 'Barn is already repaired');
      }
      if (Number(p.level) < BARN_REPAIR_CONFIG.unlockLevel) {
        throw new DomainError(
          400,
          'LEVEL_LOCKED',
          `Barn repair unlocks at Level ${BARN_REPAIR_CONFIG.unlockLevel}`,
        );
      }
      if (Number(p.farm_bucks) < BARN_REPAIR_CONFIG.costBucks) {
        throw new DomainError(
          400,
          'INSUFFICIENT_BUCKS',
          `Need ${BARN_REPAIR_CONFIG.costBucks} Farm Bucks`,
        );
      }
      if (Number(p.wood) < BARN_REPAIR_CONFIG.costWood) {
        throw new DomainError(
          400,
          'INSUFFICIENT_WOOD',
          `Need ${BARN_REPAIR_CONFIG.costWood} Wood`,
        );
      }

      this.db
        .prepare(
          `UPDATE profiles
           SET barn_repaired = 1, farm_bucks = farm_bucks - ?, wood = wood - ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(BARN_REPAIR_CONFIG.costBucks, BARN_REPAIR_CONFIG.costWood, nowMs, profileId);
      this.db
        .prepare("UPDATE placements SET kind = 'repaired_barn' WHERE profile_id = ? AND id = 'broken_barn'")
        .run(profileId);
      this.insertLedger(
        profileId,
        'repair_barn',
        0,
        -BARN_REPAIR_CONFIG.costBucks,
        0,
        -BARN_REPAIR_CONFIG.costWood,
        { shedBonus: BARN_REPAIR_CONFIG.shedBonusCapacity },
        nowMs,
      );
      emitGameEventInTx(this.db, profileId, 'repair_barn', 1, nowMs);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  buyPlot(
    profileId: string,
    requestedGridX?: number,
    requestedGridZ?: number,
    nowMs = this.runtime.now(),
  ): { snapshot: ProfileSnapshot; newPlotId: string; costBucks: number } {
    let newPlotId = '';
    let costBucks = 0;

    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      const unlockedZoneIds = this.db
        .prepare('SELECT zone_id FROM unlocked_zones WHERE profile_id = ?')
        .all(profileId)
        .map((r) => String(r.zone_id) as ZoneId);
      const unlockedZones = unlockedZoneIds
        .map((zid) => FARM_ZONES[zid])
        .filter((z): z is NonNullable<typeof z> => Boolean(z));

      const currentPlacements = this.db
        .prepare(
          `SELECT id, kind, grid_x, grid_z, footprint_w, footprint_d, rotation, zone_id, movable
           FROM placements WHERE profile_id = ?`,
        )
        .all(profileId)
        .map(
          (r): PlacementRecord => ({
            id: String(r.id),
            kind: String(r.kind) as PlacementKind,
            gridX: Number(r.grid_x),
            gridZ: Number(r.grid_z),
            footprintW: Number(r.footprint_w),
            footprintD: Number(r.footprint_d),
            rotation: Number(r.rotation) as GridRotation,
            zoneId: r.zone_id ? (String(r.zone_id) as ZoneId) : undefined,
            movable: Boolean(r.movable),
          }),
        );

      const existingPlots = currentPlacements.filter((pl) => pl.kind === 'dirt_plot');
      costBucks = getDirtPlotCostBucks(existingPlots.length);

      if (Number(p.farm_bucks) < costBucks) {
        throw new DomainError(
          400,
          'INSUFFICIENT_BUCKS',
          `Need ${costBucks} Farm Bucks to buy a new plot`,
        );
      }

      let maxNum = existingPlots.length;
      for (const pl of existingPlots) {
        const m = /^plot_(\d+)$/.exec(pl.id);
        if (m) {
          maxNum = Math.max(maxNum, Number(m[1]));
        }
      }
      newPlotId = `plot_${maxNum + 1}`;

      const trySlot = (gx: number, gz: number): PlacementRecord | null => {
        const candidate: PlacementRecord = {
          id: newPlotId,
          kind: 'dirt_plot',
          gridX: gx,
          gridZ: gz,
          footprintW: 2,
          footprintD: 2,
          rotation: 0,
          movable: true,
        };
        const zone = unlockedZones.find((z) => isPlacementInsideZone(candidate, z));
        if (!zone) return null;
        if (currentPlacements.some((other) => footprintsOverlap(candidate, other))) {
          return null;
        }
        return { ...candidate, zoneId: zone.id };
      };

      let placed: PlacementRecord | null = null;
      if (
        typeof requestedGridX === 'number' &&
        Number.isInteger(requestedGridX) &&
        typeof requestedGridZ === 'number' &&
        Number.isInteger(requestedGridZ)
      ) {
        placed = trySlot(requestedGridX, requestedGridZ);
      }

      if (!placed) {
        outer: for (const z of unlockedZones) {
          for (let gz = z.minZ; gz <= z.maxZ - 1; gz++) {
            for (let gx = z.minX; gx <= z.maxX - 1; gx++) {
              const found = trySlot(gx, gz);
              if (found) {
                placed = found;
                break outer;
              }
            }
          }
        }
      }

      if (!placed) {
        throw new DomainError(
          409,
          'NO_EMPTY_PLOT_SPACE',
          'No empty 2x2 grid space available in unlocked plot zones',
        );
      }

      this.db
        .prepare('UPDATE profiles SET farm_bucks = farm_bucks - ?, updated_at_ms = ? WHERE id = ?')
        .run(costBucks, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO placements (
            profile_id, id, kind, grid_x, grid_z, footprint_w, footprint_d, rotation, zone_id, movable
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          profileId,
          placed.id,
          placed.kind,
          placed.gridX,
          placed.gridZ,
          placed.footprintW,
          placed.footprintD,
          placed.rotation,
          placed.zoneId ?? null,
          1,
        );

      this.db
        .prepare(
          `INSERT INTO plot_crops (profile_id, plot_id, crop_id, planted_at_ms, watered_at_ms, water_spent)
           VALUES (?, ?, NULL, NULL, NULL, 0)`,
        )
        .run(profileId, placed.id);

      this.insertLedger(
        profileId,
        'buy_plot',
        0,
        -costBucks,
        0,
        0,
        { plotId: placed.id, gridX: placed.gridX, gridZ: placed.gridZ },
        nowMs,
      );
      emitGameEventInTx(this.db, profileId, 'buy_plot', 1, nowMs);
    });

    return {
      snapshot: this.getProfileSnapshot(profileId, nowMs),
      newPlotId,
      costBucks,
    };
  }

  /**
   * Automatically waters any `planted_dry` plots touching a sprinkler with enough stored water.
   * Must be called inside an active BEGIN IMMEDIATE transaction.
   */
  /**
   * Exposed for sibling repositories operating inside an active BEGIN IMMEDIATE transaction.
   */
  distributeSprinklerWaterInTx(profileId: string, nowMs: number): void {
    this.distributeSprinklerWaterInternal(profileId, nowMs);
  }

  private distributeSprinklerWaterInternal(profileId: string, nowMs: number): void {
    const sprinklerRows = this.db
      .prepare(
        `SELECT s.sprinkler_id, s.water_stored, s.backed_water_stored, p.grid_x, p.grid_z, p.footprint_w, p.footprint_d, p.rotation
         FROM sprinklers s
         JOIN placements p ON p.profile_id = s.profile_id AND p.id = s.sprinkler_id
         WHERE s.profile_id = ? AND s.water_stored > 0
         ORDER BY s.sprinkler_id ASC`,
      )
      .all(profileId);

    if (sprinklerRows.length === 0) return;

    const sprinklers = sprinklerRows.map((r) => ({
      id: String(r.sprinkler_id),
      waterStored: round4(Number(r.water_stored)),
      backedWaterStored: round4(Number(r.backed_water_stored ?? 0)),
      gridX: Number(r.grid_x),
      gridZ: Number(r.grid_z),
    }));

    const plotRows = this.db
      .prepare(
        `SELECT c.plot_id, c.crop_id, c.planted_at_ms, c.watered_at_ms,
                p.grid_x, p.grid_z, p.footprint_w, p.footprint_d, p.rotation
         FROM plot_crops c
         JOIN placements p ON p.profile_id = c.profile_id AND p.id = c.plot_id
         WHERE c.profile_id = ?
         ORDER BY c.plot_id ASC`,
      )
      .all(profileId);

    const updatePlotStmt = this.db.prepare(
      'UPDATE plot_crops SET watered_at_ms = ?, water_spent = ? WHERE profile_id = ? AND plot_id = ?',
    );
    const updateSprinklerStmt = this.db.prepare(
      'UPDATE sprinklers SET water_stored = ?, backed_water_stored = ? WHERE profile_id = ? AND sprinkler_id = ?',
    );
    const addBackedSpentStmt = this.db.prepare(
      'UPDATE profiles SET backed_water_spent = backed_water_spent + ? WHERE id = ?',
    );

    const boostWindows = loadBoostWindows(this.db, profileId);
    for (const row of plotRows) {
      const plotId = String(row.plot_id);
      const cropId = row.crop_id ? (String(row.crop_id) as CropId) : null;
      const state = evaluatePlotState(
        {
          cropId,
          plantedAtMs: row.planted_at_ms !== null ? Number(row.planted_at_ms) : null,
          wateredAtMs: row.watered_at_ms !== null ? Number(row.watered_at_ms) : null,
        },
        nowMs,
        boostWindows,
      );
      if (state.stage !== 'planted_dry' || !cropId) continue;

      const crop = CROP_CONFIGS[cropId];
      const plotPlacement = {
        gridX: Number(row.grid_x),
        gridZ: Number(row.grid_z),
        footprintW: Number(row.footprint_w),
        footprintD: Number(row.footprint_d),
        rotation: Number(row.rotation) as GridRotation,
      };

      const supplier = sprinklers.find(
        (s) =>
          s.waterStored + 1e-9 >= crop.waterCost &&
          doesSprinklerCoverPlot({ gridX: s.gridX, gridZ: s.gridZ }, plotPlacement),
      );
      if (!supplier) continue;

      const backedUsed = round4(Math.min(crop.waterCost, supplier.backedWaterStored));
      supplier.waterStored = Math.max(0, round4(supplier.waterStored - crop.waterCost));
      supplier.backedWaterStored = Math.max(0, round4(supplier.backedWaterStored - backedUsed));
      updateSprinklerStmt.run(supplier.waterStored, supplier.backedWaterStored, profileId, supplier.id);
      if (backedUsed > 0) {
        addBackedSpentStmt.run(backedUsed, profileId);
      }
      updatePlotStmt.run(nowMs, crop.waterCost, profileId, plotId);
      this.insertLedger(
        profileId,
        'sprinkler_water_plot',
        0,
        0,
        0,
        0,
        { sprinklerId: supplier.id, plotId, cropId, waterCost: crop.waterCost, backedUsed },
        nowMs,
      );
      emitGameEventInTx(this.db, profileId, 'water_plot', 1, nowMs);
    }
  }

  unlockZone(
    profileId: string,
    zoneId: ZoneId,
    nowMs = this.runtime.now(),
  ): ProfileSnapshot {
    const zone = FARM_ZONES[zoneId];
    if (!zone) {
      throw new DomainError(400, 'INVALID_ZONE', `Unknown zone ${zoneId}`);
    }

    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      const existing = this.db
        .prepare('SELECT zone_id FROM unlocked_zones WHERE profile_id = ? AND zone_id = ?')
        .get(profileId, zoneId);
      if (existing) {
        throw new DomainError(400, 'ZONE_ALREADY_UNLOCKED', `${zone.label} is already unlocked`);
      }

      const level = Number(p.level);
      if (level < zone.unlockLevel) {
        throw new DomainError(400, 'LEVEL_TOO_LOW', `Requires Level ${zone.unlockLevel}`);
      }

      const bucks = Number(p.farm_bucks);
      if (bucks < zone.unlockBucks) {
        throw new DomainError(400, 'INSUFFICIENT_BUCKS', `Need ${zone.unlockBucks} Farm Bucks`);
      }

      const wood = Number(p.wood);
      if (wood < zone.unlockWood) {
        throw new DomainError(400, 'INSUFFICIENT_WOOD', `Need ${zone.unlockWood} Wood`);
      }

      this.db
        .prepare(
          'UPDATE profiles SET farm_bucks = ?, wood = ?, updated_at_ms = ? WHERE id = ?',
        )
        .run(bucks - zone.unlockBucks, wood - zone.unlockWood, nowMs, profileId);

      this.db
        .prepare(
          'INSERT INTO unlocked_zones (profile_id, zone_id, unlocked_at_ms) VALUES (?, ?, ?)',
        )
        .run(profileId, zoneId, nowMs);

      this.insertLedger(
        profileId,
        'unlock_zone',
        0,
        -zone.unlockBucks,
        0,
        -zone.unlockWood,
        { zoneId },
        nowMs,
      );
      emitGameEventInTx(this.db, profileId, 'unlock_zone', 1, nowMs);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  buySprinkler(
    profileId: string,
    requestedGridX?: number,
    requestedGridZ?: number,
    initialWater = 0,
    nowMs = this.runtime.now(),
  ): { snapshot: ProfileSnapshot; newSprinklerId: string; costBucks: number } {
    if (!Number.isFinite(initialWater) || initialWater < 0) {
      throw new DomainError(400, 'INVALID_WATER', 'Initial water must be non-negative');
    }
    const cleanInitialWater = round4(initialWater);
    let newSprinklerId = '';
    const costBucks = SPRINKLER_CONFIG.costBucks;

    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      if (Number(p.farm_bucks) < costBucks) {
        throw new DomainError(
          400,
          'INSUFFICIENT_BUCKS',
          `Need ${costBucks} Farm Bucks to buy a Sprinkler`,
        );
      }
      const currentWater = Number(p.water);
      if (cleanInitialWater > 0 && currentWater + 1e-9 < cleanInitialWater) {
        throw new DomainError(
          400,
          'INSUFFICIENT_WATER',
          `Need ${cleanInitialWater} Water to pre-fill sprinkler`,
        );
      }

      const unlockedZoneIds = this.db
        .prepare('SELECT zone_id FROM unlocked_zones WHERE profile_id = ?')
        .all(profileId)
        .map((r) => String(r.zone_id) as ZoneId);
      const unlockedZones = unlockedZoneIds
        .map((zid) => FARM_ZONES[zid])
        .filter((z): z is NonNullable<typeof z> => Boolean(z));

      const currentPlacements = this.db
        .prepare(
          `SELECT id, kind, grid_x, grid_z, footprint_w, footprint_d, rotation, zone_id, movable
           FROM placements WHERE profile_id = ?`,
        )
        .all(profileId)
        .map(
          (r): PlacementRecord => ({
            id: String(r.id),
            kind: String(r.kind) as PlacementKind,
            gridX: Number(r.grid_x),
            gridZ: Number(r.grid_z),
            footprintW: Number(r.footprint_w),
            footprintD: Number(r.footprint_d),
            rotation: Number(r.rotation) as GridRotation,
            zoneId: r.zone_id ? (String(r.zone_id) as ZoneId) : undefined,
            movable: Boolean(r.movable),
          }),
        );

      const existingSprinklers = currentPlacements.filter((pl) => pl.kind === 'sprinkler');
      let maxNum = existingSprinklers.length;
      for (const sp of existingSprinklers) {
        const m = /^sprinkler_(\d+)$/.exec(sp.id);
        if (m) maxNum = Math.max(maxNum, Number(m[1]));
      }
      newSprinklerId = `sprinkler_${maxNum + 1}`;

      const trySlot = (gx: number, gz: number): PlacementRecord | null => {
        const candidate: PlacementRecord = {
          id: newSprinklerId,
          kind: 'sprinkler',
          gridX: gx,
          gridZ: gz,
          footprintW: SPRINKLER_CONFIG.footprintW,
          footprintD: SPRINKLER_CONFIG.footprintD,
          rotation: 0,
          movable: true,
        };
        const zone = unlockedZones.find((z) => isPlacementInsideZone(candidate, z));
        if (!zone) return null;
        if (currentPlacements.some((other) => footprintsOverlap(candidate, other))) {
          return null;
        }
        return { ...candidate, zoneId: zone.id };
      };

      let placed: PlacementRecord | null = null;
      if (
        typeof requestedGridX === 'number' &&
        Number.isInteger(requestedGridX) &&
        typeof requestedGridZ === 'number' &&
        Number.isInteger(requestedGridZ)
      ) {
        placed = trySlot(requestedGridX, requestedGridZ);
      }

      if (!placed) {
        outer: for (const z of unlockedZones) {
          for (let gz = z.minZ; gz <= z.maxZ; gz++) {
            for (let gx = z.minX; gx <= z.maxX; gx++) {
              const candidate = trySlot(gx, gz);
              if (candidate) {
                placed = candidate;
                break outer;
              }
            }
          }
        }
      }

      if (!placed) {
        throw new DomainError(
          409,
          'NO_SPRINKLER_SPACE',
          'No open 1x1 space available in unlocked farm zones',
        );
      }

      const { backedMoved } =
        cleanInitialWater > 0
          ? transferWaterToSprinklerInTx(this.db, profileId, cleanInitialWater, nowMs)
          : { backedMoved: 0 };
      this.db
        .prepare('UPDATE profiles SET farm_bucks = farm_bucks - ?, updated_at_ms = ? WHERE id = ?')
        .run(costBucks, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO placements (
            profile_id, id, kind, grid_x, grid_z, footprint_w, footprint_d, rotation, zone_id, movable
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          profileId,
          placed.id,
          placed.kind,
          placed.gridX,
          placed.gridZ,
          placed.footprintW,
          placed.footprintD,
          placed.rotation,
          placed.zoneId ?? null,
          1,
        );

      this.db
        .prepare(
          `INSERT INTO sprinklers (profile_id, sprinkler_id, water_stored, backed_water_stored)
           VALUES (?, ?, ?, ?)`,
        )
        .run(profileId, placed.id, cleanInitialWater, backedMoved);

      this.insertLedger(
        profileId,
        'buy_sprinkler',
        -cleanInitialWater,
        -costBucks,
        0,
        0,
        { sprinklerId: placed.id, gridX: placed.gridX, gridZ: placed.gridZ, initialWater: cleanInitialWater },
        nowMs,
      );

      if (cleanInitialWater > 0) {
        this.distributeSprinklerWaterInternal(profileId, nowMs);
      }
    });

    return {
      snapshot: this.getProfileSnapshot(profileId, nowMs),
      newSprinklerId,
      costBucks,
    };
  }

  fillSprinkler(
    profileId: string,
    sprinklerId: string,
    amount: number,
    nowMs = this.runtime.now(),
  ): ProfileSnapshot {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new DomainError(400, 'INVALID_WATER', 'Fill amount must be greater than 0');
    }
    const fillAmount = round4(amount);

    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      const spRow = this.db
        .prepare(
          'SELECT sprinkler_id, water_stored, backed_water_stored FROM sprinklers WHERE profile_id = ? AND sprinkler_id = ?',
        )
        .get(profileId, sprinklerId);
      if (!spRow) {
        throw new DomainError(404, 'SPRINKLER_NOT_FOUND', `Sprinkler ${sprinklerId} not found`);
      }

      const { backedMoved } = transferWaterToSprinklerInTx(this.db, profileId, fillAmount, nowMs);
      const nextStored = round4(Number(spRow.water_stored) + fillAmount);
      const nextBackedStored = round4(Number(spRow.backed_water_stored ?? 0) + backedMoved);

      this.db
        .prepare(
          'UPDATE sprinklers SET water_stored = ?, backed_water_stored = ? WHERE profile_id = ? AND sprinkler_id = ?',
        )
        .run(nextStored, nextBackedStored, profileId, sprinklerId);
      this.insertLedger(
        profileId,
        'fill_sprinkler',
        -fillAmount,
        0,
        0,
        0,
        { sprinklerId, amount: fillAmount },
        nowMs,
      );

      this.distributeSprinklerWaterInternal(profileId, nowMs);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  saveLayout(
    profileId: string,
    updates: LayoutPlacementUpdate[],
    nowMs = this.runtime.now(),
  ): ProfileSnapshot {
    if (!Array.isArray(updates) || updates.length === 0) {
      throw new DomainError(400, 'INVALID_LAYOUT', 'Placement updates must be a non-empty array');
    }

    runImmediateTransaction(this.db, () => {
      this.requireProfileRow(profileId);

      const unlockedZoneIds = this.db
        .prepare('SELECT zone_id FROM unlocked_zones WHERE profile_id = ?')
        .all(profileId)
        .map((r) => String(r.zone_id) as ZoneId);
      const unlockedZones = unlockedZoneIds
        .map((zid) => FARM_ZONES[zid])
        .filter((z): z is NonNullable<typeof z> => Boolean(z));

      const currentPlacements = this.db
        .prepare(
          `SELECT id, kind, grid_x, grid_z, footprint_w, footprint_d, rotation, zone_id, movable
           FROM placements WHERE profile_id = ?`,
        )
        .all(profileId)
        .map(
          (r): PlacementRecord => ({
            id: String(r.id),
            kind: String(r.kind) as PlacementKind,
            gridX: Number(r.grid_x),
            gridZ: Number(r.grid_z),
            footprintW: Number(r.footprint_w),
            footprintD: Number(r.footprint_d),
            rotation: Number(r.rotation) as GridRotation,
            zoneId: r.zone_id ? (String(r.zone_id) as ZoneId) : undefined,
            movable: Boolean(r.movable),
          }),
        );

      const byId = new Map(currentPlacements.map((p) => [p.id, p]));
      const validRotations = new Set<number>([0, 90, 180, 270]);
      const seenIds = new Set<string>();

      for (const u of updates) {
        if (!u || typeof u.id !== 'string' || seenIds.has(u.id)) {
          throw new DomainError(400, 'INVALID_LAYOUT', 'Duplicate or invalid placement id');
        }
        seenIds.add(u.id);

        const existing = byId.get(u.id);
        if (!existing) {
          throw new DomainError(404, 'PLACEMENT_NOT_FOUND', `Placement ${u.id} not found`);
        }
        if (!existing.movable) {
          throw new DomainError(
            400,
            'IMMOVABLE_PLACEMENT',
            `${existing.id} cannot be moved`,
          );
        }
        if (!Number.isInteger(u.gridX) || !Number.isInteger(u.gridZ)) {
          throw new DomainError(400, 'INVALID_COORDS', 'Grid coordinates must be integers');
        }
        if (!validRotations.has(u.rotation)) {
          throw new DomainError(400, 'INVALID_ROTATION', 'Rotation must be 0, 90, 180, or 270');
        }

        const candidate: PlacementRecord = {
          ...existing,
          gridX: u.gridX,
          gridZ: u.gridZ,
          rotation: u.rotation,
        };
        const matchingZone = unlockedZones.find((z) => isPlacementInsideZone(candidate, z));
        if (!matchingZone) {
          throw new DomainError(
            400,
            'OUT_OF_BOUNDS',
            `${candidate.id} must stay inside an unlocked farm zone`,
          );
        }
        candidate.zoneId = matchingZone.id;
        byId.set(candidate.id, candidate);
      }

      const merged = Array.from(byId.values());
      for (let i = 0; i < merged.length; i++) {
        for (let j = i + 1; j < merged.length; j++) {
          if (footprintsOverlap(merged[i], merged[j])) {
            throw new DomainError(
              409,
              'PLACEMENT_OVERLAP',
              `${merged[i].id} overlaps ${merged[j].id}`,
            );
          }
        }
      }

      const updateStmt = this.db.prepare(
        `UPDATE placements SET grid_x = ?, grid_z = ?, rotation = ?, zone_id = ?
         WHERE profile_id = ? AND id = ?`,
      );
      for (const id of seenIds) {
        const pl = byId.get(id)!;
        updateStmt.run(pl.gridX, pl.gridZ, pl.rotation, pl.zoneId ?? null, profileId, pl.id);
      }

      this.db.prepare('UPDATE profiles SET updated_at_ms = ? WHERE id = ?').run(nowMs, profileId);
      this.insertLedger(
        profileId,
        'save_layout',
        0,
        0,
        0,
        0,
        { updatedIds: Array.from(seenIds) },
        nowMs,
      );
      this.distributeSprinklerWaterInternal(profileId, nowMs);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  devPatchProfile(
    profileId: string,
    patch: DevPatchProfileRequest,
    nowMs = this.runtime.now(),
  ): ProfileSnapshot {
    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);

      const water = patch.water !== undefined ? Math.max(0, round4(patch.water)) : Number(p.water);
      const farmBucks =
        patch.farmBucks !== undefined
          ? Math.max(0, Math.floor(patch.farmBucks))
          : Number(p.farm_bucks);
      const harvestGold =
        patch.harvestGold !== undefined
          ? Math.max(0, round4(patch.harvestGold))
          : Number(p.harvest_gold);
      const wood = patch.wood !== undefined ? Math.max(0, Math.floor(patch.wood)) : Number(p.wood);

      let xp = patch.xp !== undefined ? Math.max(0, Math.floor(patch.xp)) : Number(p.xp);
      let level = levelForXp(xp);
      if (patch.level !== undefined) {
        level = Math.max(1, Math.min(LEVEL_XP_THRESHOLDS.length, Math.floor(patch.level)));
        if (patch.xp === undefined) {
          xp = xpFloorForLevel(level);
        }
      }

      const shedTier =
        patch.shedTier !== undefined
          ? Math.max(1, Math.min(SHED_UPGRADE_TIERS.length, Math.floor(patch.shedTier)))
          : Number(p.shed_tier);
      const barnRepaired =
        patch.barnRepaired !== undefined ? (patch.barnRepaired ? 1 : 0) : Number(p.barn_repaired);
      const geoTier =
        patch.geoTier !== undefined
          ? normalizeGeoRpmTier(patch.geoTier)
          : normalizeGeoRpmTier(p.geo_tier ? String(p.geo_tier) : undefined);

      this.db
        .prepare(
          `UPDATE profiles
           SET water = ?, farm_bucks = ?, harvest_gold = ?, wood = ?, xp = ?, level = ?,
               shed_tier = ?, barn_repaired = ?, geo_tier = ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(
          water,
          farmBucks,
          harvestGold,
          wood,
          xp,
          level,
          shedTier,
          barnRepaired,
          geoTier,
          nowMs,
          profileId,
        );

      this.db
        .prepare("UPDATE placements SET kind = ? WHERE profile_id = ? AND id = 'broken_barn'")
        .run(barnRepaired ? 'repaired_barn' : 'broken_barn', profileId);

      if (patch.wheatSeeds !== undefined) {
        const qty = Math.max(0, Math.floor(patch.wheatSeeds));
        this.db
          .prepare(
            `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, 'seed:wheat', ?)
             ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = excluded.quantity`,
          )
          .run(profileId, qty);
      }

      if (patch.crops) {
        let addedEmbeddedWater = 0;
        for (const [cropId, rawQty] of Object.entries(patch.crops)) {
          if (rawQty === undefined || !CROP_CONFIGS[cropId as CropId]) continue;
          const qty = Math.max(0, Math.floor(rawQty));
          const key = `crop:${cropId}`;
          const prevQty = this.getInventoryQty(profileId, key);
          if (qty > prevQty) {
            const vals = getItemBaseValues(key);
            addedEmbeddedWater += (qty - prevQty) * vals.embeddedWaterPerUnit;
          }
          if (qty === 0) {
            this.db
              .prepare('DELETE FROM inventory_items WHERE profile_id = ? AND item_key = ?')
              .run(profileId, key);
          } else {
            this.db
              .prepare(
                `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, ?, ?)
                 ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = excluded.quantity`,
              )
              .run(profileId, key, qty);
          }
        }
        if (addedEmbeddedWater > 0) {
          this.db
            .prepare(
              'UPDATE profiles SET backed_water_spent = backed_water_spent + ? WHERE id = ?',
            )
            .run(round4(addedEmbeddedWater), profileId);
        }
      }

      if (patch.fastForwardSeconds !== undefined && patch.fastForwardSeconds > 0) {
        const shiftMs = Math.floor(patch.fastForwardSeconds * 1000);
        this.db
          .prepare(
            `UPDATE plot_crops
             SET planted_at_ms = CASE WHEN planted_at_ms IS NOT NULL THEN planted_at_ms - ? ELSE NULL END,
                 watered_at_ms = CASE WHEN watered_at_ms IS NOT NULL THEN watered_at_ms - ? ELSE NULL END
             WHERE profile_id = ?`,
          )
          .run(shiftMs, shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE forest_trees
             SET chopped_at_ms = CASE WHEN chopped_at_ms IS NOT NULL THEN chopped_at_ms - ? ELSE NULL END
             WHERE profile_id = ?`,
          )
          .run(shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE boat_contracts
             SET expires_at_ms = expires_at_ms - ?,
                 next_arrival_at_ms = CASE WHEN next_arrival_at_ms IS NOT NULL THEN next_arrival_at_ms - ? ELSE NULL END
             WHERE profile_id = ?`,
          )
          .run(shiftMs, shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE profiles
             SET rain_barrel_collected_at_ms = rain_barrel_collected_at_ms - ?,
                 quarry_last_mined_at_ms = CASE WHEN quarry_last_mined_at_ms IS NOT NULL THEN quarry_last_mined_at_ms - ? ELSE NULL END
             WHERE id = ?`,
          )
          .run(shiftMs, shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE production_jobs
             SET started_at_ms = started_at_ms - ?, completes_at_ms = completes_at_ms - ?
             WHERE profile_id = ? AND collected_at_ms IS NULL`,
          )
          .run(shiftMs, shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE animal_pens
             SET fed_at_ms = CASE WHEN fed_at_ms IS NOT NULL THEN fed_at_ms - ? ELSE NULL END,
                 ready_at_ms = CASE WHEN ready_at_ms IS NOT NULL THEN ready_at_ms - ? ELSE NULL END,
                 dormant_at_ms = CASE WHEN dormant_at_ms IS NOT NULL THEN dormant_at_ms - ? ELSE NULL END
             WHERE profile_id = ?`,
          )
          .run(shiftMs, shiftMs, shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE orchard_trees
             SET watered_at_ms = CASE WHEN watered_at_ms IS NOT NULL THEN watered_at_ms - ? ELSE NULL END,
                 ready_at_ms = CASE WHEN ready_at_ms IS NOT NULL THEN ready_at_ms - ? ELSE NULL END
             WHERE profile_id = ?`,
          )
          .run(shiftMs, shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE rainstorm_boosts
             SET start_ms = start_ms - ?, end_ms = end_ms - ?
             WHERE profile_id = ?`,
          )
          .run(shiftMs, shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE villager_visitors
             SET expires_at_ms = expires_at_ms - ?
             WHERE profile_id = ? AND status = 'waiting'`,
          )
          .run(shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE roadside_listings
             SET listed_at_ms = listed_at_ms - ?, sells_at_ms = sells_at_ms - ?
             WHERE profile_id = ?`,
          )
          .run(shiftMs, shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE world_events
             SET starts_at_ms = starts_at_ms - ?, expires_at_ms = expires_at_ms - ?
             WHERE profile_id = ? AND status = 'active'`,
          )
          .run(shiftMs, shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE wheel_spins
             SET spun_at_ms = spun_at_ms - ?
             WHERE profile_id = ?`,
          )
          .run(shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE pending_gold_lots
             SET created_at_ms = created_at_ms - ?, clears_at_ms = clears_at_ms - ?
             WHERE profile_id = ?`,
          )
          .run(shiftMs, shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE revenue_events
             SET created_at_ms = created_at_ms - ?
             WHERE profile_id = ?`,
          )
          .run(shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE withdrawals
             SET created_at_ms = created_at_ms - ?,
                 reviewed_at_ms = CASE WHEN reviewed_at_ms IS NOT NULL THEN reviewed_at_ms - ? ELSE NULL END
             WHERE profile_id = ?`,
          )
          .run(shiftMs, shiftMs, profileId);
        this.db
          .prepare(
            `UPDATE fishing_catches
             SET caught_at_ms = caught_at_ms - ?
             WHERE profile_id = ?`,
          )
          .run(shiftMs, profileId);
      }

      if (patch.triggerWorldEvent) {
        triggerWorldEventInTx(this.db, profileId, patch.triggerWorldEvent, nowMs, this.runtime);
      }

      if (patch.simulateOfflineSeconds !== undefined && patch.simulateOfflineSeconds > 0) {
        const shiftOfflineMs = Math.floor(patch.simulateOfflineSeconds * 1000);
        this.db
          .prepare(
            `UPDATE profiles
             SET last_seen_at_ms = COALESCE(last_seen_at_ms, created_at_ms) - ?
             WHERE id = ?`,
          )
          .run(shiftOfflineMs, profileId);
      }
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  acknowledgeOfflineSummary(profileId: string, nowMs = this.runtime.now()): ProfileSnapshot {
    runImmediateTransaction(this.db, () => {
      this.requireProfileRow(profileId);
      this.db
        .prepare('UPDATE profiles SET last_seen_at_ms = ?, updated_at_ms = ? WHERE id = ?')
        .run(nowMs, nowMs, profileId);
    });
    return this.getProfileSnapshot(profileId, nowMs);
  }

  deliverTruckOrder(
    profileId: string,
    orderId: string,
    itemKey?: string,
    nowMs = this.runtime.now(),
  ): DeliverTruckOrderResult {
    let completed = false;
    let truckDeparted = false;
    let deliveredUnits = 0;
    let rewardBucks = 0;
    let rewardGold = 0;
    let rewardXp = 0;
    let hotStreakBonus = false;

    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      const level = Number(p.level);
      this.ensureOrdersAndBoatInternal(profileId, level, nowMs);

      const loadingRow = this.db
        .prepare("SELECT id FROM truck_orders WHERE profile_id = ? AND status = 'loading' LIMIT 1")
        .get(profileId);
      if (loadingRow && String(loadingRow.id) !== orderId) {
        throw new DomainError(
          400,
          'TRUCK_BUSY',
          'Finish loading the active truck order before starting another',
        );
      }

      const row = this.db
        .prepare('SELECT * FROM truck_orders WHERE profile_id = ? AND id = ?')
        .get(profileId, orderId);
      if (!row) {
        throw new DomainError(404, 'ORDER_NOT_FOUND', 'Order not found');
      }

      const items = JSON.parse(String(row.items_json)) as OrderItemSpec[];
      let currentWood = Number(p.wood);

      for (const item of items) {
        if (itemKey && item.itemKey !== itemKey) continue;
        const needed = Math.max(0, item.requiredQty - item.deliveredQty);
        if (needed <= 0) continue;

        const owned =
          item.itemKey === 'wood' ? currentWood : this.getInventoryQty(profileId, item.itemKey);
        const take = Math.min(needed, owned);
        if (take <= 0) continue;

        if (item.itemKey === 'wood') {
          currentWood -= take;
        } else {
          this.adjustInventory(profileId, item.itemKey, -take);
        }
        item.deliveredQty += take;
        deliveredUnits += take;
      }

      if (deliveredUnits === 0) {
        throw new DomainError(
          400,
          'INSUFFICIENT_ITEMS',
          'You do not have the required items in your Shed',
        );
      }

      if (currentWood !== Number(p.wood)) {
        this.db
          .prepare('UPDATE profiles SET wood = ?, updated_at_ms = ? WHERE id = ?')
          .run(currentWood, nowMs, profileId);
      }

      const allFilled = items.every((it) => it.deliveredQty >= it.requiredQty);
      if (!allFilled) {
        this.db
          .prepare("UPDATE truck_orders SET items_json = ?, status = 'loading' WHERE profile_id = ? AND id = ?")
          .run(JSON.stringify(items), profileId, orderId);
        this.db.prepare('UPDATE profiles SET updated_at_ms = ? WHERE id = ?').run(nowMs, profileId);
        return;
      }

      completed = true;
      truckDeparted = true;
      const baseBucks = Number(row.reward_bucks);
      const baseXp = Number(row.reward_xp);
      const nextStreak = Number(p.order_streak ?? 0) + 1;
      hotStreakBonus = nextStreak % 3 === 0;
      const streakBonusBucks = hotStreakBonus ? Math.round(baseBucks * 0.3) : 0;
      const streakBonusXp = hotStreakBonus ? Math.round(baseXp * 0.25) : 0;

      rewardBucks = baseBucks + streakBonusBucks;
      const requestedGold = round4(Number(row.reward_gold));
      rewardXp = baseXp + streakBonusXp;

      const minted =
        requestedGold > 0
          ? mintGoldWithCapInTx(this.db, profileId, requestedGold, nowMs)
          : { mintedGold: 0, cappedGold: 0, fallbackBucks: 0 };
      rewardGold = minted.mintedGold;
      rewardBucks += minted.fallbackBucks;

      const newXp = Number(p.xp) + rewardXp;
      const newLevel = levelForXp(newXp);

      this.db
        .prepare(
          `UPDATE profiles
           SET farm_bucks = farm_bucks + ?, xp = ?, level = ?, order_streak = ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(baseBucks + streakBonusBucks, newXp, newLevel, nextStreak, nowMs, profileId);

      this.insertLedger(
        profileId,
        'truck_order_complete',
        0,
        rewardBucks,
        rewardGold,
        0,
        {
          orderId,
          slotIndex: Number(row.slot_index),
          isPremium: Boolean(row.is_premium),
          embeddedWater: Number(row.embedded_water),
          requestedGold,
          cappedGold: minted.cappedGold,
          xpGained: rewardXp,
          orderStreak: nextStreak,
          hotStreakBonus,
        },
        nowMs,
      );
      emitGameEventInTx(this.db, profileId, 'truck_order_complete', 1, nowMs);
      addSeasonalPointsInTx(this.db, profileId, 3, nowMs);

      const slotIndex = Number(row.slot_index);
      const isPremium = Boolean(row.is_premium);
      this.db.prepare('DELETE FROM truck_orders WHERE profile_id = ? AND id = ?').run(profileId, orderId);
      this.insertGeneratedTruckOrder(profileId, slotIndex, newLevel, isPremium, nowMs);
      this.ensureOrdersAndBoatInternal(profileId, newLevel, nowMs);
    });

    return {
      profile: this.getProfileSnapshot(profileId, nowMs),
      completed,
      truckDeparted,
      deliveredUnits,
      rewardBucks,
      rewardGold,
      rewardXp,
      hotStreakBonus,
    };
  }

  rerollTruckOrder(profileId: string, orderId: string, nowMs = this.runtime.now()): ProfileSnapshot {
    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      const level = Number(p.level);
      const row = this.db
        .prepare('SELECT * FROM truck_orders WHERE profile_id = ? AND id = ?')
        .get(profileId, orderId);
      if (!row) {
        throw new DomainError(404, 'ORDER_NOT_FOUND', 'Order not found');
      }

      const items = JSON.parse(String(row.items_json)) as OrderItemSpec[];
      if (String(row.status) === 'loading' || items.some((it) => it.deliveredQty > 0)) {
        throw new DomainError(
          400,
          'ORDER_IN_PROGRESS',
          'Cannot skip an order that is already loaded onto the truck',
        );
      }

      const slotIndex = Number(row.slot_index);
      const isPremium = Boolean(row.is_premium);
      this.db.prepare('UPDATE profiles SET order_streak = 0, updated_at_ms = ? WHERE id = ?').run(nowMs, profileId);
      this.db.prepare('DELETE FROM truck_orders WHERE profile_id = ? AND id = ?').run(profileId, orderId);
      this.insertGeneratedTruckOrder(profileId, slotIndex, level, isPremium, nowMs);
    });

    return this.getProfileSnapshot(profileId, nowMs);
  }

  loadBoatCrate(profileId: string, crateIndex: number, nowMs = this.runtime.now()): LoadBoatCrateResult {
    let deliveredUnits = 0;
    let crateFilled = false;
    let boatDeparted = false;
    let bucksGained = 0;
    let goldGained = 0;
    let xpGained = 0;

    runImmediateTransaction(this.db, () => {
      const p = this.requireProfileRow(profileId);
      const level = Number(p.level);
      this.ensureOrdersAndBoatInternal(profileId, level, nowMs);

      const boatRow = this.db
        .prepare('SELECT * FROM boat_contracts WHERE profile_id = ?')
        .get(profileId);
      if (!boatRow) {
        throw new DomainError(404, 'BOAT_NOT_FOUND', 'No boat contract active');
      }
      if (String(boatRow.status) !== 'docked') {
        throw new DomainError(400, 'BOAT_AWAY', 'Cargo boat is away on its river route');
      }

      const crates = JSON.parse(String(boatRow.crates_json)) as BoatCrateSnapshot[];
      const crate = crates.find((c) => c.crateIndex === crateIndex);
      if (!crate) {
        throw new DomainError(404, 'CRATE_NOT_FOUND', 'Boat crate not found');
      }
      if (crate.filled || crate.deliveredQty >= crate.requiredQty) {
        throw new DomainError(400, 'CRATE_ALREADY_FILLED', 'This crate is already loaded');
      }

      let currentWood = Number(p.wood);
      const needed = Math.max(0, crate.requiredQty - crate.deliveredQty);
      const owned =
        crate.itemKey === 'wood' ? currentWood : this.getInventoryQty(profileId, crate.itemKey);
      const take = Math.min(needed, owned);
      if (take <= 0) {
        throw new DomainError(
          400,
          'INSUFFICIENT_ITEMS',
          `Need ${crate.label} to load this crate`,
        );
      }

      if (crate.itemKey === 'wood') {
        currentWood -= take;
        this.db
          .prepare('UPDATE profiles SET wood = ?, updated_at_ms = ? WHERE id = ?')
          .run(currentWood, nowMs, profileId);
      } else {
        this.adjustInventory(profileId, crate.itemKey, -take);
      }

      crate.deliveredQty += take;
      deliveredUnits = take;

      if (crate.deliveredQty >= crate.requiredQty) {
        crate.filled = true;
        crateFilled = true;
        bucksGained += crate.crateRewardBucks;
        xpGained += crate.crateRewardXp;
      }

      const allCratesFilled = crates.every((c) => c.filled);
      if (allCratesFilled) {
        boatDeparted = true;
        bucksGained += Number(boatRow.completion_bonus_bucks);
        goldGained = round4(Number(boatRow.completion_bonus_gold));
        xpGained += Number(boatRow.completion_bonus_xp);

        const nextArrivalAtMs = nowMs + BOAT_RETURN_COOLDOWN_SECONDS * 1000;
        this.db
          .prepare(
            `UPDATE boat_contracts
             SET status = 'away', crates_json = ?, next_arrival_at_ms = ?
             WHERE profile_id = ?`,
          )
          .run(JSON.stringify(crates), nextArrivalAtMs, profileId);
      } else {
        this.db
          .prepare('UPDATE boat_contracts SET crates_json = ? WHERE profile_id = ?')
          .run(JSON.stringify(crates), profileId);
      }

      if (bucksGained > 0 || goldGained > 0 || xpGained > 0) {
        const requestedGold = goldGained;
        const minted =
          requestedGold > 0
            ? mintGoldWithCapInTx(this.db, profileId, requestedGold, nowMs)
            : { mintedGold: 0, cappedGold: 0, fallbackBucks: 0 };
        goldGained = minted.mintedGold;
        const baseBucksGain = bucksGained;
        bucksGained += minted.fallbackBucks;

        const newXp = Number(p.xp) + xpGained;
        const newLevel = levelForXp(newXp);
        this.db
          .prepare(
            `UPDATE profiles
             SET farm_bucks = farm_bucks + ?, xp = ?, level = ?, updated_at_ms = ?
             WHERE id = ?`,
          )
          .run(baseBucksGain, newXp, newLevel, nowMs, profileId);

        this.insertLedger(
          profileId,
          boatDeparted ? 'boat_contract_complete' : 'boat_crate_loaded',
          0,
          bucksGained,
          goldGained,
          0,
          {
            contractId: String(boatRow.id),
            crateIndex,
            boatDeparted,
            embeddedWater: Number(boatRow.embedded_water),
            requestedGold,
            cappedGold: minted.cappedGold,
            xpGained,
          },
          nowMs,
        );
      } else {
        this.db.prepare('UPDATE profiles SET updated_at_ms = ? WHERE id = ?').run(nowMs, profileId);
      }
      if (crateFilled) {
        emitGameEventInTx(this.db, profileId, 'boat_crate_loaded', 1, nowMs);
      }
      if (boatDeparted) {
        emitGameEventInTx(this.db, profileId, 'boat_contract_complete', 1, nowMs);
      }
    });

    return {
      profile: this.getProfileSnapshot(profileId, nowMs),
      crateIndex,
      deliveredUnits,
      crateFilled,
      boatDeparted,
      bucksGained,
      goldGained,
      xpGained,
    };
  }

  private loadAndEnsureOrdersAndBoat(
    profileId: string,
    level: number,
    nowMs: number,
  ): { truckOrders: TruckOrderSnapshot[]; boatContract: BoatContractSnapshot } {
    const slotCount = getOrderBoardSlotCount(level);
    const existingOrderCount = Number(
      (
        this.db
          .prepare('SELECT COUNT(*) AS cnt FROM truck_orders WHERE profile_id = ?')
          .get(profileId) as { cnt: number }
      ).cnt,
    );
    const existingBoat = this.db
      .prepare('SELECT status, crates_json, expires_at_ms, next_arrival_at_ms FROM boat_contracts WHERE profile_id = ?')
      .get(profileId);

    const boatNeedsRefresh =
      !existingBoat ||
      (String(existingBoat.status) === 'away' &&
        existingBoat.next_arrival_at_ms !== null &&
        nowMs >= Number(existingBoat.next_arrival_at_ms)) ||
      (String(existingBoat.status) === 'docked' &&
        nowMs >= Number(existingBoat.expires_at_ms) &&
        !(JSON.parse(String(existingBoat.crates_json)) as BoatCrateSnapshot[]).some(
          (c) => c.deliveredQty > 0,
        ));

    if (existingOrderCount < slotCount || boatNeedsRefresh) {
      runImmediateTransaction(this.db, () => {
        this.ensureOrdersAndBoatInternal(profileId, level, nowMs);
      });
    }

    const truckOrders = this.db
      .prepare(
        `SELECT id, slot_index, buyer_name, is_premium, items_json, embedded_water,
                reward_bucks, reward_gold, reward_xp, status, created_at_ms
         FROM truck_orders WHERE profile_id = ? ORDER BY slot_index ASC`,
      )
      .all(profileId)
      .map(
        (r): TruckOrderSnapshot => ({
          id: String(r.id),
          slotIndex: Number(r.slot_index),
          buyerName: String(r.buyer_name),
          isPremium: Boolean(r.is_premium),
          items: JSON.parse(String(r.items_json)) as OrderItemSpec[],
          embeddedWater: round4(Number(r.embedded_water)),
          rewardBucks: Number(r.reward_bucks),
          rewardGold: round4(Number(r.reward_gold)),
          rewardXp: Number(r.reward_xp),
          status: String(r.status) === 'loading' ? 'loading' : 'open',
          createdAtMs: Number(r.created_at_ms),
        }),
      );

    const boatRow = this.db
      .prepare('SELECT * FROM boat_contracts WHERE profile_id = ?')
      .get(profileId)!;

    const boatContract: BoatContractSnapshot = {
      id: String(boatRow.id),
      weekNumber: Number(boatRow.week_number),
      title: String(boatRow.title),
      status: String(boatRow.status) === 'away' ? 'away' : 'docked',
      crates: JSON.parse(String(boatRow.crates_json)) as BoatCrateSnapshot[],
      embeddedWater: round4(Number(boatRow.embedded_water)),
      completionBonusBucks: Number(boatRow.completion_bonus_bucks),
      completionBonusGold: round4(Number(boatRow.completion_bonus_gold)),
      completionBonusXp: Number(boatRow.completion_bonus_xp),
      expiresAtMs: Number(boatRow.expires_at_ms),
      nextArrivalAtMs:
        boatRow.next_arrival_at_ms !== null ? Number(boatRow.next_arrival_at_ms) : null,
    };

    return { truckOrders, boatContract };
  }

  private ensureOrdersAndBoatInternal(profileId: string, level: number, nowMs: number): void {
    const slotCount = getOrderBoardSlotCount(level);
    const existingRows = this.db
      .prepare('SELECT slot_index, is_premium FROM truck_orders WHERE profile_id = ?')
      .all(profileId);
    const takenSlots = new Set(existingRows.map((r) => Number(r.slot_index)));
    let premiumCount = existingRows.filter((r) => Boolean(r.is_premium)).length;

    for (let slot = 0; slot < slotCount; slot++) {
      if (takenSlots.has(slot)) continue;
      const shouldBePremium = premiumCount < ORDER_BOARD_PREMIUM_COUNT;
      if (shouldBePremium) premiumCount += 1;
      this.insertGeneratedTruckOrder(profileId, slot, level, shouldBePremium, nowMs);
    }

    const boatRow = this.db
      .prepare('SELECT * FROM boat_contracts WHERE profile_id = ?')
      .get(profileId);

    if (!boatRow) {
      this.insertGeneratedBoatContract(profileId, 1, level, nowMs);
      return;
    }

    const status = String(boatRow.status);
    const nextArrivalAtMs =
      boatRow.next_arrival_at_ms !== null ? Number(boatRow.next_arrival_at_ms) : null;
    const expiresAtMs = Number(boatRow.expires_at_ms);
    const crates = JSON.parse(String(boatRow.crates_json)) as BoatCrateSnapshot[];
    const hasProgress = crates.some((c) => c.deliveredQty > 0);

    if (
      (status === 'away' && nextArrivalAtMs !== null && nowMs >= nextArrivalAtMs) ||
      (status === 'docked' && nowMs >= expiresAtMs && !hasProgress)
    ) {
      const nextWeek = Number(boatRow.week_number) + 1;
      this.db.prepare('DELETE FROM boat_contracts WHERE profile_id = ?').run(profileId);
      this.insertGeneratedBoatContract(profileId, nextWeek, level, nowMs);
    }
  }

  private getEligibleOrderItemPool(
    profileId: string,
    level: number,
  ): { cropKeys: string[]; advancedKeys: string[] } {
    const unlockedCrops = (Object.values(CROP_CONFIGS) as Array<(typeof CROP_CONFIGS)[CropId]>)
      .filter((c) => c.unlockLevel <= level)
      .map((c) => `crop:${c.id}`);
    const cropKeys = unlockedCrops.length > 0 ? unlockedCrops : ['crop:wheat'];

    const builtPens = this.db
      .prepare('SELECT pen_kind FROM animal_pens WHERE profile_id = ? AND animal_count > 0')
      .all(profileId) as Array<{ pen_kind: string }>;
    const animalKeys: string[] = [];
    for (const row of builtPens) {
      const def = ANIMAL_PEN_DEFS[row.pen_kind as AnimalPenKind];
      if (def && def.unlockLevel <= level) {
        animalKeys.push(def.productItemKey);
      }
    }

    const builtBuildings = new Set(
      (
        this.db
          .prepare('SELECT building_kind FROM production_buildings WHERE profile_id = ?')
          .all(profileId) as Array<{ building_kind: string }>
      ).map((r) => String(r.building_kind)),
    );

    // Compute transitively producible items from unlocked crops + active pens + built stations
    const producible = new Set<string>([...cropKeys, ...animalKeys]);
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const recipe of RECIPE_DEFS) {
        if (producible.has(recipe.outputItemKey)) continue;
        if (recipe.unlockLevel > level || !builtBuildings.has(recipe.buildingKind)) continue;
        const canCraft = recipe.inputs.every(
          (inp) => inp.itemKey === 'wood' || producible.has(inp.itemKey),
        );
        if (canCraft) {
          producible.add(recipe.outputItemKey);
          progressed = true;
        }
      }
    }

    const plantedOrchards = this.db
      .prepare('SELECT DISTINCT tree_kind FROM orchard_trees WHERE profile_id = ?')
      .all(profileId) as Array<{ tree_kind: string }>;
    const fruitKeys: string[] = [];
    for (const row of plantedOrchards) {
      const def = ORCHARD_TREE_DEFS[row.tree_kind as OrchardTreeKind];
      if (def && def.unlockLevel <= level) {
        fruitKeys.push(def.fruitItemKey);
      }
    }

    const craftedKeys = Array.from(producible).filter((k) => k.startsWith('crafted:'));
    return {
      cropKeys,
      advancedKeys: [...animalKeys, ...fruitKeys, ...craftedKeys],
    };
  }

  private shuffleStrings(list: string[]): string[] {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.runtime.randomInt(0, i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  private insertGeneratedTruckOrder(
    profileId: string,
    slotIndex: number,
    level: number,
    isPremium: boolean,
    nowMs: number,
  ): void {
    const { cropKeys, advancedKeys } = this.getEligibleOrderItemPool(profileId, level);
    const totalAvailable = cropKeys.length + advancedKeys.length;
    const maxDistinct = Math.min(totalAvailable, level >= 3 ? 3 : 2);
    const itemCount = maxDistinct <= 1 ? 1 : this.runtime.randomInt(1, maxDistinct + 1);

    const shuffledAdvanced = this.shuffleStrings(advancedKeys);
    const shuffledCrops = this.shuffleStrings(cropKeys);
    const selectedKeys: string[] = [];

    if (
      shuffledAdvanced.length > 0 &&
      (isPremium || itemCount >= 2 || this.runtime.randomInt(0, 2) === 0)
    ) {
      const advTarget =
        itemCount >= 3 && shuffledAdvanced.length >= 2 && this.runtime.randomInt(0, 2) === 0
          ? 2
          : 1;
      for (let i = 0; i < advTarget && selectedKeys.length < itemCount; i++) {
        selectedKeys.push(shuffledAdvanced[i]);
      }
    }

    for (const ck of shuffledCrops) {
      if (selectedKeys.length >= itemCount) break;
      if (!selectedKeys.includes(ck)) {
        selectedKeys.push(ck);
      }
    }

    const items: OrderItemSpec[] = selectedKeys.map((itemKey) => {
      const vals = getItemBaseValues(itemKey);
      const isRawCrop = itemKey.startsWith('crop:');
      const minQty = isRawCrop ? (itemCount === 1 ? 3 : 2) : 1;
      const maxQty = isRawCrop ? (itemCount === 1 ? 6 : 5) : 2;
      const requiredQty = this.runtime.randomInt(minQty, maxQty + 1);
      return {
        itemKey,
        cropId: vals.cropId,
        label: vals.label,
        requiredQty,
        deliveredQty: 0,
        embeddedWaterPerUnit: vals.embeddedWaterPerUnit,
      };
    });

    const rewards = calculateOrderRewards(items, isPremium);
    const buyerName = ORDER_BUYER_NAMES[this.runtime.randomInt(0, ORDER_BUYER_NAMES.length)];

    this.db
      .prepare(
        `INSERT INTO truck_orders (
          id, profile_id, slot_index, buyer_name, is_premium, items_json,
          embedded_water, reward_bucks, reward_gold, reward_xp, status, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      )
      .run(
        this.runtime.randomUUID(),
        profileId,
        slotIndex,
        buyerName,
        isPremium ? 1 : 0,
        JSON.stringify(items),
        rewards.embeddedWater,
        rewards.rewardBucks,
        rewards.rewardGold,
        rewards.rewardXp,
        nowMs,
      );
  }

  private insertGeneratedBoatContract(
    profileId: string,
    weekNumber: number,
    level: number,
    nowMs: number,
  ): void {
    const { cropKeys, advancedKeys } = this.getEligibleOrderItemPool(profileId, level);
    const shuffledCrops = this.shuffleStrings(cropKeys);
    const shuffledAdv = this.shuffleStrings(advancedKeys);

    const crateCount = getBoatCrateCount(level);
    const rawCrates: Array<{ itemKey: string; requiredQty: number }> = [];

    for (let i = 0; i < crateCount; i++) {
      if (i === crateCount - 1 && crateCount >= 4 && this.runtime.randomInt(0, 2) === 0) {
        rawCrates.push({
          itemKey: 'wood',
          requiredQty: this.runtime.randomInt(10, 19),
        });
      } else if (shuffledAdv.length > 0 && i % 2 === 1) {
        const advKey = shuffledAdv[Math.floor(i / 2) % shuffledAdv.length];
        rawCrates.push({
          itemKey: advKey,
          requiredQty: this.runtime.randomInt(2, 5),
        });
      } else {
        const cropKey = shuffledCrops[i % shuffledCrops.length];
        rawCrates.push({
          itemKey: cropKey,
          requiredQty: this.runtime.randomInt(6, 13),
        });
      }
    }

    const rewards = calculateBoatContractRewards(rawCrates);
    const crates: BoatCrateSnapshot[] = rawCrates.map((rc, idx) => {
      const vals = getItemBaseValues(rc.itemKey);
      return {
        crateIndex: idx,
        itemKey: rc.itemKey,
        cropId: vals.cropId,
        label: vals.label,
        requiredQty: rc.requiredQty,
        deliveredQty: 0,
        embeddedWaterPerUnit: vals.embeddedWaterPerUnit,
        crateRewardBucks: rewards.crateRewards[idx].crateRewardBucks,
        crateRewardXp: rewards.crateRewards[idx].crateRewardXp,
        filled: false,
      };
    });

    const title = BOAT_CONTRACT_TITLES[(weekNumber - 1) % BOAT_CONTRACT_TITLES.length];
    const expiresAtMs = nowMs + BOAT_CONTRACT_DURATION_SECONDS * 1000;

    this.db
      .prepare(
        `INSERT INTO boat_contracts (
          profile_id, id, week_number, title, status, crates_json,
          embedded_water, completion_bonus_bucks, completion_bonus_gold, completion_bonus_xp,
          expires_at_ms, next_arrival_at_ms
        ) VALUES (?, ?, ?, ?, 'docked', ?, ?, ?, ?, ?, ?, NULL)`,
      )
      .run(
        profileId,
        this.runtime.randomUUID(),
        weekNumber,
        title,
        JSON.stringify(crates),
        rewards.embeddedWater,
        rewards.completionBonusBucks,
        rewards.completionBonusGold,
        rewards.completionBonusXp,
        expiresAtMs,
      );
  }

  private seedProfileRows(profileId: string, name: string, nowMs: number): void {
    this.db
      .prepare(
        `INSERT INTO profiles (
          id, name, xp, level, water, backed_water_balance, backed_water_spent,
          farm_bucks, harvest_gold, gold_minted_total, pending_gold,
          wood, shed_tier, barn_repaired, rain_barrel_tier, rain_barrel_collected_at_ms,
          created_at_ms, updated_at_ms, last_seen_at_ms
        ) VALUES (?, ?, 0, ?, ?, ?, 0, ?, ?, 0, 0, ?, 1, 0, 1, ?, ?, ?, ?)`,
      )
      .run(
        profileId,
        name,
        STARTER_RESOURCES.level,
        STARTER_RESOURCES.water,
        STARTER_RESOURCES.water,
        STARTER_RESOURCES.farmBucks,
        STARTER_RESOURCES.harvestGold,
        STARTER_RESOURCES.wood,
        nowMs,
        nowMs,
        nowMs,
        nowMs,
      );

    this.db
      .prepare('INSERT INTO unlocked_zones (profile_id, zone_id, unlocked_at_ms) VALUES (?, ?, ?)')
      .run(profileId, 'starter_yard', nowMs);

    const insertPlacement = this.db.prepare(
      `INSERT INTO placements (
        profile_id, id, kind, grid_x, grid_z, footprint_w, footprint_d, rotation, zone_id, movable
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertPlot = this.db.prepare(
      `INSERT INTO plot_crops (profile_id, plot_id, crop_id, planted_at_ms, watered_at_ms, water_spent)
       VALUES (?, ?, NULL, NULL, NULL, 0)`,
    );

    for (const pl of STARTER_PLACEMENTS) {
      insertPlacement.run(
        profileId,
        pl.id,
        pl.kind,
        pl.gridX,
        pl.gridZ,
        pl.footprintW,
        pl.footprintD,
        pl.rotation,
        pl.zoneId ?? null,
        pl.movable ? 1 : 0,
      );
      if (pl.kind === 'dirt_plot') {
        insertPlot.run(profileId, pl.id);
      }
    }

    this.db
      .prepare("INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, 'seed:wheat', ?)")
      .run(profileId, STARTER_RESOURCES.wheatSeeds);

    const insertTree = this.db.prepare(
      `INSERT INTO forest_trees (profile_id, tree_id, grid_x, grid_z, scale, chopped_at_ms)
       VALUES (?, ?, ?, ?, ?, NULL)`,
    );
    for (const t of STARTER_FOREST_TREES) {
      insertTree.run(profileId, t.id, t.gridX, t.gridZ, t.scale);
    }

    this.ensureOrdersAndBoatInternal(profileId, STARTER_RESOURCES.level, nowMs);
  }

  private loadMinigameStatus(
    profileId: string,
    nowMs: number,
  ): { roundsToday: number; dailyCap: number; nextAvailableAtMs: number | null } {
    const { startMs, endMs } = getUtcDayBoundsMs(nowMs);
    const countRow = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM minigame_rounds
         WHERE profile_id = ? AND completed_at_ms IS NOT NULL
           AND completed_at_ms >= ? AND completed_at_ms < ?`,
      )
      .get(profileId, startMs, endMs) as { cnt?: number } | undefined;

    const lastRow = this.db
      .prepare(
        `SELECT MAX(completed_at_ms) AS last_ms
         FROM minigame_rounds
         WHERE profile_id = ? AND completed_at_ms IS NOT NULL`,
      )
      .get(profileId) as { last_ms?: number | null } | undefined;

    const lastCompletedMs =
      lastRow?.last_ms !== null && lastRow?.last_ms !== undefined ? Number(lastRow.last_ms) : null;
    const cooldownUntilMs =
      lastCompletedMs !== null ? lastCompletedMs + MINIGAME_COOLDOWN_SECONDS * 1000 : null;
    return {
      roundsToday: Number(countRow?.cnt ?? 0),
      dailyCap: MINIGAME_DAILY_CAP,
      nextAvailableAtMs:
        cooldownUntilMs !== null && cooldownUntilMs > nowMs ? cooldownUntilMs : null,
    };
  }

  private loadPersonalBests(profileId: string): Partial<Record<PlayableMinigameId, number>> {
    const rows = this.db
      .prepare(
        `SELECT game_id, MAX(score) AS best
         FROM minigame_rounds
         WHERE profile_id = ? AND score IS NOT NULL
         GROUP BY game_id`,
      )
      .all(profileId) as Array<{ game_id: string; best: number }>;
    const bests: Partial<Record<PlayableMinigameId, number>> = {};
    for (const r of rows) {
      bests[String(r.game_id) as PlayableMinigameId] = Number(r.best);
    }
    return bests;
  }

  private requireProfileRow(profileId: string): Record<string, unknown> {
    const row = this.db.prepare('SELECT * FROM profiles WHERE id = ?').get(profileId);
    if (!row) throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
    return row;
  }

  private requirePlotRow(profileId: string, plotId: string): Record<string, unknown> {
    const row = this.db
      .prepare('SELECT * FROM plot_crops WHERE profile_id = ? AND plot_id = ?')
      .get(profileId, plotId);
    if (!row) throw new DomainError(404, 'PLOT_NOT_FOUND', 'Plot not found');
    return row;
  }

  private loadInventory(profileId: string): Record<string, number> {
    const rows = this.db
      .prepare('SELECT item_key, quantity FROM inventory_items WHERE profile_id = ? AND quantity > 0')
      .all(profileId);
    const inv: Record<string, number> = {};
    for (const r of rows) {
      inv[String(r.item_key)] = Number(r.quantity);
    }
    return inv;
  }

  private getInventoryQty(profileId: string, itemKey: string): number {
    const row = this.db
      .prepare('SELECT quantity FROM inventory_items WHERE profile_id = ? AND item_key = ?')
      .get(profileId, itemKey);
    return row ? Number(row.quantity) : 0;
  }

  private adjustInventory(profileId: string, itemKey: string, delta: number): void {
    const nextQty = this.getInventoryQty(profileId, itemKey) + delta;
    if (nextQty <= 0) {
      this.db
        .prepare('DELETE FROM inventory_items WHERE profile_id = ? AND item_key = ?')
        .run(profileId, itemKey);
    } else {
      this.db
        .prepare(
          `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, ?, ?)
           ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = excluded.quantity`,
        )
        .run(profileId, itemKey, nextQty);
    }
  }

  private insertLedger(
    profileId: string,
    eventType: string,
    waterDelta: number,
    bucksDelta: number,
    goldDelta: number,
    woodDelta: number,
    metadata: Record<string, unknown>,
    createdAtMs: number,
  ): void {
    this.db
      .prepare(
        `INSERT INTO ledger_events (
          id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        this.runtime.randomUUID(),
        profileId,
        eventType,
        waterDelta,
        bucksDelta,
        goldDelta,
        woodDelta,
        JSON.stringify(metadata),
        createdAtMs,
      );
  }
}
