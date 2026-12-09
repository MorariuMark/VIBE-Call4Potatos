export const RAIN_ROUND_DURATION_S = 10;
export const BUCKET_WIDTH_PCT = 18;
export const BUCKET_Y_PCT = 86;

export type RainDropKind = 'blue' | 'golden' | 'mud';

export interface RainDrop {
  id: number;
  xPct: number;
  yPct: number;
  speedPctPerSec: number;
  kind: RainDropKind;
}

export interface RainCatcherState {
  bucketXPct: number;
  score: number;
  combo: number;
  drops: RainDrop[];
  nextDropId: number;
  elapsedSec: number;
  caughtBlue: number;
  caughtGolden: number;
  caughtMud: number;
}

export function createInitialRainCatcherState(): RainCatcherState {
  return {
    bucketXPct: 50,
    score: 0,
    combo: 0,
    drops: [],
    nextDropId: 1,
    elapsedSec: 0,
    caughtBlue: 0,
    caughtGolden: 0,
    caughtMud: 0,
  };
}

export function moveBucket(state: RainCatcherState, nextXPct: number): RainCatcherState {
  const half = BUCKET_WIDTH_PCT / 2;
  const clamped = Math.max(half, Math.min(100 - half, nextXPct));
  return { ...state, bucketXPct: clamped };
}

export function spawnRainDrop(
  state: RainCatcherState,
  xPct: number,
  kind: RainDropKind,
  speedPctPerSec = 52,
): RainCatcherState {
  const clampedX = Math.max(6, Math.min(94, xPct));
  const drop: RainDrop = {
    id: state.nextDropId,
    xPct: clampedX,
    yPct: 0,
    speedPctPerSec,
    kind,
  };
  return {
    ...state,
    drops: [...state.drops, drop],
    nextDropId: state.nextDropId + 1,
  };
}

export function stepRainState(
  state: RainCatcherState,
  dtSec: number,
): {
  next: RainCatcherState;
  events: Array<{ xPct: number; yPct: number; kind: RainDropKind; delta: number }>;
} {
  const events: Array<{ xPct: number; yPct: number; kind: RainDropKind; delta: number }> = [];
  const nextDrops: RainDrop[] = [];
  let score = state.score;
  let combo = state.combo;
  let caughtBlue = state.caughtBlue;
  let caughtGolden = state.caughtGolden;
  let caughtMud = state.caughtMud;

  const halfBucket = BUCKET_WIDTH_PCT / 2 + 2.5;

  for (const d of state.drops) {
    const ny = d.yPct + d.speedPctPerSec * dtSec;
    const hitY = ny >= BUCKET_Y_PCT - 5 && ny <= BUCKET_Y_PCT + 7;
    const hitX = Math.abs(d.xPct - state.bucketXPct) <= halfBucket;

    if (hitY && hitX) {
      if (d.kind === 'blue') {
        combo += 1;
        caughtBlue += 1;
        const delta = combo >= 5 ? 2 : 1;
        score += delta;
        events.push({ xPct: d.xPct, yPct: BUCKET_Y_PCT - 6, kind: 'blue', delta });
      } else if (d.kind === 'golden') {
        combo += 1;
        caughtGolden += 1;
        score += 3;
        events.push({ xPct: d.xPct, yPct: BUCKET_Y_PCT - 6, kind: 'golden', delta: 3 });
      } else {
        combo = 0;
        caughtMud += 1;
        score = Math.max(0, score - 2);
        events.push({ xPct: d.xPct, yPct: BUCKET_Y_PCT - 6, kind: 'mud', delta: -2 });
      }
      continue;
    }

    if (ny > 102) {
      if (d.kind !== 'mud') {
        combo = 0;
      }
      continue;
    }

    nextDrops.push({ ...d, yPct: ny });
  }

  return {
    next: {
      ...state,
      score,
      combo,
      drops: nextDrops,
      elapsedSec: Math.min(RAIN_ROUND_DURATION_S, state.elapsedSec + dtSec),
      caughtBlue,
      caughtGolden,
      caughtMud,
    },
    events,
  };
}
