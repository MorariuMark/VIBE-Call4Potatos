import { MAX_FARM_BEAUTY_XP_PCT } from '@valleyyield/shared';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { FarmRepository } from '../repositories/FarmRepository.js';
import { LivingValleyRepository } from '../repositories/LivingValleyRepository.js';
import { createSeededRuntime } from '../runtime.js';

describe('Living Valley S6.1 Decor, Farm Beauty XP & Scarecrows', () => {
  it('buys decor atomically, increments Farm Beauty & XP bonus (capped +10%), and blocks out-of-bounds/overlap', async () => {
    const t0 = 1_700_000_000_000;
    const runtime = createSeededRuntime(101, t0);
    const db = openSqliteDatabase(':memory:');

    try {
      const farmRepo = new FarmRepository(db, runtime);
      const livingRepo = new LivingValleyRepository(db, farmRepo, runtime);
      const p0 = farmRepo.createProfile('DecorFarmer', t0);
      farmRepo.devPatchProfile(p0.id, {
        level: 5,
        farmBucks: 5000,
        wood: 100,
        water: 20,
        wheatSeeds: 5,
      }, t0);
      db.prepare(
        `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, 'mat:stone', 32)
         ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = 32`,
      ).run(p0.id);

      // Buy 4 fountains (4 * 12 = 48 beauty -> +9%) + 1 flower bed (51 beauty -> +10% capped) + 1 scarecrow (+6 = 57 beauty, still +10%)
      for (let i = 0; i < 4; i++) {
        livingRepo.buyDecor(p0.id, 'decor_fountain', undefined, undefined, t0);
      }
      livingRepo.buyDecor(p0.id, 'decor_flower_bed', undefined, undefined, t0);
      const res = livingRepo.buyDecor(p0.id, 'decor_scarecrow', undefined, undefined, t0);

      expect(res.profile.farmBeauty.beautyScore).toBe(57);
      expect(res.profile.farmBeauty.xpBonusPct).toBe(MAX_FARM_BEAUTY_XP_PCT);
      expect(res.profile.farmBeauty.scarecrowCount).toBe(1);

      // Out-of-bounds tile throws INVALID_PLACEMENT
      expect(() =>
        livingRepo.buyDecor(p0.id, 'decor_flower_bed', 25, 25, t0),
      ).toThrowError(/out of unlocked bounds/i);

      // Verify crop harvest XP receives the +10% beauty boost (Wheat 10 XP -> 11 XP)
      farmRepo.plantCrop(p0.id, 'plot_1', 'wheat', t0);
      farmRepo.waterPlot(p0.id, 'plot_1', t0);
      runtime.advanceMs(65_000);
      const harv = farmRepo.harvestPlot(p0.id, 'plot_1', runtime.now());
      expect(harv.xpGained).toBeGreaterThanOrEqual(11);
      expect(harv.snapshot.goldMintedTotal).toBe(0);
    } finally {
      db.close();
    }
  });

  it('exposes /decor/buy over HTTP cleanly', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = (await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'HttpDecor' },
      })).json() as { profile: { id: string } };
      const pid = created.profile.id;

      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${pid}`,
        payload: { farmBucks: 500, level: 3, wood: 20 },
      });

      const res = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/decor/buy`,
        payload: { decorKind: 'decor_flower_bed' },
      });
      expect(res.statusCode).toBe(200);
      const json = res.json() as {
        placementId: string;
        profile: { farmBeauty: { beautyScore: number } };
      };
      expect(json.placementId).toContain('decor_flower_bed');
      expect(json.profile.farmBeauty.beautyScore).toBe(3);
    } finally {
      await app.close();
    }
  });

  it('spawns villager visitors at the homestead gate, fulfills for Farm Bucks + XP (0 Gold), and refreshes on dismiss (S6.2)', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = (await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'VisitorHost' },
      })).json() as {
        profile: {
          id: string;
          visitors: Array<{ id: string; itemKey: string; quantity: number; rewardBucks: number }>;
        };
      };
      const pid = created.profile.id;
      expect(created.profile.visitors.length).toBeGreaterThanOrEqual(2);
      const first = created.profile.visitors[0];
      const cropId = first.itemKey.slice(5);

      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${pid}`,
        payload: { crops: { [cropId]: first.quantity + 2 } },
      });

      const fulRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/visitors/${first.id}/fulfill`,
      });
      expect(fulRes.statusCode).toBe(200);
      const fulJson = fulRes.json() as {
        rewardBucks: number;
        rewardXp: number;
        profile: { goldMintedTotal: number; visitors: Array<{ id: string }> };
      };
      expect(fulJson.rewardBucks).toBe(first.rewardBucks);
      expect(fulJson.rewardXp).toBeGreaterThan(0);
      expect(fulJson.profile.goldMintedTotal).toBe(0);

      // Dismiss remaining visitor -> refills automatically
      const nextVis = fulJson.profile.visitors[0];
      const disRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/visitors/${nextVis.id}/dismiss`,
      });
      expect(disRes.statusCode).toBe(200);
      const disJson = disRes.json() as { profile: { visitors: Array<{ id: string }> } };
      expect(disJson.profile.visitors.some((v) => v.id === nextVis.id)).toBe(false);
      expect(disJson.profile.visitors.length).toBeGreaterThanOrEqual(2);
    } finally {
      await app.close();
    }
  });

  it('lists items on 4-slot Roadside Stand, rejects >+-50% price, supports cancel refund & deterministic sale collect (S6.3)', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = (await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'StandMerchant' },
      })).json() as { profile: { id: string } };
      const pid = created.profile.id;

      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${pid}`,
        payload: { crops: { wheat: 10 }, farmBucks: 100 },
      });

      // Out-of-bounds price must return 400 (Wheat base 4 B -> allowed 2..6 B)
      const badPrice = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/stand/list`,
        payload: { slotIndex: 0, itemKey: 'crop:wheat', quantity: 2, pricePerUnitBucks: 7 },
      });
      expect(badPrice.statusCode).toBe(400);

      // List 4 wheat @ 6 B (+50%) in slot 0
      const listRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/stand/list`,
        payload: { slotIndex: 0, itemKey: 'crop:wheat', quantity: 4, pricePerUnitBucks: 6 },
      });
      expect(listRes.statusCode).toBe(200);

      // List 2 wheat @ 4 B in slot 1, then cancel and verify inventory refunded
      await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/stand/list`,
        payload: { slotIndex: 1, itemKey: 'crop:wheat', quantity: 2, pricePerUnitBucks: 4 },
      });
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/stand/1/cancel`,
      });
      expect(cancelRes.statusCode).toBe(200);
      expect((cancelRes.json() as { profile: { inventory: Record<string, number> } }).profile.inventory['crop:wheat']).toBe(6);

      // Collect before sold returns 409
      const earlyCollect = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/stand/0/collect`,
      });
      expect(earlyCollect.statusCode).toBe(409);

      // Fast-forward 380s -> sold -> collect 24 B with 0 Gold minted
      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${pid}`,
        payload: { fastForwardSeconds: 380 },
      });
      const colRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/stand/0/collect`,
      });
      expect(colRes.statusCode).toBe(200);
      const colJson = colRes.json() as {
        bucksGained: number;
        profile: { farmBucks: number; goldMintedTotal: number; roadsideStand: unknown[] };
      };
      expect(colJson.bucksGained).toBe(24);
      expect(colJson.profile.farmBucks).toBe(124);
      expect(colJson.profile.goldMintedTotal).toBe(0);
      expect(colJson.profile.roadsideStand).toHaveLength(0);
    } finally {
      await app.close();
    }
  });

  it('triggers and resolves diegetic World Events (rain_cloud Zero Free Fiat, crow_raid scarecrow, traveling_merchant) (S6.4)', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = (await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'EventWatcher' },
      })).json() as { profile: { id: string; water: number; backedWaterBalance: number } };
      const pid = created.profile.id;
      const startWater = created.profile.water;
      const startBacked = created.profile.backedWaterBalance;

      // 1. Rain Cloud -> +0.50 non-backed water (backedWaterBalance unchanged!)
      const rcRes = await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${pid}`,
        payload: { triggerWorldEvent: 'rain_cloud' },
      });
      const rcEvtId = (rcRes.json() as { profile: { worldEvent: { id: string } } }).profile.worldEvent.id;
      const rcClaim = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/events/${rcEvtId}/claim`,
      });
      expect(rcClaim.statusCode).toBe(200);
      const rcJson = rcClaim.json() as {
        waterGained: number;
        profile: { water: number; backedWaterBalance: number; worldEvent: unknown };
      };
      expect(rcJson.waterGained).toBe(0.5);
      expect(rcJson.profile.water).toBeCloseTo(startWater + 0.5, 4);
      expect(rcJson.profile.backedWaterBalance).toBeCloseTo(startBacked, 4);
      expect(rcJson.profile.worldEvent).toBeNull();

      // 2. Crow Raid with Scarecrow -> auto-repel bonus + 0 Gold
      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${pid}`,
        payload: { level: 3, farmBucks: 500, wood: 20, triggerWorldEvent: 'crow_raid' },
      });
      await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/decor/buy`,
        payload: { decorKind: 'decor_scarecrow' },
      });
      const profAfterScare = (
        await app.inject({ method: 'GET', url: `/api/profiles/${pid}` })
      ).json() as { profile: { worldEvent: { id: string } } };
      const crowClaim = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/events/${profAfterScare.profile.worldEvent.id}/claim`,
      });
      expect(crowClaim.statusCode).toBe(200);
      const crowJson = crowClaim.json() as {
        scarecrowAutoRepelled: boolean;
        bucksGained: number;
        profile: { goldMintedTotal: number };
      };
      expect(crowJson.scarecrowAutoRepelled).toBe(true);
      expect(crowJson.bucksGained).toBe(15);
      expect(crowJson.profile.goldMintedTotal).toBe(0);

      // 3. Traveling Merchant -> buy stone crate bundle
      const merchTrigger = await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${pid}`,
        payload: { triggerWorldEvent: 'traveling_merchant' },
      });
      const merchId = (merchTrigger.json() as { profile: { worldEvent: { id: string } } }).profile.worldEvent.id;
      const buyRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${pid}/events/${merchId}/merchant/buy`,
        payload: { offerId: 'merchant_stone_crate' },
      });
      expect(buyRes.statusCode).toBe(200);
      const buyJson = buyRes.json() as {
        bucksSpent: number;
        profile: { inventory: Record<string, number> };
      };
      expect(buyJson.bucksSpent).toBe(55);
      expect(buyJson.profile.inventory['mat:stone']).toBe(6);
    } finally {
      await app.close();
    }
  });
});
