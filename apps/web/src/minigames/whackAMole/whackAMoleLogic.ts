export const MOLE_ROUND_DURATION_S = 30;
export const MOLE_COUNTDOWN_S = 3;
export const MOLE_HOLE_COUNT = 9;

export type MoleKind = 'normal' | 'golden';

export interface WhackDifficultyState {
  speedMultiplier: number;
  spawnIntervalS: number;
  stayDurationS: number;
  maxActiveMoles: number;
  goldenChance: number;
}

export interface MoleHoleCoord {
  id: number;
  row: number;
  col: number;
  x: number;
  z: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Computes progressive mole speed, spawn frequency, visibility window, and golden odds
 * across the 30-second round.
 */
export function getWhackDifficultyAt(elapsedS: number): WhackDifficultyState {
  const p = clamp(elapsedS / MOLE_ROUND_DURATION_S, 0, 1);
  return {
    speedMultiplier: 1.0 + p * 1.35,
    spawnIntervalS: 1.15 - p * 0.77,
    stayDurationS: 1.45 - p * 0.87,
    maxActiveMoles: Math.round(2 + p * 3),
    goldenChance: 0.08 + p * 0.14,
  };
}

/**
 * Nine mole hole coordinates arranged in a 3x3 garden bed centered near the origin.
 */
export function createMoleHoleCoords(): MoleHoleCoord[] {
  const xs = [-3.2, 0, 3.2];
  const zs = [-3.0, 0, 3.0];
  const coords: MoleHoleCoord[] = [];
  let id = 0;

  for (let row = 0; row < zs.length; row++) {
    for (let col = 0; col < xs.length; col++) {
      coords.push({
        id: id++,
        row,
        col,
        x: xs[col],
        z: zs[row],
      });
    }
  }

  return coords;
}

export function getMoleHitPoints(kind: MoleKind): number {
  return kind === 'golden' ? 2 : 1;
}
