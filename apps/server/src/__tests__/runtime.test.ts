import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openSqliteDatabase } from '../db/sqlite.js';
import { FarmRepository } from '../repositories/FarmRepository.js';
import { createSeededRuntime } from '../runtime.js';

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results;
}

describe('ServerRuntime deterministic RNG & clock injection (P0.4)', () => {
  it('produces identical harvest yields, wood drops, and truck orders for the same seed', () => {
    const runSequence = (seed: number) => {
      const db = openSqliteDatabase(':memory:');
      try {
        const runtime = createSeededRuntime(seed, 1_700_000_000_000);
        const repo = new FarmRepository(db, runtime);
        const profile = repo.createProfile('SeededFarm');

        repo.plantCrop(profile.id, 'plot_1', 'wheat');
        repo.waterPlot(profile.id, 'plot_1');
        runtime.advanceMs(310_000);
        const harvest = repo.harvestPlot(profile.id, 'plot_1');
        const firstTreeId = profile.forestTrees[0].treeId;
        const chop = repo.chopTree(profile.id, firstTreeId);
        return {
          profileId: profile.id,
          yieldQty: harvest.quantity,
          woodGained: chop.woodGained,
          orderBuyers: harvest.snapshot.truckOrders.map((o) => o.buyerName),
          orderItems: harvest.snapshot.truckOrders.map((o) => o.items.map((i) => `${i.itemKey}:${i.requiredQty}`)),
        };
      } finally {
        db.close();
      }
    };

    const a = runSequence(42);
    const b = runSequence(42);
    expect(a).toEqual(b);

    const c = runSequence(999);
    expect(c.orderBuyers).not.toEqual(a.orderBuyers);
  });

  it('bans Math.random anywhere inside apps/server/src', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const serverSrc = path.resolve(here, '..');
    const files = collectTsFiles(serverSrc).filter((f) => !f.endsWith('runtime.test.ts'));
    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (content.includes('Math.random')) {
        offenders.push(path.relative(serverSrc, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
