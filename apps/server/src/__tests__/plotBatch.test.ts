import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { FarmRepository } from '../repositories/FarmRepository.js';
import { PlotBatchRepository } from '../repositories/PlotBatchRepository.js';
import { createSeededRuntime } from '../runtime.js';

describe('PlotBatchRepository atomic multi-plot batching (S1.6)', () => {
  it('batches plant, water, and harvest across 3 starter plots and handles mid-batch shed full cleanly', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const t0 = 1_700_000_000_000;
      const runtime = createSeededRuntime(10, t0);
      const farmRepo = new FarmRepository(db, runtime);
      const batchRepo = new PlotBatchRepository(db, farmRepo, runtime);
      const profile = farmRepo.createProfile('BatchTester', t0);

      // Batch plant all 3 starter plots + water all 3
      const planted = batchRepo.runBatch(
        profile.id,
        [
          { plotId: 'plot_1', action: 'plant', cropId: 'wheat' },
          { plotId: 'plot_2', action: 'plant', cropId: 'wheat' },
          { plotId: 'plot_3', action: 'plant', cropId: 'wheat' },
          { plotId: 'plot_1', action: 'water' },
          { plotId: 'plot_2', action: 'water' },
          { plotId: 'plot_3', action: 'water' },
        ],
        t0,
      );
      expect(planted.succeededCount).toBe(6);
      expect(planted.failedCount).toBe(0);
      expect(planted.profile.water).toBeCloseTo(3.0, 4);
      expect(planted.profile.plots.every((p) => p.stage === 'planted_wet')).toBe(true);

      // Fill shed to 21/25 so plot_1 (wheat yield <= 4) fits and subsequent ones fail SHED_FULL cleanly
      db.prepare(
        `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, 'crop:carrot', 21)`,
      ).run(profile.id);

      const harvestRes = batchRepo.runBatch(
        profile.id,
        [
          { plotId: 'plot_1', action: 'harvest' },
          { plotId: 'plot_2', action: 'harvest' },
          { plotId: 'plot_3', action: 'harvest' },
        ],
        t0 + 65_000,
      );

      expect(harvestRes.succeededCount).toBe(1);
      expect(harvestRes.failedCount).toBe(2);
      expect(harvestRes.results[0].ok).toBe(true);
      expect(harvestRes.results[1].ok).toBe(false);
      expect(harvestRes.results[1].errorCode).toBe('SHED_FULL');
      expect(harvestRes.profile.plots.find((p) => p.plotId === 'plot_1')?.stage).toBe('empty');
      expect(harvestRes.profile.plots.find((p) => p.plotId === 'plot_2')?.stage).toBe('mature');
    } finally {
      db.close();
    }
  });

  it('validates /plots/batch HTTP route and returns 400 on invalid payloads', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: false });
    try {
      const created = await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'BatchHttp' },
      });
      const profileId = created.json().profile.id as string;

      const empty = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/plots/batch`,
        payload: { actions: [] },
      });
      expect(empty.statusCode).toBe(400);

      const badAction = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/plots/batch`,
        payload: { actions: [{ plotId: 'plot_1', action: 'explode' }] },
      });
      expect(badAction.statusCode).toBe(400);

      const missingCrop = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/plots/batch`,
        payload: { actions: [{ plotId: 'plot_1', action: 'plant' }] },
      });
      expect(missingCrop.statusCode).toBe(400);

      const good = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/plots/batch`,
        payload: {
          actions: [
            { plotId: 'plot_1', action: 'plant', cropId: 'wheat' },
            { plotId: 'plot_1', action: 'water' },
          ],
        },
      });
      expect(good.statusCode).toBe(200);
      expect(good.json().succeededCount).toBe(2);
    } finally {
      await app.close();
    }
  });
});
