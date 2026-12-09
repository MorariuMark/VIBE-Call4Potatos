import { findCompletionRealMs } from './boost.js';
import { CROP_CONFIGS } from './economy.js';
import type {
  AnimalPenKind,
  BoostWindow,
  BuildingKind,
  CropId,
  OrchardTreeKind,
  OrchardTreeStatus,
  QuarryStatusSnapshot,
  ToolKind,
} from './types.js';

export type { AnimalPenKind, BuildingKind, OrchardTreeKind, ToolKind };

export interface BuildingDef {
  kind: BuildingKind;
  name: string;
  emoji: string;
  unlockLevel: number;
  requiresBarnRepaired: boolean;
  buildCostBucks: number;
  buildCostWood: number;
  baseQueueSlots: number;
  maxQueueSlots: number;
  slotUpgradeCostBucks: number[];
}

export interface RecipeInputSpec {
  itemKey: string; // 'wood' or any ITEM_DEFS key
  quantity: number;
}

export interface RecipeDef {
  id: string;
  buildingKind: BuildingKind;
  outputItemKey: string;
  outputQty: number;
  unlockLevel: number;
  craftSeconds: number;
  xpReward: number;
  inputs: RecipeInputSpec[];
}

export interface AnimalPenDef {
  kind: AnimalPenKind;
  name: string;
  animalName: string;
  emoji: string;
  unlockLevel: number;
  requiresBarnRepaired: boolean;
  buildCostBucks: number;
  buildCostWood: number;
  buildCostPlanks: number;
  buildCostStone: number;
  initialAnimals: number;
  maxAnimals: number;
  extraAnimalCostBucks: number;
  feedItemKey: string;
  waterCost: number;
  cycleSeconds: number;
  dormantGraceSeconds: number;
  productItemKey: string;
  xpPerCollect: number;
}

export interface ToolUpgradeTierDef {
  tier: 1 | 2 | 3;
  name: string;
  costBucks: number;
  costPlanks: number;
  costStone: number;
  costIronOre: number;
  bonusLabel: string;
}

export const BUILDING_DEFS: Record<BuildingKind, BuildingDef> = {
  sawmill: {
    kind: 'sawmill',
    name: 'Timber Sawmill',
    emoji: '🪚',
    unlockLevel: 2,
    requiresBarnRepaired: false,
    buildCostBucks: 60,
    buildCostWood: 12,
    baseQueueSlots: 2,
    maxQueueSlots: 5,
    slotUpgradeCostBucks: [0, 0, 80, 160, 280],
  },
  feed_mill: {
    kind: 'feed_mill',
    name: 'Windmill Feed Mill',
    emoji: '🌾',
    unlockLevel: 3,
    requiresBarnRepaired: true,
    buildCostBucks: 120,
    buildCostWood: 20,
    baseQueueSlots: 2,
    maxQueueSlots: 5,
    slotUpgradeCostBucks: [0, 0, 100, 200, 340],
  },
  bakery: {
    kind: 'bakery',
    name: 'Stone Bakery',
    emoji: '🍞',
    unlockLevel: 4,
    requiresBarnRepaired: false,
    buildCostBucks: 220,
    buildCostWood: 30,
    baseQueueSlots: 2,
    maxQueueSlots: 5,
    slotUpgradeCostBucks: [0, 0, 140, 260, 420],
  },
  preserves_kitchen: {
    kind: 'preserves_kitchen',
    name: 'Preserves Kitchen',
    emoji: '🥫',
    unlockLevel: 6,
    requiresBarnRepaired: false,
    buildCostBucks: 420,
    buildCostWood: 45,
    baseQueueSlots: 2,
    maxQueueSlots: 5,
    slotUpgradeCostBucks: [0, 0, 180, 320, 500],
  },
  loom: {
    kind: 'loom',
    name: 'Weaver Loom',
    emoji: '🧵',
    unlockLevel: 8,
    requiresBarnRepaired: true,
    buildCostBucks: 750,
    buildCostWood: 65,
    baseQueueSlots: 2,
    maxQueueSlots: 5,
    slotUpgradeCostBucks: [0, 0, 240, 400, 620],
  },
  dairy: {
    kind: 'dairy',
    name: 'Creamery Dairy',
    emoji: '🧈',
    unlockLevel: 10,
    requiresBarnRepaired: true,
    buildCostBucks: 1400,
    buildCostWood: 90,
    baseQueueSlots: 2,
    maxQueueSlots: 5,
    slotUpgradeCostBucks: [0, 0, 320, 520, 800],
  },
};

export const RECIPE_DEFS: readonly RecipeDef[] = [
  // Sawmill
  {
    id: 'rec_oak_plank',
    buildingKind: 'sawmill',
    outputItemKey: 'mat:plank',
    outputQty: 2,
    unlockLevel: 2,
    craftSeconds: 45,
    xpReward: 8,
    inputs: [{ itemKey: 'wood', quantity: 3 }],
  },

  // Feed Mill (5)
  {
    id: 'rec_chicken_feed',
    buildingKind: 'feed_mill',
    outputItemKey: 'feed:chicken_feed',
    outputQty: 3,
    unlockLevel: 3,
    craftSeconds: 40,
    xpReward: 10,
    inputs: [
      { itemKey: 'crop:wheat', quantity: 2 },
      { itemKey: 'crop:potato', quantity: 1 },
    ],
  },
  {
    id: 'rec_recovery_tonic',
    buildingKind: 'feed_mill',
    outputItemKey: 'feed:recovery_tonic',
    outputQty: 1,
    unlockLevel: 3,
    craftSeconds: 60,
    xpReward: 14,
    inputs: [
      { itemKey: 'crop:wheat', quantity: 2 },
      { itemKey: 'crop:tomato', quantity: 1 },
    ],
  },
  {
    id: 'rec_pig_mash',
    buildingKind: 'feed_mill',
    outputItemKey: 'feed:pig_mash',
    outputQty: 3,
    unlockLevel: 5,
    craftSeconds: 75,
    xpReward: 16,
    inputs: [
      { itemKey: 'crop:carrot', quantity: 2 },
      { itemKey: 'crop:corn', quantity: 1 },
    ],
  },
  {
    id: 'rec_sheep_feed',
    buildingKind: 'feed_mill',
    outputItemKey: 'feed:sheep_feed',
    outputQty: 3,
    unlockLevel: 7,
    craftSeconds: 90,
    xpReward: 20,
    inputs: [
      { itemKey: 'crop:wheat', quantity: 2 },
      { itemKey: 'crop:corn', quantity: 2 },
    ],
  },
  {
    id: 'rec_cow_fodder',
    buildingKind: 'feed_mill',
    outputItemKey: 'feed:cow_fodder',
    outputQty: 3,
    unlockLevel: 10,
    craftSeconds: 120,
    xpReward: 26,
    inputs: [
      { itemKey: 'crop:corn', quantity: 2 },
      { itemKey: 'crop:pumpkin', quantity: 1 },
    ],
  },

  // Bakery (4)
  {
    id: 'rec_bread',
    buildingKind: 'bakery',
    outputItemKey: 'crafted:bread',
    outputQty: 1,
    unlockLevel: 4,
    craftSeconds: 90,
    xpReward: 18,
    inputs: [{ itemKey: 'crop:wheat', quantity: 3 }],
  },
  {
    id: 'rec_potato_roll',
    buildingKind: 'bakery',
    outputItemKey: 'crafted:potato_roll',
    outputQty: 1,
    unlockLevel: 4,
    craftSeconds: 150,
    xpReward: 24,
    inputs: [
      { itemKey: 'crop:potato', quantity: 2 },
      { itemKey: 'animal:egg', quantity: 1 },
    ],
  },
  {
    id: 'rec_tomato_pie',
    buildingKind: 'bakery',
    outputItemKey: 'crafted:tomato_pie',
    outputQty: 1,
    unlockLevel: 5,
    craftSeconds: 240,
    xpReward: 34,
    inputs: [
      { itemKey: 'crop:tomato', quantity: 2 },
      { itemKey: 'crop:wheat', quantity: 2 },
      { itemKey: 'animal:egg', quantity: 1 },
    ],
  },
  {
    id: 'rec_carrot_cake',
    buildingKind: 'bakery',
    outputItemKey: 'crafted:carrot_cake',
    outputQty: 1,
    unlockLevel: 6,
    craftSeconds: 300,
    xpReward: 42,
    inputs: [
      { itemKey: 'crop:carrot', quantity: 2 },
      { itemKey: 'animal:egg', quantity: 2 },
      { itemKey: 'crop:wheat', quantity: 1 },
    ],
  },

  // Preserves Kitchen (4)
  {
    id: 'rec_tomato_jam',
    buildingKind: 'preserves_kitchen',
    outputItemKey: 'crafted:tomato_jam',
    outputQty: 1,
    unlockLevel: 6,
    craftSeconds: 240,
    xpReward: 36,
    inputs: [{ itemKey: 'crop:tomato', quantity: 3 }],
  },
  {
    id: 'rec_carrot_soup',
    buildingKind: 'preserves_kitchen',
    outputItemKey: 'crafted:carrot_soup',
    outputQty: 1,
    unlockLevel: 6,
    craftSeconds: 300,
    xpReward: 44,
    inputs: [
      { itemKey: 'crop:carrot', quantity: 2 },
      { itemKey: 'crop:potato', quantity: 2 },
    ],
  },
  {
    id: 'rec_pumpkin_preserves',
    buildingKind: 'preserves_kitchen',
    outputItemKey: 'crafted:pumpkin_preserves',
    outputQty: 1,
    unlockLevel: 7,
    craftSeconds: 420,
    xpReward: 60,
    inputs: [
      { itemKey: 'crop:pumpkin', quantity: 2 },
      { itemKey: 'crop:carrot', quantity: 1 },
    ],
  },
  {
    id: 'rec_berry_elixir',
    buildingKind: 'preserves_kitchen',
    outputItemKey: 'crafted:berry_elixir',
    outputQty: 1,
    unlockLevel: 10,
    craftSeconds: 600,
    xpReward: 95,
    inputs: [
      { itemKey: 'crop:golden_berry', quantity: 2 },
      { itemKey: 'crafted:tomato_jam', quantity: 1 },
    ],
  },

  // Loom (4)
  {
    id: 'rec_wool_yarn',
    buildingKind: 'loom',
    outputItemKey: 'crafted:wool_yarn',
    outputQty: 1,
    unlockLevel: 8,
    craftSeconds: 240,
    xpReward: 40,
    inputs: [{ itemKey: 'animal:wool', quantity: 2 }],
  },
  {
    id: 'rec_cozy_scarf',
    buildingKind: 'loom',
    outputItemKey: 'crafted:cozy_scarf',
    outputQty: 1,
    unlockLevel: 8,
    craftSeconds: 360,
    xpReward: 60,
    inputs: [{ itemKey: 'crafted:wool_yarn', quantity: 2 }],
  },
  {
    id: 'rec_farm_blanket',
    buildingKind: 'loom',
    outputItemKey: 'crafted:farm_blanket',
    outputQty: 1,
    unlockLevel: 9,
    craftSeconds: 480,
    xpReward: 75,
    inputs: [
      { itemKey: 'crafted:wool_yarn', quantity: 2 },
      { itemKey: 'animal:truffle', quantity: 1 },
    ],
  },
  {
    id: 'rec_royal_tapestry',
    buildingKind: 'loom',
    outputItemKey: 'crafted:royal_tapestry',
    outputQty: 1,
    unlockLevel: 10,
    craftSeconds: 720,
    xpReward: 110,
    inputs: [
      { itemKey: 'crafted:wool_yarn', quantity: 3 },
      { itemKey: 'crop:golden_berry', quantity: 1 },
    ],
  },

  // Dairy (4)
  {
    id: 'rec_butter',
    buildingKind: 'dairy',
    outputItemKey: 'crafted:butter',
    outputQty: 1,
    unlockLevel: 10,
    craftSeconds: 300,
    xpReward: 55,
    inputs: [{ itemKey: 'animal:milk', quantity: 2 }],
  },
  {
    id: 'rec_cream_cheese',
    buildingKind: 'dairy',
    outputItemKey: 'crafted:cream_cheese',
    outputQty: 1,
    unlockLevel: 10,
    craftSeconds: 420,
    xpReward: 72,
    inputs: [
      { itemKey: 'animal:milk', quantity: 2 },
      { itemKey: 'crop:corn', quantity: 1 },
    ],
  },
  {
    id: 'rec_golden_yogurt',
    buildingKind: 'dairy',
    outputItemKey: 'crafted:golden_yogurt',
    outputQty: 1,
    unlockLevel: 10,
    craftSeconds: 540,
    xpReward: 95,
    inputs: [
      { itemKey: 'animal:milk', quantity: 2 },
      { itemKey: 'crop:golden_berry', quantity: 1 },
    ],
  },
  {
    id: 'rec_artisan_wheel',
    buildingKind: 'dairy',
    outputItemKey: 'crafted:artisan_wheel',
    outputQty: 1,
    unlockLevel: 10,
    craftSeconds: 720,
    xpReward: 120,
    inputs: [
      { itemKey: 'crafted:butter', quantity: 1 },
      { itemKey: 'crafted:cream_cheese', quantity: 1 },
    ],
  },
];

export function findRecipeDef(recipeId: string): RecipeDef | undefined {
  return RECIPE_DEFS.find((r) => r.id === recipeId);
}

export const ANIMAL_PEN_DEFS: Record<AnimalPenKind, AnimalPenDef> = {
  chicken_coop: {
    kind: 'chicken_coop',
    name: 'Chicken Coop',
    animalName: 'Hen',
    emoji: '🐔',
    unlockLevel: 3,
    requiresBarnRepaired: true,
    buildCostBucks: 140,
    buildCostWood: 15,
    buildCostPlanks: 4,
    buildCostStone: 4,
    initialAnimals: 3,
    maxAnimals: 6,
    extraAnimalCostBucks: 55,
    feedItemKey: 'feed:chicken_feed',
    waterCost: 1.0,
    cycleSeconds: 180,
    dormantGraceSeconds: 86_400,
    productItemKey: 'animal:egg',
    xpPerCollect: 18,
  },
  pig_pen: {
    kind: 'pig_pen',
    name: 'Truffle Pig Pen',
    animalName: 'Piglet',
    emoji: '🐷',
    unlockLevel: 5,
    requiresBarnRepaired: true,
    buildCostBucks: 320,
    buildCostWood: 25,
    buildCostPlanks: 8,
    buildCostStone: 8,
    initialAnimals: 3,
    maxAnimals: 6,
    extraAnimalCostBucks: 110,
    feedItemKey: 'feed:pig_mash',
    waterCost: 1.5,
    cycleSeconds: 360,
    dormantGraceSeconds: 86_400,
    productItemKey: 'animal:truffle',
    xpPerCollect: 32,
  },
  sheep_pasture: {
    kind: 'sheep_pasture',
    name: 'Woolly Sheep Pasture',
    animalName: 'Ewe',
    emoji: '🐑',
    unlockLevel: 7,
    requiresBarnRepaired: true,
    buildCostBucks: 580,
    buildCostWood: 40,
    buildCostPlanks: 12,
    buildCostStone: 12,
    initialAnimals: 3,
    maxAnimals: 6,
    extraAnimalCostBucks: 180,
    feedItemKey: 'feed:sheep_feed',
    waterCost: 2.0,
    cycleSeconds: 600,
    dormantGraceSeconds: 86_400,
    productItemKey: 'animal:wool',
    xpPerCollect: 48,
  },
  cow_stall: {
    kind: 'cow_stall',
    name: 'Dairy Cow Stall',
    animalName: 'Cow',
    emoji: '🐄',
    unlockLevel: 10,
    requiresBarnRepaired: true,
    buildCostBucks: 1100,
    buildCostWood: 60,
    buildCostPlanks: 18,
    buildCostStone: 18,
    initialAnimals: 3,
    maxAnimals: 6,
    extraAnimalCostBucks: 280,
    feedItemKey: 'feed:cow_fodder',
    waterCost: 2.5,
    cycleSeconds: 900,
    dormantGraceSeconds: 86_400,
    productItemKey: 'animal:milk',
    xpPerCollect: 70,
  },
};

export const QUARRY_CONFIG = {
  unlockLevel: 2,
  cooldownSeconds: 180,
  xpPerMine: 10,
  stoneMin: 2,
  stoneMax: 4,
  ironUnlockLevel: 4,
  goldUnlockLevel: 7,
} as const;

export const TOOL_UPGRADE_TIERS: readonly ToolUpgradeTierDef[] = [
  {
    tier: 1,
    name: 'Copper',
    costBucks: 0,
    costPlanks: 0,
    costStone: 0,
    costIronOre: 0,
    bonusLabel: 'Base starter tool',
  },
  {
    tier: 2,
    name: 'Iron',
    costBucks: 160,
    costPlanks: 6,
    costStone: 8,
    costIronOre: 0,
    bonusLabel: '+15% / +1 Wood / +2% Golden',
  },
  {
    tier: 3,
    name: 'Gold',
    costBucks: 420,
    costPlanks: 14,
    costStone: 16,
    costIronOre: 6,
    bonusLabel: '+30% / +2 Wood / +4% Golden',
  },
];

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

/**
 * Recursively computes worst-case embedded water cost per unit across crops,
 * animal husbandry products, feed mill items, and multi-stage crafted goods.
 */
export function evaluateQuarryStatus(
  level: number,
  lastMinedAtMs: number | null,
  nowMs: number,
): QuarryStatusSnapshot {
  const unlocked = level >= QUARRY_CONFIG.unlockLevel;
  const cooldownMs = QUARRY_CONFIG.cooldownSeconds * 1000;
  const remainingMs =
    lastMinedAtMs !== null ? Math.max(0, lastMinedAtMs + cooldownMs - nowMs) : 0;
  const cooldownRemainingSeconds = Math.ceil(remainingMs / 1000);
  return {
    unlocked,
    unlockLevel: QUARRY_CONFIG.unlockLevel,
    lastMinedAtMs,
    cooldownRemainingSeconds,
    canMine: unlocked && cooldownRemainingSeconds === 0,
    ironUnlocked: level >= QUARRY_CONFIG.ironUnlockLevel,
    goldUnlocked: level >= QUARRY_CONFIG.goldUnlockLevel,
  };
}

export function getHoeGoldenBonusPct(tier: number): number {
  return tier === 2 ? 2 : tier >= 3 ? 4 : 0;
}

export function getAxeWoodBonus(tier: number): number {
  return tier === 2 ? 1 : tier >= 3 ? 2 : 0;
}

export function getCanRainBarrelMultiplier(tier: number): number {
  return tier === 2 ? 1.15 : tier >= 3 ? 1.3 : 1;
}

export const ORCHARD_MAX_TREES = 6;

export interface OrchardTreeDef {
  kind: OrchardTreeKind;
  name: string;
  emoji: string;
  unlockLevel: number;
  requiresZone: 'west_orchard';
  plantCostBucks: number;
  plantCostWood: number;
  waterCost: number;
  growthSeconds: number;
  yieldQty: number;
  fruitItemKey: string;
  xpPerHarvest: number;
}

export const ORCHARD_TREE_DEFS: Record<OrchardTreeKind, OrchardTreeDef> = {
  apple: {
    kind: 'apple',
    name: 'Apple Tree',
    emoji: '🍎',
    unlockLevel: 6,
    requiresZone: 'west_orchard',
    plantCostBucks: 220,
    plantCostWood: 12,
    waterCost: 2.0,
    growthSeconds: 3600,
    yieldQty: 3,
    fruitItemKey: 'fruit:apple',
    xpPerHarvest: 70,
  },
  cherry: {
    kind: 'cherry',
    name: 'Cherry Tree',
    emoji: '🍒',
    unlockLevel: 9,
    requiresZone: 'west_orchard',
    plantCostBucks: 380,
    plantCostWood: 20,
    waterCost: 3.0,
    growthSeconds: 7200,
    yieldQty: 3,
    fruitItemKey: 'fruit:cherry',
    xpPerHarvest: 120,
  },
};

export function evaluateOrchardTreeState(
  rawStatus: string,
  readyAtMs: number | null,
  nowMs: number,
  wateredAtMs: number | null = null,
  boostWindows: readonly BoostWindow[] = [],
): { status: OrchardTreeStatus; remainingSeconds: number } {
  if (rawStatus === 'ready') {
    return { status: 'ready', remainingSeconds: 0 };
  }
  if (rawStatus === 'growing' && readyAtMs !== null) {
    const effectiveReadyAtMs =
      wateredAtMs !== null && boostWindows.length > 0
        ? findCompletionRealMs(wateredAtMs, Math.max(0, readyAtMs - wateredAtMs), boostWindows)
        : readyAtMs;
    if (nowMs >= effectiveReadyAtMs) {
      return { status: 'ready', remainingSeconds: 0 };
    }
    return { status: 'growing', remainingSeconds: Math.ceil((effectiveReadyAtMs - nowMs) / 1000) };
  }
  return { status: 'dry', remainingSeconds: 0 };
}

export function getRecursiveEmbeddedWater(
  itemKey: string,
  visited: Set<string> = new Set(),
): number {
  if (visited.has(itemKey)) return 0;
  visited.add(itemKey);

  if (itemKey === 'wood' || itemKey.startsWith('mat:') || itemKey.startsWith('seed:')) {
    return 0;
  }

  if (itemKey.startsWith('crop:')) {
    const cropId = itemKey.slice(5) as CropId;
    const crop = CROP_CONFIGS[cropId];
    return crop ? round4(crop.waterCost / crop.maxYield) : 0;
  }

  const orchard = (Object.values(ORCHARD_TREE_DEFS) as OrchardTreeDef[]).find(
    (o) => o.fruitItemKey === itemKey,
  );
  if (orchard) {
    return round4(orchard.waterCost / orchard.yieldQty);
  }

  const pen = (Object.values(ANIMAL_PEN_DEFS) as AnimalPenDef[]).find(
    (p) => p.productItemKey === itemKey,
  );
  if (pen) {
    const feedWater = getRecursiveEmbeddedWater(pen.feedItemKey, new Set(visited));
    return round4((pen.waterCost + feedWater) / pen.maxAnimals);
  }

  const recipe = RECIPE_DEFS.find((r) => r.outputItemKey === itemKey);
  if (recipe) {
    let totalWater = 0;
    for (const inp of recipe.inputs) {
      totalWater += inp.quantity * getRecursiveEmbeddedWater(inp.itemKey, new Set(visited));
    }
    return round4(totalWater / Math.max(1, recipe.outputQty));
  }

  return 0;
}
