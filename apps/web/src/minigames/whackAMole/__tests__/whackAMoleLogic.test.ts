import { describe, expect, it } from 'vitest';
import {
  MOLE_COUNTDOWN_S,
  MOLE_HOLE_COUNT,
  MOLE_ROUND_DURATION_S,
  createMoleHoleCoords,
  getMoleHitPoints,
  getWhackDifficultyAt,
} from '../whackAMoleLogic.js';

describe('whackAMoleLogic', () => {
  it('defines expected round, countdown, and hole constants', () => {
    expect(MOLE_ROUND_DURATION_S).toBe(30);
    expect(MOLE_COUNTDOWN_S).toBe(3);
    expect(MOLE_HOLE_COUNT).toBe(9);
  });

  it('ramps speed and mole density up while shortening spawn and stay timers over 30s', () => {
    const start = getWhackDifficultyAt(0);
    const mid = getWhackDifficultyAt(15);
    const end = getWhackDifficultyAt(30);

    expect(start.speedMultiplier).toBe(1);
    expect(mid.speedMultiplier).toBeGreaterThan(start.speedMultiplier);
    expect(end.speedMultiplier).toBeGreaterThan(mid.speedMultiplier);
    expect(end.speedMultiplier).toBeCloseTo(2.35, 4);

    expect(mid.spawnIntervalS).toBeLessThan(start.spawnIntervalS);
    expect(end.spawnIntervalS).toBeLessThan(mid.spawnIntervalS);

    expect(mid.stayDurationS).toBeLessThan(start.stayDurationS);
    expect(end.stayDurationS).toBeLessThan(mid.stayDurationS);

    expect(end.maxActiveMoles).toBeGreaterThan(start.maxActiveMoles);
    expect(end.goldenChance).toBeGreaterThan(start.goldenChance);

    // Clamps outside [0, 30]
    expect(getWhackDifficultyAt(-5)).toEqual(start);
    expect(getWhackDifficultyAt(120)).toEqual(end);
  });

  it('creates 9 distinct 3x3 hole coordinates inside the garden bed', () => {
    const holes = createMoleHoleCoords();
    expect(holes).toHaveLength(9);
    const seen = new Set<string>();
    for (const h of holes) {
      expect(h.x).toBeGreaterThanOrEqual(-3.5);
      expect(h.x).toBeLessThanOrEqual(3.5);
      expect(h.z).toBeGreaterThanOrEqual(-3.5);
      expect(h.z).toBeLessThanOrEqual(3.5);
      const key = `${h.x},${h.z}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  it('awards 1 point for normal moles and 2 points for golden moles', () => {
    expect(getMoleHitPoints('normal')).toBe(1);
    expect(getMoleHitPoints('golden')).toBe(2);
  });
});
