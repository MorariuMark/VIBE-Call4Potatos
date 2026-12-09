import { FOREST_WOOD_CONFIG, QUARRY_CONFIG, TOOL_UPGRADE_TIERS } from '@valleyyield/shared';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { FarmRepository } from '../repositories/FarmRepository.js';
import { ProductionRepository } from '../repositories/ProductionRepository.js';
import { RainBarrelRepository } from '../repositories/RainBarrelRepository.js';
import { WorkshopRepository } from '../repositories/WorkshopRepository.js';
import { createSeededRuntime } from '../runtime.js';

describe('WorkshopRepository Quarry & Forge Tool Upgrades (S3.7)', () => {
  it('gates Quarry by level/cooldown, grants Stone/Iron/Gold ore, and applies Axe & Can tool bonuses', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const t0 = 1_700_000_000_000;
      let nowMs = t0;
      const runtime = createSeededRuntime(2026, t0);
      const setNow = (ms: number) => {
        nowMs = ms;
        runtime.setNow(ms);
      };
      const farmRepo = new FarmRepository(db, runtime);
      const prodRepo = new ProductionRepository(db, farmRepo, runtime);
      const workshopRepo = new WorkshopRepository(db, farmRepo, runtime);
      const barrelRepo = new RainBarrelRepository(db, farmRepo, runtime);

      const starter = farmRepo.createProfile('QuarryFarmer', t0);
      expect(starter.tools).toEqual({ hoeTier: 1, canTier: 1, axeTier: 1 });
      expect(starter.quarry.unlocked).toBe(false);

      // Lv 1 cannot mine Quarry
      expect(() => workshopRepo.mineQuarry(starter.id, nowMs)).toThrowError(/Level 2/);

      // Promote to Lv 2 and fund Wood + Bucks for Sawmill -> Planks -> Forge Tier 2 Axe & Can
      farmRepo.devPatchProfile(starter.id, { level: 2, farmBucks: 1500, wood: 80, shedTier: 3 }, nowMs);
      const lv2Mine = workshopRepo.mineQuarry(starter.id, nowMs);
      expect(lv2Mine.stoneGained).toBeGreaterThanOrEqual(QUARRY_CONFIG.stoneMin);
      expect(lv2Mine.stoneGained).toBeLessThanOrEqual(QUARRY_CONFIG.stoneMax);
      expect(lv2Mine.ironGained).toBe(0);
      expect(lv2Mine.goldOreGained).toBe(0);
      expect(lv2Mine.profile.inventory['mat:stone']).toBe(lv2Mine.stoneGained);
      expect(lv2Mine.profile.quarry.canMine).toBe(false);

      // Second mine before cooldown fails
      expect(() => workshopRepo.mineQuarry(starter.id, nowMs + 10_000)).toThrowError(/recharging/);

      // Mine after cooldown at Lv 4 yields Iron Ore; repeat after another cooldown gives enough Stone & Planks
      setNow(nowMs + QUARRY_CONFIG.cooldownSeconds * 1000 + 1000);
      farmRepo.devPatchProfile(starter.id, { level: 4 }, nowMs);
      const lv4Mine = workshopRepo.mineQuarry(starter.id, nowMs);
      expect(lv4Mine.ironGained).toBeGreaterThanOrEqual(1);
      expect(lv4Mine.profile.quarry.ironUnlocked).toBe(true);

      // Build Sawmill and craft Planks (3 batches -> 6 Planks)
      prodRepo.buildBuilding(starter.id, 'sawmill', nowMs);
      for (let i = 0; i < 3; i++) {
        if (i > 0 && i % 2 === 0) {
          // Wait & collect queue
          setNow(nowMs + 130_000);
          const snap = farmRepo.getProfileSnapshot(starter.id, nowMs);
          for (const j of snap.buildings.find((b) => b.kind === 'sawmill')!.jobs) {
            if (j.status === 'ready') prodRepo.collectJob(starter.id, j.id, nowMs);
          }
        }
        prodRepo.startJob(starter.id, 'sawmill', 'rec_oak_plank', nowMs);
      }
      setNow(nowMs + 130_000);
      for (const j of farmRepo.getProfileSnapshot(starter.id, nowMs).buildings.find((b) => b.kind === 'sawmill')!.jobs) {
        if (j.status === 'ready') prodRepo.collectJob(starter.id, j.id, nowMs);
      }

      // One more quarry mine so stone >= 8
      setNow(nowMs + QUARRY_CONFIG.cooldownSeconds * 1000 + 1000);
      const m3 = workshopRepo.mineQuarry(starter.id, nowMs);
      expect(m3.profile.inventory['mat:stone']).toBeGreaterThanOrEqual(8);

      // Upgrade Forest Axe to Tier 2 Iron (+1 Wood bonus per chop)
      const tier2Cfg = TOOL_UPGRADE_TIERS[1];
      const upgAxe = workshopRepo.upgradeTool(starter.id, 'axe', nowMs);
      expect(upgAxe.newTier).toBe(2);
      expect(upgAxe.profile.tools.axeTier).toBe(2);
      expect(tier2Cfg.costPlanks).toBe(6);

      const chopRes = farmRepo.chopTree(starter.id, 'pine_1', nowMs);
      expect(chopRes.woodGained).toBeGreaterThanOrEqual(FOREST_WOOD_CONFIG.minWood + 1);
      expect(chopRes.woodGained).toBeLessThanOrEqual(FOREST_WOOD_CONFIG.maxWood + 1);

      // Give Planks & Stone to upgrade Watering Can to Tier 2 (+15% free Rain Barrel water)
      db.prepare(
        `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, 'mat:plank', 6)
         ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = 6`,
      ).run(starter.id);
      db.prepare(
        `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, 'mat:stone', 8)
         ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = 8`,
      ).run(starter.id);

      workshopRepo.upgradeTool(starter.id, 'can', nowMs);
      // Fast-forward 4 hours so Tier 1 Rain Barrel is full at 3.0 W -> Can Tier 2 gives 3.45 W free
      setNow(nowMs + 4 * 3600 * 1000);
      const beforeCollect = farmRepo.getProfileSnapshot(starter.id, nowMs);
      const barrelRes = barrelRepo.collect(starter.id, nowMs);
      expect(barrelRes.waterCollected).toBe(
        Math.round(beforeCollect.rainBarrel.storedWater * 1.15 * 100) / 100,
      );
      // Solvency invariant: backed water remains completely unchanged!
      expect(barrelRes.profile.backedWaterBalance).toBe(beforeCollect.backedWaterBalance);
    } finally {
      db.close();
    }
  });

  it('exposes /quarry/mine and /forge/upgrade-tool over HTTP with strict validation', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'WorkshopHttp' },
      });
      const id = created.json().profile.id as string;

      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${id}`,
        payload: { level: 3, farmBucks: 500, wood: 50, shedTier: 3 },
      });

      const mineRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${id}/quarry/mine`,
      });
      expect(mineRes.statusCode).toBe(200);
      expect(mineRes.json().stoneGained).toBeGreaterThanOrEqual(2);

      // Missing materials returns HTTP 400
      const failUpg = await app.inject({
        method: 'POST',
        url: `/api/profiles/${id}/forge/upgrade-tool`,
        payload: { toolKind: 'hoe' },
      });
      expect(failUpg.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
