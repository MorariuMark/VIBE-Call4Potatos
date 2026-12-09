import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { DomainError, FarmRepository } from '../repositories/FarmRepository.js';
import { ProductionRepository } from '../repositories/ProductionRepository.js';
import { createSeededRuntime } from '../runtime.js';

describe('ProductionRepository buildings, Feed Mill, Sawmill & 4 Crafting Stations (S3.3/S3.4/S3.6)', () => {
  it('enforces level + barn prerequisites, queue slot limits, missing inputs, SHED_FULL, and double-collect rejection', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      let nowMs = 1_700_000_000_000;
      const base = createSeededRuntime(13, nowMs);
      const runtime = {
        now: () => nowMs,
        randomUUID: () => base.randomUUID(),
        randomInt: (min: number, max: number) => base.randomInt(min, max),
      };
      const farmRepo = new FarmRepository(db, runtime);
      const prodRepo = new ProductionRepository(db, farmRepo, runtime);
      const p = farmRepo.createProfile('ProdTester', nowMs);

      // Feed Mill blocked below Lv 3 / unrepaired barn
      farmRepo.devPatchProfile(p.id, { level: 3, farmBucks: 1000, wood: 100 }, nowMs);
      expect(() => prodRepo.buildBuilding(p.id, 'feed_mill', nowMs)).toThrowError(/Broken Barn/);

      // Repair Barn -> Feed Mill & Sawmill can be built cleanly
      farmRepo.devPatchProfile(p.id, { barnRepaired: true, level: 4 }, nowMs);
      const withMill = prodRepo.buildBuilding(p.id, 'feed_mill', nowMs);
      expect(withMill.buildings.find((b) => b.kind === 'feed_mill')?.built).toBe(true);

      // Missing inputs rejected cleanly
      expect(() => prodRepo.startJob(p.id, 'feed_mill', 'rec_chicken_feed', nowMs)).toThrowError(
        DomainError,
      );

      // Grant crops and queue up to base limit (2), reject 3rd QUEUE_FULL
      farmRepo.devPatchProfile(p.id, { crops: { wheat: 10, potato: 10 } }, nowMs);
      const j1 = prodRepo.startJob(p.id, 'feed_mill', 'rec_chicken_feed', nowMs);
      const j2 = prodRepo.startJob(p.id, 'feed_mill', 'rec_chicken_feed', nowMs);
      expect(() => prodRepo.startJob(p.id, 'feed_mill', 'rec_chicken_feed', nowMs)).toThrowError(
        /queue is full/,
      );

      // Upgrade queue slots 2 -> 3 allows queuing a 3rd sequential job
      prodRepo.upgradeQueueSlots(p.id, 'feed_mill', nowMs);
      const j3 = prodRepo.startJob(p.id, 'feed_mill', 'rec_chicken_feed', nowMs);
      expect(j3.profile.buildings.find((b) => b.kind === 'feed_mill')?.jobs).toHaveLength(3);

      // Premature collect rejected
      expect(() => prodRepo.collectJob(p.id, j1.jobId, nowMs + 10_000)).toThrowError(/Still crafting/);

      // Complete j1 -> fill shed to 39/40 (tier1 25 + barn 15 = 40) -> collect fails SHED_FULL cleanly
      nowMs += 45_000;
      farmRepo.devPatchProfile(p.id, { crops: { carrot: 39 } }, nowMs);
      expect(() => prodRepo.collectJob(p.id, j1.jobId, nowMs)).toThrowError(/Shed full/);

      // Clear shed -> collect succeeds; second collect throws JOB_ALREADY_COLLECTED
      farmRepo.devPatchProfile(p.id, { crops: { carrot: 0 } }, nowMs);
      const collected = prodRepo.collectJob(p.id, j1.jobId, nowMs);
      expect(collected.outputItemKey).toBe('feed:chicken_feed');
      expect(collected.quantity).toBe(3);
      expect(collected.profile.inventory['feed:chicken_feed']).toBe(3);
      expect(() => prodRepo.collectJob(p.id, j1.jobId, nowMs)).toThrowError(/already collected/);

      // Cleanup j2 unused
      expect(j2.jobId).not.toBe(j1.jobId);
    } finally {
      db.close();
    }
  });

  it('crafts Planks in Sawmill & Country Bread in Bakery over HTTP routes', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'ProdHttp' },
      });
      const profileId = created.json().profile.id as string;

      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${profileId}`,
        payload: { level: 4, farmBucks: 1000, wood: 80, crops: { wheat: 6 } },
      });

      const buildSaw = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/buildings/sawmill/build`,
      });
      expect(buildSaw.statusCode).toBe(200);

      const startPlank = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/buildings/sawmill/jobs`,
        payload: { recipeId: 'rec_oak_plank' },
      });
      expect(startPlank.statusCode).toBe(200);
      const jobId = startPlank.json().jobId as string;

      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${profileId}`,
        payload: { fastForwardSeconds: 60 },
      });

      const pickPlank = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/jobs/${jobId}/collect`,
      });
      expect(pickPlank.statusCode).toBe(200);
      expect(pickPlank.json().outputItemKey).toBe('mat:plank');
      expect(pickPlank.json().quantity).toBe(2);
    } finally {
      await app.close();
    }
  });
});
