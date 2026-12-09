import type { DatabaseSync } from 'node:sqlite';
import {
  RAIN_BARREL_TIERS,
  evaluateRainBarrel,
  getCanRainBarrelMultiplier,
  type ProfileSnapshot,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';
import { emitGameEventInTx } from './QuestRepository.js';
import { creditFreeWaterInTx } from './solvency.js';

/**
 * Handles passive Rain Barrel water collection (strictly free non-backed water)
 * and capacity/rate tier upgrades.
 */
export class RainBarrelRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  collect(
    profileId: string,
    nowMs = this.runtime.now(),
  ): { profile: ProfileSnapshot; waterCollected: number } {
    let waterCollected = 0;

    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare(
          'SELECT id, rain_barrel_tier, rain_barrel_collected_at_ms, can_tier FROM profiles WHERE id = ?',
        )
        .get(profileId) as
        | {
            id: string;
            rain_barrel_tier: number;
            rain_barrel_collected_at_ms: number;
            can_tier: number;
          }
        | undefined;
      if (!p) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const tier = Number(p.rain_barrel_tier ?? 1);
      const canTier = Number(p.can_tier ?? 1);
      const collectedAtMs = Number(p.rain_barrel_collected_at_ms ?? nowMs);
      const barrel = evaluateRainBarrel(tier, collectedAtMs, nowMs);

      if (barrel.storedWater < 0.5) {
        throw new DomainError(
          409,
          'RAIN_BARREL_NOT_READY',
          'Rain Barrel needs at least 0.50 W to collect',
        );
      }

      const canMultiplier = getCanRainBarrelMultiplier(canTier);
      waterCollected = Math.round(barrel.storedWater * canMultiplier * 100) / 100;
      creditFreeWaterInTx(this.db, profileId, waterCollected, nowMs);
      this.db
        .prepare(
          'UPDATE profiles SET rain_barrel_collected_at_ms = ?, updated_at_ms = ? WHERE id = ?',
        )
        .run(nowMs, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'rain_barrel_collect', ?, 0, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          waterCollected,
          JSON.stringify({ tier, backed: false }),
          nowMs,
        );
      emitGameEventInTx(this.db, profileId, 'rain_barrel_collect', 1, nowMs);
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      waterCollected,
    };
  }

  upgrade(profileId: string, nowMs = this.runtime.now()): ProfileSnapshot {
    runImmediateTransaction(this.db, () => {
      const p = this.db
        .prepare('SELECT id, rain_barrel_tier, farm_bucks, wood FROM profiles WHERE id = ?')
        .get(profileId) as
        | { id: string; rain_barrel_tier: number; farm_bucks: number; wood: number }
        | undefined;
      if (!p) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const currentTier = Number(p.rain_barrel_tier ?? 1);
      const nextTierCfg = RAIN_BARREL_TIERS.find((t) => t.tier === currentTier + 1);
      if (!nextTierCfg) {
        throw new DomainError(409, 'RAIN_BARREL_MAX_TIER', 'Rain Barrel is already max tier');
      }

      const bucks = Number(p.farm_bucks);
      const wood = Number(p.wood);
      if (bucks < nextTierCfg.costBucks) {
        throw new DomainError(
          400,
          'INSUFFICIENT_BUCKS',
          `Need ${nextTierCfg.costBucks} Farm Bucks to upgrade Rain Barrel`,
        );
      }
      if (wood < nextTierCfg.costWood) {
        throw new DomainError(
          400,
          'INSUFFICIENT_WOOD',
          `Need ${nextTierCfg.costWood} Wood to upgrade Rain Barrel`,
        );
      }

      this.db
        .prepare(
          `UPDATE profiles
           SET rain_barrel_tier = ?, farm_bucks = farm_bucks - ?, wood = wood - ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(nextTierCfg.tier, nextTierCfg.costBucks, nextTierCfg.costWood, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'rain_barrel_upgrade', 0, ?, 0, ?, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          -nextTierCfg.costBucks,
          -nextTierCfg.costWood,
          JSON.stringify({ newTier: nextTierCfg.tier }),
          nowMs,
        );
    });

    return this.farmRepo.getProfileSnapshot(profileId, nowMs);
  }
}
