import { describe, expect, it } from 'vitest';
import {
  RAINSTORM_MAX_STACK_SECONDS,
  RAINSTORM_SPEED_MULTIPLIER,
  effectiveElapsedMs,
  effectiveRemainingRealSeconds,
  evaluateOrchardTreeState,
  evaluatePlotState,
  evaluateRainstormBoostStatus,
  findCompletionRealMs,
  mergeBoostWindows,
} from '../index.js';

describe('Rainstorm 20x boost window math (S5.4)', () => {
  const t0 = 1_700_000_000_000;

  it('merges overlapping windows and computes exact effective elapsed time', () => {
    const merged = mergeBoostWindows([
      { startMs: t0, endMs: t0 + 1800_000, multiplier: RAINSTORM_SPEED_MULTIPLIER },
      { startMs: t0 + 1800_000, endMs: t0 + 3600_000, multiplier: RAINSTORM_SPEED_MULTIPLIER },
      { startMs: t0 + 500, endMs: t0 + 1000, multiplier: 20 },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toEqual({ startMs: t0, endMs: t0 + 3600_000, multiplier: 20 });

    // 3 real seconds inside a 20x window equals 60 effective seconds
    expect(effectiveElapsedMs(t0, t0 + 3000, merged)).toBe(60_000);

    // Partial window: 20s unboosted + 2s boosted = 20s + 40s = 60s
    const partialWin = [{ startMs: t0 + 20_000, endMs: t0 + 50_000, multiplier: 20 }];
    expect(effectiveElapsedMs(t0, t0 + 22_000, partialWin)).toBe(60_000);
    expect(findCompletionRealMs(t0, 60_000, partialWin)).toBe(t0 + 22_000);
    expect(effectiveRemainingRealSeconds(t0, 60_000, t0, partialWin)).toBe(22);
  });

  it('accelerates watered Wheat to 3s maturity while preserving real-clock wither grace', () => {
    const win = [{ startMs: t0, endMs: t0 + 1800_000, multiplier: 20 }];
    const mid = evaluatePlotState({ cropId: 'wheat', plantedAtMs: t0, wateredAtMs: t0 }, t0 + 1500, win);
    expect(mid.stage).toBe('planted_wet');
    expect(mid.progress).toBeCloseTo(0.5, 4);
    expect(mid.remainingSeconds).toBe(2);

    const mature = evaluatePlotState({ cropId: 'wheat', plantedAtMs: t0, wateredAtMs: t0 }, t0 + 3000, win);
    expect(mature.stage).toBe('mature');
    expect(mature.matureAtMs).toBe(t0 + 3000);

    // Dry wither must NOT accelerate under rainstorm
    const dryNotWithered = evaluatePlotState(
      { cropId: 'wheat', plantedAtMs: t0, wateredAtMs: null },
      t0 + 3600_000,
      win,
    );
    expect(dryNotWithered.stage).toBe('planted_dry');

    // Post-maturity wither remains real-clock 43200s after maturity (NOT /20)
    const stillMature = evaluatePlotState(
      { cropId: 'wheat', plantedAtMs: t0, wateredAtMs: t0 },
      t0 + 3000 + 3600_000,
      win,
    );
    expect(stillMature.stage).toBe('mature');
  });

  it('evaluates orchard trees and Rainstorm snapshot countdowns accurately', () => {
    const win = [{ startMs: t0, endMs: t0 + 1800_000, multiplier: 20 }];
    // 1800s orchard cycle matures in 90 real seconds under 20x
    const ready = evaluateOrchardTreeState('growing', t0 + 1800_000, t0 + 90_000, t0, win);
    expect(ready.status).toBe('ready');
    expect(ready.remainingSeconds).toBe(0);

    const status = evaluateRainstormBoostStatus(win, t0 + 60_000);
    expect(status.active).toBe(true);
    expect(status.multiplier).toBe(20);
    expect(status.remainingSeconds).toBe(1740);
    expect(status.maxStackSeconds).toBe(RAINSTORM_MAX_STACK_SECONDS);
  });
});
