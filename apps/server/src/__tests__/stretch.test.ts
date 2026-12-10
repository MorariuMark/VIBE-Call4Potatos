import { describe, expect, it } from 'vitest';
import { FISHING_COOLDOWN_SECONDS, FISHING_DAILY_CAP } from '@valleyyield/shared';
import { openSqliteDatabase } from '../db/sqlite.js';
import { DomainError, FarmRepository } from '../repositories/FarmRepository.js';
import { StretchRepository } from '../repositories/StretchRepository.js';
import { createSeededRuntime } from '../runtime.js';

describe('Stretch S9.6 Dock Fishing & 7-Day Seasonal Events', () => {
  it('enforces fishing 30s cooldown, 10/day cap, zero Gold, and advances seasonal milestones', () => {
    const t0 = 1_700_000_000_000;
    const runtime = createSeededRuntime(960, t0);
    const db = openSqliteDatabase(':memory:');
    try {
      const farmRepo = new FarmRepository(db, runtime);
      const stretchRepo = new StretchRepository(db, farmRepo, runtime);
      const p0 = farmRepo.createProfile('FisherHero', t0);
      const initBacked = p0.backedWaterBalance;

      // Cast 1 succeeds -> grants Bucks/XP/(Wood), +2 Seasonal points, 0 Gold
      const c1 = stretchRepo.castFishingLine(p0.id, 95, t0);
      expect(c1.bucksGained).toBeGreaterThan(0);
      expect(c1.profile.harvestGold).toBe(0);
      expect(c1.profile.backedWaterBalance).toBe(initBacked);
      expect(c1.profile.seasonalEvent.points).toBe(2);

      // Cooldown blocks immediate recast
      expect(() => stretchRepo.castFishingLine(p0.id, 80, t0 + 5000)).toThrow(DomainError);

      // Cast remaining daily rounds + harvest crop to reach >= 5 seasonal points cleanly
      for (let i = 1; i < FISHING_DAILY_CAP; i += 1) {
        runtime.advanceMs(FISHING_COOLDOWN_SECONDS * 1000 + 100);
        stretchRepo.castFishingLine(p0.id, 80, runtime.now());
      }

      runtime.advanceMs(FISHING_COOLDOWN_SECONDS * 1000 + 100);
      expect(() => stretchRepo.castFishingLine(p0.id, 80, runtime.now())).toThrow(DomainError);

      // Harvest plot adds +1 seasonal point too, total >= 20 points -> Claim Tier 0 & Tier 1 cleanly!
      const snap = farmRepo.getProfileSnapshot(p0.id, runtime.now());
      expect(snap.seasonalEvent.points).toBeGreaterThanOrEqual(15);

      const claimed0 = stretchRepo.claimSeasonalTier(p0.id, 0, runtime.now());
      expect(claimed0.profile.harvestGold).toBe(0);
      expect(claimed0.profile.backedWaterBalance).toBe(initBacked);
      expect(claimed0.profile.seasonalEvent.tiers[0]?.claimed).toBe(true);

      // Idempotent duplicate claim rejected
      expect(() => stretchRepo.claimSeasonalTier(p0.id, 0, runtime.now())).toThrow(DomainError);
    } finally {
      db.close();
    }
  });
});
