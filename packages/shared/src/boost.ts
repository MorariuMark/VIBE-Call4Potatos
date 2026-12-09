import type { BoostWindow, RainstormBoostSnapshot } from './types.js';

export const RAINSTORM_SPEED_MULTIPLIER = 20;
export const RAINSTORM_WINDOW_SECONDS = 1800; // 30 minutes per ad completion
export const RAINSTORM_MAX_STACK_SECONDS = 28_800; // 8 hours maximum cap

/**
 * Normalizes and merges overlapping or adjacent active boost windows into sorted disjoint intervals.
 */
export function mergeBoostWindows(windows: readonly BoostWindow[]): BoostWindow[] {
  const valid = windows
    .filter(
      (w) =>
        Number.isFinite(w.startMs) &&
        Number.isFinite(w.endMs) &&
        Number.isFinite(w.multiplier) &&
        w.endMs > w.startMs &&
        w.multiplier > 1,
    )
    .map((w) => ({
      startMs: Math.floor(w.startMs),
      endMs: Math.floor(w.endMs),
      multiplier: w.multiplier,
    }))
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  const merged: BoostWindow[] = [];
  for (const w of valid) {
    const last = merged[merged.length - 1];
    if (last && w.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, w.endMs);
      last.multiplier = Math.max(last.multiplier, w.multiplier);
    } else {
      merged.push({ ...w });
    }
  }
  return merged;
}

/**
 * Computes effective elapsed milliseconds between startMs and endMs accounting for boost windows.
 */
export function effectiveElapsedMs(
  startMs: number,
  endMs: number,
  windows: readonly BoostWindow[] = [],
): number {
  if (endMs <= startMs) return 0;
  let total = endMs - startMs;
  if (windows.length === 0) return total;

  const merged = mergeBoostWindows(windows);
  for (const w of merged) {
    const overlapStart = Math.max(startMs, w.startMs);
    const overlapEnd = Math.min(endMs, w.endMs);
    if (overlapEnd > overlapStart) {
      total += (overlapEnd - overlapStart) * (w.multiplier - 1);
    }
  }
  return total;
}

/**
 * Finds the exact real-clock timestamp when effectiveElapsedMs(startMs, t, windows) reaches requiredEffectiveMs.
 */
export function findCompletionRealMs(
  startMs: number,
  requiredEffectiveMs: number,
  windows: readonly BoostWindow[] = [],
): number {
  if (requiredEffectiveMs <= 0) return startMs;
  if (windows.length === 0) return startMs + requiredEffectiveMs;

  const merged = mergeBoostWindows(windows);
  let cursor = startMs;
  let remaining = requiredEffectiveMs;

  for (const w of merged) {
    if (w.endMs <= cursor) continue;
    if (w.startMs > cursor) {
      const unboosted = w.startMs - cursor;
      if (remaining <= unboosted) {
        return cursor + remaining;
      }
      remaining -= unboosted;
      cursor = w.startMs;
    }

    const boostReal = w.endMs - cursor;
    const boostEffective = boostReal * w.multiplier;
    if (remaining <= boostEffective) {
      return Math.ceil(cursor + remaining / w.multiplier);
    }
    remaining -= boostEffective;
    cursor = w.endMs;
  }

  return cursor + remaining;
}

/**
 * Computes real seconds left from nowMs until a task starting at startMs finishes under boostWindows.
 */
export function effectiveRemainingRealSeconds(
  startMs: number,
  requiredEffectiveMs: number,
  nowMs: number,
  windows: readonly BoostWindow[] = [],
): number {
  const completionMs = findCompletionRealMs(startMs, requiredEffectiveMs, windows);
  if (nowMs >= completionMs) return 0;
  return Math.max(1, Math.ceil((completionMs - nowMs) / 1000));
}

/**
 * Summarizes live Rainstorm Boost status from persisted boost windows.
 */
export function evaluateRainstormBoostStatus(
  windows: readonly BoostWindow[],
  nowMs: number,
): RainstormBoostSnapshot {
  const merged = mergeBoostWindows(windows).filter((w) => w.endMs > nowMs);
  const current = merged.find((w) => w.startMs <= nowMs && nowMs < w.endMs) ?? null;

  if (!current) {
    return {
      active: false,
      multiplier: 1,
      endsAtMs: null,
      remainingSeconds: 0,
      maxStackSeconds: RAINSTORM_MAX_STACK_SECONDS,
      windows: merged,
    };
  }

  return {
    active: true,
    multiplier: current.multiplier,
    endsAtMs: current.endMs,
    remainingSeconds: Math.max(1, Math.ceil((current.endMs - nowMs) / 1000)),
    maxStackSeconds: RAINSTORM_MAX_STACK_SECONDS,
    windows: merged,
  };
}
