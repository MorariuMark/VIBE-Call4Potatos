import { describe, expect, it } from 'vitest';
import {
  HARVEST_WHEEL_FREE_COOLDOWN_SECONDS,
  HARVEST_WHEEL_MAX_AD_SPINS_PER_DAY,
  HARVEST_WHEEL_MAX_WATER_EV,
  HARVEST_WHEEL_SEGMENTS,
  calculateWheelWaterEv,
  computeOfflineSummary,
  evaluateHarvestWheelStatus,
  pickWheelSegment,
} from '../index.js';

describe('Retention S7.1 Offline Summary math', () => {
  const baseInput = {
    plots: [
      {
        plotId: 'plot_1',
        gridX: 0,
        gridZ: 0,
        cropId: 'wheat' as const,
        plantedAtMs: 0,
        wateredAtMs: 0,
        waterSpent: 1,
        stage: 'mature' as const,
        matureAtMs: 60_000,
        witherAtMs: 500_000,
        progress: 1,
        remainingSeconds: 0,
      },
    ],
    buildings: [
      {
        kind: 'bakery' as const,
        built: true,
        queueSlots: 2,
        jobs: [
          {
            id: 'j1',
            buildingKind: 'bakery' as const,
            recipeId: 'rec_country_bread',
            outputItemKey: 'crafted:country_bread',
            outputQty: 1,
            startedAtMs: 0,
            completesAtMs: 1000,
            status: 'ready' as const,
            remainingSeconds: 0,
          },
        ],
      },
    ],
    animalPens: [],
    orchardTrees: [],
    roadsideStand: [
      {
        slotIndex: 0,
        itemKey: 'crop:wheat',
        quantity: 3,
        pricePerUnitBucks: 5,
        totalBucks: 15,
        listedAtMs: 0,
        sellsAtMs: 1000,
        status: 'sold' as const,
        remainingSeconds: 0,
      },
    ],
    rainBarrel: {
      tier: 1,
      maxTier: 5,
      storedWater: 1.5,
      capacity: 3,
      regenSecondsPerWater: 600,
      secondsToNextWater: 300,
      nextUpgradeCostBucks: 150,
      nextUpgradeCostWood: 25,
    },
  };

  it('returns null below 5 minutes and computes complete digest at >= 5 minutes', () => {
    const t0 = 1_700_000_000_000;
    expect(computeOfflineSummary(baseInput, t0, t0 + 299_000)).toBeNull();

    const digest = computeOfflineSummary(baseInput, t0, t0 + 600_000);
    expect(digest).toEqual({
      awaySeconds: 600,
      cropsMatured: 1,
      cropsWithered: 0,
      productionReady: 1,
      animalsReady: 0,
      animalsDormant: 0,
      orchardReady: 0,
      standSoldCount: 1,
      standSoldBucks: 15,
      rainBarrelStoredWater: 1.5,
      rainBarrelCapacity: 3,
    });
  });
});

describe('Retention S7.2 Harvest Wheel math', () => {
  it('enforces weights sum to 100 and water EV <= 60% of Tier-1 cap', () => {
    const totalWeight = HARVEST_WHEEL_SEGMENTS.reduce((sum, s) => sum + s.weight, 0);
    expect(totalWeight).toBe(100);
    const ev = calculateWheelWaterEv();
    expect(ev).toBeGreaterThan(0);
    expect(ev).toBeLessThanOrEqual(HARVEST_WHEEL_MAX_WATER_EV);

    expect(pickWheelSegment(0).id).toBe('wheel_water_small');
    expect(pickWheelSegment(99).id).toBe('wheel_water_jackpot');
  });

  it('evaluates 4h free cooldown and daily 3-ad cap', () => {
    const t0 = 1_700_000_000_000;
    const initial = evaluateHarvestWheelStatus(null, 0, t0);
    expect(initial.freeReady).toBe(true);
    expect(initial.adSpinsRemaining).toBe(HARVEST_WHEEL_MAX_AD_SPINS_PER_DAY);

    const cooled = evaluateHarvestWheelStatus(t0, 2, t0 + 1000);
    expect(cooled.freeReady).toBe(false);
    expect(cooled.freeRemainingSeconds).toBe(HARVEST_WHEEL_FREE_COOLDOWN_SECONDS - 1);
    expect(cooled.adSpinsRemaining).toBe(1);

    const readyAgain = evaluateHarvestWheelStatus(
      t0,
      3,
      t0 + HARVEST_WHEEL_FREE_COOLDOWN_SECONDS * 1000,
    );
    expect(readyAgain.freeReady).toBe(true);
    expect(readyAgain.adSpinsRemaining).toBe(0);
  });
});
