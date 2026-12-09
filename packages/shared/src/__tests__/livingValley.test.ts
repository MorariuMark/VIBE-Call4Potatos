import { describe, expect, it } from 'vitest';
import {
  MAX_FARM_BEAUTY_XP_PCT,
  applyBeautyXpBonus,
  calculateFarmBeauty,
  calculateStandPriceBounds,
  calculateStandSaleSeconds,
} from '../index.js';

describe('Living Valley S6.1 Farm Beauty & Scarecrow math', () => {
  it('computes Farm Beauty score, scarecrow count, and caps XP bonus at +10%', () => {
    expect(calculateFarmBeauty([{ kind: 'dirt_plot' }])).toEqual({
      beautyScore: 0,
      xpBonusPct: 0,
      scarecrowCount: 0,
    });

    const sample = calculateFarmBeauty([
      { kind: 'decor_stone_lantern' }, // 5 -> +1%
      { kind: 'decor_scarecrow' }, // 6 -> total 11 -> +2%
      { kind: 'decor_fountain' }, // 12 -> total 23 -> +4%
    ]);
    expect(sample.beautyScore).toBe(23);
    expect(sample.xpBonusPct).toBe(4);
    expect(sample.scarecrowCount).toBe(1);

    const capped = calculateFarmBeauty(
      Array.from({ length: 10 }, () => ({ kind: 'decor_fountain' as const })),
    );
    expect(capped.beautyScore).toBe(120);
    expect(capped.xpBonusPct).toBe(MAX_FARM_BEAUTY_XP_PCT);

    expect(applyBeautyXpBonus(20, 0)).toBe(20);
    expect(applyBeautyXpBonus(20, 10)).toBe(22);
    expect(applyBeautyXpBonus(20, 99)).toBe(22);
  });

  it('computes +-50% Roadside Stand price bounds and deterministic sale duration (S6.3)', () => {
    expect(calculateStandPriceBounds(10)).toEqual({ min: 5, max: 15 });
    expect(calculateStandPriceBounds(1)).toEqual({ min: 1, max: 2 });
    expect(calculateStandSaleSeconds(5, 10)).toBe(90);
    expect(calculateStandSaleSeconds(10, 10)).toBe(180);
    expect(calculateStandSaleSeconds(15, 10)).toBe(360);
  });
});
