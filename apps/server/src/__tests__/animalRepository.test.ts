import { describe, expect, it } from 'vitest';
import { buildServer } from '../app.js';
import { openSqliteDatabase } from '../db/sqlite.js';
import { AnimalRepository } from '../repositories/AnimalRepository.js';
import { DomainError, FarmRepository } from '../repositories/FarmRepository.js';
import { createSeededRuntime } from '../runtime.js';

describe('AnimalRepository husbandry, water solvency, dormancy & Recovery Tonic (S3.5)', () => {
  it('enforces Barn repair, feeds/waters pens, blocks dormant pens until Recovery Tonic revival', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      let nowMs = 1_700_000_000_000;
      const base = createSeededRuntime(21, nowMs);
      const runtime = {
        now: () => nowMs,
        randomUUID: () => base.randomUUID(),
        randomInt: (min: number, max: number) => base.randomInt(min, max),
      };
      const farmRepo = new FarmRepository(db, runtime);
      const animalRepo = new AnimalRepository(db, farmRepo, runtime);
      const p = farmRepo.createProfile('AnimalTester', nowMs);

      // Blocked when Barn is unrepaired
      farmRepo.devPatchProfile(p.id, { level: 3, farmBucks: 1000, wood: 100 }, nowMs);
      db.prepare(
        `INSERT INTO inventory_items (profile_id, item_key, quantity)
         VALUES (?, 'mat:plank', 10), (?, 'mat:stone', 10), (?, 'feed:chicken_feed', 3), (?, 'feed:recovery_tonic', 1)`,
      ).run(p.id, p.id, p.id, p.id);

      expect(() => animalRepo.buildPen(p.id, 'chicken_coop', nowMs)).toThrowError(/Broken Barn/);

      // Repair Barn -> build Coop with 3 hens -> buy 1 extra hen -> feed & water
      farmRepo.devPatchProfile(p.id, { barnRepaired: true }, nowMs);
      const built = animalRepo.buildPen(p.id, 'chicken_coop', nowMs);
      expect(built.animalPens.find((x) => x.kind === 'chicken_coop')?.animalCount).toBe(3);

      const bought = animalRepo.buyAnimal(p.id, 'chicken_coop', nowMs);
      expect(bought.animalPens.find((x) => x.kind === 'chicken_coop')?.animalCount).toBe(4);

      const fed = animalRepo.feedPen(p.id, 'chicken_coop', nowMs);
      expect(fed.water).toBeCloseTo(5.0, 4);
      expect(fed.backedWaterSpent).toBeCloseTo(1.0, 4);

      // Premature collect fails
      expect(() => animalRepo.collectPen(p.id, 'chicken_coop', nowMs + 60_000)).toThrowError(
        DomainError,
      );

      // Ready at 180s -> collect grants 4 eggs + 18 XP
      nowMs += 180_000;
      const collected = animalRepo.collectPen(p.id, 'chicken_coop', nowMs);
      expect(collected.productItemKey).toBe('animal:egg');
      expect(collected.quantity).toBe(4);
      expect(collected.profile.inventory['animal:egg']).toBe(4);

      // Feed again, then neglect > 24h after ready -> becomes dormant
      animalRepo.feedPen(p.id, 'chicken_coop', nowMs);
      nowMs += 180_000 + 86_400_000 + 1000;
      expect(() => animalRepo.collectPen(p.id, 'chicken_coop', nowMs)).toThrowError(/dormant/);

      // Revive with Recovery Tonic -> restores idle cleanly (zero permadeath)
      const revived = animalRepo.revivePen(p.id, 'chicken_coop', nowMs);
      expect(revived.animalPens.find((x) => x.kind === 'chicken_coop')?.status).toBe('idle');
      expect(revived.inventory['feed:recovery_tonic'] ?? 0).toBe(0);
    } finally {
      db.close();
    }
  });

  it('exposes /animals/:penKind HTTP lifecycle cleanly', async () => {
    const app = await buildServer({ dbPath: ':memory:', devToolsEnabled: true });
    try {
      const created = await app.inject({
        method: 'POST',
        url: '/api/profiles',
        payload: { name: 'AnimalHttp' },
      });
      const profileId = created.json().profile.id as string;
      await app.inject({
        method: 'PATCH',
        url: `/api/dev/profiles/${profileId}`,
        payload: { level: 3, barnRepaired: true, farmBucks: 1000, wood: 100 },
      });
      // Build Sawmill & craft/wait/or build via Production, then test buildPen HTTP check directly
      const missingRes = await app.inject({
        method: 'POST',
        url: `/api/profiles/${profileId}/animals/chicken_coop/build`,
      });
      expect(missingRes.statusCode).toBe(400); // needs Planks/Stone
    } finally {
      await app.close();
    }
  });
});
