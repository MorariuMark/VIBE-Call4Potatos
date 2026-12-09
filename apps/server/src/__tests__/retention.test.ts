import {
  HARVEST_WHEEL_FREE_COOLDOWN_SECONDS,
  HARVEST_WHEEL_MAX_AD_SPINS_PER_DAY,
  HARVEST_WHEEL_MAX_WATER_EV,
  MYSTERY_CRATE_COST_BUCKS,
  MYSTERY_CRATE_PITY_THRESHOLD,
} from '@valleyyield/shared';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { StubAdProvider } from '../repositories/AdProvider.js';
import { DomainError, FarmRepository } from '../repositories/FarmRepository.js';
import { RetentionRepository } from '../repositories/RetentionRepository.js';
import { createSeededRuntime } from '../runtime.js';

describe('Retention S7.1 Offline Summary Digest', () => {
  it('computes fake-clock offline summary after >=5m away and clears on ack', async () => {
    const t0 = 1_700_000_000_000;
    const runtime = createSeededRuntime(707, t0);
    const db = openSqliteDatabase(':memory:');
    try {
      const farmRepo = new FarmRepository(db, runtime);
      const p0 = farmRepo.createProfile('OfflineFarmer', t0);
      expect(p0.offlineSummary).toBeNull();

      farmRepo.plantCrop(p0.id, 'plot_1', 'wheat', t0);
      farmRepo.waterPlot(p0.id, 'plot_1', t0);

      // Advance 10 minutes
      runtime.advanceMs(600_000);
      const returned = farmRepo.getProfileSnapshot(p0.id, runtime.now());
      expect(returned.offlineSummary).not.toBeNull();
      expect(returned.offlineSummary?.awaySeconds).toBe(600);
      expect(returned.offlineSummary?.cropsMatured).toBe(1);
      expect(returned.offlineSummary?.rainBarrelStoredWater).toBeCloseTo(0.5, 2);

      const acked = farmRepo.acknowledgeOfflineSummary(p0.id, runtime.now());
      expect(acked.offlineSummary).toBeNull();
    } finally {
      db.close();
    }
  });

  it('exposes /offline-summary/ack over HTTP cleanly', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = (await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'HttpOffline' },
      })).json() as { profile: { id: string } };
      const pid = created.profile.id;

      const simRes = await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${pid}`,
        payload: { simulateOfflineSeconds: 600 },
      });
      expect(simRes.statusCode).toBe(200);
      const simJson = simRes.json() as { profile: { offlineSummary: { awaySeconds: number } | null } };
      expect(simJson.profile.offlineSummary?.awaySeconds).toBeGreaterThanOrEqual(600);

      const ackRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/offline-summary/ack`,
      });
      expect(ackRes.statusCode).toBe(200);
      const ackJson = ackRes.json() as { profile: { offlineSummary: unknown } };
      expect(ackJson.profile.offlineSummary).toBeNull();
    } finally {
      await app.close();
    }
  });
});

describe('Retention S7.2 Harvest Wheel', () => {
  it('enforces 4h free cooldown, 3/day ad spin cap, and Zero Free Fiat solvency', () => {
    const t0 = 1_700_000_000_000; // UTC day boundary safe
    const runtime = createSeededRuntime(1337, t0);
    const db = openSqliteDatabase(':memory:');
    try {
      const farmRepo = new FarmRepository(db, runtime);
      const retentionRepo = new RetentionRepository(db, farmRepo, runtime);
      const adProvider = new StubAdProvider(db, runtime);
      const p0 = farmRepo.createProfile('WheelFarmer', t0);
      const initialBacked = p0.backedWaterBalance;

      // 1) Free spin succeeds immediately, starts 4h cooldown
      const freeSpin1 = retentionRepo.spinWheel(p0.id, 'free', undefined, adProvider, t0);
      expect(freeSpin1.mode).toBe('free');
      expect(freeSpin1.profile.harvestWheel.freeReady).toBe(false);
      expect(freeSpin1.profile.harvestWheel.freeRemainingSeconds).toBe(
        HARVEST_WHEEL_FREE_COOLDOWN_SECONDS,
      );
      expect(freeSpin1.profile.harvestGold).toBe(0);
      expect(freeSpin1.profile.goldMintedTotal).toBe(0);
      expect(freeSpin1.profile.backedWaterBalance).toBe(initialBacked);

      expect(() =>
        retentionRepo.spinWheel(p0.id, 'free', undefined, adProvider, t0 + 1000),
      ).toThrow(DomainError);

      // 2) Up to 3 ad spins per UTC day
      for (let i = 0; i < HARVEST_WHEEL_MAX_AD_SPINS_PER_DAY; i += 1) {
        const adStart = adProvider.issueVideoToken(p0.id, 'wheel_spin', undefined, runtime.now());
        runtime.advanceMs(adStart.watchSeconds * 1000);
        const adSpin = retentionRepo.spinWheel(
          p0.id,
          'ad',
          adStart.token,
          adProvider,
          runtime.now(),
        );
        expect(adSpin.mode).toBe('ad');
        expect(adSpin.profile.harvestWheel.adSpinsToday).toBe(i + 1);
        expect(adSpin.profile.harvestGold).toBe(0);
        expect(adSpin.profile.backedWaterBalance).toBe(initialBacked);
      }

      const capStart = adProvider.issueVideoToken(p0.id, 'wheel_spin', undefined, runtime.now());
      runtime.advanceMs(capStart.watchSeconds * 1000);
      expect(() =>
        retentionRepo.spinWheel(p0.id, 'ad', capStart.token, adProvider, runtime.now()),
      ).toThrow(DomainError);

      // 3) Advance past 4h free cooldown -> free spin ready again
      const after4h = t0 + HARVEST_WHEEL_FREE_COOLDOWN_SECONDS * 1000 + 1000;
      const freeSpin2 = retentionRepo.spinWheel(p0.id, 'free', undefined, adProvider, after4h);
      expect(freeSpin2.mode).toBe('free');
    } finally {
      db.close();
    }
  });

  it('maintains average free water EV <= 60% of Tier-1 cap over 1000 spins', () => {
    const t0 = 1_700_000_000_000;
    const runtime = createSeededRuntime(2026, t0);
    const db = openSqliteDatabase(':memory:');
    try {
      const farmRepo = new FarmRepository(db, runtime);
      const retentionRepo = new RetentionRepository(db, farmRepo, runtime);
      const adProvider = new StubAdProvider(db, runtime);
      const p0 = farmRepo.createProfile('EvSimFarmer', t0);
      const initialWater = p0.water;
      const initialBacked = p0.backedWaterBalance;

      let latest = p0;
      const spins = 1000;
      for (let i = 0; i < spins; i += 1) {
        runtime.advanceMs((HARVEST_WHEEL_FREE_COOLDOWN_SECONDS + 1) * 1000);
        const res = retentionRepo.spinWheel(p0.id, 'free', undefined, adProvider, runtime.now());
        latest = res.profile;
      }

      const avgWaterPerSpin = (latest.water - initialWater) / spins;
      expect(avgWaterPerSpin).toBeGreaterThan(0);
      expect(avgWaterPerSpin).toBeLessThanOrEqual(HARVEST_WHEEL_MAX_WATER_EV);
      expect(latest.backedWaterBalance).toBe(initialBacked);
      expect(latest.harvestGold).toBe(0);
    } finally {
      db.close();
    }
  });
});

describe('Retention S7.3 Mystery Crates', () => {
  it('spends Farm Bucks only, forces rare/epic by 15th crate pity, and preserves Zero Free Fiat', () => {
    const t0 = 1_700_000_000_000;
    // Fixed sequence runtime guaranteeing roll 0 until pity triggers on #15
    const runtime = createSeededRuntime(909, t0);
    const db = openSqliteDatabase(':memory:');
    try {
      const farmRepo = new FarmRepository(db, runtime);
      const retentionRepo = new RetentionRepository(db, farmRepo, runtime);
      const p0 = farmRepo.createProfile('CrateFarmer', t0);
      const initialBacked = p0.backedWaterBalance;

      // Drain Bucks below crate cost -> rejected cleanly
      farmRepo.devPatchProfile(p0.id, { farmBucks: MYSTERY_CRATE_COST_BUCKS - 1 }, t0);
      expect(() => retentionRepo.openMysteryCrate(p0.id, t0)).toThrow(DomainError);

      // Fund enough Bucks for 15 crates + refunds
      farmRepo.devPatchProfile(p0.id, { farmBucks: MYSTERY_CRATE_COST_BUCKS * 20 }, t0);
      let sawPityTrigger = false;
      let latest = p0;

      for (let i = 0; i < MYSTERY_CRATE_PITY_THRESHOLD; i += 1) {
        const res = retentionRepo.openMysteryCrate(p0.id, t0 + i * 1000);
        latest = res.profile;
        expect(res.profile.harvestGold).toBe(0);
        expect(res.profile.goldMintedTotal).toBe(0);
        expect(res.profile.backedWaterBalance).toBe(initialBacked);
        if (res.pityTriggered || res.drop.rarity === 'rare' || res.drop.rarity === 'epic') {
          expect(res.profile.mysteryCrate.pityCounter).toBe(0);
          sawPityTrigger = true;
          break;
        }
        expect(res.profile.mysteryCrate.pityCounter).toBe(i + 1);
      }

      expect(sawPityTrigger).toBe(true);
      expect(latest.mysteryCrate.pityCounter).toBe(0);
    } finally {
      db.close();
    }
  });
});

describe('Retention S7.4 Farmer Cosmetics & Custom Farm Sign', () => {
  it('enforces unlock gating and persists equipped hat, shirt, and sanitized farm sign', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = (await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'StyleFarmer' },
      })).json() as { profile: { id: string } };
      const pid = created.profile.id;

      // Locked Lv3 hat rejected at Lv1 with 403
      const lockedRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/cosmetics/equip`,
        payload: { hatId: 'hat_cobalt' },
      });
      expect(lockedRes.statusCode).toBe(403);

      // Promote to Lv3 so shirt_sage + hat_cobalt unlock
      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${pid}`,
        payload: { level: 3 },
      });

      const equipRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/cosmetics/equip`,
        payload: {
          hatId: 'hat_cobalt',
          shirtId: 'shirt_sage',
          farmSignText: '  Maple Ridge Acres  ',
        },
      });
      expect(equipRes.statusCode).toBe(200);
      const equipJson = equipRes.json() as {
        profile: {
          cosmetics: { equippedHatId: string; equippedShirtId: string; farmSignText: string };
        };
      };
      expect(equipJson.profile.cosmetics.equippedHatId).toBe('hat_cobalt');
      expect(equipJson.profile.cosmetics.equippedShirtId).toBe('shirt_sage');
      expect(equipJson.profile.cosmetics.farmSignText).toBe('Maple Ridge Acres');
    } finally {
      await app.close();
    }
  });
});
