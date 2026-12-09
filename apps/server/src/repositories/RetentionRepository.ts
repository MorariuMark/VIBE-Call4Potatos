import type { DatabaseSync } from 'node:sqlite';
import {
  HARVEST_WHEEL_MAX_AD_SPINS_PER_DAY,
  RAINSTORM_MAX_STACK_SECONDS,
  RAINSTORM_SPEED_MULTIPLIER,
  evaluateHarvestWheelStatus,
  getUtcDayBoundsMs,
  pickWheelSegment,
  type HarvestWheelSegmentDef,
  type HarvestWheelSnapshot,
  type HarvestWheelSpinMode,
  type SpinWheelResponse,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import type { AdProvider } from './AdProvider.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';
import { creditFreeWaterInTx } from './solvency.js';

export function loadHarvestWheelSnapshot(
  db: DatabaseSync,
  profileId: string,
  nowMs: number,
): HarvestWheelSnapshot {
  const freeRow = db
    .prepare(
      `SELECT MAX(spun_at_ms) AS last_free
       FROM wheel_spins
       WHERE profile_id = ? AND spin_mode = 'free'`,
    )
    .get(profileId) as { last_free?: number | null } | undefined;

  const { startMs, endMs } = getUtcDayBoundsMs(nowMs);
  const adRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM wheel_spins
       WHERE profile_id = ? AND spin_mode = 'ad' AND spun_at_ms >= ? AND spun_at_ms < ?`,
    )
    .get(profileId, startMs, endMs) as { cnt?: number } | undefined;

  const lastFreeSpinAtMs =
    freeRow?.last_free !== null && freeRow?.last_free !== undefined
      ? Number(freeRow.last_free)
      : null;

  return evaluateHarvestWheelStatus(lastFreeSpinAtMs, Number(adRow?.cnt ?? 0), nowMs);
}

/**
 * Server-authoritative Retention systems:
 * S7.2 Harvest Wheel (4h free cooldown + 3/day rewarded video spins, free water only).
 */
export class RetentionRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  spinWheel(
    profileId: string,
    mode: HarvestWheelSpinMode,
    adToken: string | undefined,
    adProvider: AdProvider,
    nowMs = this.runtime.now(),
  ): SpinWheelResponse {
    if (mode !== 'free' && mode !== 'ad') {
      throw new DomainError(400, 'INVALID_WHEEL_MODE', `Unknown spin mode: ${String(mode)}`);
    }

    let picked: HarvestWheelSegmentDef | null = null;
    let rewardLabel = '';

    runImmediateTransaction(this.db, () => {
      const profile = this.db
        .prepare('SELECT id FROM profiles WHERE id = ?')
        .get(profileId) as { id?: string } | undefined;
      if (!profile) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const status = loadHarvestWheelSnapshot(this.db, profileId, nowMs);
      if (mode === 'free') {
        if (!status.freeReady) {
          throw new DomainError(
            409,
            'WHEEL_FREE_COOLDOWN',
            `Free spin ready in ${status.freeRemainingSeconds}s.`,
          );
        }
      } else {
        if (status.adSpinsToday >= HARVEST_WHEEL_MAX_AD_SPINS_PER_DAY) {
          throw new DomainError(
            429,
            'WHEEL_AD_CAP_REACHED',
            `Daily ad spin limit (${HARVEST_WHEEL_MAX_AD_SPINS_PER_DAY}/day) reached.`,
          );
        }
        if (!adToken || adToken.trim().length === 0) {
          throw new DomainError(400, 'MISSING_AD_TOKEN', 'adToken is required for ad wheel spins');
        }
        adProvider.verifyAndConsumeTokenInTx(profileId, adToken, 'wheel_spin', undefined, nowMs);
      }

      const roll = this.runtime.randomInt(0, 100);
      picked = pickWheelSegment(roll);
      rewardLabel = picked.label;

      let waterDelta = 0;
      let bucksDelta = 0;

      if (picked.rewardType === 'water') {
        waterDelta = picked.amount;
        // Zero Free Fiat: wheel water is unbacked free water only.
        creditFreeWaterInTx(this.db, profileId, waterDelta, nowMs);
      } else if (picked.rewardType === 'bucks') {
        bucksDelta = Math.round(picked.amount);
        this.db
          .prepare('UPDATE profiles SET farm_bucks = farm_bucks + ?, updated_at_ms = ? WHERE id = ?')
          .run(bucksDelta, nowMs, profileId);
      } else if (picked.rewardType === 'seed' && picked.cropId) {
        const qty = Math.max(1, Math.round(picked.amount));
        this.db
          .prepare(
            `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, ?, ?)
             ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = inventory_items.quantity + excluded.quantity`,
          )
          .run(profileId, `seed:${picked.cropId}`, qty);
      } else if (picked.rewardType === 'rainstorm') {
        const activeTailRow = this.db
          .prepare('SELECT MAX(end_ms) AS max_end FROM rainstorm_boosts WHERE profile_id = ? AND end_ms > ?')
          .get(profileId, nowMs) as { max_end?: number | null } | undefined;
        const activeEndMs =
          activeTailRow?.max_end !== null && activeTailRow?.max_end !== undefined
            ? Math.max(nowMs, Number(activeTailRow.max_end))
            : nowMs;
        const maxAllowedEndMs = nowMs + RAINSTORM_MAX_STACK_SECONDS * 1000;
        const endMs = Math.min(maxAllowedEndMs, activeEndMs + picked.amount * 1000);
        if (endMs > activeEndMs) {
          this.db
            .prepare(
              `INSERT INTO rainstorm_boosts (id, profile_id, start_ms, end_ms, multiplier, created_at_ms)
               VALUES (?, ?, ?, ?, ?, ?)`,
            )
            .run(
              this.runtime.randomUUID(),
              profileId,
              activeEndMs,
              endMs,
              RAINSTORM_SPEED_MULTIPLIER,
              nowMs,
            );
        }
      }

      this.db
        .prepare(
          `INSERT INTO wheel_spins (id, profile_id, spin_mode, segment_id, reward_json, spun_at_ms)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          mode,
          picked.id,
          JSON.stringify({
            rewardType: picked.rewardType,
            amount: picked.amount,
            cropId: picked.cropId ?? null,
          }),
          nowMs,
        );

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'wheel_spin', ?, ?, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          waterDelta,
          bucksDelta,
          JSON.stringify({
            mode,
            segmentId: picked.id,
            rewardType: picked.rewardType,
            amount: picked.amount,
            cropId: picked.cropId ?? null,
          }),
          nowMs,
        );
    });

    if (!picked) {
      throw new DomainError(500, 'WHEEL_INTERNAL_ERROR', 'Wheel spin did not resolve a segment');
    }

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      mode,
      segment: picked,
      rewardLabel,
    };
  }
}
