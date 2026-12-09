import type { DatabaseSync } from 'node:sqlite';
import {
  COMPOST_SALVAGE_CONFIG,
  CROP_CONFIGS,
  GOLDEN_HARVEST_CHANCE_PCT,
  applyBeautyXpBonus,
  calculateGoldenHarvestBonus,
  calculateShedCapacity,
  calculateShedUsed,
  evaluatePlotState,
  getHoeGoldenBonusPct,
  levelForXp,
  type BoostWindow,
  type CropId,
  type PlotBatchAction,
  type PlotBatchItemResult,
  type PlotBatchResponse,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';
import { emitGameEventInTx } from './QuestRepository.js';
import { loadBeautyXpBonusPct } from './LivingValleyRepository.js';
import { loadBoostWindows } from './RainstormRepository.js';
import { spendWaterInTx } from './solvency.js';

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

/**
 * Executes atomic multi-plot batch farming actions (plant/water/harvest/compost)
 * inside a single SQLite BEGIN IMMEDIATE transaction with per-action result reporting.
 */
export class PlotBatchRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  runBatch(
    profileId: string,
    actions: PlotBatchAction[],
    nowMs = this.runtime.now(),
  ): PlotBatchResponse {
    if (!Array.isArray(actions) || actions.length === 0 || actions.length > 32) {
      throw new DomainError(400, 'INVALID_BATCH', 'actions must contain between 1 and 32 items');
    }

    const results: PlotBatchItemResult[] = [];
    let succeededCount = 0;
    let failedCount = 0;

    runImmediateTransaction(this.db, () => {
      const profile = this.db.prepare('SELECT * FROM profiles WHERE id = ?').get(profileId) as
        | Record<string, unknown>
        | undefined;
      if (!profile) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      let currentWater = Number(profile.water);
      let currentBucks = Number(profile.farm_bucks);
      let currentXp = Number(profile.xp);
      let currentLevel = Number(profile.level);
      const currentWood = Number(profile.wood);
      const hoeTier = Number(profile.hoe_tier ?? 1);
      const shedCap = calculateShedCapacity(
        Number(profile.shed_tier),
        Boolean(profile.barn_repaired),
      );

      const boostWindows = loadBoostWindows(this.db, profileId);
      const beautyXpPct = loadBeautyXpBonusPct(this.db, profileId);
      let plantedAny = false;

      for (const item of actions) {
        try {
          const res = this.executeSingleInTx(
            profileId,
            item,
            {
              water: currentWater,
              bucks: currentBucks,
              xp: currentXp,
              level: currentLevel,
              wood: currentWood,
              shedCap,
              hoeTier,
              beautyXpPct,
            },
            nowMs,
            boostWindows,
          );
          currentWater = res.nextState.water;
          currentBucks = res.nextState.bucks;
          currentXp = res.nextState.xp;
          currentLevel = res.nextState.level;
          if (item.action === 'plant') plantedAny = true;
          succeededCount += 1;
          results.push(res.result);
        } catch (err) {
          failedCount += 1;
          if (err instanceof DomainError) {
            results.push({
              plotId: item.plotId,
              action: item.action,
              ok: false,
              errorCode: err.code,
              message: err.message,
            });
          } else {
            results.push({
              plotId: item.plotId,
              action: item.action,
              ok: false,
              errorCode: 'BATCH_ITEM_FAILED',
              message: 'Action failed',
            });
          }
        }
      }

      if (succeededCount > 0) {
        this.db
          .prepare(
            `UPDATE profiles
             SET farm_bucks = ?, xp = ?, level = ?, updated_at_ms = ?
             WHERE id = ?`,
          )
          .run(currentBucks, currentXp, currentLevel, nowMs, profileId);
      }
      if (plantedAny) {
        this.farmRepo.distributeSprinklerWaterInTx(profileId, nowMs);
      }
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      results,
      succeededCount,
      failedCount,
    };
  }

  private executeSingleInTx(
    profileId: string,
    item: PlotBatchAction,
    state: {
      water: number;
      bucks: number;
      xp: number;
      level: number;
      wood: number;
      shedCap: number;
      hoeTier: number;
      beautyXpPct: number;
    },
    nowMs: number,
    boostWindows: readonly BoostWindow[],
  ): {
    result: PlotBatchItemResult;
    nextState: typeof state;
  } {
    const plotRow = this.db
      .prepare('SELECT * FROM plot_crops WHERE profile_id = ? AND plot_id = ?')
      .get(profileId, item.plotId) as Record<string, unknown> | undefined;
    if (!plotRow) {
      throw new DomainError(404, 'PLOT_NOT_FOUND', 'Plot not found');
    }

    const cropId = plotRow.crop_id ? (String(plotRow.crop_id) as CropId) : null;
    const evalState = evaluatePlotState(
      {
        cropId,
        plantedAtMs: plotRow.planted_at_ms !== null ? Number(plotRow.planted_at_ms) : null,
        wateredAtMs: plotRow.watered_at_ms !== null ? Number(plotRow.watered_at_ms) : null,
      },
      nowMs,
      boostWindows,
    );

    if (item.action === 'plant') {
      const targetCropId = item.cropId;
      if (!targetCropId || !(targetCropId in CROP_CONFIGS)) {
        throw new DomainError(400, 'INVALID_CROP', 'Unknown crop');
      }
      const crop = CROP_CONFIGS[targetCropId];
      if (state.level < crop.unlockLevel) {
        throw new DomainError(400, 'LEVEL_LOCKED', `${crop.name} unlocks at Level ${crop.unlockLevel}`);
      }
      if (evalState.stage !== 'empty') {
        throw new DomainError(409, 'PLOT_NOT_EMPTY', `Plot is currently ${evalState.stage}`);
      }
      const seeds = this.getInventoryQty(profileId, `seed:${targetCropId}`);
      if (seeds < 1) {
        throw new DomainError(400, 'NO_SEEDS', `No ${crop.name} seeds in inventory`);
      }
      this.adjustInventory(profileId, `seed:${targetCropId}`, -1);
      this.db
        .prepare(
          `UPDATE plot_crops
           SET crop_id = ?, planted_at_ms = ?, watered_at_ms = NULL, water_spent = 0
           WHERE profile_id = ? AND plot_id = ?`,
        )
        .run(targetCropId, nowMs, profileId, item.plotId);
      this.insertLedger(profileId, 'plant_crop', 0, 0, 0, 0, {
        plotId: item.plotId,
        cropId: targetCropId,
        batch: true,
      }, nowMs);
      emitGameEventInTx(this.db, profileId, 'plant_crop', 1, nowMs);
      return {
        result: { plotId: item.plotId, action: 'plant', ok: true },
        nextState: state,
      };
    }

    if (item.action === 'water') {
      if (evalState.stage !== 'planted_dry' || !cropId) {
        throw new DomainError(409, 'CANNOT_WATER', `Plot cannot be watered in stage: ${evalState.stage}`);
      }
      const crop = CROP_CONFIGS[cropId];
      const { nextWater, backedUsed } = spendWaterInTx(this.db, profileId, crop.waterCost, nowMs);
      this.db
        .prepare(
          'UPDATE plot_crops SET watered_at_ms = ?, water_spent = ? WHERE profile_id = ? AND plot_id = ?',
        )
        .run(nowMs, crop.waterCost, profileId, item.plotId);
      this.insertLedger(profileId, 'water_plot', -crop.waterCost, 0, 0, 0, {
        plotId: item.plotId,
        cropId,
        backedUsed,
        batch: true,
      }, nowMs);
      emitGameEventInTx(this.db, profileId, 'water_plot', 1, nowMs);
      return {
        result: { plotId: item.plotId, action: 'water', ok: true },
        nextState: { ...state, water: nextWater },
      };
    }

    if (item.action === 'harvest') {
      if (evalState.stage !== 'mature' || !cropId) {
        throw new DomainError(409, 'NOT_MATURE', `Plot is ${evalState.stage}, not ready to harvest`);
      }
      const crop = CROP_CONFIGS[cropId];
      const yieldQty = this.runtime.randomInt(crop.minYield, crop.maxYield + 1);
      const shedUsed = calculateShedUsed(state.wood, this.loadInventory(profileId));
      const slotsNeeded = yieldQty * crop.shedSlotsPerUnit;
      if (shedUsed + slotsNeeded > state.shedCap) {
        throw new DomainError(
          409,
          'SHED_FULL',
          `Shed full (${shedUsed}/${state.shedCap}). Sell crops or upgrade Shed.`,
        );
      }

      const goldenChance = GOLDEN_HARVEST_CHANCE_PCT + getHoeGoldenBonusPct(state.hoeTier);
      const goldenHarvest = this.runtime.randomInt(0, 100) < goldenChance;
      const bonus = goldenHarvest ? calculateGoldenHarvestBonus(cropId) : { bonusBucks: 0, bonusXp: 0 };
      const xpGained = applyBeautyXpBonus(crop.xpPerHarvest + bonus.bonusXp, state.beautyXpPct);
      const nextXp = state.xp + xpGained;
      const nextLevel = levelForXp(nextXp);
      const nextBucks = state.bucks + bonus.bonusBucks;

      this.adjustInventory(profileId, `crop:${cropId}`, yieldQty);
      this.db
        .prepare(
          `UPDATE plot_crops
           SET crop_id = NULL, planted_at_ms = NULL, watered_at_ms = NULL, water_spent = 0
           WHERE profile_id = ? AND plot_id = ?`,
        )
        .run(profileId, item.plotId);
      this.insertLedger(profileId, 'harvest_crop', 0, bonus.bonusBucks, 0, 0, {
        plotId: item.plotId,
        cropId,
        quantity: yieldQty,
        xpGained,
        goldenHarvest,
        bonusBucks: bonus.bonusBucks,
        batch: true,
      }, nowMs);
      emitGameEventInTx(this.db, profileId, 'harvest_crop', 1, nowMs);
      if (goldenHarvest) {
        emitGameEventInTx(this.db, profileId, 'golden_harvest', 1, nowMs);
      }

      return {
        result: {
          plotId: item.plotId,
          action: 'harvest',
          ok: true,
          harvested: {
            cropId,
            quantity: yieldQty,
            xpGained,
            goldenHarvest,
            bonusBucks: bonus.bonusBucks,
          },
        },
        nextState: {
          ...state,
          bucks: nextBucks,
          xp: nextXp,
          level: nextLevel,
        },
      };
    }

    if (item.action === 'compost') {
      if (evalState.stage !== 'withered') {
        throw new DomainError(409, 'NOT_WITHERED', 'Only withered plots can be composted');
      }
      this.db
        .prepare(
          `UPDATE plot_crops
           SET crop_id = NULL, planted_at_ms = NULL, watered_at_ms = NULL, water_spent = 0
           WHERE profile_id = ? AND plot_id = ?`,
        )
        .run(profileId, item.plotId);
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
        { plotId: item.plotId, batch: true },
        nowMs,
      );
      return {
        result: { plotId: item.plotId, action: 'compost', ok: true },
        nextState: {
          ...state,
          bucks: state.bucks + COMPOST_SALVAGE_CONFIG.bucksReward,
        },
      };
    }

    throw new DomainError(400, 'INVALID_BATCH_ACTION', `Unsupported action: ${String(item.action)}`);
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
