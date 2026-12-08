import { describe, expect, it } from 'vitest';
import {
  FARM_ZONES,
  STARTER_FOREST_TREES,
  STARTER_PLACEMENTS,
  STARTER_RESOURCES,
  TILE_SIZE,
  footprintsOverlap,
  getRotatedFootprint,
  gridToWorld,
  isPlacementInsideZone,
  worldToGrid,
} from '../index.js';

describe('Grid coordinate system and starter layout', () => {
  it('uses TILE_SIZE = 2.0 and round-trips gridToWorld / worldToGrid', () => {
    expect(TILE_SIZE).toBe(2.0);

    const single = gridToWorld(-5, 3, 1, 1);
    expect(single).toEqual({ x: -9, z: 7 });
    expect(worldToGrid(single.x, single.z)).toEqual({ gridX: -5, gridZ: 3 });

    const twoByTwo = gridToWorld(-10, 0, 2, 2);
    expect(twoByTwo).toEqual({ x: -18, z: 2 });
    expect(worldToGrid(twoByTwo.x - 0.1, twoByTwo.z - 0.1)).toEqual({
      gridX: -10,
      gridZ: 0,
    });

    const threeByThree = gridToWorld(-3, -7, 3, 3);
    expect(threeByThree).toEqual({ x: -3, z: -11 });
  });

  it('swaps width and depth for 90 and 270 degree rotations', () => {
    expect(getRotatedFootprint(3, 2, 0)).toEqual({ w: 3, d: 2 });
    expect(getRotatedFootprint(3, 2, 90)).toEqual({ w: 2, d: 3 });
    expect(getRotatedFootprint(3, 2, 180)).toEqual({ w: 3, d: 2 });
    expect(getRotatedFootprint(3, 2, 270)).toEqual({ w: 2, d: 3 });
  });

  it('detects overlapping footprints while allowing edge-adjacent placements', () => {
    const a = STARTER_PLACEMENTS.find((p) => p.id === 'plot_1')!;
    const overlapping = { ...a, id: 'overlap', gridX: a.gridX + 1 };
    const adjacent = { ...a, id: 'adjacent', gridX: a.gridX + 2 };

    expect(footprintsOverlap(a, overlapping)).toBe(true);
    expect(footprintsOverlap(a, adjacent)).toBe(false);
  });

  it('has zero overlaps across all starter placements', () => {
    for (let i = 0; i < STARTER_PLACEMENTS.length; i++) {
      for (let j = i + 1; j < STARTER_PLACEMENTS.length; j++) {
        expect(
          footprintsOverlap(STARTER_PLACEMENTS[i], STARTER_PLACEMENTS[j]),
        ).toBe(false);
      }
    }
  });

  it('places the 3 starter dirt plots inside starter_yard', () => {
    const yard = FARM_ZONES.starter_yard;
    const yardPlots = STARTER_PLACEMENTS.filter(
      (p) => p.zoneId === 'starter_yard' && p.kind === 'dirt_plot',
    );
    expect(yardPlots.length).toBe(3);
    for (const item of yardPlots) {
      expect(isPlacementInsideZone(item, yard)).toBe(true);
    }
  });

  it('keeps choppable starter forest trees strictly inside western fringe bounds', () => {
    for (const tree of STARTER_FOREST_TREES) {
      expect(tree.gridX).toBeGreaterThanOrEqual(-24);
      expect(tree.gridX).toBeLessThanOrEqual(-19);
      expect(tree.gridZ).toBeGreaterThanOrEqual(-10);
      expect(tree.gridZ).toBeLessThanOrEqual(12);
    }
  });

  it('enforces Zero Free Fiat on starter resources', () => {
    const maxStarterGold = STARTER_RESOURCES.water * 1.2;
    expect(STARTER_RESOURCES.harvestGold).toBe(0);
    expect(STARTER_RESOURCES.barnRepaired).toBe(false);
    expect(maxStarterGold).toBeLessThan(150);
  });
});
