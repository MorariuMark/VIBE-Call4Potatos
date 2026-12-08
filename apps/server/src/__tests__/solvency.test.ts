import { MAX_GOLD_PER_WATER } from '@valleyyield/shared';
import { describe, expect, it } from 'vitest';
import { openSqliteDatabase } from '../db/sqlite.js';
import { FarmRepository } from '../repositories/FarmRepository.js';
import { creditFreeWaterInTx } from '../repositories/solvency.js';
import { createSeededRuntime } from '../runtime.js';

describe('Backed-water solvency ledger (S2.1 / D1)', () => {
  it('maintains goldMintedTotal <= 2.18 * backedWaterSpent and Zero Free Fiat across 500 free-water cycles', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      let nowMs = 1_700_000_000_000;
      const runtime = createSeededRuntime(17, nowMs);
      const repo = new FarmRepository(db, {
        now: () => nowMs,
        randomUUID: () => runtime.randomUUID(),
        randomInt: (min, max) => runtime.randomInt(min, max),
      });
      const starter = repo.createProfile('SolvencySim', nowMs);
      expect(starter.backedWaterBalance).toBeCloseTo(6.0, 4);
      expect(starter.backedWaterSpent).toBe(0);
      expect(starter.goldMintedTotal).toBe(0);

      // Simulate 500 crop cycles fueled by free non-backed water (e.g. Rain Barrel / Rain Clouds).
      // Starter 6.0 backed water caps cumulative Harvest Gold <= 13.08 HG (~$0.013, well under $1 cashout).
      for (let cycle = 0; cycle < 500; cycle++) {
        // Grant free non-backed water + wheat seed via Bucks earned cleanly
        creditFreeWaterInTx(db, starter.id, 2.0, nowMs);
        const snapBefore = repo.getProfileSnapshot(starter.id, nowMs);
        if ((snapBefore.inventory['seed:wheat'] ?? 0) < 1) {
          repo.buySeeds(starter.id, 'wheat', 5, nowMs);
        }

        repo.plantCrop(starter.id, 'plot_1', 'wheat', nowMs);
        repo.waterPlot(starter.id, 'plot_1', nowMs + 1000);
        nowMs += 65_000;
        const harvested = repo.harvestPlot(starter.id, 'plot_1', nowMs);

        // Keep 1 crop to convert/sell for Bucks to buy more seeds when needed, sell rest for Gold
        const ownedWheat = harvested.snapshot.inventory['crop:wheat'] ?? 0;
        if (ownedWheat >= 2) {
          repo.sellCrop(starter.id, 'wheat', 1, 'bucks', nowMs + 100);
          repo.sellCrop(starter.id, 'wheat', ownedWheat - 1, 'gold', nowMs + 200);
        } else if (ownedWheat === 1) {
          repo.sellCrop(starter.id, 'wheat', 1, 'gold', nowMs + 200);
        }
        nowMs += 1000;
      }

      const finalSnap = repo.getProfileSnapshot(starter.id, nowMs);
      expect(finalSnap.backedWaterSpent).toBeCloseTo(6.0, 4);
      expect(finalSnap.backedWaterBalance).toBeCloseTo(0, 4);
      expect(finalSnap.goldMintedTotal).toBeLessThanOrEqual(
        MAX_GOLD_PER_WATER * finalSnap.backedWaterSpent + 1e-4,
      );
      expect(finalSnap.harvestGold).toBeLessThanOrEqual(13.08 + 1e-4);
      expect(finalSnap.harvestGold).toBeGreaterThan(12.5); // starter 6W reached cap cleanly
      expect(finalSnap.farmBucks).toBeGreaterThan(100); // excess converted to fallback Farm Bucks
    } finally {
      db.close();
    }
  });

  it('tracks backed water through sprinklers without double counting', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const t0 = 1_700_000_000_000;
      const runtime = createSeededRuntime(3, t0);
      const repo = new FarmRepository(db, runtime);
      const profile = repo.createProfile('SprinklerSolvency', t0);
      repo.devPatchProfile(profile.id, { farmBucks: 200 }, t0);

      // Move 2.0 backed water into sprinkler (-2 from backedWaterBalance, still 0 spent)
      const bought = repo.buySprinkler(profile.id, -13, 0, 2.0, t0);
      expect(bought.snapshot.water).toBeCloseTo(4.0, 4);
      expect(bought.snapshot.backedWaterBalance).toBeCloseTo(4.0, 4);
      expect(bought.snapshot.backedWaterSpent).toBe(0);

      // Plant wheat beside sprinkler -> sprinkler waters automatically (+1.0 backedWaterSpent)
      const planted = repo.plantCrop(profile.id, 'plot_1', 'wheat', t0 + 100);
      expect(planted.plots[0].stage).toBe('planted_wet');
      expect(planted.backedWaterSpent).toBeCloseTo(1.0, 4);
    } finally {
      db.close();
    }
  });
});
