import type { DatabaseSync } from 'node:sqlite';
import {
  RAINSTORM_MAX_STACK_SECONDS,
  RAINSTORM_SPEED_MULTIPLIER,
  RAINSTORM_WINDOW_SECONDS,
  normalizeGeoRpmTier,
  type ActivateRainstormResponse,
  type BoostWindow,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import type { AdProvider } from './AdProvider.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';
import { recordVideoAdRevenueInTx } from './solvency.js';

/**
 * Loads all persisted boost windows for a profile ordered chronologically.
 */
export function loadBoostWindows(db: DatabaseSync, profileId: string): BoostWindow[] {
  const rows = db
    .prepare(
      `SELECT start_ms, end_ms, multiplier
       FROM rainstorm_boosts
       WHERE profile_id = ?
       ORDER BY start_ms ASC, end_ms ASC`,
    )
    .all(profileId) as Array<{ start_ms: number; end_ms: number; multiplier: number }>;

  return rows.map((r) => ({
    startMs: Number(r.start_ms),
    endMs: Number(r.end_ms),
    multiplier: Number(r.multiplier),
  }));
}

/**
 * Manages server-authoritative 20x Rainstorm Boost windows (growth/craft/animal speed only).
 */
export class RainstormRepository {
  constructor(
    private readonly db: DatabaseSync,
    private readonly farmRepo: FarmRepository,
    private readonly runtime: ServerRuntime = defaultServerRuntime,
  ) {}

  activateBoost(
    profileId: string,
    adToken: string,
    adProvider: AdProvider,
    nowMs = this.runtime.now(),
  ): ActivateRainstormResponse {
    let addedSeconds = 0;
    let endsAtMs = nowMs;

    runImmediateTransaction(this.db, () => {
      const profile = this.db
        .prepare('SELECT id, geo_tier FROM profiles WHERE id = ?')
        .get(profileId) as { id?: string; geo_tier?: string } | undefined;
      if (!profile) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const activeTailRow = this.db
        .prepare('SELECT MAX(end_ms) AS max_end FROM rainstorm_boosts WHERE profile_id = ? AND end_ms > ?')
        .get(profileId, nowMs) as { max_end?: number | null } | undefined;

      const activeEndMs =
        activeTailRow?.max_end !== null && activeTailRow?.max_end !== undefined
          ? Math.max(nowMs, Number(activeTailRow.max_end))
          : nowMs;
      const maxAllowedEndMs = nowMs + RAINSTORM_MAX_STACK_SECONDS * 1000;

      if (activeEndMs >= maxAllowedEndMs) {
        throw new DomainError(
          409,
          'RAINSTORM_CAP_REACHED',
          'Rainstorm boost is already stacked to the 8-hour maximum.',
        );
      }

      adProvider.verifyAndConsumeTokenInTx(profileId, adToken, 'rainstorm_boost', undefined, nowMs);
      recordVideoAdRevenueInTx(
        this.db,
        this.runtime,
        profileId,
        normalizeGeoRpmTier(profile.geo_tier),
        'rainstorm_boost',
        adProvider.providerId,
        nowMs,
      );

      const startMs = activeEndMs;
      const endMs = Math.min(maxAllowedEndMs, startMs + RAINSTORM_WINDOW_SECONDS * 1000);
      addedSeconds = Math.max(1, Math.round((endMs - startMs) / 1000));
      endsAtMs = endMs;

      this.db
        .prepare(
          `INSERT INTO rainstorm_boosts (id, profile_id, start_ms, end_ms, multiplier, created_at_ms)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          startMs,
          endMs,
          RAINSTORM_SPEED_MULTIPLIER,
          nowMs,
        );

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'rainstorm_activate', 0, 0, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          JSON.stringify({
            provider: adProvider.providerId,
            addedSeconds,
            startMs,
            endMs,
            multiplier: RAINSTORM_SPEED_MULTIPLIER,
          }),
          nowMs,
        );
    });

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      addedSeconds,
      endsAtMs,
    };
  }
}
