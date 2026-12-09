import { describe, expect, it } from 'vitest';
import {
  PUMP_ROUND_DURATION_S,
  createInitialWellPumpState,
  evaluatePumpStrike,
  stepPumpNeedle,
} from '../wellPumpLogic.js';

describe('Well Pump Rhythm deterministic logic (S5.2)', () => {
  it('bounces needle cleanly between 0 and 100 and caps elapsed time at 10s', () => {
    let st = createInitialWellPumpState();
    st = stepPumpNeedle(st, 1.2);
    expect(st.needlePct).toBeLessThanOrEqual(100);
    expect(st.needlePct).toBeGreaterThanOrEqual(0);
    expect(st.direction).toBe(-1);

    for (let i = 0; i < 12; i++) {
      st = stepPumpNeedle(st, 1);
    }
    expect(st.elapsedSec).toBe(PUMP_ROUND_DURATION_S);
  });

  it('scores perfect center strikes, good sweet-spot hits, and resets streak on miss', () => {
    const center = { ...createInitialWellPumpState(), needlePct: 50 };
    const perfect = evaluatePumpStrike(center);
    expect(perfect.grade).toBe('perfect');
    expect(perfect.delta).toBe(3);
    expect(perfect.next.streak).toBe(1);

    const edge = { ...perfect.next, needlePct: 40 };
    const good = evaluatePumpStrike(edge);
    expect(good.grade).toBe('good');
    expect(good.delta).toBe(2);
    expect(good.next.streak).toBe(2);

    const missState = { ...good.next, needlePct: 10 };
    const missed = evaluatePumpStrike(missState);
    expect(missed.grade).toBe('miss');
    expect(missed.delta).toBe(0);
    expect(missed.next.streak).toBe(0);
    expect(missed.next.bestStreak).toBe(2);
  });
});
