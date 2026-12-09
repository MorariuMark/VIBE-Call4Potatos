import {
  ANIMAL_PEN_DEFS,
  BUILDING_DEFS,
  CROP_CONFIGS,
  ITEM_DEFS,
  ORCHARD_TREE_DEFS,
  PREMIUM_ORDER_MAX_GOLD_PER_WATER,
  RECIPE_DEFS,
  type AnimalPenKind,
  type BuildingKind,
  type CropId,
  type OrchardTreeKind,
} from '@valleyyield/shared';
import { describe, expect, it } from 'vitest';
import { openSqliteDatabase } from '../db/sqlite.js';
import { FarmRepository } from '../repositories/FarmRepository.js';
import { createSeededRuntime } from '../runtime.js';

const ALL_PEN_KINDS = Object.keys(ANIMAL_PEN_DEFS) as AnimalPenKind[];
const ALL_BUILDING_KINDS = Object.keys(BUILDING_DEFS) as BuildingKind[];

describe('Order & Boat full-graph fuzz invariants and Hot Streak (S3.8)', () => {
  it('generates 0 impossible orders across 1,000 seeds and preserves gold/water solvency bounds', () => {
    const t0 = 1_700_000_000_000;
    const productToPen = new Map<string, AnimalPenKind>();
    for (const def of Object.values(ANIMAL_PEN_DEFS)) {
      productToPen.set(def.productItemKey, def.kind);
    }

    for (let seed = 1; seed <= 1000; seed++) {
      const db = openSqliteDatabase(':memory:');
      try {
        const runtime = createSeededRuntime(seed, t0);
        const repo = new FarmRepository(db, runtime);
        const profile = repo.createProfile(`Fuzz_${seed}`, t0);

        const level = ((seed - 1) % 30) + 1;
        repo.devPatchProfile(profile.id, { level, barnRepaired: level >= 3 }, t0);

        const builtPens = new Set<AnimalPenKind>();
        const builtBuildings = new Set<BuildingKind>();
        const plantedOrchards = new Set<OrchardTreeKind>();

        // Pick a pseudo-random subset of unlocked pens & buildings per seed
        for (const penKind of ALL_PEN_KINDS) {
          const def = ANIMAL_PEN_DEFS[penKind];
          if (level >= def.unlockLevel && runtime.randomInt(0, 2) === 1) {
            builtPens.add(penKind);
            db.prepare(
              `INSERT INTO animal_pens (profile_id, pen_kind, animal_count, status)
               VALUES (?, ?, ?, 'idle')
               ON CONFLICT(profile_id, pen_kind) DO UPDATE SET animal_count = excluded.animal_count`,
            ).run(profile.id, penKind, def.initialAnimals);
          }
        }
        for (const bKind of ALL_BUILDING_KINDS) {
          const def = BUILDING_DEFS[bKind];
          if (level >= def.unlockLevel && runtime.randomInt(0, 2) === 1) {
            builtBuildings.add(bKind);
            db.prepare(
              `INSERT INTO production_buildings (profile_id, building_kind, queue_slots, built_at_ms)
               VALUES (?, ?, ?, ?)
               ON CONFLICT(profile_id, building_kind) DO NOTHING`,
            ).run(profile.id, bKind, def.baseQueueSlots, t0);
          }
        }

        for (const oKind of ['apple', 'cherry'] as OrchardTreeKind[]) {
          const def = ORCHARD_TREE_DEFS[oKind];
          if (level >= def.unlockLevel && runtime.randomInt(0, 2) === 1) {
            plantedOrchards.add(oKind);
            db.prepare(
              `INSERT INTO orchard_trees (id, profile_id, slot_index, tree_kind, status, planted_at_ms)
               VALUES (?, ?, ?, ?, 'dry', ?)`,
            ).run(`t_${seed}_${oKind}`, profile.id, oKind === 'apple' ? 0 : 1, oKind, t0);
          }
        }

        // Force fresh order & boat generation with the built subset active
        db.prepare('DELETE FROM truck_orders WHERE profile_id = ?').run(profile.id);
        db.prepare('DELETE FROM boat_contracts WHERE profile_id = ?').run(profile.id);

        const snap = repo.getProfileSnapshot(profile.id, t0);

        const verifyItemKey = (itemKey: string) => {
          if (itemKey === 'wood') return;
          if (itemKey.startsWith('crop:')) {
            const cropId = itemKey.slice(5) as CropId;
            expect(CROP_CONFIGS[cropId].unlockLevel).toBeLessThanOrEqual(level);
            return;
          }
          if (itemKey.startsWith('animal:')) {
            const penKind = productToPen.get(itemKey);
            expect(penKind).toBeDefined();
            expect(builtPens.has(penKind!)).toBe(true);
            expect(ANIMAL_PEN_DEFS[penKind!].unlockLevel).toBeLessThanOrEqual(level);
            return;
          }
          if (itemKey.startsWith('fruit:')) {
            const oKind = itemKey === 'fruit:apple' ? 'apple' : 'cherry';
            expect(plantedOrchards.has(oKind)).toBe(true);
            expect(ORCHARD_TREE_DEFS[oKind].unlockLevel).toBeLessThanOrEqual(level);
            return;
          }
          if (itemKey.startsWith('crafted:')) {
            const recipe = RECIPE_DEFS.find((r) => r.outputItemKey === itemKey);
            expect(recipe).toBeDefined();
            expect(builtBuildings.has(recipe!.buildingKind)).toBe(true);
            expect(recipe!.unlockLevel).toBeLessThanOrEqual(level);
            return;
          }
          throw new Error(`Unexpected order item key: ${itemKey}`);
        };

        for (const order of snap.truckOrders) {
          expect(order.rewardGold).toBeLessThanOrEqual(
            order.embeddedWater * PREMIUM_ORDER_MAX_GOLD_PER_WATER + 0.01,
          );
          for (const item of order.items) {
            expect(ITEM_DEFS[item.itemKey]).toBeDefined();
            verifyItemKey(item.itemKey);
          }
        }

        expect(snap.boatContract.completionBonusGold).toBeLessThanOrEqual(
          snap.boatContract.embeddedWater * 2.05 + 0.01,
        );
        for (const crate of snap.boatContract.crates) {
          if (crate.itemKey !== 'wood') {
            expect(ITEM_DEFS[crate.itemKey]).toBeDefined();
          }
          verifyItemKey(crate.itemKey);
        }
      } finally {
        db.close();
      }
    }
  });

  it('awards +30% Bucks and +25% XP (0 extra HG) on every 3rd order and resets streak on reroll', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      const t0 = 1_700_000_000_000;
      const runtime = createSeededRuntime(77, t0);
      const repo = new FarmRepository(db, runtime);
      const profile = repo.createProfile('StreakFarmer', t0);
      repo.devPatchProfile(
        profile.id,
        { level: 4, water: 100, crops: { wheat: 50, potato: 50, tomato: 50, carrot: 50 } },
        t0,
      );
      // Add plenty of backed_water_spent so gold caps don't skew rewards
      db.prepare('UPDATE profiles SET backed_water_balance = 100, backed_water_spent = 500 WHERE id = ?').run(profile.id);

      let snap = repo.getProfileSnapshot(profile.id, t0);
      expect(snap.orderStreak).toBe(0);

      for (let i = 1; i <= 3; i++) {
        // Use a non-premium or first order with all crop items fulfilled by seeding exact requirements
        const targetOrder = snap.truckOrders[0];
        for (const it of targetOrder.items) {
          if (it.itemKey !== 'wood') {
            db.prepare(
              `INSERT INTO inventory_items (profile_id, item_key, quantity) VALUES (?, ?, 20)
               ON CONFLICT(profile_id, item_key) DO UPDATE SET quantity = 20`,
            ).run(profile.id, it.itemKey);
          }
        }

        const expectedBonusBucks = i === 3 ? Math.round(targetOrder.rewardBucks * 0.3) : 0;
        const expectedBonusXp = i === 3 ? Math.round(targetOrder.rewardXp * 0.25) : 0;
        const res = repo.deliverTruckOrder(profile.id, targetOrder.id, undefined, t0 + i * 1000);
        expect(res.completed).toBe(true);
        expect(Boolean(res.hotStreakBonus)).toBe(i === 3);
        expect(res.rewardBucks).toBe(targetOrder.rewardBucks + expectedBonusBucks);
        expect(res.rewardXp).toBe(targetOrder.rewardXp + expectedBonusXp);
        // Never mints extra Harvest Gold on hot streak
        expect(res.rewardGold).toBeCloseTo(targetOrder.rewardGold, 4);
        snap = res.profile;
        expect(snap.orderStreak).toBe(i);
      }

      // Reroll resets orderStreak back to 0
      const openOrder = snap.truckOrders.find((o) => o.status === 'open')!;
      const afterReroll = repo.rerollTruckOrder(profile.id, openOrder.id, t0 + 10_000);
      expect(afterReroll.orderStreak).toBe(0);
    } finally {
      db.close();
    }
  });
});
