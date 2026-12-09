import type {
  AnimalPenSnapshot,
  BuildingSnapshot,
  FarmerCosmeticDef,
  FarmerCosmeticsSnapshot,
  HarvestWheelSegmentDef,
  HarvestWheelSnapshot,
  MysteryCrateDropDef,
  MysteryCrateSnapshot,
  OfflineSummarySnapshot,
  OrchardTreeSnapshot,
  PlotSnapshot,
  RainBarrelSnapshot,
  RoadsideListingSnapshot,
} from './types.js';

export const OFFLINE_SUMMARY_MIN_AWAY_SECONDS = 300; // 5 minutes
export const HARVEST_WHEEL_FREE_COOLDOWN_SECONDS = 4 * 3600; // 4 hours
export const HARVEST_WHEEL_MAX_AD_SPINS_PER_DAY = 3;
export const HARVEST_WHEEL_MAX_WATER_EV = 0.48; // 60% of 0.80 Tier-1 water cap
export const MYSTERY_CRATE_COST_BUCKS = 120;
export const MYSTERY_CRATE_PITY_THRESHOLD = 15;
export const FARM_SIGN_MAX_LENGTH = 24;
export const DEFAULT_FARM_SIGN_TEXT = 'Valley Homestead';
export const DEFAULT_HAT_ID = 'hat_straw';
export const DEFAULT_SHIRT_ID = 'shirt_blue';

export const HARVEST_WHEEL_SEGMENTS: readonly HarvestWheelSegmentDef[] = [
  {
    id: 'wheel_water_small',
    label: '+0.30 Free Water',
    weight: 28,
    rewardType: 'water',
    amount: 0.3,
    colorHex: '#38bdf8',
  },
  {
    id: 'wheel_bucks_small',
    label: '+20 Farm Bucks',
    weight: 22,
    rewardType: 'bucks',
    amount: 20,
    colorHex: '#f59e0b',
  },
  {
    id: 'wheel_seed_wheat',
    label: '+3 Wheat Seeds',
    weight: 15,
    rewardType: 'seed',
    amount: 3,
    cropId: 'wheat',
    colorHex: '#84cc16',
  },
  {
    id: 'wheel_water_med',
    label: '+0.60 Free Water',
    weight: 15,
    rewardType: 'water',
    amount: 0.6,
    colorHex: '#0284c7',
  },
  {
    id: 'wheel_bucks_med',
    label: '+45 Farm Bucks',
    weight: 8,
    rewardType: 'bucks',
    amount: 45,
    colorHex: '#d97706',
  },
  {
    id: 'wheel_seed_carrot',
    label: '+2 Carrot Seeds',
    weight: 5,
    rewardType: 'seed',
    amount: 2,
    cropId: 'carrot',
    colorHex: '#f97316',
  },
  {
    id: 'wheel_rainstorm',
    label: 'Rainstorm +10m',
    weight: 3,
    rewardType: 'rainstorm',
    amount: 600,
    colorHex: '#6366f1',
  },
  {
    id: 'wheel_water_jackpot',
    label: '+1.50 Free Water',
    weight: 4,
    rewardType: 'water',
    amount: 1.5,
    colorHex: '#06b6d4',
  },
];

export interface ComputeOfflineSummaryInput {
  plots: readonly PlotSnapshot[];
  buildings: readonly BuildingSnapshot[];
  animalPens: readonly AnimalPenSnapshot[];
  orchardTrees: readonly OrchardTreeSnapshot[];
  roadsideStand: readonly RoadsideListingSnapshot[];
  rainBarrel: RainBarrelSnapshot;
}

/**
 * Computes a server-authoritative "While you were away" summary when absence >= 5 minutes.
 */
export function computeOfflineSummary(
  input: ComputeOfflineSummaryInput,
  lastSeenAtMs: number,
  nowMs: number,
): OfflineSummarySnapshot | null {
  const awayMs = Math.max(0, nowMs - lastSeenAtMs);
  const awaySeconds = Math.floor(awayMs / 1000);
  if (awaySeconds < OFFLINE_SUMMARY_MIN_AWAY_SECONDS) {
    return null;
  }

  let cropsMatured = 0;
  let cropsWithered = 0;
  for (const pl of input.plots) {
    if (pl.stage === 'mature') cropsMatured += 1;
    else if (pl.stage === 'withered') cropsWithered += 1;
  }

  let productionReady = 0;
  for (const b of input.buildings) {
    for (const j of b.jobs) {
      if (j.status === 'ready') productionReady += 1;
    }
  }

  let animalsReady = 0;
  let animalsDormant = 0;
  for (const pen of input.animalPens) {
    if (pen.status === 'ready') animalsReady += 1;
    else if (pen.status === 'dormant') animalsDormant += 1;
  }

  let orchardReady = 0;
  for (const tree of input.orchardTrees) {
    if (tree.status === 'ready') orchardReady += 1;
  }

  let standSoldCount = 0;
  let standSoldBucks = 0;
  for (const slot of input.roadsideStand) {
    if (slot.status === 'sold') {
      standSoldCount += 1;
      standSoldBucks += slot.totalBucks;
    }
  }

  return {
    awaySeconds,
    cropsMatured,
    cropsWithered,
    productionReady,
    animalsReady,
    animalsDormant,
    orchardReady,
    standSoldCount,
    standSoldBucks,
    rainBarrelStoredWater: input.rainBarrel.storedWater,
    rainBarrelCapacity: input.rainBarrel.capacity,
  };
}

export function pickWheelSegment(roll0To99: number): HarvestWheelSegmentDef {
  const roll = Math.abs(Math.floor(roll0To99)) % 100;
  let acc = 0;
  for (const seg of HARVEST_WHEEL_SEGMENTS) {
    acc += seg.weight;
    if (roll < acc) {
      return seg;
    }
  }
  return HARVEST_WHEEL_SEGMENTS[HARVEST_WHEEL_SEGMENTS.length - 1]!;
}

export function calculateWheelWaterEv(): number {
  let totalWeight = 0;
  let weightedWater = 0;
  for (const seg of HARVEST_WHEEL_SEGMENTS) {
    totalWeight += seg.weight;
    if (seg.rewardType === 'water') {
      weightedWater += seg.weight * seg.amount;
    }
  }
  return totalWeight > 0 ? weightedWater / totalWeight : 0;
}

export function evaluateHarvestWheelStatus(
  lastFreeSpinAtMs: number | null,
  adSpinsToday: number,
  nowMs: number,
): HarvestWheelSnapshot {
  const cooldownMs = HARVEST_WHEEL_FREE_COOLDOWN_SECONDS * 1000;
  const freeNextAtMs =
    lastFreeSpinAtMs === null ? null : lastFreeSpinAtMs + cooldownMs;
  const freeRemainingMs =
    freeNextAtMs === null ? 0 : Math.max(0, freeNextAtMs - nowMs);
  const freeReady = freeRemainingMs === 0;
  const clampedAdSpins = Math.max(0, Math.floor(adSpinsToday));
  const adSpinsRemaining = Math.max(0, HARVEST_WHEEL_MAX_AD_SPINS_PER_DAY - clampedAdSpins);

  return {
    freeCooldownSeconds: HARVEST_WHEEL_FREE_COOLDOWN_SECONDS,
    freeReady,
    freeNextAtMs: freeReady ? null : freeNextAtMs,
    freeRemainingSeconds: Math.ceil(freeRemainingMs / 1000),
    adSpinsToday: clampedAdSpins,
    adDailyCap: HARVEST_WHEEL_MAX_AD_SPINS_PER_DAY,
    adSpinsRemaining,
    segments: HARVEST_WHEEL_SEGMENTS.map((s) => ({ ...s })),
  };
}

export const MYSTERY_CRATE_DROPS: readonly MysteryCrateDropDef[] = [
  {
    id: 'crate_seeds_wheat',
    label: '+8 Wheat Seeds',
    rarity: 'common',
    weight: 30,
    rewardType: 'seed',
    amount: 8,
    cropId: 'wheat',
  },
  {
    id: 'crate_free_water_small',
    label: '+0.50 Free Water',
    rarity: 'common',
    weight: 25,
    rewardType: 'water',
    amount: 0.5,
  },
  {
    id: 'crate_bucks_refund',
    label: '+90 Farm Bucks',
    rarity: 'common',
    weight: 15,
    rewardType: 'bucks',
    amount: 90,
  },
  {
    id: 'crate_seeds_strawberry',
    label: '+4 Strawberry Seeds',
    rarity: 'uncommon',
    weight: 12,
    rewardType: 'seed',
    amount: 4,
    cropId: 'strawberry',
  },
  {
    id: 'crate_free_water_med',
    label: '+1.00 Free Water',
    rarity: 'uncommon',
    weight: 8,
    rewardType: 'water',
    amount: 1.0,
  },
  {
    id: 'crate_rainstorm_20m',
    label: 'Rainstorm +20m',
    rarity: 'rare',
    weight: 5,
    rewardType: 'rainstorm',
    amount: 1200,
  },
  {
    id: 'crate_cosmetic_emerald_hat',
    label: 'Emerald Sun Hat',
    rarity: 'rare',
    weight: 3,
    rewardType: 'cosmetic',
    amount: 1,
    cosmeticId: 'cosmetic_emerald_hat',
  },
  {
    id: 'crate_cosmetic_crimson_hat',
    label: 'Crimson Barn Cap',
    rarity: 'epic',
    weight: 2,
    rewardType: 'cosmetic',
    amount: 1,
    cosmeticId: 'cosmetic_crimson_hat',
  },
];

export function pickCrateDrop(
  roll0To99: number,
  currentPityCount: number,
): { drop: MysteryCrateDropDef; pityTriggered: boolean } {
  const pityTriggered = currentPityCount + 1 >= MYSTERY_CRATE_PITY_THRESHOLD;
  if (pityTriggered) {
    const rarePool = MYSTERY_CRATE_DROPS.filter(
      (d) => d.rarity === 'rare' || d.rarity === 'epic',
    );
    const totalRareWeight = rarePool.reduce((sum, d) => sum + d.weight, 0);
    const rareRoll = Math.abs(Math.floor(roll0To99)) % Math.max(1, totalRareWeight);
    let acc = 0;
    for (const drop of rarePool) {
      acc += drop.weight;
      if (rareRoll < acc) {
        return { drop, pityTriggered: true };
      }
    }
    return { drop: rarePool[rarePool.length - 1]!, pityTriggered: true };
  }

  const roll = Math.abs(Math.floor(roll0To99)) % 100;
  let acc = 0;
  for (const drop of MYSTERY_CRATE_DROPS) {
    acc += drop.weight;
    if (roll < acc) {
      return { drop, pityTriggered: false };
    }
  }
  return { drop: MYSTERY_CRATE_DROPS[MYSTERY_CRATE_DROPS.length - 1]!, pityTriggered: false };
}

export function evaluateMysteryCrateStatus(pityCounter: number): MysteryCrateSnapshot {
  return {
    costBucks: MYSTERY_CRATE_COST_BUCKS,
    pityCounter: Math.max(0, Math.floor(pityCounter)),
    pityThreshold: MYSTERY_CRATE_PITY_THRESHOLD,
    drops: MYSTERY_CRATE_DROPS.map((d) => ({ ...d })),
  };
}

export const FARMER_HAT_COSMETICS: readonly FarmerCosmeticDef[] = [
  {
    id: 'hat_straw',
    slot: 'hat',
    label: 'Classic Straw Hat',
    primaryHex: '#f7d254',
    secondaryHex: '#d92b24',
    unlockHint: 'Starter Gear',
    starter: true,
  },
  {
    id: 'hat_cobalt',
    slot: 'hat',
    label: 'Skyline Gardener',
    primaryHex: '#38bdf8',
    secondaryHex: '#1e3a8a',
    unlockHint: 'Reach Farm Level 3',
    requiredLevel: 3,
  },
  {
    id: 'hat_emerald',
    slot: 'hat',
    label: 'Emerald Sun Hat',
    primaryHex: '#22c55e',
    secondaryHex: '#14532d',
    unlockHint: 'Mystery Crate (Rare)',
    cosmeticKey: 'cosmetic_emerald_hat',
  },
  {
    id: 'hat_crimson',
    slot: 'hat',
    label: 'Crimson Barn Cap',
    primaryHex: '#ef4444',
    secondaryHex: '#7f1d1d',
    unlockHint: 'Mystery Crate (Epic)',
    cosmeticKey: 'cosmetic_crimson_hat',
  },
  {
    id: 'hat_royal',
    slot: 'hat',
    label: 'Royal Harvest Crown',
    primaryHex: '#a855f7',
    secondaryHex: '#facc15',
    unlockHint: '7-Day Login Streak',
    cosmeticKey: 'cosmetic_royal_hat',
  },
  {
    id: 'hat_master_straw',
    slot: 'hat',
    label: 'Golden Straw Hat',
    primaryHex: '#fde047',
    secondaryHex: '#b45309',
    unlockHint: 'Master Planter Achievement',
    cosmeticKey: 'cosmetic_straw_hat',
  },
];

export const FARMER_SHIRT_COSMETICS: readonly FarmerCosmeticDef[] = [
  {
    id: 'shirt_blue',
    slot: 'shirt',
    label: 'Classic Overalls',
    primaryHex: '#63c5f2',
    secondaryHex: '#3b6ca8',
    unlockHint: 'Starter Gear',
    starter: true,
  },
  {
    id: 'shirt_sage',
    slot: 'shirt',
    label: 'Sage Meadow Shirt',
    primaryHex: '#86efac',
    secondaryHex: '#166534',
    unlockHint: 'Reach Farm Level 2',
    requiredLevel: 2,
  },
  {
    id: 'shirt_amber',
    slot: 'shirt',
    label: 'Amber Harvest Coat',
    primaryHex: '#fdba74',
    secondaryHex: '#9a3412',
    unlockHint: 'Harvest Legend Achievement',
    cosmeticKey: 'cosmetic_amber_shirt',
  },
  {
    id: 'shirt_gold',
    slot: 'shirt',
    label: 'Golden Valley Overall',
    primaryHex: '#fde047',
    secondaryHex: '#ca8a04',
    unlockHint: 'Level 10 Achievement',
    cosmeticKey: 'cosmetic_gold_overall',
  },
];

export function sanitizeFarmSign(raw: string): string {
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return DEFAULT_FARM_SIGN_TEXT;
  return cleaned.slice(0, FARM_SIGN_MAX_LENGTH);
}

export function isCosmeticUnlocked(
  def: FarmerCosmeticDef,
  unlockedCosmeticIds: readonly string[],
  level: number,
): boolean {
  if (def.starter) return true;
  if (def.requiredLevel !== undefined && level >= def.requiredLevel) return true;
  if (def.cosmeticKey && unlockedCosmeticIds.includes(def.cosmeticKey)) return true;
  return unlockedCosmeticIds.includes(def.id);
}

export function evaluateFarmerCosmeticsSnapshot(
  equippedHatId: string,
  equippedShirtId: string,
  farmSignText: string,
  unlockedCosmeticIds: readonly string[],
  level: number,
): FarmerCosmeticsSnapshot {
  const hats = FARMER_HAT_COSMETICS.map((def) => ({
    ...def,
    unlocked: isCosmeticUnlocked(def, unlockedCosmeticIds, level),
  }));
  const shirts = FARMER_SHIRT_COSMETICS.map((def) => ({
    ...def,
    unlocked: isCosmeticUnlocked(def, unlockedCosmeticIds, level),
  }));

  const validHat = hats.find((h) => h.id === equippedHatId && h.unlocked);
  const validShirt = shirts.find((s) => s.id === equippedShirtId && s.unlocked);

  return {
    equippedHatId: validHat ? validHat.id : DEFAULT_HAT_ID,
    equippedShirtId: validShirt ? validShirt.id : DEFAULT_SHIRT_ID,
    farmSignText: sanitizeFarmSign(farmSignText),
    hats,
    shirts,
  };
}
