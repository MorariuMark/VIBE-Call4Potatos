import { CROP_CONFIGS } from './economy.js';
import { getItemDef } from './items.js';
import { getRecursiveEmbeddedWater } from './production.js';
import type { CropId } from './types.js';

export const ORDER_BOARD_MIN_SLOTS = 6;
export const ORDER_BOARD_MAX_SLOTS = 9;
export const ORDER_BOARD_PREMIUM_COUNT = 2;
export const PREMIUM_ORDER_MAX_GOLD_PER_WATER = 2.05;

export const BOAT_CONTRACT_DURATION_SECONDS = 7 * 24 * 3600;
export const BOAT_RETURN_COOLDOWN_SECONDS = 4 * 3600;

export const ORDER_BUYER_NAMES = [
  'Valley Bakery',
  'Roadside Inn',
  'Miller Guild',
  'Harbor Cafe',
  'Town Grocer',
  'Orchard Pantry',
  'Meadow Kitchen',
  'Village Market',
  'Hilltop Tavern',
] as const;

export const BOAT_CONTRACT_TITLES = [
  'River Harbor Charter',
  'Downstream Merchant Barge',
  'Capital Market Freight',
  'Coastal Cannery Shipment',
] as const;

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export function getOrderBoardSlotCount(level: number): number {
  return Math.min(
    ORDER_BOARD_MAX_SLOTS,
    Math.max(ORDER_BOARD_MIN_SLOTS, ORDER_BOARD_MIN_SLOTS + Math.floor((Math.max(1, level) - 1) / 2)),
  );
}

export function getBoatCrateCount(level: number): number {
  if (level >= 6) return 5;
  if (level >= 3) return 4;
  return 3;
}

export function getItemEmbeddedWater(itemKey: string): number {
  return getRecursiveEmbeddedWater(itemKey);
}

export function getItemBaseValues(itemKey: string): {
  bucksPerUnit: number;
  goldPerUnit: number;
  embeddedWaterPerUnit: number;
  label: string;
  cropId: CropId | null;
} {
  if (itemKey === 'wood') {
    return {
      bucksPerUnit: 3,
      goldPerUnit: 0,
      embeddedWaterPerUnit: 0,
      label: 'Wood',
      cropId: null,
    };
  }
  const def = getItemDef(itemKey);
  if (def) {
    const cropId = itemKey.startsWith('crop:') ? (itemKey.slice(5) as CropId) : null;
    return {
      bucksPerUnit: def.sellBucksPerUnit,
      goldPerUnit: def.sellGoldPerUnit,
      embeddedWaterPerUnit: getRecursiveEmbeddedWater(itemKey),
      label: def.name,
      cropId,
    };
  }
  if (itemKey.startsWith('crop:')) {
    const cropId = itemKey.slice(5) as CropId;
    const crop = CROP_CONFIGS[cropId];
    if (crop) {
      return {
        bucksPerUnit: crop.sellBucksPerUnit,
        goldPerUnit: crop.sellGoldPerUnit,
        embeddedWaterPerUnit: getItemEmbeddedWater(itemKey),
        label: crop.name,
        cropId,
      };
    }
  }
  return {
    bucksPerUnit: 1,
    goldPerUnit: 0,
    embeddedWaterPerUnit: 0,
    label: itemKey,
    cropId: null,
  };
}

export function calculateOrderRewards(
  items: Array<{ itemKey: string; requiredQty: number }>,
  isPremium: boolean,
): {
  embeddedWater: number;
  rewardBucks: number;
  rewardGold: number;
  rewardXp: number;
} {
  let embeddedWater = 0;
  let baseBucks = 0;
  let baseGold = 0;
  let totalUnits = 0;

  for (const item of items) {
    const qty = Math.max(0, Math.floor(item.requiredQty));
    const vals = getItemBaseValues(item.itemKey);
    embeddedWater += qty * vals.embeddedWaterPerUnit;
    baseBucks += qty * vals.bucksPerUnit;
    baseGold += qty * vals.goldPerUnit;
    totalUnits += qty;
  }

  const cleanEmbeddedWater = round4(embeddedWater);

  if (!isPremium) {
    return {
      embeddedWater: cleanEmbeddedWater,
      rewardGold: 0,
      rewardBucks: Math.max(10, Math.round(baseBucks * 1.32)),
      rewardXp: Math.max(12, Math.round(totalUnits * 5 + items.length * 8)),
    };
  }

  const maxGoldFromWater = cleanEmbeddedWater * PREMIUM_ORDER_MAX_GOLD_PER_WATER;
  return {
    embeddedWater: cleanEmbeddedWater,
    rewardGold: round4(Math.min(baseGold * 1.05, maxGoldFromWater)),
    rewardBucks: Math.max(6, Math.round(baseBucks * 0.55)),
    rewardXp: Math.max(18, Math.round(totalUnits * 6 + items.length * 10)),
  };
}

export function calculateBoatContractRewards(
  crates: Array<{ itemKey: string; requiredQty: number }>,
): {
  crateRewards: Array<{ crateRewardBucks: number; crateRewardXp: number }>;
  embeddedWater: number;
  completionBonusBucks: number;
  completionBonusGold: number;
  completionBonusXp: number;
} {
  let totalEmbeddedWater = 0;
  let totalBaseBucks = 0;
  let totalBaseGold = 0;
  let totalUnits = 0;

  const crateRewards = crates.map((crate) => {
    const qty = Math.max(0, Math.floor(crate.requiredQty));
    const vals = getItemBaseValues(crate.itemKey);
    const crateBaseBucks = qty * vals.bucksPerUnit;
    totalEmbeddedWater += qty * vals.embeddedWaterPerUnit;
    totalBaseBucks += crateBaseBucks;
    totalBaseGold += qty * vals.goldPerUnit;
    totalUnits += qty;

    return {
      crateRewardBucks: Math.max(15, Math.round(crateBaseBucks * 0.95)),
      crateRewardXp: Math.max(15, Math.round(qty * 4 + 10)),
    };
  });

  const cleanEmbeddedWater = round4(totalEmbeddedWater);
  const maxGoldFromWater = cleanEmbeddedWater * PREMIUM_ORDER_MAX_GOLD_PER_WATER;

  return {
    crateRewards,
    embeddedWater: cleanEmbeddedWater,
    completionBonusBucks: Math.max(40, Math.round(totalBaseBucks * 0.45)),
    completionBonusGold: round4(Math.min(totalBaseGold * 1.06, maxGoldFromWater)),
    completionBonusXp: Math.max(40, Math.round(totalUnits * 5 + crates.length * 18)),
  };
}
