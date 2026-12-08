import { describe, expect, it, vi } from 'vitest';
import { PerformanceGuard } from '../PerformanceGuard.js';

describe('PerformanceGuard adaptive GPU quality scaling', () => {
  it('computes FPS over sampleWindowMs without per-frame emissions', () => {
    const guard = new PerformanceGuard({
      initialTier: 'high',
      gpuBackend: 'WebGL2 • MockGPU',
      sampleWindowMs: 500,
      adaptIntervalMs: 1500,
    });

    const stats = { drawCalls: 42, triangles: 8000, geometries: 25 };
    expect(guard.recordFrame(1000, stats)).toBeNull();

    // 30 frames across 500ms -> ~60 FPS
    let latest = null;
    for (let i = 1; i <= 30; i++) {
      latest = guard.recordFrame(1000 + i * (500 / 30), stats);
    }
    expect(latest).not.toBeNull();
    expect(latest!.fps).toBeGreaterThanOrEqual(58);
    expect(latest!.fps).toBeLessThanOrEqual(62);
    expect(latest!.drawCalls).toBe(42);
    expect(latest!.tier).toBe('high');
    expect(latest!.gpuBackend).toBe('WebGL2 • MockGPU');
  });

  it('steps down on sustained <40 FPS and recovers on sustained >=55 FPS without exceeding initialTier', () => {
    const onTierChange = vi.fn();
    const guard = new PerformanceGuard({
      initialTier: 'high',
      sampleWindowMs: 500,
      adaptIntervalMs: 1500,
      onTierChange,
    });

    let now = 1000;
    expect(guard.recordFrame(now, { drawCalls: 10, triangles: 100, geometries: 1 })).toBeNull();

    const pushWindow = (fpsTarget: number, durationMs = 1600) => {
      const step = 1000 / fpsTarget;
      const end = now + durationMs;
      while (now < end) {
        now += step;
        guard.recordFrame(now, { drawCalls: 10, triangles: 100, geometries: 1 });
      }
    };

    // Single laggy interval should NOT immediately drop tier
    pushWindow(25, 1600);
    expect(guard.getTier()).toBe('high');

    // Second consecutive <40 FPS interval drops high -> medium
    pushWindow(25, 1600);
    expect(guard.getTier()).toBe('medium');

    // Two more <40 FPS intervals drop medium -> low
    pushWindow(25, 3200);
    expect(guard.getTier()).toBe('low');

    // Sustained >=55 FPS recovers low -> medium -> high
    pushWindow(60, 6500);
    expect(guard.getTier()).toBe('medium');
    pushWindow(60, 6500);
    expect(guard.getTier()).toBe('high');

    // Cannot exceed initialTier
    pushWindow(60, 6500);
    expect(guard.getTier()).toBe('high');
    expect(onTierChange).toHaveBeenCalledTimes(4);
  });

  it('caps pixel ratio cleanly per tier', () => {
    const mobileGuard = new PerformanceGuard({ initialTier: 'medium' });
    expect(mobileGuard.getRecommendedPixelRatio(3)).toBe(1.25);

    const desktopGuard = new PerformanceGuard({ initialTier: 'high' });
    expect(desktopGuard.getRecommendedPixelRatio(3)).toBe(2);
    expect(desktopGuard.getRecommendedPixelRatio(1.5)).toBe(1.5);

    const lowGuard = new PerformanceGuard({ initialTier: 'low' });
    expect(lowGuard.getRecommendedPixelRatio(2)).toBe(1);
  });
});
