import type { DatabaseSync } from 'node:sqlite';
import {
  FEATURED_GAME_BUCKS_BONUS,
  FIRST_PLAY_DAILY_BUCKS_BONUS,
  GEO_RPM_WATER_CAPS,
  MINIGAME_CONFIGS,
  MINIGAME_COOLDOWN_SECONDS,
  MINIGAME_DAILY_CAP,
  calculateMinigameWaterReward,
  getDailyFeaturedMinigameId,
  getUtcDayBoundsMs,
  isPlayableMinigameId,
  normalizeGeoRpmTier,
  type Claim2xVideoResponse,
  type CompleteMinigameResponse,
  type GeoRpmTier,
  type ProfileSnapshot,
  type StartMinigameResponse,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import type { AdProvider } from './AdProvider.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';
import { emitGameEventInTx } from './QuestRepository.js';
import { creditBackedWaterInTx, recordVideoAdRevenueInTx } from './solvency.js';

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export interface MinigameStatus {
  roundsToday: number;
  dailyCap: number;
  nextAvailableAtMs: number | null;
}

/**
 * Server-authoritative minigame session lifecycle (start tokens, min duration,
 * daily cap, cooldowns, and bounded water/bucks payouts).
 */
export class MinigameRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  getStatus(profileId: string, nowMs = this.runtime.now()): MinigameStatus {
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

    const roundsToday = Number(countRow?.cnt ?? 0);
    const lastCompletedMs =
      lastRow?.last_ms !== null && lastRow?.last_ms !== undefined ? Number(lastRow.last_ms) : null;
    const cooldownUntilMs =
      lastCompletedMs !== null ? lastCompletedMs + MINIGAME_COOLDOWN_SECONDS * 1000 : null;
    const nextAvailableAtMs =
      cooldownUntilMs !== null && cooldownUntilMs > nowMs ? cooldownUntilMs : null;

    return {
      roundsToday,
      dailyCap: MINIGAME_DAILY_CAP,
      nextAvailableAtMs,
    };
  }

  startRound(profileId: string, gameId: string, nowMs = this.runtime.now()): StartMinigameResponse {
    if (typeof gameId !== 'string' || !isPlayableMinigameId(gameId)) {
      throw new DomainError(400, 'INVALID_MINIGAME', 'Unknown or unplayable mini-game');
    }

    const cfg = MINIGAME_CONFIGS[gameId];
    const roundId = this.runtime.randomUUID();

    runImmediateTransaction(this.db, () => {
      const profile = this.db.prepare('SELECT id FROM profiles WHERE id = ?').get(profileId);
      if (!profile) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const status = this.getStatus(profileId, nowMs);
      if (status.roundsToday >= status.dailyCap) {
        throw new DomainError(
          429,
          'MINIGAME_DAILY_CAP_REACHED',
          `Daily limit of ${status.dailyCap} mini-game rounds reached. Try again tomorrow UTC.`,
        );
      }
      if (status.nextAvailableAtMs !== null) {
        const waitSec = Math.max(1, Math.ceil((status.nextAvailableAtMs - nowMs) / 1000));
        throw new DomainError(
          429,
          'MINIGAME_COOLDOWN_ACTIVE',
          `Well pump cooling down. Ready in ${waitSec}s.`,
        );
      }

      this.db
        .prepare(
          `INSERT INTO minigame_rounds (id, profile_id, game_id, started_at_ms)
           VALUES (?, ?, ?, ?)`,
        )
        .run(roundId, profileId, gameId, nowMs);
    });

    return {
      roundId,
      gameId,
      startedAtMs: nowMs,
      minDurationSeconds: cfg.minDurationSeconds,
    };
  }

  completeRound(
    profileId: string,
    roundId: string,
    score?: number,
    nowMs = this.runtime.now(),
  ): CompleteMinigameResponse {
    if (typeof roundId !== 'string' || roundId.trim().length === 0) {
      throw new DomainError(400, 'INVALID_ROUND_ID', 'roundId is required');
    }

    if (score !== undefined && (typeof score !== 'number' || !Number.isFinite(score) || score < 0)) {
      throw new DomainError(400, 'INVALID_SCORE', 'Score must be a non-negative finite number');
    }

    let waterGained = 0;
    let bucksGained = 0;
    let baseBucks = 0;
    let firstPlayBonusBucks = 0;
    let featuredBonusBucks = 0;
    let geoTier: GeoRpmTier = 'tier1';
    let personalBest = 0;
    let isNewBest = false;

    runImmediateTransaction(this.db, () => {
      const profile = this.db
        .prepare('SELECT id, water, geo_tier FROM profiles WHERE id = ?')
        .get(profileId) as { id?: string; water?: number; geo_tier?: string } | undefined;
      if (!profile) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const round = this.db
        .prepare(
          `SELECT id, game_id, started_at_ms, completed_at_ms
           FROM minigame_rounds
           WHERE id = ? AND profile_id = ?`,
        )
        .get(roundId, profileId) as
        | {
            id: string;
            game_id: string;
            started_at_ms: number;
            completed_at_ms: number | null;
          }
        | undefined;

      if (!round) {
        throw new DomainError(404, 'MINIGAME_ROUND_NOT_FOUND', 'Mini-game round not found');
      }

      if (round.completed_at_ms !== null) {
        throw new DomainError(
          409,
          'MINIGAME_ROUND_ALREADY_COMPLETED',
          'Mini-game round has already been claimed',
        );
      }

      if (!isPlayableMinigameId(round.game_id)) {
        throw new DomainError(400, 'INVALID_MINIGAME', 'Invalid mini-game round');
      }

      const cfg = MINIGAME_CONFIGS[round.game_id];
      const elapsedMs = nowMs - Number(round.started_at_ms);
      if (elapsedMs < cfg.minDurationSeconds * 1000) {
        throw new DomainError(
          400,
          'MINIGAME_TOO_FAST',
          `Round finished too quickly (minimum ${cfg.minDurationSeconds}s required)`,
        );
      }

      const status = this.getStatus(profileId, nowMs);
      if (status.roundsToday >= status.dailyCap) {
        throw new DomainError(
          429,
          'MINIGAME_DAILY_CAP_REACHED',
          `Daily limit of ${status.dailyCap} mini-game rounds reached.`,
        );
      }
      if (status.nextAvailableAtMs !== null) {
        const waitSec = Math.max(1, Math.ceil((status.nextAvailableAtMs - nowMs) / 1000));
        throw new DomainError(
          429,
          'MINIGAME_COOLDOWN_ACTIVE',
          `Well pump cooling down. Ready in ${waitSec}s.`,
        );
      }

      const clampedScore =
        score !== undefined ? Math.max(0, Math.min(cfg.maxScore, Math.floor(score))) : undefined;
      geoTier = normalizeGeoRpmTier(profile.geo_tier);
      waterGained = calculateMinigameWaterReward(score, cfg.maxScore, geoTier);
      baseBucks = clampedScore !== undefined ? 5 + Math.min(7, Math.floor(clampedScore / 3)) : 5;
      firstPlayBonusBucks = status.roundsToday === 0 ? FIRST_PLAY_DAILY_BUCKS_BONUS : 0;
      const featuredId = getDailyFeaturedMinigameId(nowMs);
      featuredBonusBucks = round.game_id === featuredId ? FEATURED_GAME_BUCKS_BONUS : 0;
      bucksGained = baseBucks + firstPlayBonusBucks + featuredBonusBucks;

      const bestRow = this.db
        .prepare(
          `SELECT MAX(score) AS best
           FROM minigame_rounds
           WHERE profile_id = ? AND game_id = ? AND score IS NOT NULL`,
        )
        .get(profileId, round.game_id) as { best?: number | null } | undefined;
      const prevBest = bestRow?.best !== null && bestRow?.best !== undefined ? Number(bestRow.best) : 0;
      isNewBest = clampedScore !== undefined && clampedScore > prevBest;
      personalBest = clampedScore !== undefined ? Math.max(prevBest, clampedScore) : prevBest;

      creditBackedWaterInTx(this.db, profileId, waterGained, nowMs);
      this.db
        .prepare(
          `UPDATE minigame_rounds
           SET completed_at_ms = ?, score = ?, water_gained = ?, bucks_gained = ?
           WHERE id = ? AND profile_id = ?`,
        )
        .run(nowMs, clampedScore ?? null, waterGained, bucksGained, roundId, profileId);

      this.db
        .prepare(
          'UPDATE profiles SET farm_bucks = farm_bucks + ?, updated_at_ms = ? WHERE id = ?',
        )
        .run(bucksGained, nowMs, profileId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          'well_minigame',
          waterGained,
          bucksGained,
          0,
          0,
          JSON.stringify({
            roundId,
            gameId: round.game_id,
            geoTier,
            baseBucks,
            firstPlayBonusBucks,
            featuredBonusBucks,
            ...(clampedScore !== undefined ? { score: clampedScore } : {}),
          }),
          nowMs,
        );
      emitGameEventInTx(this.db, profileId, 'minigame_complete', 1, nowMs);
    });

    const snapshot: ProfileSnapshot = this.farmRepo.getProfileSnapshot(profileId, nowMs);
    return {
      profile: snapshot,
      roundId,
      waterGained,
      bucksGained,
      baseBucks,
      firstPlayBonusBucks,
      featuredBonusBucks,
      geoTier,
      personalBest,
      isNewBest,
      canClaim2xVideo: true,
    };
  }

  claim2xVideoBonus(
    profileId: string,
    roundId: string,
    adToken: string,
    adProvider: AdProvider,
    nowMs = this.runtime.now(),
  ): Claim2xVideoResponse {
    let bonusWaterGained = 0;

    runImmediateTransaction(this.db, () => {
      const profile = this.db
        .prepare('SELECT id, geo_tier FROM profiles WHERE id = ?')
        .get(profileId) as { id?: string; geo_tier?: string } | undefined;
      if (!profile) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const round = this.db
        .prepare(
          `SELECT id, game_id, water_gained, completed_at_ms, double_claimed
           FROM minigame_rounds
           WHERE id = ? AND profile_id = ?`,
        )
        .get(roundId, profileId) as
        | {
            id: string;
            game_id: string;
            water_gained: number;
            completed_at_ms: number | null;
            double_claimed: number;
          }
        | undefined;
      if (!round) {
        throw new DomainError(404, 'MINIGAME_ROUND_NOT_FOUND', 'Mini-game round not found');
      }
      if (round.completed_at_ms === null) {
        throw new DomainError(409, 'MINIGAME_ROUND_NOT_COMPLETED', 'Complete mini-game first');
      }
      if (Number(round.double_claimed) !== 0) {
        throw new DomainError(409, 'AD_2X_ALREADY_CLAIMED', '2× video reward already claimed for this round');
      }

      adProvider.verifyAndConsumeTokenInTx(profileId, adToken, 'minigame_2x', roundId, nowMs);

      const geoTier = normalizeGeoRpmTier(profile.geo_tier);
      bonusWaterGained = round4(
        Math.min(Number(round.water_gained), GEO_RPM_WATER_CAPS[geoTier]),
      );
      creditBackedWaterInTx(this.db, profileId, bonusWaterGained, nowMs);
      recordVideoAdRevenueInTx(
        this.db,
        this.runtime,
        profileId,
        geoTier,
        'minigame_2x',
        adProvider.providerId,
        nowMs,
      );
      this.db
        .prepare('UPDATE minigame_rounds SET double_claimed = 1 WHERE id = ? AND profile_id = ?')
        .run(roundId, profileId);

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'well_minigame_2x', ?, 0, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          bonusWaterGained,
          JSON.stringify({ roundId, gameId: round.game_id, geoTier, provider: adProvider.providerId }),
          nowMs,
        );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      bonusWaterGained,
    };
  }
}
