import type {
  AnimalPenSnapshot,
  BuildingSnapshot,
  HarvestWheelSegmentDef,
  HarvestWheelSnapshot,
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
