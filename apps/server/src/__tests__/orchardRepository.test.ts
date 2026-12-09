import { ORCHARD_TREE_DEFS } from '@valleyyield/shared';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { FarmRepository } from '../repositories/FarmRepository.js';
import { OrchardRepository } from '../repositories/OrchardRepository.js';
import { createSeededRuntime } from '../runtime.js';

describe('OrchardRepository West Orchard perennial fruit trees (S4.2)', () => {
  it('gates planting behind west_orchard unlock and regrows permanently across water->harvest cycles', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const t0 = 1_700_000_000_000;
      const runtime = createSeededRuntime(11, t0);
      const farmRepo = new FarmRepository(db, runtime);
      const orchardRepo = new OrchardRepository(db, farmRepo, runtime);

      const profile = farmRepo.createProfile('OrchardKeeper', t0);
      farmRepo.devPatchProfile(profile.id, { level: 6, farmBucks: 2000, wood: 150, water: 20, shedTier: 3 }, t0);

      // Cannot plant before unlocking West Orchard Terrace
      expect(() => orchardRepo.plantTree(profile.id, 'apple', t0)).toThrowError(/West Orchard/);

      farmRepo.unlockZone(profile.id, 'west_orchard', t0);
      const planted = orchardRepo.plantTree(profile.id, 'apple', t0);
      expect(planted.profile.orchardTrees).toHaveLength(1);
      expect(planted.profile.orchardTrees[0].status).toBe('dry');

      // Water tree -> growing -> ready after 1h -> harvest -> stays planted & resets to 'dry'
      const watered = orchardRepo.waterTree(profile.id, planted.treeId, t0);
      expect(watered.profile.orchardTrees[0].status).toBe('growing');
      expect(watered.profile.backedWaterSpent).toBeCloseTo(ORCHARD_TREE_DEFS.apple.waterCost, 4);

      const readyAt = t0 + ORCHARD_TREE_DEFS.apple.growthSeconds * 1000;
      const readySnap = farmRepo.getProfileSnapshot(profile.id, readyAt);
      expect(readySnap.orchardTrees[0].status).toBe('ready');

      const harv = orchardRepo.harvestTree(profile.id, planted.treeId, readyAt);
      expect(harv.fruitItemKey).toBe('fruit:apple');
      expect(harv.quantity).toBe(ORCHARD_TREE_DEFS.apple.yieldQty);
      expect(harv.profile.orchardTrees).toHaveLength(1);
      expect(harv.profile.orchardTrees[0].status).toBe('dry');

      // Perennial second cycle works identically!
      const watered2 = orchardRepo.waterTree(profile.id, planted.treeId, readyAt + 1000);
      expect(watered2.profile.orchardTrees[0].status).toBe('growing');
    } finally {
      db.close();
    }
  });

  it('exposes /orchard/* HTTP routes with strict 400 validation', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'OrchardHttp' },
      });
      const id = created.json().profile.id as string;

      const badKind = await app.inject({
        method: 'POST',
        url: `/api/profiles/${id}/orchard/plant`,
        payload: { treeKind: 'mango' },
      });
      expect(badKind.statusCode).toBe(400);

      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${id}`,
        payload: { level: 9, farmBucks: 3000, wood: 200, water: 20, shedTier: 3 },
      });
      await app.inject({
        method: 'POST',
        url: `/api/profiles/${id}/zones/unlock`,
        payload: { zoneId: 'west_orchard' },
      });

      const plantRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${id}/orchard/plant`,
        payload: { treeKind: 'cherry' },
      });
      expect(plantRes.statusCode).toBe(200);
      const treeId = plantRes.json().treeId as string;

      const waterRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${id}/orchard/${treeId}/water`,
      });
      expect(waterRes.statusCode).toBe(200);

      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${id}`,
        payload: { fastForwardSeconds: 7300 },
      });

      const harvestRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${id}/orchard/${treeId}/harvest`,
      });
      expect(harvestRes.statusCode).toBe(200);
      expect(harvestRes.json().fruitItemKey).toBe('fruit:cherry');
    } finally {
      await app.close();
    }
  });
});
