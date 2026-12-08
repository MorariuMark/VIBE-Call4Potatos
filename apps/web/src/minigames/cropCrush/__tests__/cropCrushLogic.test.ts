import { describe, expect, it } from 'vitest';
import {
  areAdjacent,
  computeCascadePoints,
  CROP_CRUSH_GRID_SIZE,
  findMatches,
  findValidMoveHint,
  generateInitialBoard,
  hasValidMoves,
  resolveSwap,
  type CropTile,
} from '../cropCrushLogic.js';

function makeTile(
  id: number,
  kind: CropTile['kind'],
  special: CropTile['special'] = 'none',
): CropTile {
  return { id, kind, special };
}

function makeNonMatchingBoard(size = 5): CropTile[][] {
  const kinds: CropTile['kind'][] = ['tomato', 'carrot', 'corn', 'broccoli', 'radish', 'eggplant'];
  return Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => makeTile(r * 10 + c + 1, kinds[(r * 2 + c) % kinds.length]!)),
  );
}

describe('cropCrushLogic', () => {
  it('generates an initial 6x6 board with no pre-existing matches and a valid move hint', () => {
    const board = generateInitialBoard(CROP_CRUSH_GRID_SIZE);
    expect(board.length).toBe(6);
    expect(board[0]!.length).toBe(6);
    expect(findMatches(board)).toHaveLength(0);
    expect(hasValidMoves(board)).toBe(true);
    const hint = findValidMoveHint(board);
    expect(hint).not.toBeNull();
    expect(areAdjacent(hint![0], hint![1])).toBe(true);
  });

  it('detects horizontal and vertical 3+ matches', () => {
    const board = makeNonMatchingBoard(4);
    board[0]![0] = makeTile(100, 'tomato');
    board[0]![1] = makeTile(101, 'tomato');
    board[0]![2] = makeTile(102, 'tomato');

    const matches = findMatches(board);
    expect(matches).toEqual(
      expect.arrayContaining([
        { row: 0, col: 0 },
        { row: 0, col: 1 },
        { row: 0, col: 2 },
      ]),
    );
  });

  it('creates a row special on 4-in-a-row match and a bomb on 5-in-a-row match', () => {
    const board4 = makeNonMatchingBoard(5);
    // Row 2 has tomato at cols 0, 2, 3 and (1,1) has tomato -> swap (2,1) and (1,1) makes 4-match!
    board4[2]![0] = makeTile(200, 'tomato');
    board4[1]![1] = makeTile(201, 'tomato');
    board4[2]![2] = makeTile(202, 'tomato');
    board4[2]![3] = makeTile(203, 'tomato');
    board4[2]![1] = makeTile(204, 'carrot');

    let rngIdx = 0;
    const cyclingRng = () => {
      rngIdx = (rngIdx + 1) % 6;
      return rngIdx / 6;
    };

    const res4 = resolveSwap(board4, { row: 1, col: 1 }, { row: 2, col: 1 }, cyclingRng);
    expect(res4).not.toBeNull();
    expect(res4!.steps[0]!.createdSpecial?.tile.special).toBe('row');
    expect(res4!.steps[0]!.boardAfter.length).toBe(5);

    const board5 = makeNonMatchingBoard(5);
    board5[2]![0] = makeTile(300, 'eggplant');
    board5[2]![1] = makeTile(301, 'eggplant');
    board5[1]![2] = makeTile(302, 'eggplant');
    board5[2]![3] = makeTile(303, 'eggplant');
    board5[2]![4] = makeTile(304, 'eggplant');
    board5[2]![2] = makeTile(305, 'corn');

    const res5 = resolveSwap(board5, { row: 1, col: 2 }, { row: 2, col: 2 }, cyclingRng);
    expect(res5).not.toBeNull();
    expect(res5!.steps[0]!.createdSpecial?.tile.special).toBe('bomb');
  });

  it('triggers row, col, and bomb specials when matched and clears expected cells', () => {
    const board = makeNonMatchingBoard(5);
    board[3]![0] = makeTile(400, 'broccoli', 'row');
    board[3]![1] = makeTile(401, 'broccoli');
    board[2]![2] = makeTile(402, 'broccoli');
    board[3]![2] = makeTile(403, 'carrot');
    board[3]![3] = makeTile(404, 'tomato');

    let rngIdx = 0;
    const cyclingRng = () => {
      rngIdx = (rngIdx + 1) % 6;
      return rngIdx / 6;
    };

    const res = resolveSwap(board, { row: 2, col: 2 }, { row: 3, col: 2 }, cyclingRng);
    expect(res).not.toBeNull();
    expect(res!.steps[0]!.triggeredSpecials).toEqual(
      expect.arrayContaining([{ row: 3, col: 0, special: 'row' }]),
    );
    for (let c = 0; c < 5; c++) {
      expect(res!.steps[0]!.matched).toEqual(expect.arrayContaining([{ row: 3, col: c }]));
    }

    // Bomb special clears 3x3 area around (2,2)
    const bombBoard = makeNonMatchingBoard(5);
    bombBoard[2]![0] = makeTile(500, 'radish');
    bombBoard[2]![1] = makeTile(501, 'radish');
    bombBoard[1]![2] = makeTile(502, 'radish', 'bomb');
    bombBoard[2]![2] = makeTile(503, 'corn');
    bombBoard[2]![3] = makeTile(504, 'tomato');

    const bombRes = resolveSwap(bombBoard, { row: 1, col: 2 }, { row: 2, col: 2 }, cyclingRng);
    expect(bombRes).not.toBeNull();
    expect(bombRes!.steps[0]!.triggeredSpecials).toEqual(
      expect.arrayContaining([{ row: 2, col: 2, special: 'bomb' }]),
    );
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        expect(bombRes!.steps[0]!.matched).toEqual(
          expect.arrayContaining([{ row: 2 + dr, col: 2 + dc }]),
        );
      }
    }
  });

  it('scales points with combo, golden tiles, and triggered specials', () => {
    expect(computeCascadePoints(3, 0, 0, 1)).toBe(75);
    expect(computeCascadePoints(3, 1, 0, 1)).toBe(135);
    expect(computeCascadePoints(5, 0, 1, 2)).toBe(308);
  });
});
