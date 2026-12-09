import type {
  DecorKind,
  FarmBeautySnapshot,
  GridPlacement,
  WorldEventType,
} from './types.js';

export const MAX_FARM_BEAUTY_XP_PCT = 10;
export const SCARECROW_PROTECTION_RADIUS = 3;

export interface DecorDef {
  kind: DecorKind;
  name: string;
  emoji: string;
  unlockLevel: number;
  costBucks: number;
  costWood: number;
  costStone: number;
  beautyPoints: number;
  protectsCrops?: boolean;
  nightGlow?: boolean;
}

export const DECOR_DEFS: Record<DecorKind, DecorDef> = {
  decor_flower_bed: {
    kind: 'decor_flower_bed',
    name: 'Flower Bed',
    emoji: '🌷',
    unlockLevel: 1,
    costBucks: 35,
    costWood: 0,
    costStone: 0,
    beautyPoints: 3,
  },
  decor_picket_fence: {
    kind: 'decor_picket_fence',
    name: 'White Picket Fence',
    emoji: '🪵',
    unlockLevel: 1,
    costBucks: 25,
    costWood: 2,
    costStone: 0,
    beautyPoints: 2,
  },
  decor_hay_bale: {
    kind: 'decor_hay_bale',
    name: 'Cozy Hay Bale',
    emoji: '🌾',
    unlockLevel: 2,
    costBucks: 45,
    costWood: 0,
    costStone: 0,
    beautyPoints: 4,
  },
  decor_stone_lantern: {
    kind: 'decor_stone_lantern',
    name: 'Stone Lantern',
    emoji: '🏮',
    unlockLevel: 2,
    costBucks: 60,
    costWood: 0,
    costStone: 2,
    beautyPoints: 5,
    nightGlow: true,
  },
  decor_scarecrow: {
    kind: 'decor_scarecrow',
    name: 'Straw Scarecrow',
    emoji: '🎃',
    unlockLevel: 3,
    costBucks: 90,
    costWood: 6,
    costStone: 0,
    beautyPoints: 6,
    protectsCrops: true,
  },
  decor_fountain: {
    kind: 'decor_fountain',
    name: 'Stone Fountain',
    emoji: '⛲',
    unlockLevel: 5,
    costBucks: 240,
    costWood: 0,
    costStone: 8,
    beautyPoints: 12,
  },
};

export const DECOR_KINDS = Object.keys(DECOR_DEFS) as DecorKind[];

export function isDecorKind(val: unknown): val is DecorKind {
  return typeof val === 'string' && val in DECOR_DEFS;
}

/**
 * Computes Farm Beauty score, XP bonus percentage (capped at +10%), and Scarecrow count.
 */
export function calculateFarmBeauty(
  placements: readonly Pick<GridPlacement, 'kind'>[],
): FarmBeautySnapshot {
  let beautyScore = 0;
  let scarecrowCount = 0;
  for (const pl of placements) {
    if (isDecorKind(pl.kind)) {
      const def = DECOR_DEFS[pl.kind];
      beautyScore += def.beautyPoints;
      if (def.protectsCrops) {
        scarecrowCount += 1;
      }
    }
  }
  const xpBonusPct = Math.min(MAX_FARM_BEAUTY_XP_PCT, Math.floor(beautyScore / 5));
  return {
    beautyScore,
    xpBonusPct,
    scarecrowCount,
  };
}

/**
 * Applies Farm Beauty XP bonus (+0% to +10% max). Never affects Gold or Water payouts.
 */
export function applyBeautyXpBonus(baseXp: number, xpBonusPct: number): number {
  const safeBase = Math.max(0, Math.floor(baseXp));
  const clampedPct = Math.max(0, Math.min(MAX_FARM_BEAUTY_XP_PCT, Math.floor(xpBonusPct)));
  return Math.round(safeBase * (1 + clampedPct / 100));
}

export const MAX_VILLAGER_VISITORS = 3;
export const VISITOR_DURATION_SECONDS = 3600;

export interface VillagerDef {
  id: string;
  name: string;
  emoji: string;
  accentHex: string;
  greeting: string;
}

export const VILLAGER_DEFS: readonly VillagerDef[] = [
  {
    id: 'barnaby',
    name: 'Baker Barnaby',
    emoji: '👨‍🍳',
    accentHex: '#d97706',
    greeting: 'Smells like fresh harvest! Got any extras for the morning ovens?',
  },
  {
    id: 'clara',
    name: 'Botanist Clara',
    emoji: '👩‍🌾',
    accentHex: '#16a34a',
    greeting: 'Your valley soil looks rich today—could I trade Farm Bucks for a bundle?',
  },
  {
    id: 'milo',
    name: 'Courier Milo',
    emoji: '🧢',
    accentHex: '#2563eb',
    greeting: 'Passing through on my river route! Looking for fresh farm goods.',
  },
  {
    id: 'hattie',
    name: 'Grandma Hattie',
    emoji: '👵',
    accentHex: '#db2777',
    greeting: 'My pantry shelf is almost empty, dear! Any chance you can spare a few?',
  },
  {
    id: 'orin',
    name: 'Woodcrafter Orin',
    emoji: '🧔',
    accentHex: '#7c3aed',
    greeting: 'Long day at the timber bench! Trading hearty coin for fresh produce.',
  },
] as const;

export const ROADSIDE_MAX_SLOTS = 4;

export function calculateStandPriceBounds(baseBucks: number): { min: number; max: number } {
  const safeBase = Math.max(1, Math.round(baseBucks));
  return {
    min: Math.max(1, Math.floor(safeBase * 0.5)),
    max: Math.max(1, Math.ceil(safeBase * 1.5)),
  };
}

/**
 * Deterministic NPC buyer timer: -50% price sells in 90s, base in 180s, +50% in 360s.
 */
export function calculateStandSaleSeconds(pricePerUnit: number, baseBucks: number): number {
  const safeBase = Math.max(1, baseBucks);
  const ratio = Math.max(0.5, Math.min(1.5, pricePerUnit / safeBase));
  if (ratio <= 1.0) {
    return Math.round(90 + ((ratio - 0.5) / 0.5) * 90);
  }
  return Math.round(180 + ((ratio - 1.0) / 0.5) * 180);
}

export const RAIN_CLOUD_FREE_WATER = 0.5;

export const WORLD_EVENT_DURATIONS_SEC: Record<WorldEventType, number> = {
  rain_cloud: 300,
  traveling_merchant: 7200,
  crow_raid: 20,
};

export interface TravelingMerchantOfferDef {
  id: string;
  title: string;
  costBucks: number;
  rewards: Array<{ itemKey: string; quantity: number }>;
}

export const TRAVELING_MERCHANT_OFFERS: readonly TravelingMerchantOfferDef[] = [
  {
    id: 'merchant_seed_pouch',
    title: 'Exotic Seed Pouch (6 Wheat + 4 Potato Seeds)',
    costBucks: 18,
    rewards: [
      { itemKey: 'seed:wheat', quantity: 6 },
      { itemKey: 'seed:potato', quantity: 4 },
    ],
  },
  {
    id: 'merchant_stone_crate',
    title: 'Quarry Mason Crate (6 Quarry Stone)',
    costBucks: 55,
    rewards: [{ itemKey: 'mat:stone', quantity: 6 }],
  },
  {
    id: 'merchant_plank_bundle',
    title: 'Timberwright Bundle (4 Oak Planks)',
    costBucks: 65,
    rewards: [{ itemKey: 'crafted:oak_plank', quantity: 4 }],
  },
] as const;
