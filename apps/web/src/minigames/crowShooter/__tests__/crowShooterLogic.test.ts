import { describe, expect, it } from 'vitest';
import {
  CROW_COUNTDOWN_S,
  CROW_ROUND_DURATION_S,
  PUMPKIN_COUNT,
  RIFLE_MAX_AMMO,
  RIFLE_RELOAD_DURATION_S,
  createInitialPumpkins,
  createRifleState,
  getDifficultyAt,
  startReload,
  tickRifle,
  tryFireRifle,
} from '../crowShooterLogic.js';

describe('crowShooterLogic', () => {
  it('defines expected round, ammo, and pumpkin constants', () => {
    expect(CROW_ROUND_DURATION_S).toBe(30);
    expect(CROW_COUNTDOWN_S).toBe(3);
    expect(RIFLE_MAX_AMMO).toBe(10);
    expect(RIFLE_RELOAD_DURATION_S).toBeGreaterThan(0);
    expect(PUMPKIN_COUNT).toBe(6);
  });

  it('scales crow speed up and spawn interval down over the 30s round', () => {
    const start = getDifficultyAt(0);
    const mid = getDifficultyAt(15);
    const end = getDifficultyAt(30);

    expect(start.speedMultiplier).toBe(1);
    expect(mid.speedMultiplier).toBeGreaterThan(start.speedMultiplier);
    expect(end.speedMultiplier).toBeGreaterThan(mid.speedMultiplier);
    expect(end.speedMultiplier).toBeCloseTo(2.45, 4);

    expect(mid.spawnIntervalS).toBeLessThan(start.spawnIntervalS);
    expect(end.spawnIntervalS).toBeLessThan(mid.spawnIntervalS);
    expect(end.maxActiveCrows).toBeGreaterThan(start.maxActiveCrows);

    // Clamps outside [0, 18]
    expect(getDifficultyAt(-4)).toEqual(start);
    expect(getDifficultyAt(99)).toEqual(end);
  });

  it('decrements 10 bullets, auto-reloads on empty, blocks shots while reloading, and refills after reload time', () => {
    let rifle = createRifleState();
    expect(rifle.ammo).toBe(10);
    expect(rifle.reloading).toBe(false);

    // Full mag cannot manually reload
    expect(startReload(rifle).started).toBe(false);

    for (let i = 0; i < 9; i++) {
      const res = tryFireRifle(rifle);
      expect(res.fired).toBe(true);
      expect(res.autoReloadStarted).toBe(false);
      rifle = res.next;
      expect(rifle.ammo).toBe(9 - i);
    }

    // 10th shot empties mag and triggers reload automatically
    const lastShot = tryFireRifle(rifle);
    expect(lastShot.fired).toBe(true);
    expect(lastShot.autoReloadStarted).toBe(true);
    rifle = lastShot.next;
    expect(rifle.ammo).toBe(0);
    expect(rifle.reloading).toBe(true);

    // Firing during reload fails
    const blocked = tryFireRifle(rifle);
    expect(blocked.fired).toBe(false);

    // Halfway tick keeps reloading
    const halfTick = tickRifle(rifle, RIFLE_RELOAD_DURATION_S * 0.5);
    expect(halfTick.completed).toBe(false);
    expect(halfTick.next.reloading).toBe(true);
    rifle = halfTick.next;

    // Remaining time finishes reload -> 10 bullets
    const doneTick = tickRifle(rifle, RIFLE_RELOAD_DURATION_S * 0.6);
    expect(doneTick.completed).toBe(true);
    expect(doneTick.next.reloading).toBe(false);
    expect(doneTick.next.ammo).toBe(10);
  });

  it('supports manual reload when partially spent', () => {
    let rifle = createRifleState();
    rifle = tryFireRifle(rifle).next;
    rifle = tryFireRifle(rifle).next;
    expect(rifle.ammo).toBe(8);

    const manual = startReload(rifle);
    expect(manual.started).toBe(true);
    expect(manual.next.reloading).toBe(true);

    const finished = tickRifle(manual.next, RIFLE_RELOAD_DURATION_S + 0.05);
    expect(finished.completed).toBe(true);
    expect(finished.next.ammo).toBe(10);
  });

  it('creates 6 distinct ground pumpkins within the field bounds', () => {
    const pumpkins = createInitialPumpkins();
    expect(pumpkins).toHaveLength(6);
    const seen = new Set<string>();
    for (const p of pumpkins) {
      expect(p.state).toBe('ground');
      expect(p.y).toBe(0);
      expect(p.x).toBeGreaterThanOrEqual(-6.8);
      expect(p.x).toBeLessThanOrEqual(6.8);
      expect(p.z).toBeLessThanOrEqual(-7.5);
      expect(p.z).toBeGreaterThanOrEqual(-14.8);
      const key = `${p.x},${p.z}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });
});
