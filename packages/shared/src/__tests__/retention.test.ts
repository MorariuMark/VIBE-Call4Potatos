import { describe, expect, it } from 'vitest';
import {
  HARVEST_WHEEL_FREE_COOLDOWN_SECONDS,
  HARVEST_WHEEL_MAX_AD_SPINS_PER_DAY,
  HARVEST_WHEEL_MAX_WATER_EV,
  HARVEST_WHEEL_SEGMENTS,
  MYSTERY_CRATE_DROPS,
  MYSTERY_CRATE_PITY_THRESHOLD,
  calculateWheelWaterEv,
  computeOfflineSummary,
  evaluateFarmerCosmeticsSnapshot,
  evaluateHarvestWheelStatus,
  pickCrateDrop,
  pickWheelSegment,
  sanitizeFarmSign,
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

describe('Retention S7.3 Mystery Crates math', () => {
  it('enforces weights sum to 100 and guarantees rare/epic on the 15th crate', () => {
    const totalWeight = MYSTERY_CRATE_DROPS.reduce((sum, d) => sum + d.weight, 0);
    expect(totalWeight).toBe(100);

    // Roll 0 normally selects common wheat seeds
    const normal = pickCrateDrop(0, 0);
    expect(normal.pityTriggered).toBe(false);
    expect(normal.drop.rarity).toBe('common');

    // On crate 15 (pityCounter = 14), roll 0 is forced into rare/epic pool
    const pity = pickCrateDrop(0, MYSTERY_CRATE_PITY_THRESHOLD - 1);
    expect(pity.pityTriggered).toBe(true);
    expect(['rare', 'epic']).toContain(pity.drop.rarity);
  });
});

describe('Retention S7.4 Farmer Cosmetics & Farm Sign', () => {
  it('sanitizes farm sign length/whitespace and resolves unlocked cosmetics', () => {
    expect(sanitizeFarmSign('   ')).toBe('Valley Homestead');
    expect(sanitizeFarmSign('  Sunny\n  Acres Farm Steadship Extra  ')).toBe(
      'Sunny Acres Farm Steadsh',
    );

    const lv1 = evaluateFarmerCosmeticsSnapshot('hat_cobalt', 'shirt_sage', 'My Farm', [], 1);
    expect(lv1.equippedHatId).toBe('hat_straw');
    expect(lv1.equippedShirtId).toBe('shirt_blue');
    expect(lv1.farmSignText).toBe('My Farm');

    const lv3 = evaluateFarmerCosmeticsSnapshot(
      'hat_cobalt',
      'shirt_sage',
      'Clover Ridge',
      ['cosmetic_emerald_hat'],
      3,
    );
    expect(lv3.equippedHatId).toBe('hat_cobalt');
    expect(lv3.equippedShirtId).toBe('shirt_sage');
    expect(lv3.hats.find((h) => h.id === 'hat_emerald')?.unlocked).toBe(true);
  });
});
