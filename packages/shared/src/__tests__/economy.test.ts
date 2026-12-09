import { describe, expect, it } from 'vitest';
import {
  BARN_REPAIR_CONFIG,
  CROP_CONFIGS,
  CROP_TO_SEED_RATIOS,
  LEVEL_UNLOCKS,
  LEVEL_XP_THRESHOLDS,
  MAX_GOLD_PER_WATER,
  MAX_SEED_STACK_SIZE,
  RAIN_BARREL_TIERS,
  SHED_UPGRADE_TIERS,
  WOODPILE_CAPACITY,
  applyGoldMintCap,
  buildSeedStacks,
  calculateCropToSeedConversion,
  calculateGoldenHarvestBonus,
  calculateShedCapacity,
  calculateShedUsed,
  evaluatePlotState,
  evaluateRainBarrel,
  getCropAverageMetrics,
  getDirtPlotCostBucks,
  getMaxSeedConversionBatches,
  levelForXp,
  nextLevelXpForLevel,
  type CropId,
} from '../index.js';

describe('Economy solvency, crop lifecycle, shed capacity, and levels', () => {
  it('enforces <= MAX_GOLD_PER_WATER across all 7 crop tiers even at max yield', () => {
    for (const crop of Object.values(CROP_CONFIGS)) {
      const maxGold = crop.maxYield * crop.sellGoldPerUnit;
      const goldPerWater = maxGold / crop.waterCost;
      expect(goldPerWater).toBeLessThanOrEqual(MAX_GOLD_PER_WATER);
      expect(goldPerWater).toBeGreaterThanOrEqual(1.19);
    }
  });

  it('evaluates plot lifecycle transitions: empty -> planted_dry -> withered (2h)', () => {
    const t0 = 1_700_000_000_000;
    expect(evaluatePlotState({ cropId: null, plantedAtMs: null, wateredAtMs: null }, t0).stage).toBe('empty');

    const dry = evaluatePlotState({ cropId: 'wheat', plantedAtMs: t0, wateredAtMs: null }, t0 + 60_000);
    expect(dry.stage).toBe('planted_dry');

    const withered = evaluatePlotState(
      { cropId: 'wheat', plantedAtMs: t0, wateredAtMs: null },
      t0 + 7200 * 1000,
    );
    expect(withered.stage).toBe('withered');
  });

  it('evaluates watered growth, maturity, and post-maturity decay', () => {
    const t0 = 1_700_000_000_000;
    const wet = evaluatePlotState(
      { cropId: 'wheat', plantedAtMs: t0, wateredAtMs: t0 + 10_000 },
      t0 + 40_000,
    );
    expect(wet.stage).toBe('planted_wet');
    expect(wet.progress).toBeCloseTo(0.5, 4);

    const mature = evaluatePlotState(
      { cropId: 'wheat', plantedAtMs: t0, wateredAtMs: t0 + 10_000 },
      t0 + 10_000 + 60_000,
    );
    expect(mature.stage).toBe('mature');
    expect(mature.progress).toBe(1);

    const postMatureWither = evaluatePlotState(
      { cropId: 'wheat', plantedAtMs: t0, wateredAtMs: t0 + 10_000 },
      t0 + 10_000 + 60_000 + 43200 * 1000,
    );
    expect(postMatureWither.stage).toBe('withered');
  });

  it('calculates Shed storage usage separately from Woodpile/seeds and adds +15 Barn bonus', () => {
    const used = calculateShedUsed(25, {
      'seed:wheat': 99, // seeds do not consume Shed crop storage
      'crop:wheat': 3,
      'crop:pumpkin': 2, // 2 * 2 = 4 slots
    });
    expect(used).toBe(7); // 25 wood stored separately in Woodpile
    expect(WOODPILE_CAPACITY).toBe(200);

    expect(calculateShedCapacity(1, false)).toBe(SHED_UPGRADE_TIERS[0].capacity);
    expect(calculateShedCapacity(1, true)).toBe(
      SHED_UPGRADE_TIERS[0].capacity + BARN_REPAIR_CONFIG.shedBonusCapacity,
    );
  });

  it('computes levels and next XP thresholds accurately', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(39)).toBe(1);
    expect(levelForXp(40)).toBe(2);
    expect(levelForXp(100)).toBe(3);
    expect(nextLevelXpForLevel(1)).toBe(40);
    expect(nextLevelXpForLevel(30)).toBeNull();
    expect(LEVEL_XP_THRESHOLDS).toHaveLength(30);
    for (let i = 1; i < LEVEL_XP_THRESHOLDS.length; i++) {
      expect(LEVEL_XP_THRESHOLDS[i]).toBeGreaterThan(LEVEL_XP_THRESHOLDS[i - 1]);
    }
    expect(Object.keys(CROP_CONFIGS) as CropId[]).toHaveLength(11);
  });

  it('splits seed inventory into stacks capped at 64 and computes average crop value', () => {
    expect(MAX_SEED_STACK_SIZE).toBe(64);
    const stacks = buildSeedStacks({
      'seed:wheat': 70,
      'seed:tomato': 64,
      'seed:potato': 0,
      'crop:wheat': 99,
    });
    expect(stacks).toEqual([
      { cropId: 'wheat', quantity: 64, stackIndex: 0 },
      { cropId: 'wheat', quantity: 6, stackIndex: 1 },
      { cropId: 'tomato', quantity: 64, stackIndex: 0 },
    ]);

    const wheatAvg = getCropAverageMetrics('wheat');
    expect(wheatAvg.avgYield).toBe(3);
    expect(wheatAvg.avgBucks).toBe(12);
    expect(wheatAvg.avgGold).toBeCloseTo(0.9, 4);
  });

  it('defines balanced crop-to-seed ratios within [1.0x, 1.35x] of Farm Bucks sell value', () => {
    for (const crop of Object.values(CROP_CONFIGS)) {
      const ratio = CROP_TO_SEED_RATIOS[crop.id];
      expect(ratio).toBeDefined();
      expect(ratio.cropsRequired).toBeGreaterThanOrEqual(1);
      expect(ratio.seedsProduced).toBeGreaterThanOrEqual(1);

      const seedValue = ratio.seedsProduced * crop.seedCostBucks;
      const bucksValue = ratio.cropsRequired * crop.sellBucksPerUnit;
      const multiplier = seedValue / bucksValue;
      expect(multiplier).toBeGreaterThanOrEqual(1.0);
      expect(multiplier).toBeLessThanOrEqual(1.35);
    }

    // 3 -> 2 batch math for carrot and corn
    expect(getMaxSeedConversionBatches('carrot', 7)).toBe(2);
    expect(calculateCropToSeedConversion('carrot', 2)).toEqual({
      cropsConsumed: 6,
      seedsProduced: 4,
    });
    expect(calculateCropToSeedConversion('wheat', 3)).toEqual({
      cropsConsumed: 3,
      seedsProduced: 3,
    });
  });

  it('scales new dirt plot cost by existing plot count', () => {
    expect(getDirtPlotCostBucks(3)).toBe(50);
    expect(getDirtPlotCostBucks(4)).toBe(100);
    expect(getDirtPlotCostBucks(5)).toBe(150);
  });

  it('computes Golden Harvest bonus Bucks and XP across all crops without minting HG', () => {
    for (const crop of Object.values(CROP_CONFIGS)) {
      const bonus = calculateGoldenHarvestBonus(crop.id);
      expect(bonus.bonusBucks).toBeGreaterThanOrEqual(4);
      expect(bonus.bonusXp).toBeGreaterThanOrEqual(5);
    }
  });

  it('lists every crop unlock level and non-starter zone in LEVEL_UNLOCKS', () => {
    for (let lvl = 1; lvl <= 30; lvl++) {
      expect(LEVEL_UNLOCKS[lvl]?.length).toBeGreaterThan(0);
    }
    for (const crop of Object.values(CROP_CONFIGS)) {
      const items = LEVEL_UNLOCKS[crop.unlockLevel] ?? [];
      expect(
        items.some((item) => item.category === 'crop' && item.label.toLowerCase().includes(crop.name.toLowerCase())),
      ).toBe(true);
    }
    const zoneChecks: Array<{ level: number; label: string }> = [
      { level: 4, label: 'South Meadow' },
      { level: 6, label: 'Pasture Clearing' },
      { level: 8, label: 'West Orchard' },
    ];
    for (const zone of zoneChecks) {
      const items = LEVEL_UNLOCKS[zone.level] ?? [];
      expect(
        items.some((item) => item.category === 'zone' && item.label.includes(zone.label)),
      ).toBe(true);
    }
    expect(
      LEVEL_UNLOCKS[BARN_REPAIR_CONFIG.unlockLevel].some(
        (item) => item.category === 'building' && item.label.toLowerCase().includes('barn'),
      ),
    ).toBe(true);
  });

  it('caps minted Harvest Gold at 2.18 * backedWaterSpent and converts overflow to Farm Bucks', () => {
    const partial = applyGoldMintCap({
      requestedGold: 10,
      backedWaterSpent: 3, // max budget = 6.54
      goldMintedTotal: 2, // remaining = 4.54
    });
    expect(partial.mintedGold).toBeCloseTo(4.54, 4);
    expect(partial.cappedGold).toBeCloseTo(5.46, 4);
    expect(partial.fallbackBucks).toBe(66);
    expect(partial.remainingGoldBudget).toBe(0);

    const zeroBacked = applyGoldMintCap({
      requestedGold: 2.5,
      backedWaterSpent: 0,
      goldMintedTotal: 0,
    });
    expect(zeroBacked.mintedGold).toBe(0);
    expect(zeroBacked.cappedGold).toBeCloseTo(2.5, 4);
    expect(zeroBacked.fallbackBucks).toBe(30);
  });

  it('evaluates Rain Barrel passive water accumulation, capacity cap, and tiers deterministically', () => {
    const t0 = 1_700_000_000_000;
    expect(RAIN_BARREL_TIERS).toHaveLength(3);

    const empty = evaluateRainBarrel(1, t0, t0);
    expect(empty.storedWater).toBe(0);
    expect(empty.capacity).toBe(6);

    const half = evaluateRainBarrel(1, t0, t0 + 600_000); // 10 min -> 0.5 W
    expect(half.storedWater).toBeCloseTo(0.5, 2);

    const full = evaluateRainBarrel(1, t0, t0 + 20_000_000); // far past 6 * 20m -> capped at 6 W
    expect(full.storedWater).toBe(6);
    expect(full.secondsToNextWater).toBe(0);

    const tier3 = evaluateRainBarrel(3, t0, t0 + 900_000); // 15 min -> 1.0 W out of 12
    expect(tier3.capacity).toBe(12);
    expect(tier3.storedWater).toBeCloseTo(1.0, 2);
  });
});
