import { effectiveElapsedMs, findCompletionRealMs } from './boost.js';
import type {
  BoostWindow,
  CropConfig,
  CropId,
  PlotCropStage,
  RainBarrelSnapshot,
  RainBarrelTierConfig,
  SeedStack,
  ShedUpgradeTier,
} from './types.js';

export const MAX_GOLD_PER_WATER = 2.18;

export const GOLD_TO_BUCKS_FALLBACK_RATE = 12;

export interface GoldMintCapInput {
  requestedGold: number;
  backedWaterSpent: number;
  goldMintedTotal: number;
}

export interface GoldMintCapResult {
  mintedGold: number;
  cappedGold: number;
  fallbackBucks: number;
  remainingGoldBudget: number;
}

function roundGold4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * Enforces the global solvency invariant: cumulative minted Harvest Gold never exceeds
 * MAX_GOLD_PER_WATER (2.18) * backedWaterSpent. Any excess requested gold converts
 * strictly to Farm Bucks at GOLD_TO_BUCKS_FALLBACK_RATE (0 HG minted).
 */
export function applyGoldMintCap(input: GoldMintCapInput): GoldMintCapResult {
  const requested = Math.max(0, roundGold4(input.requestedGold));
  const ceiling = Math.max(0, roundGold4(MAX_GOLD_PER_WATER * Math.max(0, input.backedWaterSpent)));
  const alreadyMinted = Math.max(0, roundGold4(input.goldMintedTotal));
  const budget = Math.max(0, roundGold4(ceiling - alreadyMinted));
  const mintedGold = Math.min(requested, budget);
  const cappedGold = Math.max(0, roundGold4(requested - mintedGold));
  const fallbackBucks =
    cappedGold >= 0.005 ? Math.max(1, Math.round(cappedGold * GOLD_TO_BUCKS_FALLBACK_RATE)) : 0;
  const remainingGoldBudget = Math.max(0, roundGold4(budget - mintedGold));
  return {
    mintedGold,
    cappedGold,
    fallbackBucks,
    remainingGoldBudget,
  };
}

export const UNWATERED_GRACE_SECONDS = 7200; // 2 hours

export const SPRINKLER_CONFIG = {
  costBucks: 40,
  footprintW: 1,
  footprintD: 1,
} as const;

export const CROP_CONFIGS: Record<CropId, CropConfig> = {
  wheat: {
    id: 'wheat',
    name: 'Wheat',
    unlockLevel: 1,
    seedCostBucks: 5,
    waterCost: 1.0,
    growthSeconds: 60,
    minYield: 2,
    maxYield: 4,
    shedSlotsPerUnit: 1,
    unwateredGraceSeconds: UNWATERED_GRACE_SECONDS,
    matureGraceSeconds: 43200,
    sellBucksPerUnit: 4,
    sellGoldPerUnit: 0.3,
    xpPerHarvest: 10,
  },
  potato: {
    id: 'potato',
    name: 'Potato',
    unlockLevel: 1,
    seedCostBucks: 10,
    waterCost: 1.5,
    growthSeconds: 900,
    minYield: 2,
    maxYield: 3,
    shedSlotsPerUnit: 1,
    unwateredGraceSeconds: UNWATERED_GRACE_SECONDS,
    matureGraceSeconds: 57600,
    sellBucksPerUnit: 9,
    sellGoldPerUnit: 0.66,
    xpPerHarvest: 18,
  },
  tomato: {
    id: 'tomato',
    name: 'Tomato',
    unlockLevel: 2,
    seedCostBucks: 18,
    waterCost: 2.0,
    growthSeconds: 1800,
    minYield: 2,
    maxYield: 3,
    shedSlotsPerUnit: 1,
    unwateredGraceSeconds: UNWATERED_GRACE_SECONDS,
    matureGraceSeconds: 64800,
    sellBucksPerUnit: 15,
    sellGoldPerUnit: 0.96,
    xpPerHarvest: 30,
  },
  carrot: {
    id: 'carrot',
    name: 'Carrot',
    unlockLevel: 3,
    seedCostBucks: 28,
    waterCost: 2.5,
    growthSeconds: 3600,
    minYield: 3,
    maxYield: 4,
    shedSlotsPerUnit: 1,
    unwateredGraceSeconds: UNWATERED_GRACE_SECONDS,
    matureGraceSeconds: 86400,
    sellBucksPerUnit: 18,
    sellGoldPerUnit: 0.96,
    xpPerHarvest: 45,
  },
  strawberry: {
    id: 'strawberry',
    name: 'Strawberry',
    unlockLevel: 4,
    seedCostBucks: 34,
    waterCost: 2.8,
    growthSeconds: 2700,
    minYield: 3,
    maxYield: 4,
    shedSlotsPerUnit: 1,
    unwateredGraceSeconds: UNWATERED_GRACE_SECONDS,
    matureGraceSeconds: 86400,
    sellBucksPerUnit: 20,
    sellGoldPerUnit: 1.05,
    xpPerHarvest: 65,
  },
  corn: {
    id: 'corn',
    name: 'Corn',
    unlockLevel: 5,
    seedCostBucks: 45,
    waterCost: 3.5,
    growthSeconds: 7200,
    minYield: 3,
    maxYield: 5,
    shedSlotsPerUnit: 1,
    unwateredGraceSeconds: UNWATERED_GRACE_SECONDS,
    matureGraceSeconds: 86400,
    sellBucksPerUnit: 26,
    sellGoldPerUnit: 1.16,
    xpPerHarvest: 95,
  },
  pumpkin: {
    id: 'pumpkin',
    name: 'Pumpkin',
    unlockLevel: 7,
    seedCostBucks: 80,
    waterCost: 5.0,
    growthSeconds: 14400,
    minYield: 2,
    maxYield: 3,
    shedSlotsPerUnit: 2,
    unwateredGraceSeconds: UNWATERED_GRACE_SECONDS,
    matureGraceSeconds: 129600,
    sellBucksPerUnit: 70,
    sellGoldPerUnit: 2.96,
    xpPerHarvest: 150,
  },
  sugarcane: {
    id: 'sugarcane',
    name: 'Sugarcane',
    unlockLevel: 8,
    seedCostBucks: 95,
    waterCost: 5.5,
    growthSeconds: 10800,
    minYield: 3,
    maxYield: 4,
    shedSlotsPerUnit: 1,
    unwateredGraceSeconds: UNWATERED_GRACE_SECONDS,
    matureGraceSeconds: 129600,
    sellBucksPerUnit: 58,
    sellGoldPerUnit: 2.35,
    xpPerHarvest: 165,
  },
  golden_berry: {
    id: 'golden_berry',
    name: 'Golden Berry',
    unlockLevel: 10,
    seedCostBucks: 150,
    waterCost: 8.0,
    growthSeconds: 28800,
    minYield: 2,
    maxYield: 4,
    shedSlotsPerUnit: 1,
    unwateredGraceSeconds: UNWATERED_GRACE_SECONDS,
    matureGraceSeconds: 172800,
    sellBucksPerUnit: 115,
    sellGoldPerUnit: 3.82,
    xpPerHarvest: 260,
  },
  cotton: {
    id: 'cotton',
    name: 'Cotton',
    unlockLevel: 12,
    seedCostBucks: 175,
    waterCost: 9.0,
    growthSeconds: 21600,
    minYield: 3,
    maxYield: 4,
    shedSlotsPerUnit: 1,
    unwateredGraceSeconds: UNWATERED_GRACE_SECONDS,
    matureGraceSeconds: 172800,
    sellBucksPerUnit: 105,
    sellGoldPerUnit: 4.1,
    xpPerHarvest: 290,
  },
  sunflower: {
    id: 'sunflower',
    name: 'Sunflower',
    unlockLevel: 15,
    seedCostBucks: 240,
    waterCost: 11.0,
    growthSeconds: 28800,
    minYield: 3,
    maxYield: 4,
    shedSlotsPerUnit: 1,
    unwateredGraceSeconds: UNWATERED_GRACE_SECONDS,
    matureGraceSeconds: 172800,
    sellBucksPerUnit: 145,
    sellGoldPerUnit: 5.1,
    xpPerHarvest: 380,
  },
};

export const SHED_UPGRADE_TIERS: ShedUpgradeTier[] = [
  { tier: 1, capacity: 25, costBucks: 0, costWood: 0 },
  { tier: 2, capacity: 50, costBucks: 150, costWood: 20 },
  { tier: 3, capacity: 85, costBucks: 400, costWood: 45 },
  { tier: 4, capacity: 130, costBucks: 950, costWood: 85 },
  { tier: 5, capacity: 200, costBucks: 2200, costWood: 140 },
];

export const RAIN_BARREL_TIERS: RainBarrelTierConfig[] = [
  { tier: 1, capacity: 6, regenSecondsPerWater: 1200, costBucks: 0, costWood: 0 },
  { tier: 2, capacity: 9, regenSecondsPerWater: 1020, costBucks: 120, costWood: 15 },
  { tier: 3, capacity: 12, regenSecondsPerWater: 900, costBucks: 320, costWood: 35 },
];

export function evaluateRainBarrel(
  tier: number,
  lastCollectedAtMs: number,
  nowMs: number,
): RainBarrelSnapshot {
  const cfg = RAIN_BARREL_TIERS.find((t) => t.tier === tier) ?? RAIN_BARREL_TIERS[0];
  const nextTier = RAIN_BARREL_TIERS.find((t) => t.tier === cfg.tier + 1) ?? null;
  const elapsedSec = Math.max(0, (nowMs - lastCollectedAtMs) / 1000);
  const rawStored = Math.min(cfg.capacity, elapsedSec / cfg.regenSecondsPerWater);
  const storedWater = Math.min(cfg.capacity, Math.floor(rawStored * 100) / 100);

  let secondsToNextWater = 0;
  if (storedWater < cfg.capacity) {
    const frac = rawStored - Math.floor(rawStored);
    secondsToNextWater = Math.max(1, Math.ceil((1 - frac) * cfg.regenSecondsPerWater));
  }

  return {
    tier: cfg.tier,
    maxTier: RAIN_BARREL_TIERS.length,
    storedWater,
    capacity: cfg.capacity,
    regenSecondsPerWater: cfg.regenSecondsPerWater,
    secondsToNextWater,
    nextUpgradeCostBucks: nextTier ? nextTier.costBucks : null,
    nextUpgradeCostWood: nextTier ? nextTier.costWood : null,
  };
}

export const WOODPILE_CAPACITY = 200;

export const BARN_REPAIR_CONFIG = {
  unlockLevel: 3,
  costBucks: 250,
  costWood: 40,
  shedBonusCapacity: 15,
} as const;

export const FOREST_WOOD_CONFIG = {
  minWood: 2,
  maxWood: 4,
  respawnSeconds: 900, // 15 minutes
  xpPerChop: 8,
} as const;

export const COMPOST_SALVAGE_CONFIG = {
  bucksReward: 2,
  goldReward: 0,
  returnCropSeed: 'wheat' as CropId,
  returnSeedQty: 1,
} as const;

export const GOLDEN_HARVEST_CHANCE_PCT = 6;

/**
 * Computes Golden Harvest bonus Farm Bucks & XP (strictly 0 Harvest Gold to preserve 2.18 HG/W solvency).
 */
export function calculateGoldenHarvestBonus(cropId: CropId): {
  bonusBucks: number;
  bonusXp: number;
} {
  const crop = CROP_CONFIGS[cropId];
  return {
    bonusBucks: Math.max(4, Math.round(crop.sellBucksPerUnit * 1.5)),
    bonusXp: Math.max(5, Math.round(crop.xpPerHarvest * 0.5)),
  };
}

export function getDirtPlotCostBucks(currentPlotCount: number): number {
  return 50 + Math.max(0, currentPlotCount - 3) * 50;
}

export const LEVEL_XP_THRESHOLDS = [
  0, // Lv 1
  40, // Lv 2
  100, // Lv 3
  200, // Lv 4
  350, // Lv 5
  550, // Lv 6
  800, // Lv 7
  1150, // Lv 8
  1600, // Lv 9
  2200, // Lv 10
  2500, // Lv 11
  2850, // Lv 12
  3250, // Lv 13
  3650, // Lv 14
  4100, // Lv 15
  4550, // Lv 16
  4950, // Lv 17
  5400, // Lv 18
  5900, // Lv 19
  6400, // Lv 20
  7000, // Lv 21
  7650, // Lv 22
  8350, // Lv 23
  9100, // Lv 24
  9950, // Lv 25
  10850, // Lv 26
  11800, // Lv 27
  12800, // Lv 28
  13900, // Lv 29
  15000, // Lv 30
] as const;

export function levelForXp(xp: number): number {
  let lvl = 1;
  for (let i = 0; i < LEVEL_XP_THRESHOLDS.length; i++) {
    if (xp >= LEVEL_XP_THRESHOLDS[i]) {
      lvl = i + 1;
    }
  }
  return lvl;
}

export function nextLevelXpForLevel(level: number): number | null {
  if (level >= LEVEL_XP_THRESHOLDS.length) return null;
  return LEVEL_XP_THRESHOLDS[level] ?? null;
}

export function xpFloorForLevel(level: number): number {
  const idx = Math.max(0, Math.min(LEVEL_XP_THRESHOLDS.length - 1, level - 1));
  return LEVEL_XP_THRESHOLDS[idx];
}

export type LevelUnlockCategory = 'crop' | 'building' | 'zone' | 'feature';

export interface LevelUnlockItem {
  icon: string;
  label: string;
  category: LevelUnlockCategory;
}

export const LEVEL_UNLOCKS: Record<number, LevelUnlockItem[]> = {
  1: [
    { icon: '🌾', label: 'Wheat & Potato Seeds', category: 'crop' },
    { icon: '🪣', label: 'Well Mini-Games & Sprinkler Builds', category: 'feature' },
  ],
  2: [
    { icon: '🍅', label: 'Tomato Seeds (30m Harvest)', category: 'crop' },
    { icon: '⛏️', label: 'Quarry Stone Mining & Sawmill Planks', category: 'feature' },
  ],
  3: [
    { icon: '🥕', label: 'Carrot Seeds (1h Harvest)', category: 'crop' },
    { icon: '🏚️', label: 'Broken Barn Repair (+15 Shed Cap & Coops)', category: 'building' },
  ],
  4: [
    { icon: '🍓', label: 'Strawberry Seeds (45m Berry Crop)', category: 'crop' },
    { icon: '🌿', label: 'South Meadow Zone Expansion', category: 'zone' },
  ],
  5: [
    { icon: '🌽', label: 'Corn Seeds (2h Harvest)', category: 'crop' },
    { icon: '🐷', label: 'Truffle Pig Pen (Pasture Tier 2)', category: 'building' },
  ],
  6: [
    { icon: '🍎', label: 'Apple Orchard Saplings (Perennial Tree)', category: 'building' },
    { icon: '🐄', label: 'Pasture Clearing Zone Expansion', category: 'zone' },
  ],
  7: [
    { icon: '🎃', label: 'Pumpkin Seeds (4h Prize Crop)', category: 'crop' },
    { icon: '🐑', label: 'Woolly Sheep Pasture & Gold Ore Veins', category: 'feature' },
  ],
  8: [
    { icon: '🎋', label: 'Sugarcane Seeds (3h Sweet Harvest)', category: 'crop' },
    { icon: '🍎', label: 'West Orchard Terrace Expansion', category: 'zone' },
  ],
  9: [
    { icon: '🍒', label: 'Cherry Orchard Saplings & Master Orders', category: 'feature' },
  ],
  10: [
    { icon: '✨', label: 'Golden Berry Seeds (Legendary Tier)', category: 'crop' },
    { icon: '🧀', label: 'Creamery Dairy & Cow Stalls', category: 'building' },
  ],
  11: [{ icon: '🚚', label: 'Valley Freight Logistics Bonus (+1 Order Focus)', category: 'feature' }],
  12: [{ icon: '☁️', label: 'Cotton Seeds (6h Fiber Harvest)', category: 'crop' }],
  13: [{ icon: '🪵', label: 'Timberwright Production Queue Perk', category: 'building' }],
  14: [{ icon: '⛵', label: 'River Merchant Trade Prestige', category: 'feature' }],
  15: [{ icon: '🌻', label: 'Sunflower Seeds (8h Radiant Harvest)', category: 'crop' }],
  16: [{ icon: '🧺', label: 'Artisan Jam & Pantry Mastery', category: 'feature' }],
  17: [{ icon: '🐑', label: 'Heritage Fleece & Loom Craft Tier', category: 'building' }],
  18: [{ icon: '🚿', label: 'Irrigation Steward Milestone', category: 'feature' }],
  19: [{ icon: '🏭', label: 'Homestead Guild Crafter Crest', category: 'building' }],
  20: [{ icon: '🌟', label: 'Tier 20 Valley Pioneer Rank', category: 'feature' }],
  21: [{ icon: '🧀', label: 'Aged Artisan Dairy Prestige', category: 'building' }],
  22: [{ icon: '⛏️', label: 'Deep Quarry Prospector Badge', category: 'feature' }],
  23: [{ icon: '🐄', label: 'Grand Pasture Steward Title', category: 'building' }],
  24: [{ icon: '🚤', label: 'Harbor Master Supply Rank', category: 'feature' }],
  25: [{ icon: '🏆', label: 'Silver Homestead Steward (Day-30 Goal)', category: 'feature' }],
  26: [{ icon: '🌳', label: 'Orchard Keeper Guild Blessing', category: 'building' }],
  27: [{ icon: '⚒️', label: 'Master Forgework Distinction', category: 'feature' }],
  28: [{ icon: '📋', label: 'Royal Courier Dispatch Rank', category: 'feature' }],
  29: [{ icon: '🌾', label: 'Bountiful Harvest Sovereign Title', category: 'feature' }],
  30: [{ icon: '👑', label: 'Grand Steward of ValleyYield (Max Lv 30)', category: 'feature' }],
};

export interface EvaluatedPlotState {
  stage: PlotCropStage;
  matureAtMs: number | null;
  witherAtMs: number | null;
  progress: number;
  remainingSeconds: number;
}

/**
 * Deterministic server/client plot growth and decay state evaluation.
 */
export function evaluatePlotState(
  input: {
    cropId: CropId | null;
    plantedAtMs: number | null;
    wateredAtMs: number | null;
  },
  nowMs: number,
  boostWindows: readonly BoostWindow[] = [],
): EvaluatedPlotState {
  if (!input.cropId || input.plantedAtMs === null) {
    return {
      stage: 'empty',
      matureAtMs: null,
      witherAtMs: null,
      progress: 0,
      remainingSeconds: 0,
    };
  }

  const crop = CROP_CONFIGS[input.cropId];

  if (input.wateredAtMs === null) {
    const witherAtMs = input.plantedAtMs + crop.unwateredGraceSeconds * 1000;
    if (nowMs >= witherAtMs) {
      return {
        stage: 'withered',
        matureAtMs: null,
        witherAtMs,
        progress: 0,
        remainingSeconds: 0,
      };
    }
    return {
      stage: 'planted_dry',
      matureAtMs: null,
      witherAtMs,
      progress: 0,
      remainingSeconds: Math.max(0, Math.ceil((witherAtMs - nowMs) / 1000)),
    };
  }

  const growthMs = crop.growthSeconds * 1000;
  const matureAtMs = findCompletionRealMs(input.wateredAtMs, growthMs, boostWindows);
  const witherAtMs = matureAtMs + crop.matureGraceSeconds * 1000;

  if (nowMs >= witherAtMs) {
    return {
      stage: 'withered',
      matureAtMs,
      witherAtMs,
      progress: 1,
      remainingSeconds: 0,
    };
  }

  if (nowMs >= matureAtMs) {
    return {
      stage: 'mature',
      matureAtMs,
      witherAtMs,
      progress: 1,
      remainingSeconds: Math.max(0, Math.ceil((witherAtMs - nowMs) / 1000)),
    };
  }

  const elapsedMs = effectiveElapsedMs(input.wateredAtMs, nowMs, boostWindows);
  return {
    stage: 'planted_wet',
    matureAtMs,
    witherAtMs,
    progress: Math.min(1, elapsedMs / growthMs),
    remainingSeconds: Math.max(0, Math.ceil((matureAtMs - nowMs) / 1000)),
  };
}

export function calculateShedCapacity(shedTier: number, barnRepaired: boolean): number {
  const tierCfg =
    SHED_UPGRADE_TIERS.find((t) => t.tier === shedTier) ?? SHED_UPGRADE_TIERS[0];
  return tierCfg.capacity + (barnRepaired ? BARN_REPAIR_CONFIG.shedBonusCapacity : 0);
}

export const MAX_SEED_STACK_SIZE = 64;

/**
 * Splits seed inventory quantities into stacks capped at MAX_SEED_STACK_SIZE (64).
 */
export function buildSeedStacks(
  inventory: Record<string, number>,
  maxStack = MAX_SEED_STACK_SIZE,
): SeedStack[] {
  const stacks: SeedStack[] = [];
  for (const cropId of Object.keys(CROP_CONFIGS) as CropId[]) {
    let remaining = Math.max(0, Math.floor(inventory[`seed:${cropId}`] ?? 0));
    let stackIndex = 0;
    while (remaining > 0) {
      const qty = Math.min(maxStack, remaining);
      stacks.push({ cropId, quantity: qty, stackIndex });
      remaining -= qty;
      stackIndex += 1;
    }
  }
  return stacks;
}

/**
 * Computes expected average harvest yield and Farm Bucks / Harvest Gold value for a crop.
 */
export function getCropAverageMetrics(cropId: CropId): {
  avgYield: number;
  avgBucks: number;
  avgGold: number;
} {
  const crop = CROP_CONFIGS[cropId];
  const avgYield = (crop.minYield + crop.maxYield) / 2;
  return {
    avgYield,
    avgBucks: Math.round(avgYield * crop.sellBucksPerUnit * 100) / 100,
    avgGold: Math.round(avgYield * crop.sellGoldPerUnit * 1000) / 1000,
  };
}

export interface CropToSeedRatio {
  cropsRequired: number;
  seedsProduced: number;
}

/**
 * Balanced crop-to-seed conversion ratios across all 7 crop tiers.
 * Yields >= 100% and <= 135% of Farm Bucks sell value in equivalent seed value
 * so replanting harvested crops is rewarding without creating a currency exploit.
 */
export const CROP_TO_SEED_RATIOS: Record<CropId, CropToSeedRatio> = {
  wheat: { cropsRequired: 1, seedsProduced: 1 },
  potato: { cropsRequired: 1, seedsProduced: 1 },
  tomato: { cropsRequired: 1, seedsProduced: 1 },
  carrot: { cropsRequired: 3, seedsProduced: 2 },
  strawberry: { cropsRequired: 3, seedsProduced: 2 },
  corn: { cropsRequired: 3, seedsProduced: 2 },
  pumpkin: { cropsRequired: 1, seedsProduced: 1 },
  sugarcane: { cropsRequired: 3, seedsProduced: 2 },
  golden_berry: { cropsRequired: 1, seedsProduced: 1 },
  cotton: { cropsRequired: 3, seedsProduced: 2 },
  sunflower: { cropsRequired: 3, seedsProduced: 2 },
};

export function calculateCropToSeedConversion(
  cropId: CropId,
  batches: number,
): { cropsConsumed: number; seedsProduced: number } {
  const ratio = CROP_TO_SEED_RATIOS[cropId];
  const cleanBatches = Math.max(0, Math.floor(batches));
  return {
    cropsConsumed: cleanBatches * ratio.cropsRequired,
    seedsProduced: cleanBatches * ratio.seedsProduced,
  };
}

export function getMaxSeedConversionBatches(cropId: CropId, ownedCrops: number): number {
  const ratio = CROP_TO_SEED_RATIOS[cropId];
  const cleanOwned = Math.max(0, Math.floor(ownedCrops));
  return Math.floor(cleanOwned / ratio.cropsRequired);
}
