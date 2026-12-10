import { describe, expect, it } from 'vitest';
import {
  FISHING_CATCH_TABLE,
  FISHING_COOLDOWN_SECONDS,
  FISHING_DAILY_CAP,
  WEEK_MS,
  evaluateFishingStatus,
  evaluateSeasonalEventStatus,
  pickFishingCatch,
} from '../index.js';

describe('Stretch S9.6 Dock Fishing & Seasonal Event math', () => {
  it('verifies fishing catch table sums to 100 and timing boosts Bucks/XP within 1.5x cap', () => {
    const sum = FISHING_CATCH_TABLE.reduce((acc, c) => acc + c.weight, 0);
    expect(sum).toBe(100);

    const low = pickFishingCatch(0, 0);
    const high = pickFishingCatch(0, 100);
    expect(low.catchItem.id).toBe('river_perch');
    expect(high.bucksGained).toBe(Math.round(low.catchItem.baseBucks * 1.5));

    const t0 = 1_700_000_000_000;
    expect(evaluateFishingStatus(t0, 0, t0 + 1000).ready).toBe(false);
    expect(
      evaluateFishingStatus(t0, 0, t0 + FISHING_COOLDOWN_SECONDS * 1000).ready,
    ).toBe(true);
    expect(
      evaluateFishingStatus(t0 - 60_000, FISHING_DAILY_CAP, t0).ready,
    ).toBe(false);
  });

  it('rotates 7-day seasonal themes weekly cleanly', () => {
    const t0 = 1_700_000_000_000;
    const s1 = evaluateSeasonalEventStatus(10, [0], t0);
    const s2 = evaluateSeasonalEventStatus(0, [], t0 + WEEK_MS);
    expect(s1.weekKey).not.toBe(s2.weekKey);
    expect(s1.themeId).not.toBe(s2.themeId);
    expect(s1.tiers[0]?.claimed).toBe(true);
    expect(s1.tiers[1]?.claimed).toBe(false);
  });
});
