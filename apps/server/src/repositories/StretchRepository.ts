import type { DatabaseSync } from 'node:sqlite';
import {
  FISHING_DAILY_CAP,
  WOODPILE_CAPACITY,
  evaluateFishingStatus,
  evaluateSeasonalEventStatus,
  getUtcDayBoundsMs,
  getUtcWeekInfo,
  levelForXp,
  pickFishingCatch,
  type CastFishingResponse,
  type ClaimSeasonalTierResponse,
  type FishingSnapshot,
  type SeasonalEventSnapshot,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';
import { creditFreeWaterInTx } from './solvency.js';

export function loadFishingSnapshot(
  db: DatabaseSync,
  profileId: string,
  nowMs: number,
): FishingSnapshot {
  const lastRow = db
    .prepare('SELECT MAX(caught_at_ms) AS last_cast FROM fishing_catches WHERE profile_id = ?')
    .get(profileId) as { last_cast?: number | null } | undefined;

  const { startMs, endMs } = getUtcDayBoundsMs(nowMs);
  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM fishing_catches
       WHERE profile_id = ? AND caught_at_ms >= ? AND caught_at_ms < ?`,
    )
    .get(profileId, startMs, endMs) as { cnt?: number } | undefined;

  const lastCastAtMs =
    lastRow?.last_cast !== null && lastRow?.last_cast !== undefined
      ? Number(lastRow.last_cast)
      : null;

  return evaluateFishingStatus(lastCastAtMs, Number(countRow?.cnt ?? 0), nowMs);
}

export function loadSeasonalEventSnapshot(
  db: DatabaseSync,
  profileId: string,
  nowMs: number,
): SeasonalEventSnapshot {
  const { weekKey } = getUtcWeekInfo(nowMs);
  const row = db
    .prepare(
      `SELECT points, claimed_tiers_json FROM seasonal_event_progress
       WHERE profile_id = ? AND week_key = ?`,
    )
    .get(profileId, weekKey) as { points?: number; claimed_tiers_json?: string } | undefined;

  let claimed: number[] = [];
  if (row?.claimed_tiers_json) {
    try {
      const parsed = JSON.parse(String(row.claimed_tiers_json));
      if (Array.isArray(parsed)) {
        claimed = parsed.map((x) => Number(x)).filter((x) => Number.isInteger(x));
      }
    } catch {
      claimed = [];
    }
  }

  return evaluateSeasonalEventStatus(Number(row?.points ?? 0), claimed, nowMs);
}

export function addSeasonalPointsInTx(
  db: DatabaseSync,
  profileId: string,
  deltaPoints: number,
  nowMs: number,
): void {
  const cleanPts = Math.max(0, Math.floor(deltaPoints));
  if (cleanPts === 0) return;
  const { weekKey } = getUtcWeekInfo(nowMs);
  db.prepare(
    `INSERT INTO seasonal_event_progress (profile_id, week_key, points, claimed_tiers_json, updated_at_ms)
     VALUES (?, ?, ?, '[]', ?)
     ON CONFLICT(profile_id, week_key) DO UPDATE SET
       points = seasonal_event_progress.points + excluded.points,
       updated_at_ms = excluded.updated_at_ms`,
  ).run(profileId, weekKey, cleanPts, nowMs);
}

/**
 * S9.6 Stretch Systems: Dock Fishing Minigame & 7-Day Seasonal Events.
 * Strictly grants Farm Bucks, XP, Wood, Seeds & unbacked Free Water ONLY (0 Gold, 0 Backed Water).
 */
export class StretchRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  castFishingLine(
    profileId: string,
    timingScore0To100 = 50,
    nowMs = this.runtime.now(),
  ): CastFishingResponse {
    if (!Number.isFinite(timingScore0To100) || timingScore0To100 < 0 || timingScore0To100 > 100) {
      throw new DomainError(400, 'INVALID_TIMING_SCORE', 'timingScore must be between 0 and 100');
    }

    let result: ReturnType<typeof pickFishingCatch> | null = null;
    let woodGained = 0;

    runImmediateTransaction(this.db, () => {
      const profile = this.db
        .prepare('SELECT id, xp, wood FROM profiles WHERE id = ?')
        .get(profileId) as { id?: string; xp?: number; wood?: number } | undefined;
      if (!profile) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const status = loadFishingSnapshot(this.db, profileId, nowMs);
      if (status.castsToday >= FISHING_DAILY_CAP) {
        throw new DomainError(
          429,
          'FISHING_DAILY_CAP',
          `Daily fishing limit (${FISHING_DAILY_CAP}/day) reached.`,
        );
      }
      if (!status.ready) {
        throw new DomainError(
          409,
          'FISHING_COOLDOWN',
          `River line resets in ${status.remainingSeconds}s.`,
        );
      }

      const roll = this.runtime.randomInt(0, 100);
      result = pickFishingCatch(roll, timingScore0To100);
      const currentWood = Number(profile.wood ?? 0);
      woodGained = Math.max(0, Math.min(result.woodGained, WOODPILE_CAPACITY - currentWood));
      const nextXp = Number(profile.xp ?? 0) + result.xpGained;
      const nextLevel = levelForXp(nextXp);

      this.db
        .prepare(
          `UPDATE profiles
           SET farm_bucks = farm_bucks + ?, xp = ?, level = ?, wood = wood + ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(result.bucksGained, nextXp, nextLevel, woodGained, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO fishing_catches (
            id, profile_id, catch_id, timing_score, reward_bucks, reward_xp, reward_wood, caught_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          result.catchItem.id,
          result.timingScore,
          result.bucksGained,
          result.xpGained,
          woodGained,
          nowMs,
        );

      addSeasonalPointsInTx(this.db, profileId, 2, nowMs);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'dock_fishing', 0, ?, 0, ?, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          result.bucksGained,
          woodGained,
          JSON.stringify({ catchId: result.catchItem.id, timingScore: result.timingScore }),
          nowMs,
        );
    });

    if (!result) {
      throw new DomainError(500, 'FISHING_ERROR', 'Failed to resolve catch');
    }
    const r = result as ReturnType<typeof pickFishingCatch>;

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      catchItem: r.catchItem,
      timingScore: r.timingScore,
      bucksGained: r.bucksGained,
      xpGained: r.xpGained,
      woodGained,
    };
  }

  claimSeasonalTier(
    profileId: string,
    tierIndex: number,
    nowMs = this.runtime.now(),
  ): ClaimSeasonalTierResponse {
    if (!Number.isInteger(tierIndex) || tierIndex < 0 || tierIndex > 2) {
      throw new DomainError(400, 'INVALID_SEASONAL_TIER', 'tierIndex must be 0, 1, or 2');
    }

    let claimedReward = {
      bucks: 0,
      freeWater: 0,
      seedCropId: 'wheat' as ClaimSeasonalTierResponse['rewardSeedCropId'],
      seedQty: 0,
    };

    runImmediateTransaction(this.db, () => {
      const profile = this.db
        .prepare('SELECT id FROM profiles WHERE id = ?')
        .get(profileId) as { id?: string } | undefined;
      if (!profile) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const status = loadSeasonalEventSnapshot(this.db, profileId, nowMs);
      const tier = status.tiers.find((t) => t.tierIndex === tierIndex);
      if (!tier) {
        throw new DomainError(400, 'INVALID_SEASONAL_TIER', 'Unknown seasonal tier');
      }
      if (tier.claimed) {
        throw new DomainError(409, 'SEASONAL_TIER_ALREADY_CLAIMED', 'Seasonal milestone already claimed.');
      }
      if (status.points < tier.requiredPoints) {
        throw new DomainError(
          400,
          'INSUFFICIENT_SEASONAL_POINTS',
          `Need ${tier.requiredPoints} seasonal points (have ${status.points}).`,
        );
      }

      const nextClaimed = status.tiers
        .filter((t) => t.claimed || t.tierIndex === tierIndex)
        .map((t) => t.tierIndex);

      this.db
        .prepare(
          `INSERT INTO seasonal_event_progress (profile_id, week_key, points, claimed_tiers_json, updated_at_ms)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(profile_id, week_key) DO UPDATE SET
             claimed_tiers_json = excluded.claimed_tiers_json,
             updated_at_ms = excluded.updated_at_ms`,
        )
        .run(profileId, status.weekKey, status.points, JSON.stringify(nextClaimed), nowMs);

      this.db
        .prepare('UPDATE profiles SET farm_bucks = farm_bucks + ?, updated_at_ms = ? WHERE id = ?')
        .run(tier.rewardBucks, nowMs, profileId);

      // Zero Free Fiat: seasonal water reward is unbacked free water only.
      if (tier.rewardFreeWater > 0) {
        creditFreeWaterInTx(this.db, profileId, tier.rewardFreeWater, nowMs);
      }

      if (tier.rewardSeedQty > 0) {
        this.db
          .prepare(
            `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, ?, ?)
             ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = inventory_items.quantity + excluded.quantity`,
          )
          .run(profileId, `seed:${tier.rewardSeedCropId}`, tier.rewardSeedQty);
      }

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'seasonal_claim', ?, ?, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          tier.rewardFreeWater,
          tier.rewardBucks,
          JSON.stringify({ weekKey: status.weekKey, tierIndex }),
          nowMs,
        );

      claimedReward = {
        bucks: tier.rewardBucks,
        freeWater: tier.rewardFreeWater,
        seedCropId: tier.rewardSeedCropId,
        seedQty: tier.rewardSeedQty,
      };
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      tierIndex,
      rewardBucks: claimedReward.bucks,
      rewardFreeWater: claimedReward.freeWater,
      rewardSeedCropId: claimedReward.seedCropId,
      rewardSeedQty: claimedReward.seedQty,
    };
  }
}
