import type {
  AnimalPenSnapshot,
  BuildingSnapshot,
  OfflineSummarySnapshot,
  OrchardTreeSnapshot,
  PlotSnapshot,
  RainBarrelSnapshot,
  RoadsideListingSnapshot,
} from './types.js';

export const OFFLINE_SUMMARY_MIN_AWAY_SECONDS = 300; // 5 minutes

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
