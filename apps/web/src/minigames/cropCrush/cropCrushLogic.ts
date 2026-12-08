export const CROP_CRUSH_GRID_SIZE = 6;
export const CROP_CRUSH_COUNTDOWN_S = 3;
export const CROP_CRUSH_ROUND_DURATION_S = 45;
export const CROP_CRUSH_MAX_CASCADES = 20;

export type CropTileKind =
  | 'tomato'
  | 'carrot'
  | 'corn'
  | 'broccoli'
  | 'radish'
  | 'eggplant';

export const CROP_TILE_KINDS: CropTileKind[] = [
  'tomato',
  'carrot',
  'corn',
  'broccoli',
  'radish',
  'eggplant',
];

export type CropTileSpecial = 'none' | 'golden' | 'row' | 'col' | 'bomb';

export interface CropTile {
  id: number;
  kind: CropTileKind;
  special: CropTileSpecial;
}

export interface GridPos {
  row: number;
  col: number;
}

export interface TriggeredSpecial {
  row: number;
  col: number;
  special: 'row' | 'col' | 'bomb';
}

export interface CascadeStep {
  matched: GridPos[];
  triggeredSpecials: TriggeredSpecial[];
  createdSpecial: { row: number; col: number; tile: CropTile } | null;
  points: number;
  combo: number;
  spawned: Array<{ row: number; col: number; tile: CropTile }>;
  boardAfter: CropTile[][];
}

let nextTileId = 1;
export function allocTileId(): number {
  return nextTileId++;
}

export function createRandomTile(
  rng: () => number = Math.random,
  goldenChance = 0.05,
): CropTile {
  const idx = Math.floor(rng() * CROP_TILE_KINDS.length);
  const kind = CROP_TILE_KINDS[Math.min(idx, CROP_TILE_KINDS.length - 1)]!;
  return {
    id: allocTileId(),
    kind,
    special: rng() < goldenChance ? 'golden' : 'none',
  };
}

export function areAdjacent(a: GridPos, b: GridPos): boolean {
  const dr = Math.abs(a.row - b.row);
  const dc = Math.abs(a.col - b.col);
  return (dr === 1 && dc === 0) || (dr === 0 && dc === 1);
}

export function cloneBoard(board: (CropTile | null)[][]): (CropTile | null)[][] {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

interface RawRun {
  orientation: 'h' | 'v';
  kind: CropTileKind;
  cells: GridPos[];
}

function findRawRuns(board: (CropTile | null)[][]): RawRun[] {
  const size = board.length;
  const runs: RawRun[] = [];

  // Horizontal runs
  for (let r = 0; r < size; r++) {
    let runStart = 0;
    for (let c = 1; c <= size; c++) {
      const prev = board[r]?.[c - 1];
      const curr = c < size ? board[r]?.[c] : null;
      if (curr && prev && curr.kind === prev.kind) continue;
      if (prev && c - runStart >= 3) {
        const cells: GridPos[] = [];
        for (let k = runStart; k < c; k++) cells.push({ row: r, col: k });
        runs.push({ orientation: 'h', kind: prev.kind, cells });
      }
      runStart = c;
    }
  }

  // Vertical runs
  for (let c = 0; c < size; c++) {
    let runStart = 0;
    for (let r = 1; r <= size; r++) {
      const prev = board[r - 1]?.[c];
      const curr = r < size ? board[r]?.[c] : null;
      if (curr && prev && curr.kind === prev.kind) continue;
      if (prev && r - runStart >= 3) {
        const cells: GridPos[] = [];
        for (let k = runStart; k < r; k++) cells.push({ row: k, col: c });
        runs.push({ orientation: 'v', kind: prev.kind, cells });
      }
      runStart = r;
    }
  }

  return runs;
}

/**
 * Finds all horizontal and vertical runs of 3+ matching tiles.
 */
export function findMatches(board: (CropTile | null)[][]): GridPos[] {
  const runs = findRawRuns(board);
  const seen = new Set<string>();
  const out: GridPos[] = [];
  for (const run of runs) {
    for (const pos of run.cells) {
      const key = `${pos.row},${pos.col}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(pos);
      }
    }
  }
  return out;
}

/**
 * Returns the first valid swappable adjacent pair, or null if none exist.
 */
export function findValidMoveHint(board: (CropTile | null)[][]): [GridPos, GridPos] | null {
  const size = board.length;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const dirs = [
        { row: r, col: c + 1 },
        { row: r + 1, col: c },
      ];
      for (const next of dirs) {
        if (next.row >= size || next.col >= size) continue;
        const copy = cloneBoard(board);
        const a = copy[r]![c]!;
        const b = copy[next.row]![next.col]!;
        if (!a || !b) continue;
        copy[r]![c] = b;
        copy[next.row]![next.col] = a;
        if (findMatches(copy).length > 0) {
          return [{ row: r, col: c }, next];
        }
      }
    }
  }
  return null;
}

/**
 * Checks if at least one valid adjacent swap produces a match.
 */
export function hasValidMoves(board: (CropTile | null)[][]): boolean {
  return findValidMoveHint(board) !== null;
}

/**
 * Generates a fresh 6x6 board with no initial matches and at least one valid move.
 */
export function generateInitialBoard(
  size = CROP_CRUSH_GRID_SIZE,
  rng: () => number = Math.random,
): CropTile[][] {
  for (let attempt = 0; attempt < 50; attempt++) {
    const board: CropTile[][] = [];
    for (let r = 0; r < size; r++) {
      const row: CropTile[] = [];
      for (let c = 0; c < size; c++) {
        const forbidden = new Set<CropTileKind>();
        if (c >= 2 && row[c - 1]!.kind === row[c - 2]!.kind) {
          forbidden.add(row[c - 1]!.kind);
        }
        if (r >= 2 && board[r - 1]![c]!.kind === board[r - 2]![c]!.kind) {
          forbidden.add(board[r - 1]![c]!.kind);
        }
        const allowed = CROP_TILE_KINDS.filter((k) => !forbidden.has(k));
        const kind = allowed[Math.floor(rng() * allowed.length)] ?? CROP_TILE_KINDS[0]!;
        row.push({
          id: allocTileId(),
          kind,
          special: rng() < 0.04 ? 'golden' : 'none',
        });
      }
      board.push(row);
    }
    if (hasValidMoves(board)) {
      return board;
    }
  }
  return Array.from({ length: size }, () =>
    Array.from({ length: size }, () => createRandomTile(rng)),
  );
}

export function computeCascadePoints(
  matchedCount: number,
  goldenCount: number,
  specialTriggeredCount: number,
  combo: number,
): number {
  const base = matchedCount * 25 + goldenCount * 60 + specialTriggeredCount * 80;
  const multiplier = 1 + (combo - 1) * 0.5;
  return Math.round(base * multiplier);
}

interface MatchCluster {
  kind: CropTileKind;
  cells: GridPos[];
  hasH: boolean;
  hasV: boolean;
}

function clusterRuns(runs: RawRun[]): MatchCluster[] {
  const clusters: Array<{
    kind: CropTileKind;
    cellMap: Map<string, GridPos>;
    hasH: boolean;
    hasV: boolean;
  }> = [];

  for (const run of runs) {
    const keys = run.cells.map((p) => `${p.row},${p.col}`);
    const matchingIdxs: number[] = [];
    for (let i = 0; i < clusters.length; i++) {
      const cl = clusters[i]!;
      if (cl.kind !== run.kind) continue;
      if (keys.some((k) => cl.cellMap.has(k))) {
        matchingIdxs.push(i);
      }
    }

    if (matchingIdxs.length === 0) {
      const cellMap = new Map<string, GridPos>();
      run.cells.forEach((p, idx) => cellMap.set(keys[idx]!, p));
      clusters.push({
        kind: run.kind,
        cellMap,
        hasH: run.orientation === 'h',
        hasV: run.orientation === 'v',
      });
    } else {
      const primary = clusters[matchingIdxs[0]!]!;
      run.cells.forEach((p, idx) => primary.cellMap.set(keys[idx]!, p));
      if (run.orientation === 'h') primary.hasH = true;
      if (run.orientation === 'v') primary.hasV = true;

      for (let m = matchingIdxs.length - 1; m >= 1; m--) {
        const otherIdx = matchingIdxs[m]!;
        const other = clusters[otherIdx]!;
        for (const [k, pos] of other.cellMap.entries()) {
          primary.cellMap.set(k, pos);
        }
        primary.hasH = primary.hasH || other.hasH;
        primary.hasV = primary.hasV || other.hasV;
        clusters.splice(otherIdx, 1);
      }
    }
  }

  return clusters.map((c) => ({
    kind: c.kind,
    cells: Array.from(c.cellMap.values()),
    hasH: c.hasH,
    hasV: c.hasV,
  }));
}

/**
 * Attempts to swap `a` and `b`. If valid, resolves all cascades (including special creation
 * and chain-reaction triggers) and returns step-by-step snapshots. Returns null if invalid.
 */
export function resolveSwap(
  board: (CropTile | null)[][],
  a: GridPos,
  b: GridPos,
  rng: () => number = Math.random,
): { nextBoard: CropTile[][]; steps: CascadeStep[]; totalPoints: number } | null {
  if (!areAdjacent(a, b)) return null;
  const working = cloneBoard(board);
  const tileA = working[a.row]?.[a.col] ?? null;
  const tileB = working[b.row]?.[b.col] ?? null;
  if (!tileA || !tileB) return null;

  working[a.row]![a.col] = tileB;
  working[b.row]![b.col] = tileA;

  let runs = findRawRuns(working);
  if (runs.length === 0) {
    return null;
  }

  const steps: CascadeStep[] = [];
  let totalPoints = 0;
  let combo = 1;
  const size = working.length;

  while (runs.length > 0 && combo <= CROP_CRUSH_MAX_CASCADES) {
    const clusters = clusterRuns(runs);

    // Determine if a new special tile should be created from the biggest eligible cluster
    let createdSpecial: { row: number; col: number; tile: CropTile } | null = null;
    let bestCluster: MatchCluster | null = null;
    for (const cl of clusters) {
      const isBomb = cl.cells.length >= 5 || (cl.hasH && cl.hasV);
      const isLine = cl.cells.length === 4;
      if (!isBomb && !isLine) continue;
      if (!bestCluster || cl.cells.length > bestCluster.cells.length) {
        bestCluster = cl;
      }
    }

    if (bestCluster) {
      const newSpecialKind: CropTileSpecial =
        bestCluster.cells.length >= 5 || (bestCluster.hasH && bestCluster.hasV)
          ? 'bomb'
          : bestCluster.hasH
            ? 'row'
            : 'col';

      // Prefer swap destination (a or b) on initial move so the player feels ownership
      let anchor = bestCluster.cells[0]!;
      if (combo === 1) {
        const matchB = bestCluster.cells.find((p) => p.row === b.row && p.col === b.col);
        const matchA = bestCluster.cells.find((p) => p.row === a.row && p.col === a.col);
        anchor = matchB ?? matchA ?? anchor;
      }

      createdSpecial = {
        row: anchor.row,
        col: anchor.col,
        tile: {
          id: allocTileId(),
          kind: bestCluster.kind,
          special: newSpecialKind,
        },
      };
    }

    // Expand clears + trigger any special tiles hit (chain-reaction BFS)
    const clearQueue: GridPos[] = [];
    const queuedKeys = new Set<string>();
    const triggeredKeys = new Set<string>();
    const triggeredSpecials: TriggeredSpecial[] = [];

    const enqueue = (pos: GridPos) => {
      if (pos.row < 0 || pos.row >= size || pos.col < 0 || pos.col >= size) return;
      const key = `${pos.row},${pos.col}`;
      if (queuedKeys.has(key)) return;
      queuedKeys.add(key);
      clearQueue.push(pos);
    };

    for (const cl of clusters) {
      for (const pos of cl.cells) {
        enqueue(pos);
      }
    }

    const matched: GridPos[] = [];
    let goldenCount = 0;

    for (let qi = 0; qi < clearQueue.length; qi++) {
      const pos = clearQueue[qi]!;
      const t = working[pos.row]?.[pos.col] ?? null;
      if (!t) continue;

      const isCreatedAnchor =
        createdSpecial !== null &&
        createdSpecial.row === pos.row &&
        createdSpecial.col === pos.col;

      const key = `${pos.row},${pos.col}`;
      if (
        (t.special === 'row' || t.special === 'col' || t.special === 'bomb') &&
        !triggeredKeys.has(key)
      ) {
        triggeredKeys.add(key);
        triggeredSpecials.push({ row: pos.row, col: pos.col, special: t.special });
        if (t.special === 'row') {
          for (let c = 0; c < size; c++) enqueue({ row: pos.row, col: c });
        } else if (t.special === 'col') {
          for (let r = 0; r < size; r++) enqueue({ row: r, col: pos.col });
        } else {
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              enqueue({ row: pos.row + dr, col: pos.col + dc });
            }
          }
        }
      }

      if (t.special === 'golden') goldenCount++;

      if (!isCreatedAnchor) {
        matched.push(pos);
        working[pos.row]![pos.col] = null;
      } else {
        // Replace anchor tile with newly created special tile
        working[pos.row]![pos.col] = { ...createdSpecial!.tile };
      }
    }

    const points = computeCascadePoints(
      matched.length,
      goldenCount,
      triggeredSpecials.length,
      combo,
    );
    totalPoints += points;

    // Gravity: collapse columns downward
    const spawned: Array<{ row: number; col: number; tile: CropTile }> = [];
    for (let c = 0; c < size; c++) {
      let writeRow = size - 1;
      for (let r = size - 1; r >= 0; r--) {
        const cell = working[r]![c];
        if (cell !== null) {
          if (writeRow !== r) {
            working[writeRow]![c] = cell;
            working[r]![c] = null;
          }
          writeRow--;
        }
      }
      for (let r = writeRow; r >= 0; r--) {
        const newTile = createRandomTile(rng);
        working[r]![c] = newTile;
        spawned.push({ row: r, col: c, tile: newTile });
      }
    }

    const boardAfter = cloneBoard(working) as CropTile[][];

    steps.push({
      matched,
      triggeredSpecials,
      createdSpecial,
      points,
      combo,
      spawned,
      boardAfter,
    });

    combo++;
    runs = findRawRuns(working);
  }

  return {
    nextBoard: working as CropTile[][],
    steps,
    totalPoints,
  };
}
