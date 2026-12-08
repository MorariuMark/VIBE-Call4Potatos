export const CROW_ROUND_DURATION_S = 30;
export const CROW_COUNTDOWN_S = 3;
export const RIFLE_MAX_AMMO = 10;
export const RIFLE_RELOAD_DURATION_S = 1.1;
export const PUMPKIN_COUNT = 6;

export interface DifficultyState {
  speedMultiplier: number;
  spawnIntervalS: number;
  maxActiveCrows: number;
}

export interface RifleState {
  ammo: number;
  reloading: boolean;
  reloadRemainingS: number;
}

export type PumpkinStateKind = 'ground' | 'carried' | 'falling' | 'stolen';

export interface PumpkinSlot {
  id: number;
  x: number;
  z: number;
  y: number;
  state: PumpkinStateKind;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Computes progressive crow speed and spawn pressure across the 30-second round.
 * Crows start slow and accelerate smoothly to 2.45x speed by the final second.
 */
export function getDifficultyAt(elapsedS: number): DifficultyState {
  const p = clamp(elapsedS / CROW_ROUND_DURATION_S, 0, 1);
  return {
    speedMultiplier: 1.0 + p * 1.45,
    spawnIntervalS: 1.55 - p * 0.92,
    maxActiveCrows: Math.round(3 + p * 4),
  };
}

export function createRifleState(): RifleState {
  return {
    ammo: RIFLE_MAX_AMMO,
    reloading: false,
    reloadRemainingS: 0,
  };
}

export function tryFireRifle(state: RifleState): {
  fired: boolean;
  autoReloadStarted: boolean;
  next: RifleState;
} {
  if (state.reloading || state.ammo <= 0) {
    return { fired: false, autoReloadStarted: false, next: state };
  }

  const nextAmmo = state.ammo - 1;
  if (nextAmmo === 0) {
    return {
      fired: true,
      autoReloadStarted: true,
      next: {
        ammo: 0,
        reloading: true,
        reloadRemainingS: RIFLE_RELOAD_DURATION_S,
      },
    };
  }

  return {
    fired: true,
    autoReloadStarted: false,
    next: {
      ammo: nextAmmo,
      reloading: false,
      reloadRemainingS: 0,
    },
  };
}

export function startReload(state: RifleState): {
  started: boolean;
  next: RifleState;
} {
  if (state.reloading || state.ammo >= RIFLE_MAX_AMMO) {
    return { started: false, next: state };
  }

  return {
    started: true,
    next: {
      ammo: state.ammo,
      reloading: true,
      reloadRemainingS: RIFLE_RELOAD_DURATION_S,
    },
  };
}

export function tickRifle(
  state: RifleState,
  dt: number,
): { completed: boolean; next: RifleState } {
  if (!state.reloading) {
    return { completed: false, next: state };
  }

  const rem = state.reloadRemainingS - Math.max(0, dt);
  if (rem <= 0) {
    return {
      completed: true,
      next: {
        ammo: RIFLE_MAX_AMMO,
        reloading: false,
        reloadRemainingS: 0,
      },
    };
  }

  return {
    completed: false,
    next: {
      ammo: state.ammo,
      reloading: true,
      reloadRemainingS: rem,
    },
  };
}

/**
 * Six well-spaced pumpkin positions across the central tilled field visible to the FPS camera.
 */
export function createInitialPumpkins(): PumpkinSlot[] {
  const coords: Array<[number, number]> = [
    [-5.8, -8.2],
    [0.2, -7.8],
    [5.8, -8.5],
    [-4.2, -13.2],
    [1.6, -13.8],
    [6.4, -12.8],
  ];
  return coords.map(([x, z], idx) => ({
    id: idx,
    x,
    z,
    y: 0,
    state: 'ground',
  }));
}
