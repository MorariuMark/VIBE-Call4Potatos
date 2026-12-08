import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WOODPILE_CAPACITY } from '@valleyyield/shared';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { DomainError, FarmRepository } from '../repositories/FarmRepository.js';

describe('FarmRepository & Fastify M2 server-authoritative flows', () => {
  it('enables WAL mode and foreign_keys on file-backed SQLite and persists grid columns', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'valleyyield-m2-'));
    const dbPath = path.join(tmpDir, 'test.db');
    const db = openSqliteDatabase(dbPath);
    try {
      const modeRow = db.prepare('PRAGMA journal_mode;').get();
      const fkRow = db.prepare('PRAGMA foreign_keys;').get();
      expect(String(modeRow?.journal_mode).toLowerCase()).toBe('wal');
      expect(Number(fkRow?.foreign_keys)).toBe(1);

      const repo = new FarmRepository(db);
      const list = repo.listProfiles();
      const snap = repo.getProfileSnapshot(list[0].id);
      const plot1 = snap.placements.find((p) => p.id === 'plot_1');
      expect(plot1).toMatchObject({
        gridX: -12,
        gridZ: 0,
        footprintW: 2,
        footprintD: 2,
        rotation: 0,
        zoneId: 'starter_yard',
      });
    } finally {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('runs full plant -> water -> premature block -> mature harvest -> sell Bucks/Gold flow', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const repo = new FarmRepository(db);
      const t0 = 1_700_000_000_000;
      const profile = repo.createProfile('Tester', t0);

      const planted = repo.plantCrop(profile.id, 'plot_1', 'wheat', t0);
      expect(planted.inventory['seed:wheat']).toBe(4);
      expect(planted.plots[0].stage).toBe('planted_dry');

      const watered = repo.waterPlot(profile.id, 'plot_1', t0 + 1000);
      expect(watered.water).toBe(5.0);
      expect(watered.plots[0].stage).toBe('planted_wet');

      // Premature harvest rejected
      expect(() => repo.harvestPlot(profile.id, 'plot_1', t0 + 60_000)).toThrowError(DomainError);

      // Mature harvest succeeds with crypto RNG yield in [2, 4]
      const harvest = repo.harvestPlot(profile.id, 'plot_1', t0 + 1000 + 300_000);
      expect(harvest.quantity).toBeGreaterThanOrEqual(2);
      expect(harvest.quantity).toBeLessThanOrEqual(4);
      expect(harvest.snapshot.inventory['crop:wheat']).toBe(harvest.quantity);
      expect(harvest.snapshot.xp).toBe(10);

      const soldGold = repo.sellCrop(profile.id, 'wheat', 1, 'gold', t0 + 302_000);
      expect(soldGold.harvestGold).toBeCloseTo(0.3, 4);

      const soldBucks = repo.sellCrop(profile.id, 'wheat', 1, 'bucks', t0 + 303_000);
      expect(soldBucks.farmBucks).toBe(24);
    } finally {
      db.close();
    }
  });

  it('withers unwatered crops after 2h and salvages via compost with 0 Harvest Gold', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const repo = new FarmRepository(db);
      const t0 = 1_700_000_000_000;
      const profile = repo.createProfile('DecayTester', t0);

      repo.plantCrop(profile.id, 'plot_1', 'wheat', t0);
      const witheredSnap = repo.getProfileSnapshot(profile.id, t0 + 7200 * 1000);
      expect(witheredSnap.plots[0].stage).toBe('withered');

      const afterCompost = repo.compostPlot(profile.id, 'plot_1', t0 + 7200 * 1000);
      expect(afterCompost.plots[0].stage).toBe('empty');
      expect(afterCompost.farmBucks).toBe(22);
      expect(afterCompost.harvestGold).toBe(0);
      expect(afterCompost.inventory['seed:wheat']).toBe(5); // 5 - 1 + 1
    } finally {
      db.close();
    }
  });

  it('enforces Woodpile capacity separately from Shed, upgrades Shed, chops Wood with 15m respawn, and repairs Barn', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const repo = new FarmRepository(db);
      const t0 = 1_700_000_000_000;
      const profile = repo.createProfile('WoodBarnTester', t0);
      expect(profile.woodpileCapacity).toBe(WOODPILE_CAPACITY);

      // Fill wood close to Woodpile cap (199/200) -> chopping should fail WOODPILE_FULL
      repo.devPatchProfile(profile.id, { wood: WOODPILE_CAPACITY - 1 }, t0);
      expect(() => repo.chopTree(profile.id, 'pine_1', t0)).toThrowError(/Woodpile full/);

      // Free Woodpile and verify chopping wood increments wood without consuming Shed slots
      repo.devPatchProfile(profile.id, { wood: 24 }, t0);
      const chop = repo.chopTree(profile.id, 'pine_1', t0);
      expect(chop.woodGained).toBeGreaterThanOrEqual(2);
      expect(chop.woodGained).toBeLessThanOrEqual(4);
      expect(chop.snapshot.wood).toBe(24 + chop.woodGained);
      expect(chop.snapshot.shedUsed).toBe(0);
      expect(chop.snapshot.woodpileCapacity).toBe(WOODPILE_CAPACITY);
      expect(chop.snapshot.forestTrees.find((t) => t.treeId === 'pine_1')?.isStanding).toBe(false);

      // Re-chop before 15m fails; after 15m succeeds
      expect(() => repo.chopTree(profile.id, 'pine_1', t0 + 60_000)).toThrowError(/regrowing/);
      const chop2 = repo.chopTree(profile.id, 'pine_1', t0 + 900_000);
      expect(chop2.snapshot.wood).toBe(24 + chop.woodGained + chop2.woodGained);

      // Barn repair blocked below Lv 3
      expect(() => repo.repairBarn(profile.id, t0 + 901_000)).toThrowError(/Level 3/);

      // Grant Lv 3 + Bucks + Wood -> repair Barn & upgrade Shed
      repo.devPatchProfile(profile.id, { level: 3, farmBucks: 500, wood: 60 }, t0 + 902_000);
      const upgraded = repo.upgradeShed(profile.id, t0 + 903_000);
      expect(upgraded.shedTier).toBe(2);
      expect(upgraded.shedCapacity).toBe(50);

      const repaired = repo.repairBarn(profile.id, t0 + 904_000);
      expect(repaired.barnRepaired).toBe(true);
      expect(repaired.shedCapacity).toBe(65); // 50 + 15 Barn bonus
      expect(repaired.placements.find((pl) => pl.id === 'broken_barn')?.kind).toBe('repaired_barn');
    } finally {
      db.close();
    }
  });

  it('gates /api/dev/* behind devToolsEnabled flag', async () => {
    const prodApp = await buildServer({ dbPath: ':memory:', devToolsEnabled: false });
    try {
      const listRes = await prodApp.inject({ method: 'GET', url: '/api/profiles' });
      const profiles = JSON.parse(listRes.body).profiles as { id: string }[];
      const devRes = await prodApp.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${profiles[0].id}`,
        payload: { water: 99 },
      });
      expect(devRes.statusCode).toBe(404);
    } finally {
      await prodApp.close();
    }

    const devApp = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const listRes = await devApp.inject({ method: 'GET', url: '/api/profiles' });
      const profiles = JSON.parse(listRes.body).profiles as { id: string }[];
      const devRes = await devApp.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${profiles[0].id}`,
        payload: { water: 42 },
      });
      expect(devRes.statusCode).toBe(200);
      expect(JSON.parse(devRes.body).profile.water).toBe(42);
    } finally {
      await devApp.close();
    }
  });

  it('validates and persists Edit Mode layout moves while rejecting overlap, bounds, and fixed landmarks', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const repo = new FarmRepository(db);
      const t0 = 1_700_000_000_000;
      const profile = repo.createProfile('EditTester', t0);

      // Valid move of plot_1 inside starter_yard
      const moved = repo.saveLayout(
        profile.id,
        [{ id: 'plot_1', gridX: -10, gridZ: 3, rotation: 90 }],
        t0 + 1000,
      );
      const updatedPlot1 = moved.placements.find((p) => p.id === 'plot_1');
      expect(updatedPlot1).toMatchObject({ gridX: -10, gridZ: 3, rotation: 90, zoneId: 'starter_yard' });

      // Out-of-bounds move rejected
      expect(() =>
        repo.saveLayout(profile.id, [{ id: 'plot_1', gridX: -25, gridZ: 0, rotation: 0 }], t0 + 2000),
      ).toThrowError(/unlocked farm zone/);

      // Buy plot_2 at (-9, 0) then verify overlapping move is rejected
      repo.devPatchProfile(profile.id, { farmBucks: 100 }, t0 + 2500);
      repo.buyPlot(profile.id, -9, 0, t0 + 2600);
      expect(() =>
        repo.saveLayout(profile.id, [{ id: 'plot_1', gridX: -9, gridZ: 0, rotation: 0 }], t0 + 3000),
      ).toThrowError(/overlaps/);

      // Fixed landmark move rejected
      expect(() =>
        repo.saveLayout(profile.id, [{ id: 'farmhouse', gridX: -6, gridZ: -3, rotation: 0 }], t0 + 4000),
      ).toThrowError(/cannot be moved/);
    } finally {
      db.close();
    }
  });

  it('scales well minigame rewards by score within solvency caps and preserves omitted-score default', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const repo = new FarmRepository(db);
      const t0 = 1_700_000_000_000;
      const profile = repo.createProfile('ShooterTester', t0);

      // Omitted score preserves 0.60 W / 5 B default
      const omitted = repo.completeWellMinigame(profile.id, 'rain_catcher', undefined, t0 + 1000);
      expect(omitted.waterGained).toBe(0.6);
      expect(omitted.bucksGained).toBe(5);

      // Score = 0 -> 0.55 W, 5 B
      const zero = repo.completeWellMinigame(profile.id, 'crow_scare', 0, t0 + 2000);
      expect(zero.waterGained).toBe(0.55);
      expect(zero.bucksGained).toBe(5);

      // Score = 15 -> 0.70 W, 10 B
      const mid = repo.completeWellMinigame(profile.id, 'crow_scare', 15, t0 + 3000);
      expect(mid.waterGained).toBe(0.7);
      expect(mid.bucksGained).toBe(10);

      // Huge / negative scores clamp cleanly within [0.55, 0.75] W
      const huge = repo.completeWellMinigame(profile.id, 'crow_scare', 999, t0 + 4000);
      expect(huge.waterGained).toBeLessThanOrEqual(0.75);
      expect(huge.waterGained).toBe(0.75);
      expect(huge.bucksGained).toBe(12);

      const neg = repo.completeWellMinigame(profile.id, 'crow_scare', -5, t0 + 5000);
      expect(neg.waterGained).toBe(0.55);
      expect(neg.bucksGained).toBe(5);
    } finally {
      db.close();
    }
  });

  it('converts harvested crops into seeds atomically using per-crop ratios without altering currencies', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const repo = new FarmRepository(db);
      const t0 = 1_700_000_000_000;
      const profile = repo.createProfile('SeedBenchTester', t0);

      // Plant, water, and harvest wheat to obtain harvested crops
      repo.plantCrop(profile.id, 'plot_1', 'wheat', t0);
      repo.waterPlot(profile.id, 'plot_1', t0 + 1000);
      const harvested = repo.harvestPlot(profile.id, 'plot_1', t0 + 1000 + 300_000);
      const wheatOwned = harvested.quantity;
      expect(wheatOwned).toBeGreaterThanOrEqual(2);

      const seedsBefore = harvested.snapshot.inventory['seed:wheat'] ?? 0;
      const bucksBefore = harvested.snapshot.farmBucks;
      const goldBefore = harvested.snapshot.harvestGold;
      const waterBefore = harvested.snapshot.water;

      // Convert 1 batch of wheat (1 crop -> 1 seed)
      const wheatConv = repo.convertCropToSeeds(profile.id, 'wheat', 1, t0 + 305_000);
      expect(wheatConv.cropsConsumed).toBe(1);
      expect(wheatConv.seedsProduced).toBe(1);
      expect(wheatConv.snapshot.inventory['crop:wheat']).toBe(wheatOwned - 1);
      expect(wheatConv.snapshot.inventory['seed:wheat']).toBe(seedsBefore + 1);
      expect(wheatConv.snapshot.shedUsed).toBe(wheatOwned - 1);
      expect(wheatConv.snapshot.farmBucks).toBe(bucksBefore);
      expect(wheatConv.snapshot.harvestGold).toBe(goldBefore);
      expect(wheatConv.snapshot.water).toBe(waterBefore);

      // Insufficient crops rejected cleanly
      expect(() =>
        repo.convertCropToSeeds(profile.id, 'wheat', 99, t0 + 306_000),
      ).toThrowError(/Need 99 Wheat/);

      // Test 3 -> 2 ratio on carrot
      db.prepare(
        `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, 'crop:carrot', 7)`,
      ).run(profile.id);
      const carrotConv = repo.convertCropToSeeds(profile.id, 'carrot', 2, t0 + 307_000);
      expect(carrotConv.cropsConsumed).toBe(6);
      expect(carrotConv.seedsProduced).toBe(4);
      expect(carrotConv.snapshot.inventory['crop:carrot']).toBe(1);
      expect(carrotConv.snapshot.inventory['seed:carrot']).toBe(4);
    } finally {
      db.close();
    }
  });

  it('purchases a new dirt plot atomically at hovered empty coordinates and rejects insufficient bucks', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const repo = new FarmRepository(db);
      const t0 = 1_700_000_000_000;
      const profile = repo.createProfile('PlotBuyer', t0);

      // Starter profile has 20 B (< 50 B) -> rejected
      expect(() => repo.buyPlot(profile.id, -12, 3, t0 + 1000)).toThrowError(
        /Need 50 Farm Bucks/,
      );

      // Grant 160 B via devPatchProfile and buy 4th plot at (-12, 3)
      repo.devPatchProfile(profile.id, { farmBucks: 160 }, t0 + 2000);
      const bought = repo.buyPlot(profile.id, -12, 3, t0 + 3000);
      expect(bought.newPlotId).toBe('plot_2');
      expect(bought.costBucks).toBe(50);
      expect(bought.snapshot.farmBucks).toBe(110);
      expect(bought.snapshot.plots).toHaveLength(2);
      const newPlacement = bought.snapshot.placements.find((p) => p.id === 'plot_2');
      expect(newPlacement).toMatchObject({
        id: 'plot_2',
        kind: 'dirt_plot',
        gridX: -12,
        gridZ: 3,
        footprintW: 2,
        footprintD: 2,
        zoneId: 'starter_yard',
        movable: true,
      });

      // Next plot costs 100 B
      const bought2 = repo.buyPlot(profile.id, -9, 3, t0 + 4000);
      expect(bought2.newPlotId).toBe('plot_3');
      expect(bought2.costBucks).toBe(50);
      expect(bought2.snapshot.farmBucks).toBe(60);
      expect(bought2.snapshot.plots).toHaveLength(3);
    } finally {
      db.close();
    }
  });

  it('auto-harvests mature crops and optionally replants same or selected seed dry without watering', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const repo = new FarmRepository(db);
      const t0 = 1_700_000_000_000;
      const profile = repo.createProfile('AutoFarmer', t0);

      // Buy plot_2 so we have 2 plots, then plant & water plot_1 and plot_2 with wheat
      repo.devPatchProfile(profile.id, { farmBucks: 100 }, t0);
      repo.buyPlot(profile.id, -9, 0, t0);
      repo.plantCrop(profile.id, 'plot_1', 'wheat', t0);
      repo.waterPlot(profile.id, 'plot_1', t0 + 500);
      repo.plantCrop(profile.id, 'plot_2', 'wheat', t0);
      repo.waterPlot(profile.id, 'plot_2', t0 + 500);

      const matureTime = t0 + 500 + 300_000;

      // Disabled by default -> runAutoFarm does nothing
      const noop = repo.runAutoFarm(profile.id, matureTime);
      expect(noop.harvestedCount).toBe(0);
      expect(noop.plantedCount).toBe(0);

      // Enable auto-harvest + replant same seed
      const updated = repo.updateAutoFarmSettings(
        profile.id,
        { autoHarvest: true, autoPlantMode: 'same' },
        matureTime,
      );
      expect(updated.autoHarvest).toBe(true);
      expect(updated.autoPlantMode).toBe('same');

      const waterBefore = updated.water;
      const seedsBefore = updated.inventory['seed:wheat'] ?? 0;

      const sameRun = repo.runAutoFarm(profile.id, matureTime);
      expect(sameRun.harvestedCount).toBe(2);
      expect(sameRun.plantedCount).toBe(2);
      expect(sameRun.shedFull).toBe(false);
      expect(sameRun.outOfSeeds).toBe(false);
      expect(sameRun.profile.water).toBe(waterBefore);
      expect(sameRun.profile.inventory['seed:wheat']).toBe(seedsBefore - 2);

      const p1 = sameRun.profile.plots.find((p) => p.plotId === 'plot_1');
      const p2 = sameRun.profile.plots.find((p) => p.plotId === 'plot_2');
      expect(p1?.cropId).toBe('wheat');
      expect(p1?.stage).toBe('planted_dry');
      expect(p1?.wateredAtMs).toBeNull();
      expect(p2?.cropId).toBe('wheat');
      expect(p2?.stage).toBe('planted_dry');

      // Water plot_1 only, grant potato seeds, switch to selected seed ('potato')
      repo.waterPlot(profile.id, 'plot_1', matureTime + 1000);
      repo.devPatchProfile(profile.id, { level: 3, farmBucks: 500 }, matureTime + 1000);
      repo.buySeeds(profile.id, 'potato', 1, matureTime + 1000);
      repo.updateAutoFarmSettings(
        profile.id,
        { autoHarvest: true, autoPlantMode: 'selected', autoPlantCropId: 'potato' },
        matureTime + 1000,
      );

      const t2 = matureTime + 1000 + 300_000;
      const waterBeforeSelected = repo.getProfileSnapshot(profile.id, t2).water;
      const selectedRun = repo.runAutoFarm(profile.id, t2);
      expect(selectedRun.harvestedCount).toBe(1);
      expect(selectedRun.plantedCount).toBe(1);
      expect(selectedRun.profile.water).toBe(waterBeforeSelected);
      const p1After = selectedRun.profile.plots.find((p) => p.plotId === 'plot_1');
      expect(p1After?.cropId).toBe('potato');
      expect(p1After?.stage).toBe('planted_dry');
      expect(p1After?.wateredAtMs).toBeNull();
      expect(selectedRun.profile.inventory['seed:potato'] ?? 0).toBe(0);
    } finally {
      db.close();
    }
  });

  it('handles out-of-seeds and full shed gracefully during auto-harvest', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const repo = new FarmRepository(db);
      const t0 = 1_700_000_000_000;
      const profile = repo.createProfile('EdgeAutoFarmer', t0);

      // Spend all wheat seeds: starter has 4, plant 3 plots, remove remaining 1 seed
      repo.plantCrop(profile.id, 'plot_1', 'wheat', t0);
      repo.waterPlot(profile.id, 'plot_1', t0 + 500);
      db.prepare(
        `UPDATE inventory_items SET quantity = 0 WHERE profile_id = ? AND item_key = 'seed:wheat'`,
      ).run(profile.id);

      repo.updateAutoFarmSettings(
        profile.id,
        { autoHarvest: true, autoPlantMode: 'same' },
        t0 + 1000,
      );

      const matureTime = t0 + 500 + 300_000;
      const outRun = repo.runAutoFarm(profile.id, matureTime);
      expect(outRun.harvestedCount).toBe(1);
      expect(outRun.plantedCount).toBe(0);
      expect(outRun.outOfSeeds).toBe(true);
      const p1 = outRun.profile.plots.find((p) => p.plotId === 'plot_1');
      expect(p1?.stage).toBe('empty');

      // Fill shed to capacity so next auto-harvest skips with shedFull = true
      repo.devPatchProfile(profile.id, { wheatSeeds: 2 }, matureTime + 1000);
      repo.devPatchProfile(profile.id, { farmBucks: 100 }, matureTime);
      repo.buyPlot(profile.id, -9, 0, matureTime + 500);
      repo.plantCrop(profile.id, 'plot_2', 'wheat', matureTime + 1000);
      repo.waterPlot(profile.id, 'plot_2', matureTime + 1500);
      const cap = outRun.profile.shedCapacity;
      db.prepare(
        `INSERT INTO inventory_items (profile_id, item_key, quantity)
         VALUES (?, 'crop:carrot', ?)
         ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = ?`,
      ).run(profile.id, cap, cap);

      const fullRun = repo.runAutoFarm(profile.id, matureTime + 1500 + 300_000);
      expect(fullRun.harvestedCount).toBe(0);
      expect(fullRun.shedFull).toBe(true);
      const p2 = fullRun.profile.plots.find((p) => p.plotId === 'plot_2');
      expect(p2?.stage).toBe('mature');
    } finally {
      db.close();
    }
  });

  it('buys pre-filled sprinkler between plots, waters touching dry plots, and refills on demand', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const repo = new FarmRepository(db);
      const t0 = 1_700_000_000_000;
      const profile = repo.createProfile('SprinklerFarmer', t0);
      repo.devPatchProfile(profile.id, { farmBucks: 300, water: 10, wheatSeeds: 6 }, t0);
      repo.buyPlot(profile.id, -9, 0, t0 + 50);
      repo.buyPlot(profile.id, -6, 0, t0 + 60);

      // Plant wheat (dry) on plot_1 (-12,0), plot_2 (-9,0), and plot_3 (-6,0)
      repo.plantCrop(profile.id, 'plot_1', 'wheat', t0 + 100);
      repo.plantCrop(profile.id, 'plot_2', 'wheat', t0 + 100);
      repo.plantCrop(profile.id, 'plot_3', 'wheat', t0 + 100);

      // Place sprinkler at (-10, 0) between plot_1 and plot_2, pre-filled with 2.5 W
      const bought = repo.buySprinkler(profile.id, -10, 0, 2.5, t0 + 200);
      expect(bought.newSprinklerId).toBe('sprinkler_1');
      expect(bought.costBucks).toBe(40);
      expect(bought.snapshot.farmBucks).toBe(160);
      // 10 - 2.5 = 7.5 W remaining in player tank
      expect(bought.snapshot.water).toBeCloseTo(7.5, 4);

      // plot_1 and plot_2 touch (-10, 0) -> both auto-watered (2.5 - 1 - 1 = 0.5 W left)
      const p1 = bought.snapshot.plots.find((p) => p.plotId === 'plot_1');
      const p2 = bought.snapshot.plots.find((p) => p.plotId === 'plot_2');
      const p3 = bought.snapshot.plots.find((p) => p.plotId === 'plot_3');
      expect(p1?.stage).toBe('planted_wet');
      expect(p2?.stage).toBe('planted_wet');
      expect(p3?.stage).toBe('planted_dry');

      const sp = bought.snapshot.sprinklers.find((s) => s.sprinklerId === 'sprinkler_1');
      expect(sp?.waterStored).toBeCloseTo(0.5, 4);
      expect(sp?.insufficientWater).toBe(false);

      // Harvest plot_1 when mature, replant wheat -> not enough water (0.5 < 1.0) so stays dry
      const matureTime = t0 + 200 + 300_000;
      repo.harvestPlot(profile.id, 'plot_1', matureTime);
      const replanted = repo.plantCrop(profile.id, 'plot_1', 'wheat', matureTime + 100);
      expect(replanted.plots.find((p) => p.plotId === 'plot_1')?.stage).toBe('planted_dry');
      expect(replanted.sprinklers.find((s) => s.sprinklerId === 'sprinkler_1')?.insufficientWater).toBe(true);

      // Fill sprinkler with +1.5 W -> total 2.0 W -> immediately waters plot_1 (-1.0 W -> 1.0 W left)
      const filled = repo.fillSprinkler(profile.id, 'sprinkler_1', 1.5, matureTime + 200);
      expect(filled.water).toBeCloseTo(6.0, 4);
      expect(filled.plots.find((p) => p.plotId === 'plot_1')?.stage).toBe('planted_wet');
      const filledSp = filled.sprinklers.find((s) => s.sprinklerId === 'sprinkler_1');
      expect(filledSp?.waterStored).toBeCloseTo(1.0, 4);
      expect(filledSp?.insufficientWater).toBe(false);
    } finally {
      db.close();
    }
  });

  it('supports Order Board partial loading, truck departure only on completion, rerolls, and Boat Dock contracts', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const repo = new FarmRepository(db);
      const t0 = 1_700_000_000_000;
      const profile = repo.createProfile('DeliveryTester', t0);

      // Lv 1 starts with 6 rotating orders (2 premium) and a docked weekly boat contract
      expect(profile.truckOrders).toHaveLength(6);
      expect(profile.truckOrders.filter((o) => o.isPremium)).toHaveLength(2);
      expect(profile.boatContract.status).toBe('docked');
      expect(profile.boatContract.crates).toHaveLength(3);

      // Pick a multi-item order (or force a deterministic 2-item premium order in slot 0 for testing)
      const firstOrder = profile.truckOrders.find((o) => o.isPremium) ?? profile.truckOrders[0];
      const otherOrder = profile.truckOrders.find((o) => o.id !== firstOrder.id)!;

      const testItems = [
        {
          itemKey: 'crop:wheat',
          cropId: 'wheat',
          label: 'Wheat',
          requiredQty: 3,
          deliveredQty: 0,
          embeddedWaterPerUnit: 0.25,
        },
        {
          itemKey: 'crop:potato',
          cropId: 'potato',
          label: 'Potato',
          requiredQty: 2,
          deliveredQty: 0,
          embeddedWaterPerUnit: 0.5,
        },
      ];
      db.prepare(
        `UPDATE truck_orders
         SET items_json = ?, embedded_water = 1.75, reward_bucks = 25, reward_gold = 1.8, reward_xp = 40, is_premium = 1
         WHERE id = ?`,
      ).run(JSON.stringify(testItems), firstOrder.id);

      // Grant only Wheat -> partial delivery keeps truck parked (truckDeparted: false)
      repo.devPatchProfile(profile.id, { crops: { wheat: 5, potato: 0 } }, t0 + 100);
      const partial = repo.deliverTruckOrder(profile.id, firstOrder.id, 'crop:wheat', t0 + 200);
      expect(partial.completed).toBe(false);
      expect(partial.truckDeparted).toBe(false);
      expect(partial.deliveredUnits).toBe(3);
      expect(partial.profile.inventory['crop:wheat']).toBe(2);

      const loadingOrder = partial.profile.truckOrders.find((o) => o.id === firstOrder.id)!;
      expect(loadingOrder.status).toBe('loading');
      expect(loadingOrder.items[0].deliveredQty).toBe(3);

      // Cannot start another order or reroll an active loading order
      expect(() =>
        repo.deliverTruckOrder(profile.id, otherOrder.id, undefined, t0 + 300),
      ).toThrowError(/Finish loading the active truck order/);
      expect(() => repo.rerollTruckOrder(profile.id, firstOrder.id, t0 + 300)).toThrowError(
        /already loaded/,
      );

      // Unloaded order can be rerolled cleanly
      const afterReroll = repo.rerollTruckOrder(profile.id, otherOrder.id, t0 + 350);
      expect(afterReroll.truckOrders.some((o) => o.id === otherOrder.id)).toBe(false);

      // Grant Potatoes and finish loading -> truck departs, pays Bucks + Gold + XP, rotates slot
      repo.devPatchProfile(profile.id, { crops: { potato: 4 } }, t0 + 400);
      const completed = repo.deliverTruckOrder(profile.id, firstOrder.id, undefined, t0 + 500);
      expect(completed.completed).toBe(true);
      expect(completed.truckDeparted).toBe(true);
      expect(completed.rewardBucks).toBe(25);
      expect(completed.rewardGold).toBeCloseTo(1.8, 4);
      expect(completed.rewardXp).toBe(40);
      expect(completed.profile.harvestGold).toBeCloseTo(1.8, 4);
      expect(completed.profile.level).toBe(2); // 40 XP -> Level 2
      expect(completed.profile.truckOrders.some((o) => o.id === firstOrder.id)).toBe(false);

      // Boat Contract: fill crates 0..N-1; boat stays docked until the final crate is filled
      const boatSnap = completed.profile.boatContract;
      const grantCrops: Partial<Record<'wheat' | 'potato' | 'tomato', number>> = {
        wheat: 40,
        potato: 40,
        tomato: 40,
      };
      repo.devPatchProfile(profile.id, { crops: grantCrops, wood: 50 }, t0 + 600);

      for (let i = 0; i < boatSnap.crates.length - 1; i++) {
        const res = repo.loadBoatCrate(profile.id, i, t0 + 700 + i);
        expect(res.crateFilled).toBe(true);
        expect(res.boatDeparted).toBe(false);
        expect(res.profile.boatContract.status).toBe('docked');
      }

      const lastIdx = boatSnap.crates.length - 1;
      const finalLoad = repo.loadBoatCrate(profile.id, lastIdx, t0 + 800);
      expect(finalLoad.crateFilled).toBe(true);
      expect(finalLoad.boatDeparted).toBe(true);
      expect(finalLoad.goldGained).toBeCloseTo(boatSnap.completionBonusGold, 4);
      expect(finalLoad.profile.boatContract.status).toBe('away');
      expect(finalLoad.profile.boatContract.nextArrivalAtMs).not.toBeNull();

      // Loading while away fails
      expect(() => repo.loadBoatCrate(profile.id, 0, t0 + 900)).toThrowError(/away/);

      // Fast-forward past 4h cooldown -> fresh Week 2 boat docks automatically
      const returned = repo.devPatchProfile(
        profile.id,
        { fastForwardSeconds: 5 * 3600 },
        t0 + 1000,
      );
      expect(returned.boatContract.status).toBe('docked');
      expect(returned.boatContract.weekNumber).toBe(2);
    } finally {
      db.close();
    }
  });
});
