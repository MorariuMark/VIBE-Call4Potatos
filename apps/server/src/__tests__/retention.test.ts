import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { FarmRepository } from '../repositories/FarmRepository.js';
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
