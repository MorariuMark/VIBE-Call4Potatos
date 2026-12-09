import { describe, expect, it } from 'vitest';
import {
  BUCKET_WIDTH_PCT,
  RAIN_ROUND_DURATION_S,
  createInitialRainCatcherState,
  moveBucket,
  spawnRainDrop,
  stepRainState,
} from '../rainCatcherLogic.js';

describe('Rain Catcher deterministic logic (S5.1)', () => {
  it('clamps bucket movement cleanly within playfield bounds', () => {
    let st = createInitialRainCatcherState();
    st = moveBucket(st, -20);
    expect(st.bucketXPct).toBe(BUCKET_WIDTH_PCT / 2);
    st = moveBucket(st, 120);
    expect(st.bucketXPct).toBe(100 - BUCKET_WIDTH_PCT / 2);
  });

  it('awards points for blue/golden drops and floors mud penalty at zero', () => {
    let st = createInitialRainCatcherState();
    st = moveBucket(st, 50);
    st = spawnRainDrop(st, 50, 'mud', 90);
    st = stepRainState(st, 0.95).next;
    expect(st.score).toBe(0);
    expect(st.caughtMud).toBe(1);

    st = spawnRainDrop(st, 50, 'golden', 90);
    const goldenStep = stepRainState(st, 0.95);
    expect(goldenStep.events[0]?.delta).toBe(3);
    expect(goldenStep.next.score).toBe(3);

    let streak = goldenStep.next;
    streak = spawnRainDrop(streak, 50, 'blue', 90);
    streak = stepRainState(streak, 0.95).next;
    expect(streak.score).toBe(4);
    expect(streak.combo).toBe(2);
  });

  it('tracks elapsed time up to 10s round cap', () => {
    let st = createInitialRainCatcherState();
    for (let i = 0; i < 12; i++) {
      st = stepRainState(st, 1).next;
    }
    expect(st.elapsedSec).toBe(RAIN_ROUND_DURATION_S);
  });
});
