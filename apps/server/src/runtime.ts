import crypto from 'node:crypto';

export interface ServerRuntime {
  now(): number;
  randomInt(minInclusive: number, maxExclusive: number): number;
  randomUUID(): string;
}

export const defaultServerRuntime: ServerRuntime = {
  now: () => Date.now(),
  randomInt: (minInclusive: number, maxExclusive: number) =>
    crypto.randomInt(minInclusive, maxExclusive),
  randomUUID: () => crypto.randomUUID(),
};

export interface SeededServerRuntime extends ServerRuntime {
  setNow(ms: number): void;
  advanceMs(deltaMs: number): void;
}

/**
 * Deterministic runtime (Mulberry32 integer PRNG + controllable clock) for
 * reproducible unit tests and 30-day economy simulations.
 */
export function createSeededRuntime(seed = 1, startMs = 1_700_000_000_000): SeededServerRuntime {
  let state = (seed >>> 0) || 1;
  let currentMs = startMs;
  let uuidCounter = 0;

  const nextUint32 = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };

  return {
    now: () => currentMs,
    setNow: (ms: number) => {
      currentMs = ms;
    },
    advanceMs: (deltaMs: number) => {
      currentMs += deltaMs;
    },
    randomInt: (minInclusive: number, maxExclusive: number): number => {
      const span = maxExclusive - minInclusive;
      if (span <= 0) {
        throw new RangeError(`Invalid randomInt range [${minInclusive}, ${maxExclusive})`);
      }
      return minInclusive + (nextUint32() % span);
    },
    randomUUID: (): string => {
      uuidCounter += 1;
      const hex = uuidCounter.toString(16).padStart(12, '0');
      return `00000000-0000-4000-8000-${hex}`;
    },
  };
}
