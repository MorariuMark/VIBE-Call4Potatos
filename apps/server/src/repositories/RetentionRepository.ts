import type { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_FARM_SIGN_TEXT,
  DEFAULT_HAT_ID,
  DEFAULT_SHIRT_ID,
  FARMER_HAT_COSMETICS,
  FARMER_SHIRT_COSMETICS,
  HARVEST_WHEEL_MAX_AD_SPINS_PER_DAY,
  MYSTERY_CRATE_COST_BUCKS,
  RAINSTORM_MAX_STACK_SECONDS,
  RAINSTORM_SPEED_MULTIPLIER,
  evaluateFarmerCosmeticsSnapshot,
  evaluateHarvestWheelStatus,
  evaluateMysteryCrateStatus,
  getUtcDayBoundsMs,
  isCosmeticUnlocked,
  normalizeGeoRpmTier,
  pickCrateDrop,
  pickWheelSegment,
  sanitizeFarmSign,
  type FarmerCosmeticsSnapshot,
  type HarvestWheelSegmentDef,
  type HarvestWheelSnapshot,
  type HarvestWheelSpinMode,
  type MysteryCrateDropDef,
  type MysteryCrateSnapshot,
  type OpenCrateResponse,
  type SpinWheelResponse,
  type UpdateCosmeticsRequest,
} from '@valleyyield/shared';
import { runImmediateTransaction } from '../db/sqlite.js';
import { defaultServerRuntime, type ServerRuntime } from '../runtime.js';
import type { AdProvider } from './AdProvider.js';
import { DomainError, type FarmRepository } from './FarmRepository.js';
import { creditFreeWaterInTx, recordVideoAdRevenueInTx } from './solvency.js';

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

export function loadMysteryCrateSnapshot(
  db: DatabaseSync,
  profileId: string,
): MysteryCrateSnapshot {
  const row = db
    .prepare('SELECT crate_pity_counter FROM profiles WHERE id = ?')
    .get(profileId) as { crate_pity_counter?: number } | undefined;
  return evaluateMysteryCrateStatus(Number(row?.crate_pity_counter ?? 0));
}

export function loadFarmerCosmeticsSnapshot(
  db: DatabaseSync,
  profileId: string,
  level: number,
): FarmerCosmeticsSnapshot {
  const row = db
    .prepare(
      'SELECT equipped_hat_id, equipped_shirt_id, farm_sign_text FROM profiles WHERE id = ?',
    )
    .get(profileId) as
    | { equipped_hat_id?: string; equipped_shirt_id?: string; farm_sign_text?: string }
    | undefined;
  const unlockedRows = db
    .prepare('SELECT cosmetic_id FROM unlocked_cosmetics WHERE profile_id = ?')
    .all(profileId) as Array<{ cosmetic_id: string }>;
  const unlockedIds = unlockedRows.map((r) => String(r.cosmetic_id));

  return evaluateFarmerCosmeticsSnapshot(
    row?.equipped_hat_id ? String(row.equipped_hat_id) : DEFAULT_HAT_ID,
    row?.equipped_shirt_id ? String(row.equipped_shirt_id) : DEFAULT_SHIRT_ID,
    row?.farm_sign_text ? String(row.farm_sign_text) : DEFAULT_FARM_SIGN_TEXT,
    unlockedIds,
    level,
  );
}

function grantRainstormSecondsInTx(
  db: DatabaseSync,
  runtime: ServerRuntime,
  profileId: string,
  seconds: number,
  nowMs: number,
): void {
  const activeTailRow = db
    .prepare('SELECT MAX(end_ms) AS max_end FROM rainstorm_boosts WHERE profile_id = ? AND end_ms > ?')
    .get(profileId, nowMs) as { max_end?: number | null } | undefined;
  const activeEndMs =
    activeTailRow?.max_end !== null && activeTailRow?.max_end !== undefined
      ? Math.max(nowMs, Number(activeTailRow.max_end))
      : nowMs;
  const maxAllowedEndMs = nowMs + RAINSTORM_MAX_STACK_SECONDS * 1000;
  const endMs = Math.min(maxAllowedEndMs, activeEndMs + seconds * 1000);
  if (endMs > activeEndMs) {
    db.prepare(
      `INSERT INTO rainstorm_boosts (id, profile_id, start_ms, end_ms, multiplier, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      runtime.randomUUID(),
      profileId,
      activeEndMs,
      endMs,
      RAINSTORM_SPEED_MULTIPLIER,
      nowMs,
    );
  }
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
        .prepare('SELECT id, geo_tier FROM profiles WHERE id = ?')
        .get(profileId) as { id?: string; geo_tier?: string } | undefined;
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
        recordVideoAdRevenueInTx(
          this.db,
          this.runtime,
          profileId,
          normalizeGeoRpmTier(profile.geo_tier),
          'wheel_spin',
          adProvider.providerId,
          nowMs,
        );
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
        grantRainstormSecondsInTx(this.db, this.runtime, profileId, picked.amount, nowMs);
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

  openMysteryCrate(profileId: string, nowMs = this.runtime.now()): OpenCrateResponse {
    let resolvedDrop: MysteryCrateDropDef | null = null;
    let pityTriggered = false;
    let rewardLabel = '';

    runImmediateTransaction(this.db, () => {
      const profile = this.db
        .prepare('SELECT id, farm_bucks, crate_pity_counter FROM profiles WHERE id = ?')
        .get(profileId) as
        | { id?: string; farm_bucks?: number; crate_pity_counter?: number }
        | undefined;
      if (!profile) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const bucks = Number(profile.farm_bucks ?? 0);
      if (bucks < MYSTERY_CRATE_COST_BUCKS) {
        throw new DomainError(
          400,
          'INSUFFICIENT_BUCKS',
          `Need ${MYSTERY_CRATE_COST_BUCKS} Farm Bucks to open a Mystery Crate.`,
        );
      }

      const currentPity = Number(profile.crate_pity_counter ?? 0);
      const roll = this.runtime.randomInt(0, 100);
      const rolled = pickCrateDrop(roll, currentPity);
      resolvedDrop = rolled.drop;
      pityTriggered = rolled.pityTriggered;
      rewardLabel = resolvedDrop.label;

      const isHighRarity = resolvedDrop.rarity === 'rare' || resolvedDrop.rarity === 'epic';
      const nextPity = isHighRarity ? 0 : currentPity + 1;

      this.db
        .prepare(
          `UPDATE profiles
           SET farm_bucks = farm_bucks - ?, crate_pity_counter = ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(MYSTERY_CRATE_COST_BUCKS, nextPity, nowMs, profileId);

      let waterDelta = 0;
      let bucksDelta = -MYSTERY_CRATE_COST_BUCKS;

      if (resolvedDrop.rewardType === 'water') {
        waterDelta = resolvedDrop.amount;
        // Zero Free Fiat: crate water is unbacked free water only.
        creditFreeWaterInTx(this.db, profileId, waterDelta, nowMs);
      } else if (resolvedDrop.rewardType === 'bucks') {
        const bonus = Math.round(resolvedDrop.amount);
        bucksDelta += bonus;
        this.db
          .prepare('UPDATE profiles SET farm_bucks = farm_bucks + ?, updated_at_ms = ? WHERE id = ?')
          .run(bonus, nowMs, profileId);
      } else if (resolvedDrop.rewardType === 'seed' && resolvedDrop.cropId) {
        const qty = Math.max(1, Math.round(resolvedDrop.amount));
        this.db
          .prepare(
            `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, ?, ?)
             ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = inventory_items.quantity + excluded.quantity`,
          )
          .run(profileId, `seed:${resolvedDrop.cropId}`, qty);
      } else if (resolvedDrop.rewardType === 'rainstorm') {
        grantRainstormSecondsInTx(this.db, this.runtime, profileId, resolvedDrop.amount, nowMs);
      } else if (resolvedDrop.rewardType === 'cosmetic' && resolvedDrop.cosmeticId) {
        const alreadyOwned = this.db
          .prepare('SELECT 1 FROM unlocked_cosmetics WHERE profile_id = ? AND cosmetic_id = ?')
          .get(profileId, resolvedDrop.cosmeticId);
        if (alreadyOwned) {
          const dupBucks = 150;
          bucksDelta += dupBucks;
          rewardLabel = `${resolvedDrop.label} (Dup → +${dupBucks}B)`;
          this.db
            .prepare('UPDATE profiles SET farm_bucks = farm_bucks + ?, updated_at_ms = ? WHERE id = ?')
            .run(dupBucks, nowMs, profileId);
        } else {
          this.db
            .prepare(
              `INSERT INTO unlocked_cosmetics (profile_id, cosmetic_id, unlocked_at_ms)
               VALUES (?, ?, ?)
               ON CONFLICT(profile_id, cosmetic_id) DO NOTHING`,
            )
            .run(profileId, resolvedDrop.cosmeticId, nowMs);
        }
      }

      this.db
        .prepare(
          `INSERT INTO crate_openings (id, profile_id, drop_id, rarity, cost_bucks, reward_json, opened_at_ms)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          resolvedDrop.id,
          resolvedDrop.rarity,
          MYSTERY_CRATE_COST_BUCKS,
          JSON.stringify({
            rewardType: resolvedDrop.rewardType,
            amount: resolvedDrop.amount,
            cropId: resolvedDrop.cropId ?? null,
            cosmeticId: resolvedDrop.cosmeticId ?? null,
            pityTriggered,
          }),
          nowMs,
        );

      this.db
        .prepare(
          `INSERT INTO ledger_events (
            id, profile_id, event_type, water_delta, bucks_delta, gold_delta, wood_delta, metadata_json, created_at_ms
          ) VALUES (?, ?, 'mystery_crate_open', ?, ?, 0, 0, ?, ?)`,
        )
        .run(
          this.runtime.randomUUID(),
          profileId,
          waterDelta,
          bucksDelta,
          JSON.stringify({
            dropId: resolvedDrop.id,
            rarity: resolvedDrop.rarity,
            pityTriggered,
            nextPity,
          }),
          nowMs,
        );
    });

    if (!resolvedDrop) {
      throw new DomainError(500, 'CRATE_INTERNAL_ERROR', 'Mystery crate did not resolve a drop');
    }

    return {
      profile: this.farmRepo.getProfileSnapshot(profileId, nowMs),
      drop: resolvedDrop,
      pityTriggered,
      rewardLabel,
    };
  }

  updateCosmetics(
    profileId: string,
    patch: UpdateCosmeticsRequest,
    nowMs = this.runtime.now(),
  ) {
    runImmediateTransaction(this.db, () => {
      const profile = this.db
        .prepare(
          'SELECT id, level, equipped_hat_id, equipped_shirt_id, farm_sign_text FROM profiles WHERE id = ?',
        )
        .get(profileId) as
        | {
            id?: string;
            level?: number;
            equipped_hat_id?: string;
            equipped_shirt_id?: string;
            farm_sign_text?: string;
          }
        | undefined;
      if (!profile) {
        throw new DomainError(404, 'PROFILE_NOT_FOUND', 'Profile not found');
      }

      const level = Number(profile.level ?? 1);
      const unlockedRows = this.db
        .prepare('SELECT cosmetic_id FROM unlocked_cosmetics WHERE profile_id = ?')
        .all(profileId) as Array<{ cosmetic_id: string }>;
      const unlockedIds = unlockedRows.map((r) => String(r.cosmetic_id));

      let nextHatId = profile.equipped_hat_id ? String(profile.equipped_hat_id) : DEFAULT_HAT_ID;
      let nextShirtId = profile.equipped_shirt_id
        ? String(profile.equipped_shirt_id)
        : DEFAULT_SHIRT_ID;
      let nextSignText = profile.farm_sign_text
        ? String(profile.farm_sign_text)
        : DEFAULT_FARM_SIGN_TEXT;

      if (patch.hatId !== undefined) {
        const hatDef = FARMER_HAT_COSMETICS.find((h) => h.id === patch.hatId);
        if (!hatDef) {
          throw new DomainError(400, 'INVALID_HAT', `Unknown hat cosmetic: ${patch.hatId}`);
        }
        if (!isCosmeticUnlocked(hatDef, unlockedIds, level)) {
          throw new DomainError(403, 'COSMETIC_LOCKED', `${hatDef.label}: ${hatDef.unlockHint}`);
        }
        nextHatId = hatDef.id;
      }

      if (patch.shirtId !== undefined) {
        const shirtDef = FARMER_SHIRT_COSMETICS.find((s) => s.id === patch.shirtId);
        if (!shirtDef) {
          throw new DomainError(400, 'INVALID_SHIRT', `Unknown shirt cosmetic: ${patch.shirtId}`);
        }
        if (!isCosmeticUnlocked(shirtDef, unlockedIds, level)) {
          throw new DomainError(403, 'COSMETIC_LOCKED', `${shirtDef.label}: ${shirtDef.unlockHint}`);
        }
        nextShirtId = shirtDef.id;
      }

      if (patch.farmSignText !== undefined) {
        nextSignText = sanitizeFarmSign(patch.farmSignText);
      }

      this.db
        .prepare(
          `UPDATE profiles
           SET equipped_hat_id = ?, equipped_shirt_id = ?, farm_sign_text = ?, updated_at_ms = ?
           WHERE id = ?`,
        )
        .run(nextHatId, nextShirtId, nextSignText, nowMs, profileId);
    });

    return { profile: this.farmRepo.getProfileSnapshot(profileId, nowMs) };
  }
}
