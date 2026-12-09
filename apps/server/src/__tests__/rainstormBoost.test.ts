import { RAINSTORM_MAX_STACK_SECONDS, RAINSTORM_WINDOW_SECONDS } from '@valleyyield/shared';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { StubAdProvider } from '../repositories/AdProvider.js';
import { AnimalRepository } from '../repositories/AnimalRepository.js';
import { FarmRepository } from '../repositories/FarmRepository.js';
import { OrchardRepository } from '../repositories/OrchardRepository.js';
import { ProductionRepository } from '../repositories/ProductionRepository.js';
import { RainstormRepository } from '../repositories/RainstormRepository.js';
import { createSeededRuntime } from '../runtime.js';

describe('Rainstorm 20x server-authoritative boost (S5.4)', () => {
  it('accelerates crops, queued production jobs, animal pens, and orchards while preserving water solvency & dormancy grace', () => {
    const t0 = 1_700_000_000_000;
    const runtime = createSeededRuntime(1337, t0);
    const db = openSqliteDatabase(':memory:');

    try {
      const farmRepo = new FarmRepository(db, runtime);
      const rainstormRepo = new RainstormRepository(db, farmRepo, runtime);
      const prodRepo = new ProductionRepository(db, farmRepo, runtime);
      const animalRepo = new AnimalRepository(db, farmRepo, runtime);
      const orchardRepo = new OrchardRepository(db, farmRepo, runtime);
      const adProvider = new StubAdProvider(db, runtime);

      const p0 = farmRepo.createProfile('StormFarmer', t0);
      // Set up resources cleanly in devPatch (water, bucks, wood, level)
      farmRepo.devPatchProfile(p0.id, {
        water: 20,
        farmBucks: 5000,
        wood: 200,
        level: 10,
        barnRepaired: true,
        wheatSeeds: 5,
      }, t0);

      // Start a 5s StubAd token for rainstorm_boost
      const ad = adProvider.issueVideoToken(p0.id, 'rainstorm_boost', undefined, t0);
      expect(() =>
        rainstormRepo.activateBoost(p0.id, ad.token, adProvider, t0 + 2000),
      ).toThrowError(/5s/i);

      runtime.setNow(t0 + 6000);
      const act = rainstormRepo.activateBoost(p0.id, ad.token, adProvider, runtime.now());
      expect(act.addedSeconds).toBe(RAINSTORM_WINDOW_SECONDS);
      expect(act.profile.rainstormBoost.active).toBe(true);
      expect(act.profile.rainstormBoost.multiplier).toBe(20);
      // Zero extra gold/water minted from Rainstorm activation
      expect(act.profile.water).toBeCloseTo(20, 4);
      expect(act.profile.goldMintedTotal).toBe(0);

      // Replay must be rejected
      expect(() =>
        rainstormRepo.activateBoost(p0.id, ad.token, adProvider, runtime.now()),
      ).toThrowError(/already been redeemed/i);

      // Plant and water Wheat (normal 60s -> matures in 3s under 20x!)
      farmRepo.plantCrop(p0.id, 'plot_1', 'wheat', runtime.now());
      farmRepo.waterPlot(p0.id, 'plot_1', runtime.now());

      // Also build Feed Mill + harvest-ready crop & Bakery queue (2 sequential jobs) + Chicken Coop + West Orchard Apple Tree
      prodRepo.buildBuilding(p0.id, 'feed_mill', runtime.now());
      prodRepo.buildBuilding(p0.id, 'sawmill', runtime.now());
      const j1 = prodRepo.startJob(p0.id, 'sawmill', 'rec_oak_plank', runtime.now());
      const j2 = prodRepo.startJob(p0.id, 'sawmill', 'rec_oak_plank', runtime.now());
      expect(j1.jobId).not.toBe(j2.jobId);

      // Unlock West Orchard & plant Apple Tree, water it
      farmRepo.unlockZone(p0.id, 'south_meadow', runtime.now());
      farmRepo.unlockZone(p0.id, 'west_orchard', runtime.now());
      const tree = orchardRepo.plantTree(p0.id, 'apple', runtime.now());
      orchardRepo.waterTree(p0.id, tree.treeId, runtime.now());

      // Advance 3 real seconds -> Wheat (60s) should be mature and harvestable!
      runtime.advanceMs(3000);
      const snap3 = farmRepo.getProfileSnapshot(p0.id, runtime.now());
      expect(snap3.plots.find((p) => p.plotId === 'plot_1')?.stage).toBe('mature');
      const harv = farmRepo.harvestPlot(p0.id, 'plot_1', runtime.now());
      expect(harv.quantity).toBeGreaterThanOrEqual(2);

      // Advance to +90s real -> Sawmill queued jobs finish early; Apple Tree (3600s/20 = 180s) still growing at 90s, ready at 180s!
      runtime.advanceMs(87_000);
      const snap90 = farmRepo.getProfileSnapshot(p0.id, runtime.now());
      expect(snap90.orchardTrees.find((t) => t.id === tree.treeId)?.status).toBe('growing');
      const sawmill = snap90.buildings.find((b) => b.kind === 'sawmill');
      expect(sawmill?.jobs.every((j) => j.status === 'ready')).toBe(true);
      prodRepo.collectJob(p0.id, j1.jobId, runtime.now());
      prodRepo.collectJob(p0.id, j2.jobId, runtime.now());

      runtime.advanceMs(90_000);
      const snap180 = farmRepo.getProfileSnapshot(p0.id, runtime.now());
      expect(snap180.orchardTrees.find((t) => t.id === tree.treeId)?.status).toBe('ready');

      // Feed Chicken Coop -> 180s cycle finishes in 9s real, but dormancy grace remains real-clock (86400s)
      db.prepare(
        `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, 'mat:stone', 6), (?, 'crop:wheat', 4), (?, 'crop:potato', 2)
         ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = quantity + excluded.quantity`,
      ).run(p0.id, p0.id, p0.id);
      animalRepo.buildPen(p0.id, 'chicken_coop', runtime.now());
      const feedRes = prodRepo.startJob(p0.id, 'feed_mill', 'rec_chicken_feed', runtime.now());
      runtime.advanceMs(5000);
      prodRepo.collectJob(p0.id, feedRes.jobId, runtime.now());
      animalRepo.feedPen(p0.id, 'chicken_coop', runtime.now());

      runtime.advanceMs(9000);
      const coopSnap = farmRepo
        .getProfileSnapshot(p0.id, runtime.now())
        .animalPens.find((p) => p.kind === 'chicken_coop');
      expect(coopSnap?.status).toBe('ready');

      // Ensure 3600s later it is STILL 'ready' and NOT dormant (grace is real-clock 86400s!)
      runtime.advanceMs(3600 * 1000);
      const coopLater = farmRepo
        .getProfileSnapshot(p0.id, runtime.now())
        .animalPens.find((p) => p.kind === 'chicken_coop');
      expect(coopLater?.status).toBe('ready');
    } finally {
      db.close();
    }
  });

  it('caps Rainstorm stacking at 8 hours and exposes /rainstorm/activate over HTTP', async () => {
    const t0 = 1_700_000_000_000;
    const runtime = createSeededRuntime(1337, t0);
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true, runtime });

    try {
      const created = (await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'StormStacker' },
      })).json() as { profile: { id: string } };
      const profileId = created.profile.id;

      // Pre-issue 17 ad tokens and pass the 5s watch requirement cleanly
      const tokens: string[] = [];
      for (let i = 0; i < 17; i++) {
        const adRes = (
          await app.inject({
            method: 'POST',
            url: `/api/profiles/${profileId}/ads/start`,
            payload: { purpose: 'rainstorm_boost' },
          })
        ).json() as { token: string };
        tokens.push(adRes.token);
      }
      runtime.advanceMs(6000);

      // Stack 16 * 1800s = 28800s (8h exact cap)
      for (let i = 0; i < 16; i++) {
        const actRes = await app.inject({
          method: 'POST',
          url: `/api/profiles/${profileId}/rainstorm/activate`,
          payload: { adToken: tokens[i] },
        });
        expect(actRes.statusCode).toBe(200);
      }

      const snapRes = (
        await app.inject({ method: 'GET', url: `/api/profiles/${profileId}` })
      ).json() as { profile: { rainstormBoost: { remainingSeconds: number; active: boolean } } };
      expect(snapRes.profile.rainstormBoost.active).toBe(true);
      expect(snapRes.profile.rainstormBoost.remainingSeconds).toBe(RAINSTORM_MAX_STACK_SECONDS);

      // 17th should hit 409 RAINSTORM_CAP_REACHED without burning token
      const blocked = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/rainstorm/activate`,
        payload: { adToken: tokens[16] },
      });
      expect(blocked.statusCode).toBe(409);
      expect((blocked.json() as { error: string }).error).toBe('RAINSTORM_CAP_REACHED');
    } finally {
      await app.close();
    }
  });
});
