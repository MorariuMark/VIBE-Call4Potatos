export const PUMP_ROUND_DURATION_S = 10;
export const SWEET_SPOT_MIN = 38;
export const SWEET_SPOT_MAX = 62;
export const GOLDEN_CORE_MIN = 46;
export const GOLDEN_CORE_MAX = 54;

export interface WellPumpState {
  needlePct: number;
  direction: 1 | -1;
  speedPctPerSec: number;
  score: number;
  streak: number;
  bestStreak: number;
  elapsedSec: number;
  perfectHits: number;
  goodHits: number;
  misses: number;
}

export type PumpStrikeGrade = 'perfect' | 'good' | 'miss';

export function createInitialWellPumpState(): WellPumpState {
  return {
    needlePct: 12,
    direction: 1,
    speedPctPerSec: 95,
    score: 0,
    streak: 0,
    bestStreak: 0,
    elapsedSec: 0,
    perfectHits: 0,
    goodHits: 0,
    misses: 0,
  };
}

export function stepPumpNeedle(state: WellPumpState, dtSec: number): WellPumpState {
  let nextNeedle = state.needlePct + state.direction * state.speedPctPerSec * dtSec;
  let nextDir = state.direction;

  if (nextNeedle >= 100) {
    nextNeedle = Math.max(0, 200 - nextNeedle);
    nextDir = -1;
  } else if (nextNeedle <= 0) {
    nextNeedle = Math.min(100, -nextNeedle);
    nextDir = 1;
  }

  return {
    ...state,
    needlePct: nextNeedle,
    direction: nextDir,
    elapsedSec: Math.min(PUMP_ROUND_DURATION_S, state.elapsedSec + dtSec),
  };
}

export function evaluatePumpStrike(state: WellPumpState): {
  next: WellPumpState;
  grade: PumpStrikeGrade;
  delta: number;
} {
  const pos = state.needlePct;
  if (pos >= GOLDEN_CORE_MIN && pos <= GOLDEN_CORE_MAX) {
    const streak = state.streak + 1;
    return {
      grade: 'perfect',
      delta: 3,
      next: {
        ...state,
        score: state.score + 3,
        streak,
        bestStreak: Math.max(state.bestStreak, streak),
        perfectHits: state.perfectHits + 1,
        speedPctPerSec: Math.min(155, state.speedPctPerSec + 4),
      },
    };
  }

  if (pos >= SWEET_SPOT_MIN && pos <= SWEET_SPOT_MAX) {
    const streak = state.streak + 1;
    return {
      grade: 'good',
      delta: 2,
      next: {
        ...state,
        score: state.score + 2,
        streak,
        bestStreak: Math.max(state.bestStreak, streak),
        goodHits: state.goodHits + 1,
        speedPctPerSec: Math.min(155, state.speedPctPerSec + 2),
      },
    };
  }

  return {
    grade: 'miss',
    delta: 0,
    next: {
      ...state,
      streak: 0,
      misses: state.misses + 1,
    },
  };
}
