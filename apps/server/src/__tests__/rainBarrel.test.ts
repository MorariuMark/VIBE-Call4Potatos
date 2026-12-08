import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { DomainError, FarmRepository } from '../repositories/FarmRepository.js';
import { RainBarrelRepository } from '../repositories/RainBarrelRepository.js';
import { createSeededRuntime } from '../runtime.js';

describe('RainBarrelRepository passive free water & upgrades (S2.2)', () => {
  it('accumulates non-backed water over time, rejects below 0.5W, and upgrades tier atomically', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      let nowMs = 1_700_000_000_000;
      const base = createSeededRuntime(11, nowMs);
      const runtime = {
        now: () => nowMs,
        randomUUID: () => base.randomUUID(),
        randomInt: (min: number, max: number) => base.randomInt(min, max),
      };
      const farmRepo = new FarmRepository(db, runtime);
      const barrelRepo = new RainBarrelRepository(db, farmRepo, runtime);
      const starter = farmRepo.createProfile('BarrelTester', nowMs);

      // Too early -> 409 RAIN_BARREL_NOT_READY
      nowMs += 300_000; // 5 min = 0.25 W
      expect(() => barrelRepo.collect(starter.id, nowMs)).toThrowError(DomainError);

      // After 25 min -> 1.25 W stored; collect increases water WITHOUT changing backedWaterBalance
      nowMs += 1_200_000; // total 25 min = 1500s -> 1.25 W
      const collected = barrelRepo.collect(starter.id, nowMs);
      expect(collected.waterCollected).toBeCloseTo(1.25, 2);
      expect(collected.profile.water).toBeCloseTo(7.25, 2);
      expect(collected.profile.backedWaterBalance).toBeCloseTo(6.0, 4);
      expect(collected.profile.rainBarrel.storedWater).toBe(0);

      // Upgrade blocked without Bucks/Wood
      expect(() => barrelRepo.upgrade(starter.id, nowMs)).toThrowError(DomainError);

      // Grant resources and upgrade to Tier 2 (cap 9, 1020s/W)
      farmRepo.devPatchProfile(starter.id, { farmBucks: 150, wood: 20 }, nowMs);
      const upgraded = barrelRepo.upgrade(starter.id, nowMs);
      expect(upgraded.rainBarrel.tier).toBe(2);
      expect(upgraded.rainBarrel.capacity).toBe(9);
      expect(upgraded.rainBarrel.regenSecondsPerWater).toBe(1020);
      expect(upgraded.farmBucks).toBe(30);
      expect(upgraded.wood).toBe(5);
    } finally {
      db.close();
    }
  });

  it('exposes /rain-barrel/collect and /rain-barrel/upgrade over HTTP', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'BarrelHttp' },
      });
      const profileId = created.json().profile.id as string;

      // Fast-forward 25 min via dev patch and collect over HTTP
      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${profileId}`,
        payload: { fastForwardSeconds: 1500, farmBucks: 150, wood: 20 },
      });

      const collectRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/rain-barrel/collect`,
      });
      expect(collectRes.statusCode).toBe(200);
      expect(collectRes.json().waterCollected).toBeCloseTo(1.25, 1);

      const upRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/rain-barrel/upgrade`,
      });
      expect(upRes.statusCode).toBe(200);
      expect(upRes.json().profile.rainBarrel.tier).toBe(2);
    } finally {
      await app.close();
    }
  });
});
