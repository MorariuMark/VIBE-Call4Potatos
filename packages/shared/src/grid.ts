import type { GridPlacement, GridRotation, ZoneDefinition } from './types.js';

export const TILE_SIZE = 2.0;

export const WORLD_GRID_BOUNDS = {
  minX: -27,
  maxX: 27,
  minZ: -21,
  maxZ: 38,
} as const;

/**
 * Converts grid coordinates and tile footprint into centered Three.js world (x, z) coordinates.
 */
export function gridToWorld(
  gridX: number,
  gridZ: number,
  footprintW = 1,
  footprintD = 1,
): { x: number; z: number } {
  return {
    x: (gridX + footprintW / 2) * TILE_SIZE,
    z: (gridZ + footprintD / 2) * TILE_SIZE,
  };
}

/**
 * Snaps a world (x, z) coordinate back to its containing grid tile index.
 */
export function worldToGrid(x: number, z: number): { gridX: number; gridZ: number } {
  return {
    gridX: Math.floor(x / TILE_SIZE),
    gridZ: Math.floor(z / TILE_SIZE),
  };
}

/**
 * Returns footprint width/depth after a 0/90/180/270-degree grid rotation.
 */
export function getRotatedFootprint(
  footprintW: number,
  footprintD: number,
  rotation: GridRotation,
): { w: number; d: number } {
  if (rotation === 90 || rotation === 270) {
    return { w: footprintD, d: footprintW };
  }
  return { w: footprintW, d: footprintD };
}

/**
 * Checks whether two grid placements overlap on the tile grid.
 */
export function footprintsOverlap(a: GridPlacement, b: GridPlacement): boolean {
  const dimA = getRotatedFootprint(a.footprintW, a.footprintD, a.rotation);
  const dimB = getRotatedFootprint(b.footprintW, b.footprintD, b.rotation);

  const aMaxX = a.gridX + dimA.w;
  const aMaxZ = a.gridZ + dimA.d;
  const bMaxX = b.gridX + dimB.w;
  const bMaxZ = b.gridZ + dimB.d;

  return a.gridX < bMaxX && aMaxX > b.gridX && a.gridZ < bMaxZ && aMaxZ > b.gridZ;
}

/**
 * Checks whether a placement's rotated footprint fits completely inside a buildable zone.
 */
export function isPlacementInsideZone(
  placement: GridPlacement,
  zone: ZoneDefinition,
): boolean {
  const dim = getRotatedFootprint(
    placement.footprintW,
    placement.footprintD,
    placement.rotation,
  );
  return (
    placement.gridX >= zone.minX &&
    placement.gridZ >= zone.minZ &&
    placement.gridX + dim.w <= zone.maxX + 1 &&
    placement.gridZ + dim.d <= zone.maxZ + 1
  );
}

/**
 * Checks whether a 1x1 sprinkler covers a plot (touches any of the 8 surrounding squares).
 */
export function doesSprinklerCoverPlot(
  sprinkler: Pick<GridPlacement, 'gridX' | 'gridZ'>,
  plot: Pick<GridPlacement, 'gridX' | 'gridZ' | 'footprintW' | 'footprintD' | 'rotation'>,
): boolean {
  const dim = getRotatedFootprint(plot.footprintW, plot.footprintD, plot.rotation);
  const sMinX = sprinkler.gridX - 1;
  const sMaxX = sprinkler.gridX + 2;
  const sMinZ = sprinkler.gridZ - 1;
  const sMaxZ = sprinkler.gridZ + 2;

  return (
    sMinX < plot.gridX + dim.w &&
    sMaxX > plot.gridX &&
    sMinZ < plot.gridZ + dim.d &&
    sMaxZ > plot.gridZ
  );
}
