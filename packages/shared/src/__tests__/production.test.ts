import { describe, expect, it } from 'vitest';
import {
  ANIMAL_PEN_DEFS,
  BUILDING_DEFS,
  ITEM_DEFS,
  MAX_GOLD_PER_WATER,
  RECIPE_DEFS,
  calculateShedUsed,
  getRecursiveEmbeddedWater,
} from '../index.js';

describe('Generalized Item Registry & Recursive Embedded Water Solvency (S3.1-S3.2)', () => {
  it('enforces sellGoldPerUnit <= MAX_GOLD_PER_WATER * recursiveEmbeddedWater for all items', () => {
    for (const def of Object.values(ITEM_DEFS)) {
      const ew = getRecursiveEmbeddedWater(def.key);
      expect(ew).toBeGreaterThanOrEqual(0);
      expect(def.sellGoldPerUnit).toBeLessThanOrEqual(MAX_GOLD_PER_WATER * ew + 1e-6);
      if (def.category === 'material' || def.category === 'seed') {
        expect(ew).toBe(0);
        expect(def.sellGoldPerUnit).toBe(0);
      }
    }
  });

  it('keeps recipe unlock levels >= every input item unlock level and output item unlock level consistent', () => {
    expect(RECIPE_DEFS.length).toBe(22); // 1 Sawmill + 5 Feed Mill + 16 Crafting
    for (const recipe of RECIPE_DEFS) {
      const outItem = ITEM_DEFS[recipe.outputItemKey];
      expect(outItem).toBeDefined();
      expect(recipe.unlockLevel).toBeGreaterThanOrEqual(BUILDING_DEFS[recipe.buildingKind].unlockLevel);
      for (const inp of recipe.inputs) {
        if (inp.itemKey === 'wood') continue;
        const inpDef = ITEM_DEFS[inp.itemKey];
        expect(inpDef).toBeDefined();
        expect(recipe.unlockLevel).toBeGreaterThanOrEqual(inpDef.unlockLevel);
      }
    }

    for (const pen of Object.values(ANIMAL_PEN_DEFS)) {
      const feedDef = ITEM_DEFS[pen.feedItemKey];
      const prodDef = ITEM_DEFS[pen.productItemKey];
      expect(feedDef).toBeDefined();
      expect(prodDef).toBeDefined();
      expect(pen.unlockLevel).toBeGreaterThanOrEqual(feedDef.unlockLevel);
    }
  });

  it('calculates Shed storage across crops, feeds, animal products, crafted goods, and materials', () => {
    const used = calculateShedUsed(30, {
      'seed:wheat': 50,
      'crop:wheat': 3,
      'feed:chicken_feed': 2,
      'animal:egg': 4,
      'crafted:bread': 1,
      'mat:plank': 5,
    });
    expect(used).toBe(15);
  });
});
